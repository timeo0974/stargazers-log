import {
  BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import { clamp, damp, lerp, rad, sat, smooth, wrapAngle } from '../course/maths.ts';
import { skiOnRail, type Rail } from '../course/rail.ts';
import type { Snapshot } from '../physics/view.ts';
import { weathered } from './atmosphere.ts';
import { castsNear } from './cascades.ts';
import { flakePaint, visor } from './paint.ts';

const SHIN = 0.43, THIGH = 0.45, UPPER = 0.3, FORE = 0.29;
const ANKLE = 0.13;

export interface Outfit { name: string; hoodie: number; trim: number; pants: number; helmet: number; lens: number; ski: number; tip: number; glove: number;
  /** doudoune matelassée ; motif noir et blanc sur les skis */
  puffy?: boolean }
export const OUTFITS: readonly Outfit[] = [
  { name: 'Safran', hoodie: 0xe79a17, trim: 0xb86f0c, pants: 0x23262f, helmet: 0xe9e4da, lens: 0xff7a3c, ski: 0x15a3a0, tip: 0xf3ead8, glove: 0x1b1d24 },
  { name: 'Givre', hoodie: 0xdde3ee, trim: 0x8e99ad, pants: 0xc6cedd, helmet: 0xf1f4f9, lens: 0xffa24a, ski: 0x101217, tip: 0xf4f5f8, glove: 0x1c1f28, puffy: true },
];

const V = () => new Vector3();
const UP = new Vector3(0, 1, 0);

/** Articulation à deux segments : renvoie le genou ou le coude, plié du côté de `pole`. */
function bend(a: Vector3, b: Vector3, l1: number, l2: number, pole: Vector3, out: Vector3) {
  const d = V().subVectors(b, a), len = clamp(d.length(), 0.05, (l1 + l2) * 0.999);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
  return out.copy(a).addScaledVector(d, x).addScaledVector(side, h);
}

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
 * Skieur simple (le modèle complet viendra en phase 3), mais déjà articulé (hanches, genoux, coudes) et posée par cinématique inverse.
 * Repère local : pieds à l'origine, avant = -z, haut = normale de la neige.
 */
export class SkierModel {
  readonly root = new Group();
  private readonly parts: Record<string, Mesh> = {};
  private readonly skis: Group[] = [];
  private air = 0;
  private lag = 0;
  private breathe = 0;
  // poses de saut, toutes lissées : vrille engagée (signée), bascule, détente du pop, chute, regard en switch
  private wind = 0;
  private flip = 0;
  private tip = 0;
  private fling = 0;
  private charged = 0;
  private limp = 0;
  /** Snowpark : genoux plus souples, mains plus près du corps. 0 … 1 */
  flex = 0;
  /** glissade sur un rail, puis bras ouverts avant et après */
  private slide = 0;
  private spread = 0;
  private over = 0;
  private overSide = 1;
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
      const boot = new Mesh(new CapsuleGeometry(0.062, 0.17, 5, 12).rotateX(Math.PI / 2).scale(0.92, 1.05, 1).translate(0, 0.085, -0.02), m.boot);
      const cuff = new Mesh(new CylinderGeometry(0.06, 0.07, 0.15, 12).rotateX(-0.2).translate(0, 0.175, 0.03), m.boot);
      const plate = new Mesh(new BoxGeometry(0.07, 0.022, 0.4).translate(0, 0.028, 0), m.boot);
      ski.add(mesh, boot, cuff, plate);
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

  private span(name: string, a: Vector3, b: Vector3) {
    const m = this.parts[name], d = V().subVectors(b, a), l = d.length();
    m.position.copy(a);
    m.scale.set(1, l, 1);
    m.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / l));
  }

  update(v: Snapshot, dt: number, steer: number) {
    // en switch, le corps tourne le dos à la marche : sa gauche est la droite de la piste
    const m = v.back && v.air === 0 ? -1 : 1, lean = v.lean * m;
    steer *= m;
    this.air = damp(this.air, v.air > 0.08 ? 1 : 0, v.air > 0 ? 0.16 : 0.07, dt);
    this.lag = damp(this.lag, lean, 0.09, dt);
    this.breathe += dt;
    const ride = this.slide, { root } = this, a = this.air * (1 - ride), tuck = v.tuck * (1 - a);
    // --- intentions de saut
    const spin = clamp(v.psiRate / rad(260), -1, 1);
    this.wind = damp(this.wind, v.spin ? v.spin * Math.max(Math.abs(spin), 0.75) : spin * 0.7, 0.09, dt);
    this.flip = damp(this.flip, v.flip ? 1 : 0, 0.12, dt);
    this.tip = damp(this.tip, clamp(v.tip / rad(200), -1, 1), 0.1, dt);
    if (v.charge === 0 && this.charged > 0.15) this.fling = this.charged;
    this.charged = v.charge;
    this.fling = damp(this.fling, 0, 0.3, dt);
    // --- rail : les skis se calent sur le tube juste avant le contact
    const arriving = v.aim && v.air > 0 ? smooth(0.16, 0.03, v.ttl) : 0;
    this.slide = damp(this.slide, Math.max(v.rail, arriving), v.rail || arriving ? 0.022 : 0.1, dt);
    this.spread = damp(this.spread, Math.max(v.rail, v.ready * 0.85, v.aim ? 1 : 0), 0.09, dt);
    this.limp = damp(this.limp, v.fall >= 0 && v.fall < 1.15 ? 1 : 0, 0.1, dt);
    if (Math.abs(this.over) < 0.05) this.overSide = lean > 0 ? -1 : 1;
    this.over = damp(this.over, v.back && v.air === 0 && v.fall < 0 ? 1 : 0, 0.14, dt);
    const g = v.group * a, open = a * (1 - v.group) * smooth(0.9, 0.35, v.ttl), press = smooth(0, 0.8, v.charge) * (1 - a), { wind, fling, limp } = this;

    // --- repère du corps : l'orientation complète vient de la physique
    root.position.copy(v.pos).add(v.offset);
    root.quaternion.copy(v.q);

    // --- skis : côte à côte, sur la carre en virage, l'intérieur un peu avancé ; en bascule, ils se croisent un peu
    const l = Math.sin(lean), cross = this.flip * a * (0.55 + 0.45 * g);
    const stance = lerp(lerp(0.17, 0.2, a), 0.125, cross) + 0.04 * Math.abs(l) - 0.02 * tuck;
    const feet: Vector3[] = [];
    this.skis.forEach((ski, i) => {
      const side = i === 0 ? -1 : 1, inner = Math.max(0, side * l);
      const edge = clamp(lean * 0.95, -0.95, 0.95) + v.skid * 0.42 * -Math.sign(v.slip || 1) * m;
      ski.position.set(side * stance, 0.004 + 0.045 * Math.abs(Math.sin(edge)) + cross * (i === 0 ? 0.075 : 0), -0.16 * inner + 0.05 * Math.max(0, -side * l) + side * 0.05 * a - side * 0.05 * cross);
      if (ride > 0.001) {
        // posé sur la surface réelle du rail : la même fonction que le test des 3 cm
        const on = skiOnRail({ kind: v.flat ? 'box' : 'tube', radius: v.tube, half: v.flat }, v.turn, side);
        ski.position.lerp(V().set(side * on.stance, on.height + 0.002, 0), ride);
        ski.userData.roll = -on.roll * Math.cos(v.turn) * ride;
      } else ski.userData.roll = 0;
      ski.rotation.set(a * (0.05 + side * 0.035) + 0.1 * g, a * side * lerp(-0.06, 0.2, cross) + limp * side * -0.22, -edge * (1 - ride) + cross * side * 0.1 + ski.userData.roll);
      feet.push(V().set(0, ANKLE, 0.03).applyEuler(ski.rotation).add(ski.position));
    });

    // --- bassin : il tombe vers l'intérieur du virage, les jambes suivent
    const bump = Math.sin(this.breathe * 23) * 0.004 * sat(v.vel.length() / 30) * (1 - a);
    const sit = clamp(Math.max(v.crouch, 0.2 * this.flex * (1 - a)) + 0.3 * v.ready * (1 - a) * (1 - ride), 0, 1);
    const H = lerp(0.95, 0.5, sit) + bump, roll = lean * 0.92;
    const back = lerp(0.03, 0.27, sit) - 0.05 * a - 0.06 * g + 0.04 * press;
    const twist = clamp(-v.slip * 0.62 * v.skid, -0.9, 0.9) - steer * 0.12 * (1 - a)
      // les épaules partent avant les skis ; en switch elles s'ouvrent vers l'aval
      - wind * a * 0.62 + this.over * this.overSide * 0.5;
    const hip = V().set(Math.sin(roll) * H, Math.cos(roll) * H, back);
    // sur le rail, tout le corps balance de part et d'autre du tube, dans le repère des skis
    const tc = Math.cos(v.turn), ts = Math.sin(v.turn), sway = v.sway * ride, w = wrapAngle(v.turn), aw = Math.abs(w), sw = Math.sign(w) || 1;
    if (ride > 0.001) {
      hip.x += tc * Math.sin(sway) * H; hip.z -= ts * Math.sin(sway) * H; hip.y *= Math.cos(sway);
      // un peu en arrière sur la jambe amont, comme quand on se retient de basculer vers le bas
      hip.addScaledVector(V().set(-ts, 0, -tc), -0.05 * ride);
    }
    // le buste regarde le bas de la piste, quel que soit l'angle des skis
    const face = sw * (aw < 1.75 ? aw * 0.78 : lerp(1.36, 0.6, (aw - 1.75) / 1.4)) * ride, gaze = sw * Math.min(aw * 0.94, 1.42) * ride;
    const pitch = lerp(lerp(0.3, 0.85, sit), 1.2, tuck) + 0.16 * a + 0.2 * press - 0.34 * fling - 0.2 * open - 0.3 * this.tip * a - 0.2 * this.over;
    const tilt = this.lag * 0.62 + wind * a * 0.16;
    this.torso.position.copy(hip).add(V().set(Math.sin(tilt) * 0.07, Math.cos(tilt) * 0.09, 0));
    const lurch = new Quaternion().setFromAxisAngle(V().set(-ts, 0, -tc), sway * 0.55);
    const q = new Quaternion().setFromAxisAngle(V().set(0, 0, 1), -tilt)
      .premultiply(lurch)
      .multiply(new Quaternion().setFromAxisAngle(UP, twist + face))
      .multiply(new Quaternion().setFromAxisAngle(V().set(1, 0, 0), -pitch));
    this.torso.quaternion.copy(q);
    const at = (x: number, y: number, z: number) => V().set(x, y, z).applyQuaternion(q).add(this.torso.position);
    this.parts.bassin.position.copy(hip);
    this.parts.bassin.quaternion.copy(q).slerp(new Quaternion(), 0.5);

    // --- tête : au sol le regard reste sur la piste ; en l'air il précède la rotation, puis cherche la réception
    const neck = at(0, 0.6, -0.02);
    const look = new Quaternion().setFromAxisAngle(V().set(0, 0, 1), -this.lag * 0.32 - wind * a * 0.12)
      .multiply(new Quaternion().setFromAxisAngle(UP, twist * 0.9 + gaze - steer * 0.2 * (1 - a) - wind * a * 0.62 + this.over * this.overSide * 1.05))
      .multiply(new Quaternion().setFromAxisAngle(V().set(1, 0, 0), -lerp(0.12, 0.3, tuck) + 0.62 * this.tip * a - 0.28 * open - 0.15 * g * (1 - this.flip) + 0.12 * press));
    this.helmet.quaternion.copy(look);
    this.helmet.position.copy(neck).add(V().set(0, 0.125, -0.035 - 0.05 * tuck).applyQuaternion(look));

    // --- jambes et bras
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1, k = i === 0 ? 'g' : 'd';
      const hj = V().set(side * 0.105, -0.03, 0).applyQuaternion(this.parts.bassin.quaternion).add(hip);
      const foot = feet[i];
      const knee = bend(hj, foot, THIGH, SHIN, V().set(side * (0.2 + 0.12 * g) + l * 0.55, 0.12, -1), V());
      this.span('cuisse' + k, hj, knee);
      this.span('tibia' + k, knee, foot);
      this.parts['genou' + k].position.copy(knee);

      const sh = at(side * 0.215, 0.42, 0.0);
      const carry = V().set(side * (0.4 - 0.1 * this.flex + 0.05 * Math.abs(l)), 0.17 + side * l * -0.16, -0.33 - 0.05 * this.flex);
      const fold = V().set(side * 0.085, 0.36, -0.44);
      const wide = V().set(side * 0.6, 0.3 + side * 0.03, -0.2);
      const h = carry.lerp(fold, smooth(0.15, 0.9, tuck)).lerp(wide, a);
      // compression : les bras partent en arrière ; détente : ils montent
      h.lerp(V().set(side * 0.4, -0.06, 0.24), press * 0.85);
      h.lerp(V().set(side * 0.46, 0.66, -0.3), sat(fling * 1.15) * 0.8);
      // groupé : mains près des genoux
      h.lerp(V().set(side * 0.27, 0.03, -0.36), g * 0.8);
      // vrille : un bras barre le torse, l'autre ouvre la rotation derrière la hanche
      const lead = side * wind > 0 ? 1 : 0, w = Math.abs(wind) * a * (1 - 0.8 * open);
      h.lerp(lead ? V().set(side * 0.36, 0.1, 0.2) : V().set(side * -0.06, 0.24, -0.32), w * 0.9);
      h.lerp(V().set(side * 0.62, 0.36, -0.14), open * 0.75);
      h.lerp(V().set(side * 0.5, 0.62 - 0.2 * i, 0.05), limp * 0.8);
      // rail : bras écartés et asymétriques. L'un monte à hauteur d'épaule, l'autre reste bas ; le balancement les fait battre
      const arms = this.spread * (1 - limp);
      if (arms > 0.01) {
        const front = ride > 0.3 ? (side * -sw > 0 ? 1 : 0) : i, flat = 1 - smooth(0.5, 1.2, aw) * ride;
        const wideOpen = front ? V().set(side * lerp(0.8, 0.66, flat), lerp(0.56, 0.34, flat), lerp(-0.14, -0.22, flat)) : V().set(side * lerp(0.76, 0.66, flat), lerp(0.24, 0.26, flat), lerp(-0.02, -0.1, flat));
        wideOpen.y += side * clamp(-sway * tc * 1.1, -0.3, 0.3) + 0.035 * Math.sin(this.breathe * 9 + i * 2);
        h.lerp(wideOpen, arms * (1 - 0.6 * press));
      }
      h.y -= 0.12 * sat(v.load - 1.4) * (1 - tuck) * (1 - press);
      // les mains suivent le buste, mais moins penchées que lui
      const hq = q.clone().slerp(new Quaternion().setFromAxisAngle(UP, twist + face), 0.55 * (1 - 0.7 * Math.max(g, w)));
      const hand = h.applyQuaternion(hq).add(this.torso.position);
      const reach = V().subVectors(hand, sh);
      if (reach.length() > (UPPER + FORE) * 0.97) hand.copy(sh).addScaledVector(reach.normalize(), (UPPER + FORE) * 0.97);
      const elbow = bend(sh, hand, UPPER, FORE, V().set(side * 1, -0.6, 0.55), V());
      this.span('bras' + k, sh, elbow);
      this.span('avant' + k, elbow, hand);
      this.parts['coude' + k].position.copy(elbow);
      this.parts['main' + k].position.copy(hand);
      const pole = this.parts['baton' + k];
      pole.position.copy(hand);
      const dir = V().set(side * lerp(0.2, 0.06, tuck), lerp(-0.72, -0.16, tuck), lerp(0.72, 1, tuck)).lerp(V().set(side * 0.35, -0.45, 0.85), a).lerp(V().set(side * 0.55, 0.1, 0.8), Math.max(g, press) * 0.7).normalize();
      pole.quaternion.setFromUnitVectors(V().set(0, -1, 0), dir);
    }
  }
}
