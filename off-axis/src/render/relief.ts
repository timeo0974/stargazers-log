import type { Course } from '../course/course.ts';
import { smooth } from '../course/maths.ts';
import { GROOMED } from '../course/surface.ts';

/** Colonnes du maillage, en décalage latéral par rapport à l'axe de la piste. Serrées là où l'on skie. */
export function columns(course: Course): number[] {
  const right: number[] = [];
  if (course.id === 'snowpark') {
    // serrées sur les flancs taillés des kickers, à 4,5 m de part et d'autre de l'axe
    for (let u = 0.2; u < 15; u += (u > 0.5 && u < 3.7) || (u > 6 && u < 9.4) ? 0.25 : 0.5) right.push(u);
    for (let u = right.at(-1)! + 0.7, d = 0.7; u < 330; u += d, d = Math.min(d * 1.14, 40)) right.push(u);
    return [...right.map((u) => -u).reverse(), ...right];
  }
  for (let u = 0.5; u < 9.6; u += 1) right.push(u);
  for (let u = 10.1; u < 26; u += 0.6) right.push(u);
  for (let u = 26.5; u < 42; u += 1.1) right.push(u);
  for (let u = 42, d = 1.8; u < 330; u += d, d *= 1.17) right.push(u);
  return [...right.map((u) => -u).reverse(), ...right];
}

/** Lignes du maillage. Chaque lip a deux rangées au même endroit : l'arête reste vive des deux côtés. */
export function rows({ id, kickers, sMin, sMax }: Course): number[] {
  const out: number[] = [];
  const wall = id === 'snowpark' ? 0.55 : 1.7, lips = [...new Set(kickers.map((k) => k.lip))], fixed = lips.flatMap((l) => [l, l + 1e-3, l + wall]);
  const kick = (s: number) => kickers.some((k) => s > k.lip - k.run - 2 && s < k.lip + 6);
  for (let s = sMin; s <= sMax; s += kick(s) ? 0.5 : 1) out.push(s);
  const near = out.filter((s) => !fixed.some((f) => Math.abs(f - s) < 0.2));
  return [...near, ...fixed].sort((a, b) => a - b);
}

/** écart entre les deux points qui donnent la pente, en mètres */
const STEP = 0.05;
/** Modules dont la neige tassée peut atteindre ce rang. */
const nearby = (c: Course, s: number) => ({ kickers: c.kickers.filter((k) => s > k.lip - k.run - 5 && s < k.lip + k.knuckle + Math.max(22, k.landing + 2)), rails: c.rails.filter((r) => s > r.s0 - 5 && s < r.s1 + 9) });
/** Neige tassée par les passages : rampes, lips, réceptions, bords de rails. 0 = damage intact, 1 = granuleux. */
function wornAt(c: Course, { kickers, rails }: Pick<Course, 'kickers' | 'rails'>, u: number, s: number) {
  if (c.id !== 'snowpark') return 0;
  let w = 0;
  const spot = (du: number, ds: number, ru: number, before: number, after: number) => { const a = du / ru, b = ds < 0 ? ds / before : ds / after; w = Math.max(w, 1 - smooth(0.45, 1, Math.hypot(a, b))); };
  for (const k of kickers) {
    spot(u - k.u, s - k.lip, k.half + 1.6, k.run + 5, 3.5);
    spot(u - k.u, s - (k.lip + k.knuckle + 7), k.half + 2.2, 8, 15);
  }
  for (const r of rails) spot(c.centerX(s) + u - r.over(Math.min(Math.max(s, r.s0), r.s1)).x, s < r.s0 ? s - r.s0 : Math.max(0, s - r.s1), 2.6, 5, 9);
  return w;
}

/**
 * Niveaux de détail de la neige. `error` = écart de hauteur toléré, en mètres, choisi pour rester sous un pixel à partir de `from`.
 * `bend` = écart toléré sur la normale, `step` = plus longue maille le long de la piste.
 * Le premier sert sous les skis : 4 mm, invisible, mais il supprime déjà tout ce qui est plat. Le dernier n'est vu que dans les reflets.
 */
export const DETAIL = [
  { from: 0, error: 0.004, bend: 0.014, step: 3 }, { from: 42, error: 0.03, bend: 0.03, step: 7 }, { from: 140, error: 0.11, bend: 0.08, step: 18 }, { from: 320, error: 0.32, bend: 0.16, step: 40 },
  { from: Infinity, error: 0.7, bend: 0.4, step: 60 },
] as const;
/** niveau réservé aux reflets */
export const MIRRORED = DETAIL.length - 1;
/** longueur d'un morceau, en mètres */
const CHUNK = 28;

