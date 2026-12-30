import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Course } from '../course/course.ts';
import { clamp, damp, smooth } from '../course/maths.ts';
import { obstaclesOf, type Obstacle } from '../course/obstacles.ts';
import { GROOMED, type Snow } from '../course/surface.ts';
import { ANKLE, ELBOW, FOOT, FORE, HAND, HEAD as HEAD_PART, HEEL, HIP, KNEE, PELVIS, POLES, SHIN, SHOULDER, SKIS, THIGH, TORSO, UPPER, type Body } from './body.ts';
import { DT, G, NET } from './constants.ts';

// --- points : les douze articulations, la tête, puis trois points par ski et deux par bâton
const HEAD = 12, SKI = 13, POLE = 19, N = 23;
const TIP = 0, TAIL = 1, CAP = 2, GRIP = 0, END = 1;
const REACH = 0.86, SOLE = 0.02, POLE_LEN = 1.02;
/** masse de chaque point (kg), et rayon de contact (m) */
const MASS = [11, 11, 5.5, 5.5, 4, 4, 12, 12, 2.2, 2.2, 1.4, 1.4, 6, 0.9, 0.9, 1.4, 0.9, 0.9, 1.4, 0.2, 0.2, 0.2, 0.2];
const RADIUS = [0.15, 0.15, 0.1, 0.1, 0.07, 0.07, 0.13, 0.13, 0.07, 0.07, 0.055, 0.055, 0.15, 0.02, 0.02, 0.05, 0.02, 0.02, 0.05, 0.02, 0.02, 0.02, 0.02];
const W = MASS.map((m) => 1 / m);
const TOTAL = MASS.slice(0, HEAD + 1).reduce((a, b) => a + b, 0);

/** Contrainte de longueur : reste entre `min` et `max`. */
interface Link { a: number; b: number; min: number; max: number }
const link = (a: number, b: number, min: number, max = min): Link => ({ a, b, min, max });
const pair = (a: number, b: number, min: number, max = min) => [link(a, b, min, max), link(a + 1, b + 1, min, max)];
const cross = (a: number, b: number, min: number, max = min) => [link(a, b + 1, min, max), link(a + 1, b, min, max)];
const hyp = (a: number, b: number) => Math.hypot(a, b);

const LINKS: Link[] = [
  link(HIP, HIP + 1, 0.21), link(SHOULDER, SHOULDER + 1, 0.43),
  // colonne : se penche et se tord un peu, ne s'allonge pas
  ...pair(HIP, SHOULDER, 0.4, 0.535), ...cross(HIP, SHOULDER, 0.48, 0.63),
  // cou
  link(SHOULDER, HEAD, 0.27, 0.4), link(SHOULDER + 1, HEAD, 0.27, 0.4), link(HIP, HEAD, 0.58, 0.88), link(HIP + 1, HEAD, 0.58, 0.88),
  // membres
  ...pair(HIP, KNEE, THIGH), ...pair(KNEE, FOOT, SHIN), ...pair(SHOULDER, ELBOW, UPPER), ...pair(ELBOW, HAND, FORE),
  // genou et coude : ni repliés à plat, ni plus que tendus
  ...pair(HIP, FOOT, 0.3, THIGH + SHIN), ...pair(SHOULDER, HAND, 0.17, UPPER + FORE),
  // un corps ne se traverse pas
  link(KNEE, KNEE + 1, 0.17, 0.98), link(FOOT, FOOT + 1, 0.15, 1.5), ...cross(FOOT, KNEE, 0.16, 1.3), ...cross(HIP, KNEE, 0.27, 0.66),
  ...pair(KNEE, SHOULDER, 0.24, 1.02), ...cross(KNEE, SHOULDER, 0.26, 1.1), ...pair(HAND, HIP, 0.13, 1.2), ...cross(HAND, HIP, 0.16, 1.3),
  link(HAND, HEAD, 0.18, 1.1), link(HAND + 1, HEAD, 0.18, 1.1), link(ELBOW, HEAD, 0.2, 0.75), link(ELBOW + 1, HEAD, 0.2, 0.75), ...cross(HAND, SHOULDER, 0.2, 1.05),
];
/** ski : un triangle rigide ; tibia tenu par la chaussure, entre penché en avant et à peine en arrière */
const skiLinks = (i: number): Link[] => {
  const k = SKI + i * 3, rise = ANKLE - SOLE, front = REACH + HEEL, rear = REACH - HEEL;
  return [link(k + TIP, k + TAIL, REACH * 2), link(k + TIP, k + CAP, hyp(front, rise)), link(k + TAIL, k + CAP, hyp(rear, rise))];
};
const bootLinks = (i: number): Link[] => [link(KNEE + i, SKI + i * 3 + TIP, 0.74, 1.08), link(KNEE + i, SKI + i * 3 + TAIL, 0.95, 1.3)];
const poleLinks = (i: number): Link[] => [link(POLE + i * 2, POLE + i * 2 + 1, POLE_LEN)];

const SUB = 2, ITER = 7, H = DT / SUB;
const _g = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
const _a = new Vector3(), _b = new Vector3(), _c = new Vector3(), _n = new Vector3(), _q = new Quaternion(), _m = new Matrix4(), _r = new Vector3(), _u = new Vector3(), _f = new Vector3();

