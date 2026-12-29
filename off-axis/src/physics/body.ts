import { Quaternion, Vector3 } from 'three';

/** Longueurs du squelette, en mètres. */
export const SHIN = 0.43, THIGH = 0.45, UPPER = 0.3, FORE = 0.29, ANKLE = 0.13;
/** Demi-longueur d'un ski, et décalage de la cheville vers l'arrière. */
export const SKI = 0.91, HEEL = 0.03;

/** Articulations. Paires gauche, droite. */
export const HIP = 0, KNEE = 2, FOOT = 4, SHOULDER = 6, ELBOW = 8, HAND = 10;
export const JOINTS = 12;
/** Pièces rigides : une position et une orientation. */
export const TORSO = 0, HEAD = 1, PELVIS = 2, SKIS = 3, POLES = 5;
export const PARTS = 7;

/**
 * Le corps entier à un instant : articulations et pièces rigides, dans le monde.
 * La physique la calcule, la chute la reprend telle quelle, le dessin ne fait que l'afficher.
 */
export class Body {
  readonly j = new Float64Array(JOINTS * 3);
  readonly p = new Float64Array(PARTS * 3);
  readonly q = new Float64Array(PARTS * 4);
  constructor() { for (let i = 0; i < PARTS; i++) this.q[i * 4 + 3] = 1; }

  joint(i: number, out: Vector3) { return out.fromArray(this.j, i * 3); }
  setJoint(i: number, v: Vector3) { v.toArray(this.j, i * 3); }
  part(i: number, pos: Vector3, q: Quaternion) { pos.fromArray(this.p, i * 3); q.fromArray(this.q, i * 4); }
  setPart(i: number, pos: Vector3, q: Quaternion) { pos.toArray(this.p, i * 3); q.toArray(this.q, i * 4); }

  copy(o: Body) { this.j.set(o.j); this.p.set(o.p); this.q.set(o.q); return this; }
  /** Interpolation : droite pour les positions, sphérique au premier ordre pour les orientations. */
  mix(a: Body, b: Body, t: number) {
    const u = 1 - t;
    for (let i = 0; i < this.j.length; i++) this.j[i] = a.j[i] * u + b.j[i] * t;
    for (let i = 0; i < this.p.length; i++) this.p[i] = a.p[i] * u + b.p[i] * t;
    for (let i = 0; i < PARTS; i++) {
      const o = i * 4;
      const dot = a.q[o] * b.q[o] + a.q[o + 1] * b.q[o + 1] + a.q[o + 2] * b.q[o + 2] + a.q[o + 3] * b.q[o + 3], s = dot < 0 ? -t : t;
      let l = 0;
      for (let k = 0; k < 4; k++) { const v = a.q[o + k] * u + b.q[o + k] * s; this.q[o + k] = v; l += v * v; }
      l = 1 / Math.sqrt(l || 1);
      for (let k = 0; k < 4; k++) this.q[o + k] *= l;
    }
    return this;
  }
  /** Déplace tout le corps. */
  shift(x: number, y: number, z: number) {
    for (const a of [this.j, this.p]) for (let i = 0; i < a.length; i += 3) { a[i] += x; a[i + 1] += y; a[i + 2] += z; }
    return this;
  }
}

/** Articulation à deux segments : écrit dans `out` le genou ou le coude, plié du côté de `pole`. */
const _d = new Vector3(), _s = new Vector3();
export function bend(a: Vector3, b: Vector3, l1: number, l2: number, pole: Vector3, out: Vector3) {
  const d = _d.subVectors(b, a), len = Math.min(Math.max(d.length(), 0.05), (l1 + l2) * 0.999);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const side = _s.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  return out.copy(a).addScaledVector(d, x).addScaledVector(side, h);
}
