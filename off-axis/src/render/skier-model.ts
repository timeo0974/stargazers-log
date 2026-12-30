import {
  Bone, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DataTexture, DoubleSide, FloatType, Group, LatheGeometry, Matrix4, MeshDepthMaterial, MeshStandardMaterial, RGBAFormat, Skeleton, SkinnedMesh, SphereGeometry, TorusGeometry, Vector2, Vector3, type Material,
} from 'three';
import { lerp, sat, smooth } from '../course/maths.ts';
import type { Rail } from '../course/rail.ts';
import { ANKLE, ELBOW, FOOT, FORE, HAND, HEAD, HEEL, HIP, KNEE, PELVIS, POLES, SHIN, SHOULDER, SKIS, THIGH, TORSO, UPPER } from '../physics/body.ts';
import { GRABS } from '../physics/grabs.ts';
import type { Snapshot } from '../physics/view.ts';
import { weathered } from './atmosphere.ts';
import { castsNear } from './cascades.ts';
import { flakePaint, visor } from './paint.ts';

export interface Outfit { name: string; hoodie: number; trim: number; pants: number; helmet: number; lens: number; ski: number; tip: number; glove: number;
  /** doudoune matelassée ; motif noir et blanc sur les skis */
  puffy?: boolean }
export const OUTFITS: readonly Outfit[] = [
  { name: 'Safran', hoodie: 0xe79a17, trim: 0xb86f0c, pants: 0x23262f, helmet: 0xe9e4da, lens: 0xff7a3c, ski: 0x15a3a0, tip: 0xf3ead8, glove: 0x1b1d24 },
  { name: 'Givre', hoodie: 0xdde3ee, trim: 0x8e99ad, pants: 0xc6cedd, helmet: 0xf1f4f9, lens: 0xffa24a, ski: 0x101217, tip: 0xf4f5f8, glove: 0x1c1f28, puffy: true },
];

const V = () => new Vector3();
const UP = new Vector3(0, 1, 0), _a = V(), _b = V(), _c = V(), _d = V();

/** Tube souple entre deux points : la géométrie va de y=0 à y=1, le rayon reste réel. */
const tube = (pts: Array<[number, number]>, seg = 14) => new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), seg);

/** Même profil, gonflé entre des coutures régulières : une doudoune matelassée. */
function quilted(pts: Array<[number, number]>, ribs: number, puff: number): Array<[number, number]> {
  const y0 = pts[0][1], y1 = pts.at(-1)![1], N = ribs * 7, out: Array<[number, number]> = [];
  for (let i = 0; i <= N; i++) {
    const y = y0 + ((y1 - y0) * i) / N, k = Math.min(pts.length - 2, Math.max(0, pts.findIndex((p) => p[1] >= y) - 1)), [ra, ya] = pts[k], [rb, yb] = pts[k + 1];
    const r = lerp(ra, rb, smooth(0, 1, (y - ya) / Math.max(1e-5, yb - ya))), seam = Math.pow(Math.abs(Math.sin((i / 7) * Math.PI)), 0.55);
    out.push([Math.max(0.004, r + (i === 0 || i === N ? 0 : puff * (seam - 0.35))), y]);
  }
  return out;
}