export type FallKind = 'glissade' | 'roulade' | 'grosse chute';

/**
 * Chute : le corps devient 23 points reliés par des longueurs fixes et des butées d'articulation.
 * Il part de la pose, de la vitesse et de la rotation du dernier instant debout, puis la neige, les filets, les arbres et les rails font le reste.
 */
export class Ragdoll {
  readonly x = new Float64Array(N * 3);
  private readonly o = new Float64Array(N * 3);
  /** ski encore fixé, bâton encore en main */
  readonly bound = [true, true];
  /** effort tenu dans chaque fixation : traction, torsion */
  private readonly tug = [0, 0];
  private readonly crank = [0, 0];
  /** 1 = grosse énergie ; plus haut, les fixations tiennent mieux */
  private firm = 1;
  readonly held = [true, true];
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  private course!: Course;
  private readonly snow: Snow = { ...GROOMED };
  /** durée, temps passé posé sur la neige, tours faits par le corps */
  time = 0; down = 0; turns = 0;
  /** vitesse de rotation du tronc (rad/s) */
  spin = 0;
  /** plus fort arrêt brutal subi par le tronc (m/s) */
  hit = 0;
  /** plus gros effort vu par une fixation (m/s) */
  strain = 0;
  /** plus grosse torsion vue par une fixation (rad/s) */
  torque = 0;
  /** longueur que cherche chaque membre : jambes, puis bras (m) */
  private readonly guard = [0.7, 0.7, 0.4, 0.4];
  private readonly was = new Vector3(0, 1, 0);
  private readonly v00 = new Vector3();
  private readonly near: Obstacle[] = [];
  private readonly push = new Float64Array(N);
  private readonly aim = new Float64Array(N * 3);
  /** ce que le corps a touché pendant la chute */
  readonly met = new Set<string>();
  /** les deux corps, avant et maintenant */
  get kind(): FallKind { return !this.bound[0] || !this.bound[1] ? 'grosse chute' : this.turns > 0.8 ? 'roulade' : 'glissade'; }

  private read(b: Body, x: Float64Array, y: Body | null) {
    x.set(b.j);
    b.part(HEAD_PART, _a, _q); _a.toArray(x, HEAD * 3);
    for (let i = 0; i < 2; i++) {
      const k = (SKI + i * 3) * 3, p = (POLE + i * 2) * 3;
      if (this.bound[i] || !y) {
        b.part(SKIS + i, _a, _q);
        _b.set(0, SOLE, -REACH).applyQuaternion(_q).add(_a).toArray(x, k + TIP * 3);
        _b.set(0, SOLE, REACH).applyQuaternion(_q).add(_a).toArray(x, k + TAIL * 3);
        _b.set(0, ANKLE, HEEL).applyQuaternion(_q).add(_a).toArray(x, k + CAP * 3);
      }
      b.part(POLES + i, _a, _q);
      _a.toArray(x, p); _b.set(0, -POLE_LEN, 0).applyQuaternion(_q).add(_a).toArray(x, p + 3);
    }
  }

  /** @param before le corps un pas plus tôt : l'écart entre les deux donne la vitesse de chaque membre */
  start(course: Course, before: Body, now: Body, vel: Vector3) {
    this.course = course; this.time = this.down = this.turns = this.hit = this.strain = this.torque = 0; this.spin = 6; this.met.clear(); this.fenced = false; this.past.fill(0);
    this.bound.fill(true); this.held.fill(true); this.wrench.fill(0); this.tug.fill(0); this.crank.fill(0); this.firm = 1 + 2.2 * (1 - smooth(9, 26, vel.length()));
    this.read(now, this.x, null); this.read(before, this.o, null);
    // le corps vient d'être déplacé d'un coup (remis en piste) : ce saut n'est pas une vitesse
    _b.set(0, 0, 0);
    for (let i = 0; i < N; i++) _b.add(_a.set(this.x[i * 3] - this.o[i * 3], this.x[i * 3 + 1] - this.o[i * 3 + 1], this.x[i * 3 + 2] - this.o[i * 3 + 2]));
    _b.multiplyScalar(1 / (N * DT)).sub(vel);
    if (_b.length() < 7) _b.set(0, 0, 0);
    for (let i = 0; i < N; i++) {
      // vitesse par point, sans jamais s'écarter follement de celle du corps
      const k = i * 3;
      _a.set(this.x[k] - this.o[k], this.x[k + 1] - this.o[k + 1], this.x[k + 2] - this.o[k + 2]).multiplyScalar(1 / DT).sub(vel).sub(_b);
      const l = _a.length(); if (l > 12) _a.multiplyScalar(12 / l);
      _a.add(vel);
      this.o[k] = this.x[k] - _a.x * H; this.o[k + 1] = this.x[k + 1] - _a.y * H; this.o[k + 2] = this.x[k + 2] - _a.z * H;
    }
    // le même choc donne la même réaction, deux chocs différents en donnent deux différentes
    const seed = vel.x * 1.7 + vel.y * 2.3 + vel.z * 0.9 + (this.x[HEAD * 3] - this.x[HIP * 3]) * 5.1 + (this.x[HEAD * 3 + 2] - this.x[HIP * 3 + 2]) * 3.7;
    for (let i = 0; i < 4; i++) { const h = 0.5 + 0.5 * Math.sin(seed * 2.3 * (1.3 + i * 0.7) + i * 2.1); this.guard[i] = i < 2 ? 0.42 + 0.44 * h : 0.2 + 0.37 * h; }
    this.settle();
    this.spine(this.was);
    this.gather();
  }

