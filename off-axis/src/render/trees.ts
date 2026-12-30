import { BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Frustum, Group, InstancedMesh, Matrix4, MeshDepthMaterial, MeshStandardMaterial, Sphere, Vector3, type Material, type OrthographicCamera, type PerspectiveCamera, type Texture, type WebGLRenderer } from 'three';
import type { Course } from '../course/course.ts';
import { rng } from '../course/maths.ts';
import { plantForest, treesFor } from '../course/obstacles.ts';
import { weathered } from './atmosphere.ts';
import { Cards, VIEWS } from './cards.ts';
import { CAST_LAYER } from './cascades.ts';
import { MIRROR_LAYER } from './mirror.ts';
import { FROST_COLOR, FROST_GLOW, frostedKinds } from './frost.ts';
import { SHADE_LAYER } from './shade.ts';

const NEEDLE = new Color(0.035, 0.075, 0.095), NEEDLE_TIP = new Color(0.08, 0.14, 0.16), SNOW = new Color(0.84, 0.88, 0.96), BARK = new Color(0.1, 0.065, 0.055);

/**
 * Sapin de hauteur 1 : étages de branches tombantes, neige dessus, aiguilles sombres dessous.
 * Les pointes alternent long/court pour casser la silhouette de cône.
 * @param dark sans le dessous des branches ni le tronc : assez pour une ombre lointaine
 */
function fir(tiers: number, sides: number, seed: number, dark = false) {
  const r = rng(seed), pos: number[] = [], col: number[] = [], nor: number[] = [];
  const tri = (a: number[], b: number[], c: number[], ca: Color, cb: Color, cc: Color, out: Vector3) => {
    pos.push(...a, ...b, ...c);
    for (const k of [ca, cb, cc]) col.push(k.r, k.g, k.b);
    // normale adoucie vers l'extérieur : le sapin se lit comme un volume, pas comme des facettes
    const n = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2])).normalize();
    if (n.dot(out) < 0) n.negate();
    n.multiplyScalar(0.55).add(out).normalize();
    for (let i = 0; i < 3; i++) nor.push(n.x, n.y, n.z);
  };
  // tronc
  for (let i = 0; i < (dark ? 0 : 5); i++) {
    const a = (i / 5) * Math.PI * 2, b = ((i + 1) / 5) * Math.PI * 2, w = 0.016;
    const p = (t: number, y: number, k: number) => [Math.cos(t) * w * k, y, Math.sin(t) * w * k];
    const o = new Vector3(Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2));
    tri(p(a, -0.05, 1.2), p(b, -0.05, 1.2), p(a, 0.2, 1), BARK, BARK, BARK, o);
    tri(p(b, -0.05, 1.2), p(b, 0.2, 1), p(a, 0.2, 1), BARK, BARK, BARK, o);
  }
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, top = 0.2 + 0.8 * Math.pow((t + 1.15) / (tiers + 0.15), 0.92), y0 = Math.min(1, top);
    const reach = 0.195 * Math.pow(1 - f, 0.82) + 0.012;
    const drop = (0.8 / tiers) * (1.55 + 0.3 * r());
    const twist = r() * 6.28;
    const heavy = 0.62 + 0.38 * r();
    const ring: number[][] = [], tipSnow: number[] = [];
    for (let i = 0; i < sides; i++) {
      const long = i % 2 === 0, a = twist + (i / sides) * Math.PI * 2 + (r() - 0.5) * 0.25;
      const d = reach * (long ? 0.92 + 0.22 * r() : 0.6 + 0.1 * r());
      ring.push([Math.cos(a) * d, y0 - drop * (long ? 1 : 0.74) + (r() - 0.5) * 0.012, Math.sin(a) * d]);
      tipSnow.push(long ? 0.3 + 0.5 * r() : 0.75 * heavy);
    }
    const apex = [0, y0, 0], hub = [0, y0 - drop * 0.62, 0];
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, A = ring[i], B = ring[j];
      const o = new Vector3(A[0] + B[0], 0, A[2] + B[2]).normalize();
      const mix = (k: number) => NEEDLE_TIP.clone().lerp(SNOW, Math.min(1, k));
      tri(apex, B, A, mix(heavy + 0.1), mix(tipSnow[j] * heavy + 0.12), mix(tipSnow[i] * heavy + 0.12), o.clone().setY(0.75));
      if (!dark) tri(hub, A, B, NEEDLE, NEEDLE, NEEDLE, o.clone().setY(-0.5));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