export interface Relief {
  position: Float32Array; normal: Int16Array; snow: Float32Array; index: Uint32Array;
  /** par niveau : premier indice de chaque morceau, puis la fin */
  ranges: number[][];
  chunks: Array<{ from: number; to: number; low: number; high: number; left: number; right: number }>;
}

/**
 * Maillage de la montagne, sans rien de graphique. Chaque sommet est posé sur `height()`, la même fonction que la physique.
 * Tous les niveaux de détail partagent les mêmes sommets, et les morceaux d'un niveau se suivent : une suite de morceaux se dessine en un seul appel.
 */
export function buildRelief(course: Course): Relief {
  const { centerX, halfWidth, height, normalAt } = course, cols = columns(course), all = rows(course), nc = cols.length, nr = all.length;
  const pos = new Float32Array(nr * nc * 3), nor = new Float32Array(nr * nc * 3), snow = new Float32Array(nr * nc * 4);
  const lips = new Set(course.kickers.map((k) => k.lip)), under = { ...GROOMED }, n = { x: 0, y: 1, z: 0 };
  for (let i = 0, p = 0, q = 0; i < nr; i++) {
    const s = all[i], c = centerX(s), hw = halfWidth(s), lip = lips.has(s), close = nearby(course, s);
    for (const u of cols) {
      const x = c + u;
      pos[p] = x; pos[p + 1] = height(x, -s); pos[p + 2] = -s;
      if (close.kickers.length) { normalAt(x, lip ? -(s - 0.01) : -s, n); nor[p] = n.x; nor[p + 1] = n.y; nor[p + 2] = n.z; }
      else {
        // loin des kickers, rien d'abrupt : la pente se lit entre ce point et deux voisins à quelques centimètres, sans refaire quatre fois le calcul
        const y = pos[p + 1], dx = (height(x + STEP, -s) - y) / STEP, dz = (height(x, -s + STEP) - y) / STEP, l = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
        nor[p] = -dx * l; nor[p + 1] = l; nor[p + 2] = -dz * l;
      }
      snow[q] = u; snow[q + 1] = hw; snow[q + 2] = wornAt(course, close, u, s);
      // hors piste, il n'y a que de la poudreuse
      snow[q + 3] = Math.abs(u) > hw + 1 ? 0 : course.surface(x, -s, under).ice;
      p += 3; q += 4;
    }
  }
  /** hors piste, derrière la lisière, l'œil est bien moins exigeant */
  const slack = cols.map((u) => (Math.abs(u) > 36 ? 5 : Math.abs(u) > 17 ? 2 : 1));
  /** le sommet `K` s'écarte-t-il trop de la droite qui joint `A` à `B` ? */
  const off = (A: number, B: number, K: number, t: number, d: (typeof DETAIL)[number], loose: number) => {
    const y = pos[A * 3 + 1] + (pos[B * 3 + 1] - pos[A * 3 + 1]) * t - pos[K * 3 + 1], e = d.error * loose, b = d.bend * loose;
    if (y > e || y < -e) return true;
    const x = nor[A * 3] + (nor[B * 3] - nor[A * 3]) * t - nor[K * 3];
    if (x > b || x < -b) return true;
    const z = nor[A * 3 + 2] + (nor[B * 3 + 2] - nor[A * 3 + 2]) * t - nor[K * 3 + 2];
    if (z > b || z < -b) return true;
    const w = snow[A * 4 + 2] + (snow[B * 4 + 2] - snow[A * 4 + 2]) * t - snow[K * 4 + 2], i = snow[A * 4 + 3] + (snow[B * 4 + 3] - snow[A * 4 + 3]) * t - snow[K * 4 + 3];
    return Math.abs(w) > d.bend * 3 || Math.abs(i) > d.bend * 4;
  };
  // morceaux : une suite de rangs, partagée par ses deux voisins au rang commun
  const cuts = [0];
  for (let i = 1; i < nr; i++) if (all[i] - all[cuts.at(-1)!] >= CHUNK && !lips.has(all[i]) && !lips.has(all[i - 1])) cuts.push(i);
  if (nr - 1 - cuts.at(-1)! < 6) cuts.pop();
  cuts.push(nr - 1);
  const everyCol = cols.map((_, j) => j);
  /** colonnes gardées de chaque rang, du plus fin au plus grossier : un niveau ne garde que des sommets du précédent */
  const kept: number[][] = Array.from({ length: nr }, () => everyCol);
  let keptRows: number[][] = cuts.slice(0, -1).map((a, c) => Array.from({ length: cuts[c + 1] - a + 1 }, (_, i) => a + i));
  const index: number[] = [], ranges: number[][] = [], seams: number[][] = [];
  DETAIL.forEach((d, level) => {
    keptRows = keptRows.map((list) => {
      const span = thin(list.length, (i) => all[list[i]], (a, b, k, t) => {
        const A = list[a] * nc, B = list[b] * nc, K = list[k] * nc;
        for (let j = 0; j < nc; j++) if (off(A + j, B + j, K + j, t, d, slack[j])) return true;
        return false;
      }, d.step);
      return span.map((i) => list[i]);
    });
    for (const list of keptRows) for (const r of list) {
      if (seams[r]) continue;
      const had = kept[r], base = r * nc;
      kept[r] = thin(had.length, (j) => cols[had[j]], (a, b, k, t) => off(base + had[a], base + had[b], base + had[k], t, d, slack[had[k]]), d.step * 3).map((j) => had[j]);
    }
    // aux deux bouts d'un morceau, tous les niveaux gardent les mêmes sommets : il se raccorde sans fente à un voisin plus détaillé
    if (level === 0) for (const c of cuts) seams[c] = kept[c];
    const starts: number[] = [];
    for (const list of keptRows) {
      starts.push(index.length);
      for (let i = 0; i < list.length - 1; i++) {
        const A = kept[list[i]], B = kept[list[i + 1]], a = list[i] * nc, b = list[i + 1] * nc;
        for (let j = 0, k = 0; j < A.length - 1 || k < B.length - 1; ) {
          const na = j < A.length - 1 ? A[j + 1] : Infinity, nb = k < B.length - 1 ? B[k + 1] : Infinity;
          if (na <= nb) { index.push(a + A[j], a + A[j + 1], b + B[k]); j++; }
          if (nb <= na) { index.push(a + A[j], b + B[k + 1], b + B[k]); k++; }
        }
      }
    }
    starts.push(index.length);
    ranges.push(starts);
  });
  // seuls les sommets utilisés partent vers la carte graphique
  const where = new Int32Array(nr * nc).fill(-1), used: number[] = [], packed = new Uint32Array(index.length);
  index.forEach((v, i) => { if (where[v] < 0) { where[v] = used.length; used.push(v); } packed[i] = where[v]; });
  const out: Relief = { position: new Float32Array(used.length * 3), normal: new Int16Array(used.length * 4), snow: new Float32Array(used.length * 4), index: packed, ranges, chunks: [] };
  used.forEach((v, i) => {
    out.position.set(pos.subarray(v * 3, v * 3 + 3), i * 3); out.snow.set(snow.subarray(v * 4, v * 4 + 4), i * 4);
    for (let k = 0; k < 3; k++) out.normal[i * 4 + k] = Math.round(nor[v * 3 + k] * 32767);
  });
  for (let c = 0; c < cuts.length - 1; c++) {
    let low = Infinity, high = -Infinity, left = Infinity, right = -Infinity;
    for (let v = cuts[c] * nc; v < (cuts[c + 1] + 1) * nc; v++) { const y = pos[v * 3 + 1], x = pos[v * 3]; low = Math.min(low, y); high = Math.max(high, y); left = Math.min(left, x); right = Math.max(right, x); }
    out.chunks.push({ from: all[cuts[c]], to: all[cuts[c + 1]], low, high, left, right });
  }
  return out;
}

/** Garde le moins de rangs possible : entre deux rangs gardés, tous les autres restent à moins de la tolérance de la ligne droite. */
export function thin(n: number, at: (i: number) => number, far: (a: number, b: number, k: number, t: number) => boolean, step: number) {
  const keep = [0];
  for (let a = 0; a < n - 1; ) {
    let b = a + 1;
    while (b + 1 < n && at(b + 1) - at(a) <= step) {
      let ok = true;
      for (let k = a + 1; k <= b && ok; k++) ok = !far(a, b + 1, k, (at(k) - at(a)) / (at(b + 1) - at(a)));
      if (!ok) break;
      b++;
    }
    keep.push(b); a = b;
  }
  return keep;
}