  /** Un membre déjà dans la neige en sort sans prendre de vitesse : sinon la correction deviendrait un canon. */
  private settle() {
    const { x, o, v0 } = this;
    for (let i = 0; i < N * 3; i++) v0[i] = x[i] - o[i];
    this.course.normalAt(x[HIP * 3], x[HIP * 3 + 2], this.normal);
    for (let it = 0; it < 24; it++) {
      for (let i = 0; i < N; i++) { const k = i * 3, d = this.course.height(x[k], x[k + 2]) + RADIUS[i] - x[k + 1]; if (d > 0) x[k + 1] += d * 0.7; }
      this.joints();
    }
    for (let i = 0; i < N * 3; i++) o[i] = x[i] - v0[i];
  }
  private readonly v0 = new Float64Array(N * 3);
  /** une passe sur toutes les longueurs */
  private joints() {
    for (const l of LINKS) this.solve(l);
    for (let i = 0; i < 2; i++) {
      for (const l of SKI_LINKS[i]) this.solve(l);
      for (const l of POLE_LINKS[i]) this.solve(l);
      if (this.bound[i]) { this.pull[i] += this.tie(FOOT + i, SKI + i * 3 + CAP); for (const l of BOOT_LINKS[i]) this.solve(l); }
      if (this.held[i]) this.tie(HAND + i, POLE + i * 2 + GRIP);
    }
    this.hinges();
  }

  /** Muscles d'un corps qui se protège : chaque membre se replie ou se tend lentement. Seule la pose change, aucune vitesse n'est donnée. */
  private reflex() {
    const k = (H / 0.22) * smooth(0.2, 0.7, this.time);
    for (let i = 0; i < 2; i++) { this.draw(HIP + i, FOOT + i, this.guard[i], k); this.draw(SHOULDER + i, HAND + i, this.guard[2 + i], k); }
  }
  private draw(a: number, b: number, want: number, k: number) {
    this.at(a, _a); this.at(b, _b).sub(_a); const l = _b.length(); if (l < 1e-3) return;
    const f = ((l - want) * k) / ((W[a] + W[b]) * l);
    this.creep(a, _b, f * W[a]); this.creep(b, _b, -f * W[b]);
  }
  /** déplace un point et son passé ensemble : il change de place sans prendre de vitesse */
  private creep(i: number, d: Vector3, k: number) { const j = i * 3, { x, o } = this; x[j] += d.x * k; o[j] += d.x * k; x[j + 1] += d.y * k; o[j + 1] += d.y * k; x[j + 2] += d.z * k; o[j + 2] += d.z * k; }
  /** effort sur chaque fixation pendant ce pas (m) */
  private readonly pull = [0, 0];
  /** torsion reprise par les butées de la jambe pendant ce pas (rad) */
  private readonly wrench = [0, 0];

  /** Ajoute une vitesse à une partie du corps : `part` dit combien, selon le point. */
  shove(v: Vector3, part: (i: number) => number) {
    for (let i = 0; i < N; i++) { const w = part(i); this.o[i * 3] -= v.x * H * w; this.o[i * 3 + 1] -= v.y * H * w; this.o[i * 3 + 2] -= v.z * H * w; }
  }
  static readonly feet = (i: number) => (i === FOOT || i === FOOT + 1 || (i >= SKI && i < POLE) ? 1 : i === KNEE || i === KNEE + 1 ? 0.5 : 0);

  private spine(out: Vector3) {
    const { x } = this, s = SHOULDER * 3, h = HIP * 3;
    return out.set(x[s] + x[s + 3] - x[h] - x[h + 3], x[s + 1] + x[s + 4] - x[h + 1] - x[h + 4], x[s + 2] + x[s + 5] - x[h + 2] - x[h + 5]).normalize();
  }
  /** centre de masse et sa vitesse */
  private gather() {
    this.pos.set(0, 0, 0); this.vel.set(0, 0, 0);
    for (let i = 0; i <= HEAD; i++) {
      const k = i * 3, m = MASS[i] / TOTAL;
      this.pos.x += this.x[k] * m; this.pos.y += this.x[k + 1] * m; this.pos.z += this.x[k + 2] * m;
      this.vel.x += (this.x[k] - this.o[k]) * m; this.vel.y += (this.x[k + 1] - this.o[k + 1]) * m; this.vel.z += (this.x[k + 2] - this.o[k + 2]) * m;
    }
    this.vel.multiplyScalar(1 / H);
  }