/** @param ink couleur du sapin à cet endroit : elle dit s'il s'agit de bois, d'aiguilles ou de neige */
const FIR_GLOW = (ink: string) => /* glsl */ `
      {
        vec3 l = normalize((viewMatrix * vec4(uLight, 0.)).xyz);
        float through = pow(clamp(dot(geometryViewDir, -normalize(l + normal * .45)), 0., 1.), 3.);
        float snowy = smoothstep(.16, .6, ${ink}.g), wood = step(${ink}.b, ${ink}.r);
        // l'autre face de la branche est éclairée même quand celle-ci est à l'ombre de sa propre épaisseur
        float reach = mix(.35, 1., sunLit) * (1. - wood);
        outgoingLight += uLightCol * through * reach * mix(vec3(.026, .052, .014), vec3(.034, .018, .015), snowy);
      }`;

/** Des arbres d'une même forme, choisis à chaque image parmi toute la forêt. Rien n'est envoyé à la carte graphique tant que le choix ne change pas. */
class Crowd {
  readonly mesh: InstancedMesh;
  private readonly ids: Int32Array; private readonly turn: Float32Array;
  private readonly m: Float32Array;
  private readonly range = { start: 0, count: 0 };
  private n = 0;
  private changed = false;
  /** rien n'a encore été envoyé à la carte graphique : la première image s'en charge, avec un arbre de taille nulle s'il le faut */
  private cold = true;

  constructor(g: BufferGeometry, mat: Material, room: number, layer: number) {
    this.mesh = new InstancedMesh(g, mat, room);
    this.ids = new Int32Array(room).fill(-1); this.turn = new Float32Array(room);
    this.m = this.mesh.instanceMatrix.array as Float32Array;
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.count = 0; this.mesh.visible = false;
    this.mesh.layers.set(layer);
  }
  begin() { this.n = 0; this.changed = false; }
  put(i: number, x: number, y: number, z: number, w: number, h: number, yaw: number) {
    const { m, ids, turn, n } = this;
    if (n >= ids.length) return;
    this.n++;
    yaw = Math.fround(yaw);
    if (ids[n] === i && turn[n] === yaw) return;
    ids[n] = i; turn[n] = yaw; this.changed = true;
    const o = n * 16, c = Math.cos(yaw) * w, s = Math.sin(yaw) * w;
    m[o] = c; m[o + 1] = 0; m[o + 2] = -s; m[o + 3] = 0; m[o + 4] = 0; m[o + 5] = h; m[o + 6] = 0; m[o + 7] = 0; m[o + 8] = s; m[o + 9] = 0; m[o + 10] = c; m[o + 11] = 0; m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
  }
  end() {
    const { mesh, range } = this, a = mesh.instanceMatrix;
    mesh.count = this.n; mesh.visible = this.n > 0;
    if (this.cold) { this.cold = false; mesh.count = Math.max(1, this.n); mesh.visible = true; }
    if (!this.changed) return;
    range.count = this.n * 16;
    if (a.updateRanges[0] !== range) { a.updateRanges.length = 0; a.updateRanges.push(range); }
    a.needsUpdate = true;
  }
}

/** Snowpark : au-delà, l'ombre d'un sapin (deux fois sa hauteur) n'atteint plus la piste. */
const EDGE = 36;
const SECTOR = (Math.PI * 2) / VIEWS;

/**
 * La forêt. Près de la caméra, des arbres entiers ; plus loin, des images plates (voir `Cards`), toutes en un seul appel.
 * Un arbre qui passe de l'un à l'autre est tourné pour présenter exactement l'angle de son image : le changement ne se voit pas.
 */
