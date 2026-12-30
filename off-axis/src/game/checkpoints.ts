import type { Course } from '../course/course.ts';

/** Point de reprise : juste avant un module, avec la vitesse qu'on y a d'habitude. */
export interface Checkpoint {
  s: number;
  /** vitesse de reprise (m/s) : assez pour le module, jamais plus qu'une descente normale */
  v: number;
  name: string;
  kind: 'saut' | 'rails';
  /** début du module : là où le bord du kicker ou de la rampe se trouve */
  at: number;
}
const POINTS: Record<Course['id'], readonly Checkpoint[]> = {
  bigair: [
    { s: 255, v: 30, name: 'Kicker 1', kind: 'saut', at: 345.1 },
    { s: 445, v: 33.5, name: 'Kicker 2', kind: 'saut', at: 534.7 },
    { s: 648, v: 34, name: 'Kicker 3', kind: 'saut', at: 722.7 },
  ],
  snowpark: [
    { s: 28, v: 9.6, name: 'Rail d’entrée', kind: 'rails', at: 64 },
    { s: 152, v: 13.5, name: 'Petit kicker', kind: 'saut', at: 188 },
    { s: 222, v: 14.6, name: 'Kicker moyen', kind: 'saut', at: 256 },
    { s: 304, v: 16, name: 'Tube', kind: 'rails', at: 340 },
    { s: 434, v: 15.6, name: 'Rail incliné', kind: 'rails', at: 466 },
    { s: 494, v: 15.8, name: 'Box', kind: 'rails', at: 526 },
    { s: 566, v: 16.2, name: 'Kicker final', kind: 'saut', at: 602 },
  ],
};
export const checkpointsOf = (c: Course) => POINTS[c.id];

/** La piste serpente encore entre le point de reprise et le module : écart entre les deux axes. */
const shift = (c: Course, cp: Checkpoint) => c.centerX(cp.at) - c.centerX(cp.s);
/** Laquelle des deux lignes du module est la plus proche de `u`, décalage latéral mesuré au point de reprise. */
export function sideOf(c: Course, cp: Checkpoint, u: number) {
  const all = c.kickers.filter((k) => Math.abs(k.lip - cp.at) < 1), v = u - shift(c, cp);
  return all.reduce((a, k) => (Math.abs(k.u - v) < Math.abs(a - v) ? k.u : a), all[0]?.u ?? 0);
}
/** Décalage latéral de reprise : pile en face du module, sur la ligne `side`. */
export const offsetOf = (c: Course, cp: Checkpoint, side: number) => shift(c, cp) + side;

/** Suit la descente : quels points sont débloqués, et lequel est le dernier. */
export class Progress {
  readonly points: readonly Checkpoint[];
  /** indice du dernier point franchi pendant cette descente, ou -1 */
  last = -1;
  /** ligne où l'on se trouvait : décalage latéral du module */
  side: number;
  /** nombre de points débloqués, d'une partie à l'autre */
  open: number;
  private readonly course: Course;
  constructor(course: Course, open = 0) { this.course = course; this.points = checkpointsOf(course); this.open = Math.min(open, this.points.length); this.side = course.start.u; }
  reset() { this.last = -1; this.side = this.course.start.u; }
  /** @returns vrai si un nouveau point vient d'être franchi */
  step(s: number, x: number) {
    const next = this.points[this.last + 1];
    if (!next || s < next.s) return false;
    this.last++; this.side = sideOf(this.course, next, x - this.course.centerX(s));
    this.open = Math.max(this.open, this.last + 1);
    return true;
  }
  /** Point débloqué d'où repartir : où se placer et à quelle vitesse. */
  pick(i: number) { const p = this.points[i]; this.last = i; return { s: p.s, u: offsetOf(this.course, p, this.side), v: p.v }; }
}