function skiGeometry() {
  const L = 1.82, N = 30, pos: number[] = [], idx: number[] = [], col: number[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = (t - 0.5) * L, e = Math.abs(t - 0.5) * 2;
    let w = lerp(0.044, 0.061, Math.pow(e, 1.6));
    if (e > 0.88) w *= Math.sqrt(Math.max(0, 1 - ((e - 0.88) / 0.12) ** 2)) * 0.98 + 0.02;
    const lift = 0.15 * Math.pow(sat((e - 0.74) / 0.26), 2.1), th = lerp(0.02, 0.008, e);
    pos.push(-w, lift, z, w, lift, z, -w, lift + th, z, w, lift + th, z);
    const c = e > 0.7 ? 1 : 0;
    for (let k = 0; k < 4; k++) col.push(c, k < 2 ? 1 : 0, 0);
    if (i < N) {
      const o = i * 4, n = o + 4;
      idx.push(o + 2, n + 2, o + 3, o + 3, n + 2, n + 3, o, o + 1, n, o + 1, n + 1, n, o, n, o + 2, o + 2, n, n + 2, o + 1, o + 3, n + 1, o + 3, n + 3, n + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

/** Pièces mobiles du corps. Chacune suit un os ; toutes les pièces d'une même matière ne font qu'un maillage. */
const LIMBS = ['cuisse', 'tibia', 'genou', 'bras', 'avant', 'coude', 'main', 'baton', 'ski', 'chaussure'] as const, CORE = ['buste', 'bassin', 'casque'] as const;
/** longueur réelle des segments : la forme est dessinée à cette taille, l'os ne l'étire presque pas */
const LONG: Record<string, number> = { cuisse: THIGH, tibia: SHIN, bras: UPPER, avant: FORE };
export const MOVER = 6;

/** Squelette calculé une fois par image, et pas une fois par passe. Garde la pose de l'image d'avant, pour le flou de mouvement. */
class Frame extends Skeleton {
  private readonly past: Float32Array;
  readonly before: DataTexture;
  constructor(bones: Bone[]) {
    super(bones, bones.map(() => new Matrix4()));
    this.computeBoneTexture();
    const now = this.boneTexture!.image, w = now.width as number;
    this.past = new Float32Array(w * w * 4);
    this.before = new DataTexture(this.past, w, w, RGBAFormat, FloatType);
  }
  override update() { /* le rendu l'appelle à chaque passe : voir `step` */ }
  /** @param move le temps avance : la pose actuelle devient celle d'avant. `cut` : le skieur vient d'être posé ailleurs, il n'a pas de passé */
  step(move: boolean, cut: boolean) {
    if (move) this.past.set(this.boneMatrices!);
    super.update();
    if (cut) this.past.set(this.boneMatrices!);
    this.before.needsUpdate = true;
  }
  override dispose() { super.dispose(); this.before.dispose(); }
}

interface Shape { geometry: BufferGeometry; bone: number; color: Color; rough: number; quilt: readonly [number, number] }

/**
 * Skieur simple (le modèle complet viendra plus tard), mais articulé : hanches, genoux, épaules, coudes.
 * Il ne décide de rien : chaque pièce est placée dans le monde là où la physique dit qu'elle est.
 */
export class SkierModel {
  readonly root = new Group();
  readonly frame: Frame;
  /** silhouette complète : ombres et flou de mouvement */
  readonly ghost: SkinnedMesh<BufferGeometry, Material>;
  private readonly parts: Record<string, Bone> = {};
  private readonly skis: Bone[]; private readonly boots: Bone[];

  constructor(outfit: Outfit) {
    const bones: Bone[] = [], bone = (name: string) => { const b = new Bone(); b.name = name; this.parts[name] = b; bones.push(b); this.root.add(b); };
    for (const s of ['g', 'd']) for (const l of LIMBS) bone(l + s);
    for (const c of CORE) bone(c);
    this.frame = new Frame(bones);
    this.skis = [this.parts.skig, this.parts.skid]; this.boots = [this.parts.chaussureg, this.parts.chaussured];
    const cloth: Shape[] = [], shell: Shape[] = [], glass: Shape[] = [], skis: Shape[] = [];
    const plain = { hoodie: 0.88, trim: 0.88, pants: 0.8, glove: 0.88, skin: 0.7, boot: 0.5, pole: 0.35 } as const, SKIN = { skin: 0xb9826a, boot: 0x2b2f3a, pole: 0xd8dbe2 };
    /** tissu, peau, chaussures : une couleur et une brillance par pièce. `quilt` : piqûres en losanges, autour et le long du corps */
    const add = (name: string, geometry: BufferGeometry, k: keyof typeof plain, quilt: readonly [number, number] = [0, 0], list = cloth) => {
      const l = LONG[name.slice(0, -1)];
      if (l) geometry.scale(1, l, 1);
      const puffy = !!outfit.puffy && quilt[0] > 0;
      list.push({ geometry, bone: bones.indexOf(this.parts[name]), color: new Color(k in SKIN ? SKIN[k as keyof typeof SKIN] : outfit[k as 'hoodie']), rough: puffy ? 0.72 : plain[k], quilt: puffy ? [quilt[0], quilt[1] / (l || 1)] : [0, 0] });
    };
    // pantalon très large, qui casse sur la chaussure
    const thigh = () => tube([[0.02, -0.06], [0.125, -0.02], [0.142, 0.25], [0.137, 0.7], [0.132, 1], [0.05, 1.1]]);
    const shin = () => tube([[0.05, -0.08], [0.128, 0], [0.132, 0.35], [0.146, 0.72], [0.162, 0.95], [0.156, 1.0], [0.1, 1.01]]);
    const puff = (pts: Array<[number, number]>, ribs: number, by: number) => (outfit.puffy ? quilted(pts, ribs, by) : pts);
    const upper = () => tube(puff([[0.03, -0.12], [0.092, -0.02], [0.098, 0.35], [0.088, 1], [0.04, 1.1]], 3, 0.009), 12);
    const fore = () => tube(puff([[0.04, -0.12], [0.09, 0], [0.09, 0.4], [0.078, 0.8], [0.062, 0.92], [0.05, 0.94]], 3, 0.008), 12);
    const SLEEVE = [3, 1.5] as const, BODY = [7, 4.6] as const;
    for (const s of ['g', 'd']) {
      add('cuisse' + s, thigh(), 'pants'); add('tibia' + s, shin(), 'pants'); add('genou' + s, new SphereGeometry(0.133, 14, 10), 'pants');
      add('bras' + s, upper(), 'hoodie', SLEEVE); add('avant' + s, fore(), 'hoodie', SLEEVE); add('coude' + s, new SphereGeometry(0.088, 12, 8), 'hoodie', BODY);
      add('main' + s, new SphereGeometry(0.062, 12, 10).scale(0.85, 1.15, 1.05), 'glove');
      add('baton' + s, new CylinderGeometry(0.008, 0.006, 1.12, 6).translate(0, -0.5, 0), 'pole');
      add('baton' + s, new TorusGeometry(0.04, 0.008, 5, 12).rotateX(Math.PI / 2).translate(0, -1.0, 0), 'boot');
      add('chaussure' + s, new CapsuleGeometry(0.062, 0.17, 5, 12).rotateX(Math.PI / 2).scale(0.92, 1.05, 1).translate(0, 0.085 - ANKLE, -0.02 - HEEL), 'boot');
      add('chaussure' + s, new CylinderGeometry(0.06, 0.07, 0.15, 12).rotateX(-0.2).translate(0, 0.175 - ANKLE, 0.03 - HEEL), 'boot');
      add('ski' + s, new BoxGeometry(0.07, 0.022, 0.4).translate(0, 0.028, 0), 'boot');
      add('ski' + s, skiGeometry(), 'boot', undefined, skis);
    }
    // hoodie ample : ourlet qui retombe sur les hanches, épaules rondes, capuche dans le dos
    add('buste', tube(puff([[0.02, -0.13], [0.2, -0.125], [0.236, -0.1], [0.24, 0], [0.222, 0.14], [0.228, 0.28], [0.226, 0.4], [0.19, 0.49], [0.11, 0.545], [0.07, 0.57]], 5, 0.011), 20).scale(1, 1, 0.76), 'hoodie', BODY);
    add('buste', new TorusGeometry(0.225, 0.02, 8, 24).rotateX(Math.PI / 2).scale(1.02, 1, 0.78).translate(0, -0.105, 0), 'trim');
    add('buste', new SphereGeometry(0.135, 14, 10).scale(1.05, 0.62, 0.72).translate(0, 0.5, 0.115), 'trim');
    add('buste', new CapsuleGeometry(0.07, 0.14, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.85, 0.32).translate(0, 0.05, -0.172), 'trim');
    add('bassin', new SphereGeometry(0.185, 16, 12).scale(1.08, 0.86, 0.9), 'pants');
    // tête : casque, masque large, cache-cou
    add('casque', new SphereGeometry(0.143, 20, 16).scale(0.96, 1.02, 1.12), 'boot', undefined, shell);
    add('casque', new SphereGeometry(0.1, 14, 12).scale(0.95, 1.1, 1).translate(0, -0.07, -0.035), 'skin');
    add('casque', new CylinderGeometry(0.083, 0.11, 0.12, 14).translate(0, -0.165, 0.005), 'trim');
    add('casque', new SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 1.15, 0.85).scale(0.98, 0.98, 1.12).translate(0, 0.005, -0.028), 'boot', undefined, glass);
    add('casque', new TorusGeometry(0.139, 0.016, 6, 24).rotateX(Math.PI / 2 + 0.05).scale(0.98, 1, 1.13).translate(0, 0.005, 0), 'boot');

    const fabric = weathered(new MeshStandardMaterial(), {
      shade: 0.35, taps: 5,
      vertPars: 'attribute vec4 aInk; attribute vec2 aQuilt; varying vec4 vInk; varying vec3 vObj; varying vec2 vQuilt;', vertMain: 'vInk = vec4(aInk.rgb * aInk.rgb, aInk.a); vObj = position; vQuilt = aQuilt;',
      fragPars: 'varying vec4 vInk; varying vec3 vObj; varying vec2 vQuilt; float seam = 0.;',
      // tissu matelassé : piqûres en losanges, posées sur l'arrondi du corps
      color: /* glsl */ `
        diffuseColor.rgb = vInk.rgb;
        if (vQuilt.x > .5) {
          float t = atan(vObj.x, vObj.z) / 6.2832 * vQuilt.x, h = vObj.y * vQuilt.y;
          vec2 g = abs(fract(vec2(t + h, t - h)) - .5) * 2.;
          seam = smoothstep(.72, 1., max(g.x, g.y));
          diffuseColor.rgb *= 1. - .3 * seam * seam;
        }`,
      normal: 'roughnessFactor = vInk.a;',
    });
    const board = flakePaint({ vertexColors: true, metalness: 0.6 }, {
      fragPars: 'uniform vec3 uBody, uTip;',
      color: outfit.puffy
        // éclats noirs et blancs, irréguliers, de la spatule au talon ; semelle noire
        ? /* glsl */ `
          {
            float a = vObj.z * 2.3 + vObj.x * 9., b = vObj.z * 5.1 - vObj.x * 14.;
            float shard = abs(fract(a + .37 * sin(floor(b) * 2.4)) - .5) * 2. + .28 * (abs(fract(b) - .5) * 2.) - .14;
            diffuseColor.rgb = mix(mix(uBody, uTip, smoothstep(.46, .5, shard)), vec3(.02), step(.5, vColor.g) * .92);
          }`
        : 'diffuseColor.rgb = mix(mix(uBody, uTip, step(.5, vColor.r)), vec3(.05), step(.5, vColor.g) * .8);',
      uniforms: { uBody: { value: new Color(outfit.ski) }, uTip: { value: new Color(outfit.tip) } },
    }, 0.34);
    const mesh = (list: Shape[], mat: Material) => {
      const m = new SkinnedMesh(joined(list), mat);
      m.bind(this.frame, new Matrix4()); m.frustumCulled = false; m.matrixAutoUpdate = false;
      this.root.add(m);
      return m;
    };
    // une seule silhouette, sans matière, pour les ombres et le flou de mouvement
    const dark = new MeshDepthMaterial({ side: DoubleSide });
    dark.allowOverride = false;
    this.ghost = mesh([...cloth, ...shell, ...glass, ...skis], dark);
    this.ghost.layers.set(MOVER);
    castsNear(this.ghost, 1);
    mesh(cloth, fabric); mesh(shell, flakePaint({ color: outfit.helmet }, {}, 0.26)); mesh(glass, visor(outfit.lens)); mesh(skis, board);
    for (const l of [cloth, shell, glass, skis]) for (const p of l) p.geometry.dispose();
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o instanceof SkinnedMesh) { o.geometry.dispose(); (o.material as Material).dispose(); } });
    this.frame.dispose();
  }

  /**
   * Écart réel, dans le monde, entre la semelle de chaque ski dessiné et la surface du rail : le plus petit le long du ski.
   * Négatif : le ski entre dans le tube. Mesuré sur le modèle affiché, pas sur la physique.
   */
  gaps(r: Rail) {
    this.root.updateMatrixWorld(true);
    return this.skis.map((ski) => {
      let least = 9;
      for (let i = -14; i <= 14; i++) for (const e of [-0.045, 0, 0.045]) {
        const p = V().set(e, 0, i * 0.05).applyMatrix4(ski.matrixWorld), t = r.along(-p.z);
        if (t < -0.02 || t > r.length + 0.02) continue;
        const o = V(), d = V();
        r.at(t, o, d);
        const right = V().set(-d.z, 0, d.x).normalize(), up = V().crossVectors(right, d), q = p.sub(o), x = q.dot(right), y = q.dot(up);
        least = Math.min(least, r.kind === 'box' ? (Math.abs(x) < r.half ? y : 9) : Math.hypot(x, y + r.radius) - r.radius);
      }
      return least;
    });
  }

  /** Distance entre la main affichée et le point du ski qu'elle attrape (m), ou null hors grab. */
  grabGap(v: Snapshot) {
    if (v.grab < 0.9 || v.grabKind < 0) return null;
    const g = GRABS[v.grabKind], i = v.grabHand * g.ski > 0 ? 1 : 0, ski = this.skis[i];
    return V().set((i ? 1 : -1) * g.at.x, g.at.y, g.at.z).applyQuaternion(ski.quaternion).add(ski.position).distanceTo(this.parts['main' + (v.grabHand > 0 ? 'd' : 'g')].position);
  }

  private span(name: string, a: Vector3, b: Vector3, long: number) {
    const m = this.parts[name], d = _d.subVectors(b, a), l = d.length() || 1e-6;
    m.position.copy(a);
    m.scale.set(1, l / long, 1);
    m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / l));
  }

  /** Affiche le corps tel que la physique l'a posé : debout, en l'air, sur un rail ou en pleine chute. */
  update(v: Snapshot) {
    const b = v.body, { parts } = this;
    b.part(TORSO, parts.buste.position, parts.buste.quaternion);
    b.part(HEAD, parts.casque.position, parts.casque.quaternion);
    b.part(PELVIS, parts.bassin.position, parts.bassin.quaternion);
    for (let i = 0; i < 2; i++) {
      const n = NAMES[i], ski = this.skis[i], boot = this.boots[i];
      b.part(SKIS + i, ski.position, ski.quaternion);
      b.part(POLES + i, parts[n.baton].position, parts[n.baton].quaternion);
      b.joint(HIP + i, _a); b.joint(KNEE + i, _b); b.joint(FOOT + i, _c);
      this.span(n.cuisse, _a, _b, THIGH); this.span(n.tibia, _b, _c, SHIN); parts[n.genou].position.copy(_b);
      // la chaussure reste au pied, même quand le ski est parti
      boot.position.copy(_c); boot.quaternion.copy(ski.position.distanceToSquared(_c) < 0.09 ? ski.quaternion : parts[n.tibia].quaternion);
      b.joint(SHOULDER + i, _a); b.joint(ELBOW + i, _b); b.joint(HAND + i, _c);
      this.span(n.bras, _a, _b, UPPER); this.span(n.avant, _b, _c, FORE); parts[n.coude].position.copy(_b); parts[n.main].position.copy(_c);
      parts[n.main].quaternion.copy(parts[n.avant].quaternion);
    }
  }
}
/** noms des pièces de chaque côté, écrits une fois : aucun texte n'est fabriqué pendant la course */
const NAMES = (['g', 'd'] as const).map((s) => Object.fromEntries(LIMBS.map((l) => [l, l + s])) as Record<(typeof LIMBS)[number], string>);