  private solve({ a, b, min, max }: Link) {
    const { x } = this, i = a * 3, j = b * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
    if (l >= min && l <= max) return 0;
    const want = l < min ? min : max, wa = W[a], wb = W[b], k = (l - want) / l / (wa + wb);
    x[i] += dx * k * wa; x[i + 1] += dy * k * wa; x[i + 2] += dz * k * wa;
    x[j] -= dx * k * wb; x[j + 1] -= dy * k * wb; x[j + 2] -= dz * k * wb;
    return Math.abs(l - want);
  }
  /** rapproche deux points jusqu'à les confondre ; rend l'écart corrigé */
  private tie(a: number, b: number) {
    const { x } = this, i = a * 3, j = b * 3, wa = W[a], wb = W[b], s = 1 / (wa + wb);
    const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2];
    x[i] += dx * wa * s; x[i + 1] += dy * wa * s; x[i + 2] += dz * wa * s;
    x[j] -= dx * wb * s; x[j + 1] -= dy * wb * s; x[j + 2] -= dz * wb * s;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }
  private at(i: number, out: Vector3) { return out.fromArray(this.x, i * 3); }
  private move(i: number, d: Vector3, k: number) { this.x[i * 3] += d.x * k; this.x[i * 3 + 1] += d.y * k; this.x[i * 3 + 2] += d.z * k; }

  /** repère du tronc : droite, haut, avant */
  private trunk() {
    this.spine(_u);
    this.at(SHOULDER + 1, _r).sub(this.at(SHOULDER, _a)).add(this.at(HIP + 1, _a)).sub(this.at(HIP, _a));
    _r.addScaledVector(_u, -_r.dot(_u)).normalize();
    _f.crossVectors(_u, _r);
  }
  /**
   * Butées : un genou ne plie que vers l'avant, un coude que vers l'arrière, une cuisse ne part pas dans le dos.
   * Chaque correction a sa réaction exacte : le corps ne gagne ni vitesse ni rotation tout seul.
   */
  private hinges() {
    this.trunk();
    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      // cuisse : au plus 20° derrière le tronc, et jamais croisée loin de l'autre côté
      this.lever(i, _f, 1, -0.15); this.lever(i, _r, side, -0.16);
      this.fold(HIP + i, KNEE + i, FOOT + i, _f, 0.01);
      // coude : vers l'arrière et l'extérieur
      _c.copy(_f).multiplyScalar(-1).addScaledVector(_r, side * 0.7).normalize();
      this.fold(SHOULDER + i, ELBOW + i, HAND + i, _c, -0.05);
      if (this.bound[i]) this.boot(i);
    }
  }
  /** le genou reste au moins à `min` de la hanche dans la direction `dir`·`sign`. Le tronc encaisse le couple */
  private lever(i: number, dir: Vector3, sign: number, min: number) {
    this.at(KNEE + i, _a).sub(this.at(HIP + i, _b));
    const miss = min - _a.dot(dir) * sign; if (miss <= 0) return;
    const r = clamp(-_a.dot(_u) / 0.47, -0.9, 0.9), wk = W[KNEE + i], wh = W[HIP + i], ws = W[SHOULDER + i], k = (sign * miss * 0.7) / (wk + wh * (1 + r) ** 2 + ws * r * r);
    this.move(KNEE + i, dir, k * wk); this.move(HIP + i, dir, -k * wh * (1 + r)); this.move(SHOULDER + i, dir, k * ws * r);
  }
  /** `b` doit rester du côté `dir` de la droite a–c */
  private fold(a: number, b: number, c: number, dir: Vector3, slack: number) {
    this.at(a, _a); this.at(c, _b).sub(_a); const l2 = _b.lengthSq() || 1e-6;
    this.at(b, _n).sub(_a); const t = clamp(_n.dot(_b) / l2, 0, 1); _n.addScaledVector(_b, -t);
    // direction de pli, perpendiculaire au membre
    _a.copy(dir).addScaledVector(_b, -dir.dot(_b) / l2); const l = _a.length();
    if (l < 0.25) return;
    _a.multiplyScalar(1 / l);
    const miss = slack - _n.dot(_a); if (miss <= 0) return;
    const wa = W[a], wb = W[b], wc = W[c], k = (miss * 0.7) / (wb + wa * (1 - t) ** 2 + wc * t * t);
    this.move(b, _a, k * wb); this.move(a, _a, -k * wa * (1 - t)); this.move(c, _a, -k * wc * t);
  }
  /** la chaussure est rigide sur les côtés : si le tibia penche de côté, le ski suit */
  private boot(i: number) {
    const s = SKI + i * 3, tip = s + TIP, tail = s + TAIL, cap = s + CAP, knee = KNEE + i;
    // le genou reste dans le plan vertical du ski, à 6 cm près
    this.at(tip, _b); this.at(tail, _a).sub(_b); this.at(cap, _c).sub(_b); this.at(knee, _n).sub(_b);
    const gk = _g[0].crossVectors(_a, _c), area = gk.length() || 1e-6, off = _n.dot(gk) / area, over = off - clamp(off, -0.06, 0.06);
    if (over) {
      const gt = _g[1].crossVectors(_c, _n), gc = _g[2].crossVectors(_n, _a), g0 = _g[3].copy(gk).add(gt).add(gc).negate();
      const k = (-over * area * 0.7) / (W[knee] * gk.lengthSq() + W[tail] * gt.lengthSq() + W[cap] * gc.lengthSq() + W[tip] * g0.lengthSq());
      this.move(knee, gk, k * W[knee]); this.move(tail, gt, k * W[tail]); this.move(cap, gc, k * W[cap]); this.move(tip, g0, k * W[tip]);
    }
    // la jambe ne se tord pas au-delà de ce que permettent hanche, genou et cheville : le ski et le tronc se retiennent l'un l'autre
    const t = this.twist(i), more = Math.abs(t) - LEG_TWIST; if (more <= 0) return;
    const turn = -Math.sign(t) * Math.min(more, 0.2) * 0.15;
    this.wrench[i] += Math.abs(turn);
    this.at(knee, _c).sub(this.at(FOOT + i, _b)).normalize();
    // chacun tourne selon son inertie : la butée n'ajoute aucune rotation à l'ensemble
    const ski = this.pairInertia(tail, tip, _c), trunk = this.pairInertia(HIP, HIP + 1, _c) + this.pairInertia(SHOULDER, SHOULDER + 1, _c), sum = Math.max(ski + trunk, 1e-6), a = (2 * turn * trunk) / sum, b = (-2 * turn * ski) / sum;
    this.spinPair(tail, tip, _c, a); this.spinPair(HIP, HIP + 1, _c, b); this.spinPair(SHOULDER, SHOULDER + 1, _c, b);
  }
  private pairInertia(a: number, b: number, axis: Vector3) {
    this.at(b, _a).sub(this.at(a, _b)); return Math.max(0, _a.lengthSq() - _a.dot(axis) ** 2) / W[a];
  }
  /** fait tourner deux points de même masse autour de leur milieu */
  private spinPair(a: number, b: number, axis: Vector3, angle: number) {
    this.at(b, _a).sub(this.at(a, _b)).multiplyScalar(0.5 * angle); _n.crossVectors(axis, _a); this.move(b, _n, 1); this.move(a, _n, -1);
  }

  /** Muscles et tissus : tout ce qui bouge autrement que le corps entier s'amortit. Ni la vitesse ni la rotation d'ensemble ne changent. */
  private calm(k: number) {
    const { x, o } = this, on = (i: number) => i <= HEAD || (i < POLE ? this.bound[Math.floor((i - SKI) / 3)] : this.held[(i - POLE) >> 1]);
    let m = 0, cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0;
    for (let i = 0; i < N; i++) { if (!on(i)) continue; const j = i * 3, q = MASS[i]; m += q; cx += x[j] * q; cy += x[j + 1] * q; cz += x[j + 2] * q; vx += (x[j] - o[j]) * q; vy += (x[j + 1] - o[j + 1]) * q; vz += (x[j + 2] - o[j + 2]) * q; }
    cx /= m; cy /= m; cz /= m; vx /= m; vy /= m; vz /= m;
    let xx = 0, yy = 0, zz = 0, xy = 0, xz = 0, yz = 0, lx = 0, ly = 0, lz = 0;
    for (let i = 0; i < N; i++) {
      if (!on(i)) continue; const j = i * 3, q = MASS[i], a = x[j] - cx, b = x[j + 1] - cy, c = x[j + 2] - cz, p = x[j] - o[j] - vx, r = x[j + 1] - o[j + 1] - vy, s = x[j + 2] - o[j + 2] - vz;
      lx += q * (b * s - c * r); ly += q * (c * p - a * s); lz += q * (a * r - b * p);
      xx += q * (b * b + c * c); yy += q * (a * a + c * c); zz += q * (a * a + b * b); xy -= q * a * b; xz -= q * a * c; yz -= q * b * c;
    }
    const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, D = xx * A + xy * B + xz * C; if (Math.abs(D) < 1e-6) return;
    const wx = (A * lx + B * ly + C * lz) / D, wy = (B * lx + (xx * zz - xz * xz) * ly + (xy * xz - xx * yz) * lz) / D, wz = (C * lx + (xy * xz - xx * yz) * ly + (xx * yy - xy * xy) * lz) / D;
    for (let i = 0; i < N; i++) {
      if (!on(i)) continue; const j = i * 3, a = x[j] - cx, b = x[j + 1] - cy, c = x[j + 2] - cz;
      o[j] -= (vx + wy * c - wz * b - (x[j] - o[j])) * k; o[j + 1] -= (vy + wz * a - wx * c - (x[j + 1] - o[j + 1])) * k; o[j + 2] -= (vz + wx * b - wy * a - (x[j + 2] - o[j + 2])) * k;
    }
  }

  private contacts(snow: number, normal: Vector3) {
    const { x, push } = this, { course } = this;
    for (let i = 0; i < N; i++) {
      if (i >= POLE && this.held[(i - POLE) >> 1] && (i - POLE) % 2 === GRIP) continue;
      const k = i * 3, r = RADIUS[i], y = this.floor[i] + r - snow * Math.min(1, r / 0.12) - x[k + 1];
      if (y > 0) { const d = y * normal.y; x[k] += normal.x * d; x[k + 1] += normal.y * d; x[k + 2] += normal.z * d; push[i] += d; }
    }
    for (const t of this.near) for (let i = 0; i < N; i++) {
      const k = i * 3; if (x[k + 1] > t.top) continue;
      const dx = x[k] - t.x, dz = x[k + 2] - t.z, r = t.r + RADIUS[i], d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2) || 1e-3, out = (r - d) / d; x[k] += dx * out; x[k + 2] += dz * out; push[i] += r - d; this.met.add(t.kind);
    }
    if (this.fenced) for (let i = 0; i < N; i++) {
      // le filet est une paroi : aucun membre, aucun ski ne passe à travers
      const k = i * 3, d = x[k] - this.mid[i], side = Math.sign(d) || 1, wall = this.wall[i] - RADIUS[i], past = this.past[i];
      if (past === 9) continue;
      if (past ? d * past < this.wall[i] + RADIUS[i] : d * side > wall) { x[k] = this.mid[i] + (past ? past * (this.wall[i] + RADIUS[i]) : side * wall); this.met.add('filet'); }
    }
    for (const r of course.rails) {
      if (-this.pos.z < r.s0 - 3 || -this.pos.z > r.s1 + 3) continue;
      for (let i = 0; i < N; i++) {
        const k = i * 3, s = -x[k + 2]; if (s < r.s0 - 0.02 || s > r.s1 + 0.02) continue;
        const o = r.over(clamp(s, r.s0, r.s1)), dx = x[k] - o.x, dy = x[k + 1] - (o.y - r.radius), R = RADIUS[i];
        if (r.kind === 'tube') {
          const d = Math.hypot(dx, dy), m = r.radius + R; if (d >= m) continue;
          const out = (m - d) / (d || 1e-3); x[k] += dx * out; x[k + 1] += dy * out; push[i] += m - d;
        } else {
          const ix = r.half + R - Math.abs(dx), iy = r.radius + R - Math.abs(dy); if (ix <= 0 || iy <= 0) continue;
          if (ix < iy) x[k] += Math.sign(dx || 1) * ix; else x[k + 1] += Math.sign(dy || 1) * iy;
          push[i] += Math.min(ix, iy);
        }
        this.met.add('rail');
      }
    }
  }
  private readonly floor = new Float64Array(N);
  /** filet tout proche : axe de la piste et distance du filet au droit de chaque point. `past` : 0 = côté piste, ±1 = passé par-dessus, 9 = au-dessus du filet, en l'air */
  private fenced = false;
  private readonly mid = new Float64Array(N); private readonly wall = new Float64Array(N); private readonly past = new Int8Array(N);
  /** tient au corps : tout sauf un ski ou un bâton perdu */
  private worn(i: number) { return i <= HEAD || (i < POLE ? this.bound[Math.floor((i - SKI) / 3)] : this.held[(i - POLE) >> 1]); }
  private net(c: number, limit: number) {
    const { course, x, past } = this, s = -this.pos.z;
    this.fenced = course.fence === 'filet' && s > 9 && s < course.sMax - 90;
    if (!this.fenced) return;
    let low = Infinity;
    for (let i = 0; i < N; i++) {
      const q = -x[i * 3 + 2]; this.mid[i] = course.centerX(q); this.wall[i] = course.netOffset(q) - 0.01;
      const up = x[i * 3 + 1] - this.floor[i] - RADIUS[i];
      if (this.worn(i)) low = Math.min(low, up);
      else past[i] = up > NET.height ? 9 : past[i] === 9 ? this.sideOf(i) : past[i];
    }
    // le corps ne sort que s'il vole tout entier au-dessus
    const body = low > NET.height ? 9 : past[HIP] === 9 ? (Math.abs(this.pos.x - c) > limit ? Math.sign(this.pos.x - c) : 0) : past[HIP];
    for (let i = 0; i < N; i++) if (this.worn(i)) past[i] = body;
  }
  private sideOf(i: number) { const d = this.x[i * 3] - this.mid[i]; return Math.abs(d) > this.wall[i] ? Math.sign(d) : 0; }

  step() {
    const { x, o, course } = this;
    this.time += DT;
    course.surface(this.pos.x, this.pos.z, this.snow);
    course.normalAt(this.pos.x, this.pos.z, _n);
    const normal = this.normal.copy(_n), snow = this.snow;
    this.near.length = 0;
    const c = course.centerX(-this.pos.z), limit = course.netOffset(-this.pos.z);
    if (Math.abs(this.pos.x - c) > course.halfWidth(-this.pos.z) - 4) obstaclesOf(course).near(this.pos.x, this.pos.z, (t) => { if (Math.hypot(t.x - this.pos.x, t.z - this.pos.z) < 3.5) this.near.push(t); });
    const v0 = this.v00.copy(this.vel);
    // le corps pousse un bourrelet de neige devant lui : plus il glisse, plus il freine
    const mu = snow.body * (1 + 0.55 * smooth(0.6, 3.2, this.time) + 0.6 * smooth(2, 4.5, this.time)), plow = snow.body * snow.body * 2;
    for (let n = 0; n < SUB; n++) {
      this.push.fill(0);
      for (let i = 0; i < N; i++) for (let a = 0; a < 3; a++) {
        const k = i * 3 + a, v = x[k] - o[k]; o[k] = x[k]; x[k] += v * (1 - 0.12 * H) - (a === 1 ? G * H * H : 0);
      }
      for (let i = 0; i < N; i++) this.floor[i] = course.height(x[i * 3], x[i * 3 + 2]);
      this.net(c, limit);
      this.pull.fill(0); this.wrench.fill(0);
      for (let it = 0; it < ITER; it++) { this.joints(); this.contacts(snow.sink, normal); }
      if (this.time > 0.2) this.reflex();
      // fixations : elles lâchent quand le ski tire trop fort sur la chaussure, ou tord trop la jambe
      // Effort tenu quelques centièmes, pas le pic du premier contact ; un choc lent n'a pas de quoi les ouvrir
      for (let i = 0; i < 2; i++) {
        this.tug[i] = damp(this.tug[i], this.pull[i] / H, HOLD, H); this.crank[i] = damp(this.crank[i], this.wrench[i] / H, HOLD, H);
        this.strain = Math.max(this.strain, this.tug[i]); this.torque = Math.max(this.torque, this.crank[i]);
        if (this.bound[i] && (this.tug[i] > RELEASE * this.firm || this.crank[i] > TWIST * this.firm)) this.bound[i] = false;
      }
      for (let i = 0; i < 2; i++) if (this.held[i] && this.push[HAND + i] / H > 3.4) this.held[i] = false;
      this.calm(CALM);
      this.rub(mu, plow, normal);
    }
    this.gather();
    // rien, dans une chute, ne rend plus d'énergie que la gravité n'en donne
    const top = v0.length() + G * DT * 1.2, now = this.vel.length();
    if (now > top) { const k = 1 - top / now; for (let i = 0; i < N; i++) { o[i * 3] += this.vel.x * H * k; o[i * 3 + 1] += this.vel.y * H * k; o[i * 3 + 2] += this.vel.z * H * k; } this.vel.multiplyScalar(top / now); }
    if (this.push[HIP] + this.push[HIP + 1] + this.push[SHOULDER] + this.push[SHOULDER + 1] + this.push[KNEE] + this.push[KNEE + 1] > 0) this.down += DT;
    this.hit = Math.max(this.hit, v0.sub(this.vel).length());
    // tours : chemin fait par la tête autour du bassin
    this.spine(_a); const d = _a.angleTo(this.was); this.turns += d / (Math.PI * 2); this.spin += (d / DT - this.spin) * (1 - Math.exp(-DT / 0.12)); this.was.copy(_a);
  }
  readonly normal = new Vector3(0, 1, 0);

  /** torsion entre un ski et le bassin, signée autour du tibia (rad) */
  private twist(i: number) {
    const k = SKI + i * 3;
    this.at(k + TIP, _a).sub(this.at(k + TAIL, _b)).normalize();
    // dans le plan perpendiculaire au tibia
    this.at(KNEE + i, _c).sub(this.at(FOOT + i, _b)).normalize();
    _a.addScaledVector(_c, -_a.dot(_c)); _b.copy(_f).addScaledVector(_c, -_f.dot(_c));
    return _a.lengthSq() < 0.1 || _b.lengthSq() < 0.1 ? 0 : _a.angleTo(_b) * (Math.sign(_n.crossVectors(_b, _a).dot(_c)) || 1);
  }

  /** Frottements : la neige retient ce qui la touche, les skis glissent dans leur axe et accrochent en travers. */
  private rub(mu: number, plow: number, n: Vector3) {
    const { x, o, push } = this, keep = Math.exp(-plow * H);
    for (let i = 0; i < N; i++) {
      const k = i * 3; let dx = x[k] - o[k], dy = x[k + 1] - o[k + 1], dz = x[k + 2] - o[k + 2];
      if (push[i] > 0) {
        const dn = dx * n.x + dy * n.y + dz * n.z; let tx = dx - n.x * dn, ty = dy - n.y * dn, tz = dz - n.z * dn;
        const ski = i >= SKI && i < POLE, l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1e-9;
        if (ski) {
          const s = (SKI + Math.floor((i - SKI) / 3) * 3) * 3; _a.set(x[s + 3] - x[s], x[s + 4] - x[s + 1], x[s + 5] - x[s + 2]).normalize();
          const along = tx * _a.x + ty * _a.y + tz * _a.z, side = Math.sqrt(Math.max(0, l * l - along * along)), hold = side > 1e-9 ? Math.max(0, 1 - (0.9 * push[i]) / side) : 1, run = Math.max(0, 1 - (0.05 * push[i]) / (Math.abs(along) || 1e-9));
          tx = _a.x * along * run + (tx - _a.x * along) * hold; ty = _a.y * along * run + (ty - _a.y * along) * hold; tz = _a.z * along * run + (tz - _a.z * along) * hold;
        } else { const f = Math.max(0, 1 - (mu * push[i]) / l) * keep; tx *= f; ty *= f; tz *= f; }
        dx = tx + n.x * dn; dy = ty + n.y * dn; dz = tz + n.z * dn;
      }
      // filet : il se tend juste avant, retient, puis rend très peu
      if (this.fenced && !this.past[i]) {
        const d = x[k] - this.mid[i], side = Math.sign(d) || 1, near = d * side - this.wall[i] + RADIUS[i] + 0.3;
        if (near > 0) { const out = dx * side; if (out > 0) dx *= Math.exp(-14 * H); if (near > 0.28) { dy *= Math.exp(-3 * H); dz *= Math.exp(-3.5 * H); } }
      }
      o[k] = x[k] - dx; o[k + 1] = x[k + 1] - dy; o[k + 2] = x[k + 2] - dz;
    }
  }

  /** Un ski ou un bâton passé par-dessus le filet revient de ce côté-ci avant d'être remis. */
  fetch() {
    const { x, o, past } = this;
    for (const [a, n] of [[SKI, 3], [SKI + 3, 3], [POLE, 2], [POLE + 2, 2]]) {
      let d = 0; for (let i = a; i < a + n; i++) if (this.past[i] && !past[HIP]) { const u = x[i * 3] - this.mid[i], over = Math.abs(u) - this.wall[i] + 0.3; if (over > Math.abs(d)) d = -Math.sign(u) * over; }
      if (d) for (let i = a; i < a + n; i++) { x[i * 3] += d; o[i * 3] += d; }
    }
  }
  /** Se relève : chaque point rejoint la pose debout, les longueurs restent justes. `k` = 0 … 1, avancement. */
  lead(target: Body, k: number) {
    const { x, o, aim } = this;
    this.bound.fill(true); this.held.fill(true);
    this.read(target, aim, null);
    const pull = k >= 1 ? 1 : 1 - Math.pow(1 - smooth(0, 1, k), 0.22);
    for (let i = 0; i < N * 3; i++) { x[i] += (aim[i] - x[i]) * pull; o[i] = x[i]; }
    if (k < 1) for (let it = 0; it < 10; it++) {
      for (const l of LINKS) this.solve(l);
      for (let i = 0; i < 2; i++) { for (const l of SKI_LINKS[i]) this.solve(l); for (const l of POLE_LINKS[i]) this.solve(l); if (Math.hypot(x[(SKI + i * 3 + 2) * 3] - x[(FOOT + i) * 3], x[(SKI + i * 3 + 2) * 3 + 2] - x[(FOOT + i) * 3 + 2]) < 0.35) this.tie(FOOT + i, SKI + i * 3 + CAP); this.tie(HAND + i, POLE + i * 2 + GRIP); }
    }
  }
  /** déplace tout le corps, sans changer sa vitesse */
  shift(dx: number, dy: number, dz: number) { for (const a of [this.x, this.o]) for (let i = 0; i < N * 3; i += 3) { a[i] += dx; a[i + 1] += dy; a[i + 2] += dz; } }

  /** Écrit le corps à dessiner. */
  write(b: Body) {
    b.j.set(this.x.subarray(0, 36));
    this.trunk();
    const mid = (i: number, out: Vector3) => this.at(i, out).add(this.at(i + 1, _c)).multiplyScalar(0.5);
    const basis = (r: Vector3, u: Vector3) => _q.setFromRotationMatrix(_m.makeBasis(r, u, _c.crossVectors(r, u)));
    mid(SHOULDER, _a).addScaledVector(_u, -0.42);
    b.setPart(TORSO, _a, basis(_r, _u));
    mid(HIP, _a).addScaledVector(_u, 0.03);
    b.setPart(PELVIS, _a, _q);
    // tête : elle suit le cou
    mid(SHOULDER, _b).addScaledVector(_u, 0.1); this.at(HEAD, _a); _n.subVectors(_a, _b).normalize();
    _b.copy(_r).addScaledVector(_n, -_r.dot(_n)).normalize();
    b.setPart(HEAD_PART, _a, basis(_b, _n));
    for (let i = 0; i < 2; i++) {
      const k = SKI + i * 3;
      this.at(k + TIP, _a); this.at(k + TAIL, _b); _f.subVectors(_b, _a).normalize();
      _a.add(_b).multiplyScalar(0.5);
      this.at(k + CAP, _n).sub(_a); _n.addScaledVector(_f, -_n.dot(_f)).normalize();
      _b.crossVectors(_n, _f);
      _a.addScaledVector(_n, -SOLE);
      b.setPart(SKIS + i, _a, _q.setFromRotationMatrix(_m.makeBasis(_b, _n, _f)));
      const p = POLE + i * 2;
      this.at(p + END, _b).sub(this.at(p + GRIP, _a)).normalize();
      b.setPart(POLES + i, _a, _q.setFromUnitVectors(_n.set(0, -1, 0), _b));
    }
  }

  /** Contrôle : plus grand allongement d'un membre (part de sa longueur), et point le plus enfoncé sous la surface de la neige (m). */
  check() {
    let stretch = 0, deep = 0;
    for (const l of LINKS.slice(LIMB[0], LIMB[1])) stretch = Math.max(stretch, Math.abs(this.at(l.a, _a).distanceTo(this.at(l.b, _b)) / l.max - 1));
    for (let i = 0; i <= HEAD; i++) deep = Math.max(deep, this.course.height(this.x[i * 3], this.x[i * 3 + 2]) - this.x[i * 3 + 1]);
    return { stretch, deep };
  }
}
/** au-delà, une fixation lâche (m/s) */
const RELEASE = 11;
/** durée d'effort qui compte (s) */
const HOLD = 0.03;
/** torsion possible d'une jambe (rad), puis effort de torsion qui ouvre la fixation (rad/s) */
const LEG_TWIST = 0.85, TWIST = 17;
/** amortissement interne, par sous-pas */
const CALM = 0.06;
const SKI_LINKS = [skiLinks(0), skiLinks(1)], BOOT_LINKS = [bootLinks(0), bootLinks(1)], POLE_LINKS = [poleLinks(0), poleLinks(1)];
const LIMB = [LINKS.findIndex((l) => l.a === HIP && l.b === KNEE), LINKS.findIndex((l) => l.a === ELBOW + 1 && l.b === HAND + 1) + 1];
