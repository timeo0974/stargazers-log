import type { Course } from './course.ts';
import { noise2, rng } from './maths.ts';

/** Le télésiège longe la piste à gauche, côté soleil : l'ombre des câbles et des sièges balaie la neige. */
export const LIFT = { x: -26.5, gauge: 2.5, tower: 88, height: 10.6, pace: 2.6, gap: 17 };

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

/** Pylônes d'éclairage du park, au bord de la piste, protégés par des mousses rouges. */
export function pylons(course: Course) {
  const r = rng(31), out: Array<{ s: number; x: number; side: number; tilt: number }> = [];
  for (let s = 34, i = 0; s < course.finish + 40; s += 36 + 8 * r(), i++) {
    const side = i % 4 === 3 ? -1 : 1;
    out.push({ s, side, x: course.centerX(s) + side * (course.netOffset(s) + 0.55), tilt: (r() - 0.5) * 0.03 });
  }
  return out;
}
/** Pylônes du télésiège. */
export function towers(course: Course) {
  const out: number[] = [];
  for (let s = -52; s <= course.sMax - 14; s += LIFT.tower) out.push(s);
  return out;
}

/** Ce qu'on peut percuter, à part les rails et les filets : un cylindre vertical. */
export interface Obstacle { x: number; z: number; r: number; top: number; kind: 'arbre' | 'pylône' }

const CELL = 6;
/** Obstacles d'une piste, rangés par cases pour n'en tester que deux ou trois par pas. */
export class Obstacles {
  readonly all: Obstacle[] = [];
  private readonly grid = new Map<number, Obstacle[]>();
  constructor(course: Course, trees: number) {
    // les mêmes arbres que ceux qui sont dessinés. Au-delà de 60 m du bord, personne n'y arrive jamais.
    for (const t of plantForest(course, trees)) if (t.deep < 60) this.all.push({ x: t.x, z: t.z, r: 0.12 + 0.016 * t.h, top: t.y + t.h * 0.9, kind: 'arbre' });
    if (course.id === 'snowpark') {
      for (const p of pylons(course)) this.all.push({ x: p.x, z: -p.s, r: 0.52, top: course.height(p.x, -p.s) + 11, kind: 'pylône' });
      for (const s of towers(course)) this.all.push({ x: LIFT.x, z: -s, r: 0.62, top: course.height(LIFT.x, -s) + 11, kind: 'pylône' });
    }
    const w = course.halfWidth(course.finish) - 1;
    for (const k of [-1, 1]) { const x = course.centerX(course.finish) + k * w; this.all.push({ x, z: -course.finish, r: 0.22, top: course.height(x, -course.finish) + 9, kind: 'pylône' }); }
    for (const o of this.all) {
      const k = this.key(o.x, o.z), l = this.grid.get(k);
      if (l) l.push(o); else this.grid.set(k, [o]);
    }
  }
  private key(x: number, z: number) { return Math.floor(x / CELL) * 4096 + Math.floor(z / CELL); }
  /** Appelle `f` pour chaque obstacle à moins d'une case de (x, z). */
  near(x: number, z: number, f: (o: Obstacle) => void) {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = this.grid.get(this.key(x + i * CELL, z + j * CELL)); if (l) for (const o of l) f(o); }
  }
}

const cache = new WeakMap<Course, Obstacles>();
/** Nombre d'arbres par défaut : celui du PC. `main` le change pour un téléphone, qui en dessine moins. */
let trees = 3200;
export const plant = (n: number) => { trees = n; };
export const treesFor = (c: Course, n: number) => (c.id === 'snowpark' ? Math.round(n * 0.47) : n);
export function obstaclesOf(c: Course) {
  let o = cache.get(c);
  if (!o) cache.set(c, (o = new Obstacles(c, treesFor(c, trees))));
  return o;
}