/** Réunit des pièces ; chaque sommet retient l'os qu'il suit. */
function joined(list: Shape[]) {
  const n = list.reduce((k, p) => k + p.geometry.getAttribute('position').count, 0), g = new BufferGeometry(), index: number[] = [];
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Uint8Array(n * 4), ink = new Uint8Array(n * 4), quilt = new Float32Array(n * 2), si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
  let v = 0;
  for (const p of list) {
    const P = p.geometry.getAttribute('position'), C = p.geometry.getAttribute('color'), idx = p.geometry.index, byte = (x: number) => Math.round(255 * Math.sqrt(x));
    pos.set(P.array as Float32Array, v * 3); nor.set(p.geometry.getAttribute('normal').array as Float32Array, v * 3);
    if (idx) for (let i = 0; i < idx.count; i++) index.push(v + idx.getX(i)); else for (let i = 0; i < P.count; i++) index.push(v + i);
    for (let i = 0; i < P.count; i++, v++) {
      if (C) col.set([C.getX(i) * 255, C.getY(i) * 255, 0, 255], v * 4);
      ink.set([byte(p.color.r), byte(p.color.g), byte(p.color.b), Math.round(p.rough * 255)], v * 4);
      quilt.set(p.quilt, v * 2); si[v * 4] = p.bone; sw[v * 4] = 255;
    }
  }
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('normal', new BufferAttribute(nor, 3)); g.setAttribute('color', new BufferAttribute(col, 4, true));
  g.setAttribute('aInk', new BufferAttribute(ink, 4, true)); g.setAttribute('aQuilt', new BufferAttribute(quilt, 2));
  g.setAttribute('skinIndex', new BufferAttribute(si, 4)); g.setAttribute('skinWeight', new BufferAttribute(sw, 4, true));
  g.setIndex(index);
  return g;
}