export class Forest {
  readonly group = new Group();
  readonly cards: Cards;
  private readonly count: number;
  /** x, y, z, angle, puis largeur, hauteur, sorte */
  private readonly spot: Float32Array; private readonly form: Float32Array;
  private readonly deep: Float32Array;
  /** angle affiché, et arbre actuellement dessiné en entier */
  private readonly yaw: Float32Array; private readonly whole: Uint8Array;
  private readonly near: Crowd[];
  /** par cascade d'ombre, puis par sorte : la même foule peut servir à plusieurs sortes */
  private readonly casts: Crowd[][];
  private readonly map: Texture | null = null;
  private readonly frustum = new Frustum(); private readonly vp = new Matrix4(); private readonly ball = new Sphere(); private readonly l = new Vector3();
  private readonly park: boolean;

  constructor(renderer: WebGLRenderer, course: Course, count: number, aniso: number, tall: number) {
    const park = (this.park = course.id === 'snowpark'), spots = plantForest(course, treesFor(course, count)).sort((a, b) => b.z - a.z), n = (this.count = spots.length);
    this.spot = new Float32Array(n * 4); this.form = new Float32Array(n * 3); this.deep = new Float32Array(n); this.yaw = new Float32Array(n); this.whole = new Uint8Array(n);
    spots.forEach((t, i) => { this.spot.set([t.x, t.y, t.z, t.a], i * 4); this.form.set([t.w, t.h, t.kind], i * 3); this.deep[i] = t.deep; this.yaw[i] = t.a; });
    const frost = park ? frostedKinds(aniso) : null, mat = frost?.mat ?? firMaterial();
    if (frost) this.map = frost.map;
    const near = frost?.near ?? [fir(9, 12, 11), fir(8, 12, 23), fir(10, 10, 37)], add = (c: Crowd) => { this.group.add(c.mesh); return c; };
    this.near = near.map((g) => add(new Crowd(g, mat, Math.min(n, 420), 0)));
    if (frost) this.casts = [40, 160, 700].map((room, i) => { const a = add(new Crowd(frost.cast[0], frost.shade, room, CAST_LAYER + i)), b = add(new Crowd(frost.cast[1], frost.shade, room, CAST_LAYER + i)); return [a, a, a, b]; });
    else {
      // une matière d'ombre réservée aux arbres : partagée avec le reste, elle serait réexaminée à chaque dessin
      const far = fir(6, 8, 11, true), dark = new MeshDepthMaterial({ side: DoubleSide });
      dark.allowOverride = false;
      this.casts = [40, 160, 900].map((room, i) => { if (i < 2) return near.map((g) => add(new Crowd(g, dark, room, CAST_LAYER + i))); const a = add(new Crowd(far, dark, room, CAST_LAYER + i)); return [a, a, a]; });
    }
    this.cards = new Cards(renderer, frost
      ? {
        kinds: near, uniforms: { uBough: { value: frost.map } }, vertPars: 'attribute vec2 aLeaf; varying vec2 vLeaf; varying vec2 vBough; varying float vTint;', vertMain: 'vLeaf = aLeaf; vBough = uv; vTint = .5;',
        fragPars: 'uniform sampler2D uBough; varying vec2 vLeaf; varying vec2 vBough; varying float vTint;', color: FROST_COLOR, after: FROST_GLOW('0.'),
      }
      : { kinds: near, uniforms: {}, vertPars: 'attribute vec3 color; varying vec3 vInk;', vertMain: 'vInk = color;', fragPars: 'varying vec3 vInk;', color: 'diffuseColor = vec4(vInk, 1.);', after: FIR_GLOW('diffuseColor') },
    { spot: this.spot, form: this.form, count: n }, tall);
    this.cards.mirror.layers.set(MIRROR_LAYER);
    // dans un reflet grand comme une main, la forêt lointaine ne se voit pas
    this.cards.mirrored = 75;
    this.group.add(this.cards.main, this.cards.mirror);
  }

