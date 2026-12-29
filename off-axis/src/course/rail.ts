import type { Vec3 } from './course.ts';
import { clamp, sat } from './maths.ts';

export type RailKind = 'tube' | 'box';

export interface RailSpec {
  id: string;
  kind: RailKind;
  /** ligne facile : l'équilibre se tient presque tout seul */
  easy: boolean;
  /** rayon du tube ; pour une box, demi-épaisseur */
  radius: number;
  /** demi-largeur du dessus plat : 0 pour un tube */
  half: number;
  s0: number;
  s1: number;
  /** position latérale et hauteur du DESSUS, en fonction de s */
  x(s: number): number;
  top(s: number): number;
}

const STEP = 0.1;

/**
 * Rail, tube ou box : une courbe 3D avec une épaisseur, échantillonnée tous les 10 cm.
 * La glissade, le contact, le choc et le dessin lisent tous cette même courbe.
 */
export class Rail {
  readonly id: string; readonly kind: RailKind; readonly easy: boolean; readonly radius: number; readonly half: number;
  readonly s0: number; readonly s1: number;
  /** longueur réelle, le long de la courbe */
  readonly length: number;
  private readonly p: Vec3[] = [];
  private readonly d: Float64Array;

  constructor(o: RailSpec) {
    this.id = o.id; this.kind = o.kind; this.easy = o.easy; this.radius = o.radius; this.half = o.half; this.s0 = o.s0; this.s1 = o.s1;
    const n = Math.max(2, Math.round((o.s1 - o.s0) / STEP));
    this.d = new Float64Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const s = o.s0 + ((o.s1 - o.s0) * i) / n, q = { x: o.x(s), y: o.top(s), z: -s };
      this.p.push(q);
      if (i) { const b = this.p[i - 1]; this.d[i] = this.d[i - 1] + Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z); }
    }
    this.length = this.d[n];
  }

  /** Point du dessus à la distance `t` du début. Au-delà des bouts, la courbe continue tout droit. */
  at(t: number, pos: Vec3, dir?: Vec3) {
    const { p, d } = this, n = p.length - 1;
    let i = Math.min(n - 1, Math.floor(clamp(t / this.length, 0, 1) * n));
    while (i > 0 && d[i] > t) i--;
    while (i < n - 1 && d[i + 1] <= t) i++;
    const a = p[i], b = p[i + 1], l = d[i + 1] - d[i], k = (t - d[i]) / l;
    pos.x = a.x + (b.x - a.x) * k; pos.y = a.y + (b.y - a.y) * k; pos.z = a.z + (b.z - a.z) * k;
    if (dir) {
      // direction lissée entre les segments voisins : aucun à-coup sur un tube courbe
      const f = clamp(i + clamp(k, 0, 1) - 0.5, 0, n - 1), j = Math.min(Math.floor(f), n - 2 < 0 ? 0 : n - 2), w = f - j;
      const c = p[j], e = p[j + 1], g = p[Math.min(j + 2, n)];
      const mx = (e.x - c.x) * (1 - w) + (g.x - e.x) * w, my = (e.y - c.y) * (1 - w) + (g.y - e.y) * w, mz = (e.z - c.z) * (1 - w) + (g.z - e.z) * w, m = Math.hypot(mx, my, mz);
      dir.x = mx / m; dir.y = my / m; dir.z = mz / m;
    }
    return pos;
  }

  /** Distance le long du rail pour une abscisse `s` de la piste. */
  along(s: number) {
    const n = this.p.length - 1, f = ((s - this.s0) / (this.s1 - this.s0)) * n, i = clamp(Math.floor(f), 0, n - 1);
    return this.d[i] + (this.d[i + 1] - this.d[i]) * (f - i);
  }
  /** Position latérale et hauteur du dessus à l'abscisse `s`. */
  over(s: number) {
    const n = this.p.length - 1, f = ((s - this.s0) / (this.s1 - this.s0)) * n, i = clamp(Math.floor(f), 0, n - 1), k = f - i, a = this.p[i], b = this.p[i + 1];
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }

  drop(x: number) { return dropOf(this, x); }
}
/** De combien la surface descend quand on s'écarte de l'axe de `x` mètres. */
const dropOf = (r: Pick<Rail, 'kind' | 'radius'>, x: number) => (r.kind === 'box' ? 0 : r.radius - Math.sqrt(Math.max(0, r.radius ** 2 - Math.min(Math.abs(x), r.radius) ** 2)));

/** Demi-longueur de ski qui porte, et écart entre les pieds. */
const REACH = 0.8;
/**
 * Pose d'un ski sur le rail : décalage en travers et le long, hauteur (négative quand le ski touche le flanc arrondi) et inclinaison.
 * Sert au modèle ET au test des 3 cm.
 * @param turn angle des skis par rapport au rail, @param side -1 gauche, 1 droite
 */
export function skiOnRail(r: Pick<Rail, 'kind' | 'radius' | 'half'>, turn: number, side: number) {
  const c = Math.cos(turn), s = Math.sin(turn);
  // skis dans l'axe : pieds serrés sur le dessus du tube ; en travers : écartés, le poids réparti
  const stance = r.kind === 'box' ? 0.17 + 0.05 * s * s : 0.085 + 0.135 * s * s;
  const across = side * stance * c, along = -side * stance * s;
  // un ski en travers passe forcément par le sommet ; dans l'axe, il repose sur le flanc
  const reach = Math.max(0, Math.abs(across) - REACH * Math.abs(s));
  const roll = r.kind === 'box' ? 0 : Math.sign(across) * Math.asin(sat(reach / r.radius));
  return { stance, across, along, height: -dropOf(r, reach), roll };
}
