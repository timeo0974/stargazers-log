import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, type Mesh, MeshStandardMaterial, Quaternion, type Texture, Vector3 } from 'three';
import type { Course } from '../course/course.ts';
import { noise2, rng } from '../course/maths.ts';
import { weathered } from './atmosphere.ts';
import { CAST_LAYER, castsNear } from './cascades.ts';
import { MIRROR_LAYER, reflects } from './mirror.ts';
import { frostedKinds } from './frost.ts';
import { LIFT } from './park.ts';
import { castsShade, SHADE_LAYER } from './shade.ts';

const NEEDLE = new Color(0.035, 0.075, 0.095), NEEDLE_TIP = new Color(0.08, 0.14, 0.16), SNOW = new Color(0.84, 0.88, 0.96), BARK = new Color(0.1, 0.065, 0.055);

/**
 * Sapin de hauteur 1 : étages de branches tombantes, neige dessus, aiguilles sombres dessous.
 * Les pointes alternent long/court pour casser la silhouette de cône.
 */
function fir(tiers: number, sides: number, seed: number) {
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
  for (let i = 0; i < 5; i++) {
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
      if (tiers > 4) tri(hub, A, B, NEEDLE, NEEDLE, NEEDLE, o.clone().setY(-0.5));
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  return g;
}

/** @property deep distance au bord de la piste, en mètres */
export interface TreeSpot { x: number; y: number; z: number; h: number; w: number; a: number; kind: number; deep: number }

/** Forêt déterministe : dense en haut, plus ouverte autour des kickers, jamais dans les filets. */
export function plantForest(course: Course, count: number): TreeSpot[] {
  const { centerX, height, netOffset } = course, park = course.id === 'snowpark';
  const r = rng(2920), spots: TreeSpot[] = [], cell = 3.4, taken = new Set<string>();
  for (let tries = 0; spots.length < count && tries < count * 14; tries++) {
    const s = -64 + r() * (course.sMax + 50), left = r() < (park ? 0.4 : 0.56);
    const gap = park ? 3.4 + 2 * r() : 3.2 + 3 * r();
    const o = gap + Math.pow(r(), park ? 2.1 : 1.75) * (left ? 175 : 130);
    const u = (left ? -1 : 1) * (netOffset(s) + o);
    // clairières
    const density = park
      ? 0.36 + 1.15 * noise2(u * 0.03 + 40, s * 0.026) + (o > 45 ? 0.2 : 0)
      : 0.62 + 0.75 * noise2(u * 0.021 + 40, s * 0.02) + (s < 300 ? 0.32 : -0.05) + (o > 45 ? 0.12 : 0);
    if (r() > density) continue;
    if (s < 16 && o < 9) continue;
    const x = centerX(s) + u, key = `${Math.round(x / cell)},${Math.round(s / cell)}`;
    // tranchée du télésiège
    if (park && Math.abs(x - LIFT.x) < 6.5) continue;
    if (taken.has(key)) continue;
    taken.add(key);
    const h = (7.5 + 10.5 * Math.pow(r(), 1.2)) * (o < 9 ? 0.82 : 1);
    const kind = Math.floor(r() * 2.999), w = h * (0.88 + 0.36 * r()), a = r() * 6.28;
    // un arbre nu sur neuf, plus petit
    const bare = park && r() < 0.11;
    spots.push({ x, y: height(x, -s) - 0.25, z: -s, h: bare ? h * 0.72 : h, w: bare ? h * 0.8 : park ? w * 1.12 : w, a, kind: bare ? 3 : kind, deep: o });
  }
  return spots;
}

interface Lot { z: number; near: Mesh[]; far: Mesh[]; cast: Mesh[]; back: Mesh[]; dim: Mesh[] }
const LOT = 64;
/** Snowpark : au-delà, l'ombre d'un sapin (deux fois sa hauteur) n'atteint plus la piste, et la lisière le cache à moitié. */
const EDGE = 36;
/** Snowpark : plus loin que ça, toute la forêt d'un morceau tient en une seule forme légère. */
const DIM = 100;

export class Forest {
  readonly group = new Group();
  private readonly lots: Lot[] = [];
  private readonly nearRange: number;
  private readonly map: Texture | null = null;

  constructor(course: Course, count: number, nearRange: number, aniso: number) {
    // un arbre givré de près coûte deux fois un sapin de Big Air : moins d'arbres, et le détail s'arrête plus tôt
    const park = course.id === 'snowpark', spots = plantForest(course, park ? Math.round(count * 0.47) : count);
    this.nearRange = park ? nearRange * 0.5 : nearRange;
    const frost = park ? frostedKinds(aniso) : null;
    if (frost) this.map = frost.map;
    const mat = frost?.mat ?? firMaterial();
    const near = frost?.near ?? [fir(9, 12, 11), fir(8, 12, 23), fir(10, 10, 37)], far = frost?.far ?? [fir(4, 6, 5)];
    const byLot = new Map<number, TreeSpot[]>();
    for (const t of spots) {
      const k = Math.floor(-t.z / LOT);
      let l = byLot.get(k);
      if (!l) byLot.set(k, (l = []));
      l.push(t);
    }
    const m = new Matrix4(), q = new Quaternion(), up = new Vector3(0, 1, 0), p = new Vector3(), sc = new Vector3();
    const fill = (mesh: InstancedMesh, list: TreeSpot[]) => {
      list.forEach((t, i) => mesh.setMatrixAt(i, m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.a), sc.set(t.w, t.h, t.w))));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      return mesh;
    };
    /** la même forme, vue seulement par le soleil : son ombre suit la découpe des rameaux */
    const cutout = (g: BufferGeometry, l: TreeSpot[], edge: boolean) => {
      const o = fill(new InstancedMesh(g, frost!.shade, l.length), l);
      o.layers.set(SHADE_LAYER); if (edge) o.layers.enable(CAST_LAYER);
      return o;
    };
    for (const [k, all] of byLot) {
      const lot: Lot = { z: -(k + 0.5) * LOT, near: [], far: [], cast: [], back: [], dim: [] }, list = frost ? all.filter((t) => t.deep < EDGE) : all;
      if (frost) {
        // l'arrière-plan : une seule forme simple, ni détail, ni reflet, ni ombre mobile
        const deep = all.filter((t) => t.deep >= EDGE);
        if (deep.length) { lot.back.push(fill(new InstancedMesh(far[0], mat, deep.length), deep)); lot.cast.push(cutout(frost.cast[0], deep, false)); }
        const firs = all.filter((t) => t.kind < 3);
        if (firs.length) lot.dim.push(fill(new InstancedMesh(frost.dim, mat, firs.length), firs));
        for (const [g, l] of [[frost.cast[0], list.filter((t) => t.kind < 3)], [frost.cast[1], list.filter((t) => t.kind === 3)]] as const) if (l.length) lot.cast.push(cutout(g, l, true));
      }
      near.forEach((g, kind) => {
        const l = list.filter((t) => t.kind === kind);
        if (!l.length) return;
        const o = fill(new InstancedMesh(g, mat, l.length), l);
        lot.near.push(frost ? o : castsNear(o));
      });
      far.forEach((g, kind) => {
        const l = far.length > 1 ? list.filter((t) => t.kind === kind) : list;
        if (!l.length) return;
        const o = reflects(fill(new InstancedMesh(g, mat, l.length), l));
        o.userData.bare = kind === 3;
        // l'ombre d'un arbre givré vient toujours de sa forme simple : à cette finesse, la différence ne se voit pas
        lot.far.push(frost ? o : castsNear(castsShade(o)));
      });
      this.lots.push(lot);
    }
  }

  dispose() { this.map?.dispose(); }

  /** Pendant le calcul des ombres fixes, tous les arbres simplifiés doivent être là. */
  showAllFar() {
    for (const l of this.lots) { for (const f of [...l.far, ...l.back, ...l.cast]) f.visible = true; for (const n of [...l.near, ...l.dim]) n.visible = false; }
  }

  /** @param close part de la distance de détail à garder : 0 = tous les arbres en forme simple */
  update(camZ: number, close = 1) {
    for (const l of this.lots) {
      const d = Math.abs(l.z - camZ) - LOT / 2, near = close > 0 && d < this.nearRange * close, behind = l.z - camZ > LOT, dim = l.dim.length > 0 && d > DIM;
      for (const f of l.far) {
        f.visible = !behind && (!dim || f.userData.bare);
        // de près, l'arbre simplifié ne sert plus que dans les reflets
        for (const k of l.cast.length ? [0] : [0, CAST_LAYER]) if (near) f.layers.disable(k); else f.layers.enable(k);
      }
      for (const n of l.near) n.visible = near && !behind;
      for (const c of l.cast) c.visible = !behind && d < 160;
      for (const b of l.back) b.visible = !behind && !dim;
      for (const b of l.dim) b.visible = !behind && dim;
      // dans un reflet grand comme une main, la forêt lointaine ne se voit pas
      if (l.cast.length) for (const f of l.far) if (d < 45) reflects(f); else f.layers.disable(MIRROR_LAYER);
    }
  }
}

/** Sapins de Big Air : neige lourde sur aiguilles sombres. */
function firMaterial() {
  return weathered(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), {
    shade: 0.3, taps: 2,
    // translucidité : à contre-jour, le soleil traverse les aiguilles (vert doré) et un peu la neige des branches (rose)
    fragPars: 'uniform vec3 uLight, uLightCol;',
    after: /* glsl */ `
      {
        vec3 l = normalize((viewMatrix * vec4(uLight, 0.)).xyz);
        float through = pow(clamp(dot(geometryViewDir, -normalize(l + normal * .45)), 0., 1.), 3.);
        float snowy = smoothstep(.16, .6, vColor.g), wood = step(vColor.b, vColor.r);
        // l'autre face de la branche est éclairée même quand celle-ci est à l'ombre de sa propre épaisseur
        float reach = mix(.35, 1., sunLit) * (1. - wood);
        outgoingLight += uLightCol * through * reach * mix(vec3(.026, .052, .014), vec3(.034, .018, .015), snowy);
      }`,
  });
}
