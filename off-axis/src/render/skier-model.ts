import {
  BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { lerp, sat, smooth } from '../course/maths.ts';
import type { Rail } from '../course/rail.ts';
import { ANKLE, ELBOW, FOOT, HAND, HEAD, HEEL, HIP, KNEE, PELVIS, POLES, SHOULDER, SKIS, TORSO } from '../physics/body.ts';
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

/**
 * Skieur simple (le modèle complet viendra en phase 3), mais articulé : hanches, genoux, épaules, coudes.
 * Il ne décide de rien : chaque pièce est placée dans le monde là où la physique dit qu'elle est.
 */
export class SkierModel {
  readonly root = new Group();
  private readonly parts: Record<string, Mesh> = {};
  private readonly skis: Group[] = [];
  private readonly boots: Group[] = [];
  private readonly helmet = new Group();
  private readonly torso = new Group();
  private readonly mats: Record<keyof Omit<Outfit, 'name' | 'puffy'> | 'skin' | 'boot' | 'pole', MeshStandardMaterial>;

  constructor(outfit: Outfit) {
    const mat = (color: number, roughness = 0.88) => weathered(new MeshStandardMaterial({ color, roughness }), { shade: 0.35, taps: 5 });
    // tissu matelassé : piqûres en losanges, posées sur l'arrondi du corps
    const quilt = (color: number, across: number, along: number) => weathered(new MeshStandardMaterial({ color, roughness: 0.72 }), {
      shade: 0.35, taps: 5, vertPars: 'varying vec3 vObj;', vertMain: 'vObj = position;', fragPars: 'varying vec3 vObj; float seam = 0.;',
      color: `
        {
          float t = atan(vObj.x, vObj.z) / 6.2832 * ${across.toFixed(1)}, h = vObj.y * ${along.toFixed(2)};
          vec2 g = abs(fract(vec2(t + h, t - h)) - .5) * 2.;
          seam = smoothstep(.72, 1., max(g.x, g.y));
          diffuseColor.rgb *= 1. - .3 * seam * seam;
        }`,
    });
    this.mats = {
      hoodie: outfit.puffy ? quilt(outfit.hoodie, 7, 4.6) : mat(outfit.hoodie), trim: mat(outfit.trim), pants: mat(outfit.pants, 0.8), helmet: flakePaint({ color: outfit.helmet }, {}, 0.26), lens: visor(outfit.lens),
      ski: mat(outfit.ski, 0.35), tip: mat(outfit.tip, 0.4), glove: mat(outfit.glove), skin: mat(0xb9826a, 0.7), boot: mat(0x2b2f3a, 0.5), pole: mat(0xd8dbe2, 0.35),
    };
    const m = this.mats;
    const add = (name: string, g: BufferGeometry, k: MeshStandardMaterial, parent: Group = this.root) => {
      const mesh = new Mesh(g, k);
      parent.add(mesh);
      this.parts[name] = mesh;
      return mesh;
    };
    // pantalon très large, qui casse sur la chaussure
    const thigh = tube([[0.02, -0.06], [0.125, -0.02], [0.142, 0.25], [0.137, 0.7], [0.132, 1], [0.05, 1.1]]);
    const shin = tube([[0.05, -0.08], [0.128, 0], [0.132, 0.35], [0.146, 0.72], [0.162, 0.95], [0.156, 1.0], [0.1, 1.01]]);
    const puff = (pts: Array<[number, number]>, ribs: number, by: number) => (outfit.puffy ? quilted(pts, ribs, by) : pts);
    const upper = tube(puff([[0.03, -0.12], [0.092, -0.02], [0.098, 0.35], [0.088, 1], [0.04, 1.1]], 3, 0.009), 12);
    const fore = tube(puff([[0.04, -0.12], [0.09, 0], [0.09, 0.4], [0.078, 0.8], [0.062, 0.92], [0.05, 0.94]], 3, 0.008), 12);
    const skiG = skiGeometry();
    const skiMat = flakePaint({ vertexColors: true, metalness: 0.6 }, {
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
    const sleeve = outfit.puffy ? quilt(outfit.hoodie, 3, 1.5) : m.hoodie;
    for (const s of ['g', 'd']) {
      add('cuisse' + s, thigh, m.pants); add('tibia' + s, shin, m.pants); add('genou' + s, new SphereGeometry(0.133, 14, 10), m.pants);
      add('bras' + s, upper, sleeve); add('avant' + s, fore, sleeve); add('coude' + s, new SphereGeometry(0.088, 12, 8), m.hoodie);
      add('main' + s, new SphereGeometry(0.062, 12, 10).scale(0.85, 1.15, 1.05), m.glove);
      add('baton' + s, new CylinderGeometry(0.008, 0.006, 1.12, 6).translate(0, -0.5, 0), m.pole);
      add('panier' + s, new TorusGeometry(0.04, 0.008, 5, 12).rotateX(Math.PI / 2).translate(0, -1.0, 0), m.boot, this.parts['baton' + s] as unknown as Group);
      const ski = new Group();
      const mesh = new Mesh(skiG, skiMat);
      const boot = new Mesh(new CapsuleGeometry(0.062, 0.17, 5, 12).rotateX(Math.PI / 2).scale(0.92, 1.05, 1).translate(0, 0.085 - ANKLE, -0.02 - HEEL), m.boot);
      const cuff = new Mesh(new CylinderGeometry(0.06, 0.07, 0.15, 12).rotateX(-0.2).translate(0, 0.175 - ANKLE, 0.03 - HEEL), m.boot);
      const shoe = new Group(); shoe.add(boot, cuff); this.root.add(shoe); this.boots.push(shoe);
      const plate = new Mesh(new BoxGeometry(0.07, 0.022, 0.4).translate(0, 0.028, 0), m.boot);
      ski.add(mesh, plate);
      this.root.add(ski);
      this.skis.push(ski);
    }
    // hoodie ample : ourlet qui retombe sur les hanches, épaules rondes, capuche dans le dos
    const body = tube(puff([[0.02, -0.13], [0.2, -0.125], [0.236, -0.1], [0.24, 0], [0.222, 0.14], [0.228, 0.28], [0.226, 0.4], [0.19, 0.49], [0.11, 0.545], [0.07, 0.57]], 5, 0.011), 20).scale(1, 1, 0.76);
    add('buste', body, m.hoodie, this.torso);
    add('ourlet', new TorusGeometry(0.225, 0.02, 8, 24).rotateX(Math.PI / 2).scale(1.02, 1, 0.78).translate(0, -0.105, 0), m.trim, this.torso);
    add('capuche', new SphereGeometry(0.135, 14, 10).scale(1.05, 0.62, 0.72).translate(0, 0.5, 0.115), m.trim, this.torso);
    add('poche', new CapsuleGeometry(0.07, 0.14, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.85, 0.32).translate(0, 0.05, -0.172), m.trim, this.torso);
    add('bassin', new SphereGeometry(0.185, 16, 12).scale(1.08, 0.86, 0.9), m.pants);
    this.root.add(this.torso, this.helmet);
    // tête : casque, masque large, cache-cou
    add('casque', new SphereGeometry(0.143, 20, 16).scale(0.96, 1.02, 1.12), m.helmet, this.helmet);
    add('visage', new SphereGeometry(0.1, 14, 12).scale(0.95, 1.1, 1).translate(0, -0.07, -0.035), m.skin, this.helmet);
    add('col', new CylinderGeometry(0.083, 0.11, 0.12, 14).translate(0, -0.165, 0.005), m.trim, this.helmet);
    add('masque', new SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 1.15, 0.85).scale(0.98, 0.98, 1.12).translate(0, 0.005, -0.028), m.lens, this.helmet);
    add('sangle', new TorusGeometry(0.139, 0.016, 6, 24).rotateX(Math.PI / 2 + 0.05).scale(0.98, 1, 1.13).translate(0, 0.005, 0), m.boot, this.helmet);
    castsNear(this.root);
  }

  dispose() {
    this.root.removeFromParent();
    this.root.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); (o.material as MeshStandardMaterial).dispose(); } });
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

  private span(name: string, a: Vector3, b: Vector3) {
    const m = this.parts[name], d = _d.subVectors(b, a), l = d.length() || 1e-6;
    m.position.copy(a);
    m.scale.set(1, l, 1);
    m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / l));
  }

  /** Affiche le corps tel que la physique l'a posé : debout, en l'air, sur un rail ou en pleine chute. */
  update(v: Snapshot) {
    const b = v.body, { parts } = this;
    b.part(TORSO, this.torso.position, this.torso.quaternion);
    b.part(HEAD, this.helmet.position, this.helmet.quaternion);
    b.part(PELVIS, parts.bassin.position, parts.bassin.quaternion);
    for (let i = 0; i < 2; i++) {
      const k = i === 0 ? 'g' : 'd';
      b.part(SKIS + i, this.skis[i].position, this.skis[i].quaternion);
      b.part(POLES + i, parts['baton' + k].position, parts['baton' + k].quaternion);
      b.joint(HIP + i, _a); b.joint(KNEE + i, _b); b.joint(FOOT + i, _c);
      this.span('cuisse' + k, _a, _b); this.span('tibia' + k, _b, _c); parts['genou' + k].position.copy(_b);
      // la chaussure reste au pied, même quand le ski est parti
      this.boots[i].position.copy(_c); this.boots[i].quaternion.copy(this.skis[i].position.distanceToSquared(_c) < 0.09 ? this.skis[i].quaternion : parts['tibia' + k].quaternion);
      b.joint(SHOULDER + i, _a); b.joint(ELBOW + i, _b); b.joint(HAND + i, _c);
      this.span('bras' + k, _a, _b); this.span('avant' + k, _b, _c); parts['coude' + k].position.copy(_b); parts['main' + k].position.copy(_c);
      parts['main' + k].quaternion.copy(parts['avant' + k].quaternion);
    }
  }
}