  /** Toute la forêt, le temps de calculer les ombres fixes. */
  shadows() {
    const g = new Group(), kinds = this.park ? [this.casts[2][0], this.casts[2][3]] : [this.casts[2][0]];
    for (const [k, c] of kinds.entries()) {
      const all = new Crowd(c.mesh.geometry, c.mesh.material as Material, this.count, SHADE_LAYER);
      all.begin();
      for (let i = 0; i < this.count; i++) if (!this.park || (this.form[i * 3 + 2] === 3) === (k === 1)) this.give(all, i);
      all.end(); g.add(all.mesh);
    }
    return g;
  }

  dispose() { this.map?.dispose(); this.cards.dispose(); this.group.traverse((o) => { if (o instanceof InstancedMesh) o.dispose(); }); }

  private give(c: Crowd, i: number) { const { spot: p, form: f } = this; c.put(i, p[i * 4], p[i * 4 + 1], p[i * 4 + 2], f[i * 3], f[i * 3 + 1], this.yaw[i]); }
  /** Premier arbre à `s` mètres ou plus : ils sont rangés du haut vers le bas. */
  private first(s: number) {
    let a = 0, b = this.count;
    while (a < b) { const m = (a + b) >> 1; if (-this.spot[m * 4 + 2] < s) a = m + 1; else b = m; }
    return a;
  }

  /** @param range distance jusqu'à laquelle un arbre est dessiné en entier */
  update(cam: PerspectiveCamera, range: number) {
    const { spot: p, form: f, near, whole, yaw, frustum, ball } = this, cx = cam.position.x, cz = cam.position.z, r2 = range * range;
    frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const c of near) c.begin();
    for (let i = this.first(-cz - range - 40), end = this.first(-cz + range + 40); i < end; i++) {
      const o = i * 4, dx = cx - p[o], dz = cz - p[o + 2];
      if (dx * dx + dz * dz >= r2) { whole[i] = 0; continue; }
      if (!whole[i]) { whole[i] = 1; const az = Math.atan2(dx, dz); yaw[i] = az - Math.floor((az - p[o + 3]) / SECTOR + 0.5) * SECTOR; }
      const h = f[i * 3 + 1];
      ball.center.set(p[o], p[o + 1] + h * 0.5, p[o + 2]); ball.radius = h * 0.56;
      if (frustum.intersectsSphere(ball)) this.give(near[f[i * 3 + 2]], i);
    }
    for (const c of near) c.end();
    this.cards.near = range;
  }

  /** Choisit les arbres dont l'ombre tombe dans une cascade. @param half demi-côté de la cascade, en mètres */
  cast(level: number, sun: OrthographicCamera, at: Vector3, half: number) {
    const crowds = this.casts[level], { spot: p, form: f, l } = this, reach = half * 1.3 + 50;
    for (const c of crowds) c.begin();
    // une foule partagée n'est vidée qu'une fois : `begin` ne fait que revenir au début
    for (let i = this.first(-at.z - reach), end = this.first(-at.z + reach); i < end; i++) {
      if (this.park && this.deep[i] > EDGE) continue;
      const o = i * 4, h = f[i * 3 + 1];
      l.set(p[o], p[o + 1] + h * 0.5, p[o + 2]).applyMatrix4(sun.matrixWorldInverse);
      if (Math.abs(l.x) < half + h * 0.56 && Math.abs(l.y) < half + h * 0.56) this.give(crowds[f[i * 3 + 2]], i);
    }
    for (const c of crowds) c.end();
  }
}

/** Sapins de Big Air : neige lourde sur aiguilles sombres. */
function firMaterial() {
  return weathered(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), {
    shade: 0.3, taps: 2,
    // translucidité : à contre-jour, le soleil traverse les aiguilles (vert doré) et un peu la neige des branches (rose)
    fragPars: 'uniform vec3 uLight, uLightCol;',
    after: FIR_GLOW('vColor'),
  });
}
