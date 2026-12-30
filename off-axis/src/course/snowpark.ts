import type { Course, Kicker, Vec3 } from './course.ts';
import { lerp, noise2, rad, sat, smooth } from './maths.ts';
import { Profile, slopeFromKeys } from './profile.ts';
import { Rail } from './rail.ts';
import { iceAt } from './big-air.ts';
import { blend, GROOMED, ICE, PACKED, POWDER, type IcePatch, type Snow } from './surface.ts';

/** SNOWPARK : 700 m, neuf modules, deux lignes côte à côte. Facile à droite, difficile à gauche. */
const START_S = 0, FINISH_S = 700, S_MIN = -70, S_MAX = 840;
export const EASY = 4.5, HARD = -4.5;

export interface ParkKicker extends Kicker {
  /** rampe devant un rail : hauteur gagnée au lip. Elle finit presque à plat, pour poser les skis sur le tube au lieu de sauter par-dessus */
  ramp?: number;
}
const ramp = (lip: number, u: number, run: number, rise: number, lipDeg: number, half = 1.7): ParkKicker => ({ lip, u, run, lipDeg, half, table: 0.05, knuckle: 0.5, landing: 3, ramp: rise, pop: 0.55 });
/** Lips des quatre rampes qui mènent aux rails. */
const RAMPS = [64, 340, 466, 526] as const;
/** Kickers en neige taillée, dans l'ordre de la descente. */
export const PARK_KICKERS: readonly ParkKicker[] = [
  // 1. rail d'entrée
  ramp(RAMPS[0], EASY, 8, 0.5, -2.8), ramp(RAMPS[0], HARD, 9, 0.7, -1.8),
  // 3. petit kicker
  { lip: 188, u: EASY, run: 11, lipDeg: 13, half: 3.1, table: 1.0, knuckle: 5, landing: 16 },
  { lip: 188, u: HARD, run: 12, lipDeg: 17, half: 2.8, table: 1.3, knuckle: 6, landing: 17 },
  // 4. kicker moyen
  { lip: 256, u: EASY, run: 14, lipDeg: 17, half: 3.4, table: 1.6, knuckle: 7.5, landing: 22 },
  { lip: 256, u: HARD, run: 16, lipDeg: 22, half: 3.1, table: 2.1, knuckle: 9, landing: 25 },
  // 5. tube
  ramp(RAMPS[1], EASY, 10, 0.72, -2.8, 2), ramp(RAMPS[1], HARD, 11, 0.95, -1.8, 1.8),
  // 7. rail incliné
  ramp(RAMPS[2], EASY, 9, 0.6, -3.6), ramp(RAMPS[2], HARD, 9.5, 0.8, -1.8),
  // 8. box
  ramp(RAMPS[3], EASY, 7.5, 0.45, -2.8, 2.2), ramp(RAMPS[3], HARD, 8, 0.6, 3, 1.8),
  // 9. kicker final
  { lip: 602, u: EASY, run: 17, lipDeg: 19, half: 3.8, table: 2.0, knuckle: 11, landing: 30 },
  { lip: 602, u: HARD, run: 20, lipDeg: 24.3, half: 3.4, table: 2.8, knuckle: 13, landing: 34 },
];
/** 2 et 6 : bosses sur toute la largeur. Centre, demi-longueur, hauteur. */
export const BUMPS = [{ s: 126, half: 12, h: 1.25 }, { s: 398, half: 10.5, h: 0.95 }, { s: 420, half: 10.5, h: 1.05 }] as const;

/** Pentes de la piste nue, en degrés. */
const KEYS: ReadonlyArray<readonly [number, number]> = [
  [S_MIN, -1], [5, -1.5], [15, -15], [36, -12], [50, -7], [68, -6], [77, -10.5], [90, -10], [106, -8.6], [146, -8.6], [172, -7.4], [191, -5.8],
  [200, -13.5], [212, -13.5], [228, -9], [242, -7.4], [262, -5.8], [274, -17.5], [288, -17.5], [304, -9.4], [326, -7.6], [343, -6.8], [353, -10.4], [368, -10.4], [384, -8], [434, -8],
  [456, -6.8], [465, -6.7], [476, -12.8], [490, -12.3], [504, -8.4], [518, -6.6], [533, -6.6], [541, -10.2], [556, -10.7], [574, -10.2], [584, -7.2], [608, -5.8],
  [619, -23.5], [648, -28], [666, -12], [690, -6], [FINISH_S + 20, -3], [FINISH_S + 60, 4], [FINISH_S + 100, 13], [S_MAX, 15],
];
const base = new Profile(slopeFromKeys(KEYS), S_MIN, S_MAX, 0.25);
const origin = base.y(START_S);
const baseHeight = (s: number) => base.y(s) - origin;

/** L'axe glisse de quelques mètres entre les modules : il faut se replacer, jamais pendant un module. */
export const centerX = (s: number) => -EASY + 4.5 * smooth(286, 322, s) - 5 * smooth(430, 456, s) + 3.5 * smooth(546, 576, s);
const halfWidth = (s: number) => 13 + 2.5 * smooth(150, 190, s) - 1.5 * smooth(360, 430, s) + 5 * smooth(FINISH_S - 50, FINISH_S + 10, s);
const netOffset = (s: number) => halfWidth(s) + 1.6;

/** Courbe d'envol : entrée progressive, arc, puis un dernier mètre droit. Une rampe de rail monte, puis s'aplatit. */
function face(k: ParkKicker) {
  const total = Math.tan(rad(k.lipDeg)) - (base.y(k.lip) - base.y(k.lip - 1));
  if (k.ramp) return new Profile((d) => { const t = d / k.run; return d <= 0 ? 0 : (6 * k.ramp! * t * (1 - t)) / k.run + total * (3 * t * t - 2 * t); }, 0, k.run, 0.1);
  const a = k.run - Math.min(1.2, k.run * 0.15), rise = a * 0.4, out = a * 0.12;
  const slope = new Profile((d) => (d <= 0 || d >= a ? 0 : d < rise ? smooth(0, rise, d) : d > a - out ? smooth(a, a - out, d) : 1), 0, k.run, 0.1);
  const scale = total / slope.y(k.run);
  return new Profile((d) => slope.y(d) * scale, 0, k.run, 0.1);
}
const faces = PARK_KICKERS.map(face), rises = PARK_KICKERS.map((k, i) => faces[i].y(k.run));
const WALL = 0.55;
/** Hauteur ajoutée par un kicker sur son axe. */
function riseOf(i: number, s: number) {
  const k = PARK_KICKERS[i], w = s - k.lip;
  if (w <= -k.run || w >= k.knuckle + k.landing) return 0;
  if (w <= 0) return faces[i].y(w + k.run);
  const t = (w - k.knuckle) / k.landing, table = k.table * (1 - smooth(0, 1, t));
  return w < WALL ? rises[i] + (table - rises[i]) * (w / WALL) : table;
}
const spread = (k: ParkKicker, s: number) => (k.ramp ? 0 : 3 * smooth(k.lip + 2, k.lip + k.knuckle + 8, s));
export const kickerHalf = (k: Kicker, s: number) => k.half + spread(k, s);

/** Neige taillée à la pelle : dessus net, flancs raides et irréguliers. */
function carved(u: number, s: number) {
  let y = 0;
  for (let i = 0; i < PARK_KICKERS.length; i++) {
    const k = PARK_KICKERS[i], w = s - k.lip;
    if (w <= -k.run || w >= k.knuckle + k.landing) continue;
    const v = Math.abs(u - k.u), side = u < k.u ? 1 : 2, soft = smooth(0, k.knuckle + k.landing * 0.6, w);
    const half = kickerHalf(k, s);
    // assez loin sur le côté pour que le flanc n'arrive jamais jusque-là : inutile de calculer sa forme
    if (v >= half + 1.2 + 2.6 * soft) continue;
    // le bord ondule, et le flanc s'éboule par paquets
    const edge = half + (0.11 * noise2(s * 0.8, side * 9 + k.lip) + 0.05 * noise2(s * 2.6, side * 5 + k.lip)) * (1 - soft);
    const flank = 0.75 + 0.22 * noise2(s * 1.1 + 40, side * 3 + k.lip) + 2.6 * soft;
    if (v >= edge + flank) continue;
    const m = 1 - smooth(edge, edge + flank, v);
    const crumble = 0.34 * m * (1 - m) * 4 * noise2(s * 1.6 + k.lip, u * 2.3) * (1 - soft);
    y = Math.max(y, m * riseOf(i, s) + crumble * sat(riseOf(i, s) / 1.2));
  }
  // deux kickers côte à côte : derrière les tables, une seule réception, sans marche entre les deux lignes
  for (let i = 0; i < PARK_KICKERS.length; i += 2) {
    const k = PARK_KICKERS[i], w = s - k.lip;
    if (k.ramp || w <= 1 || w >= k.knuckle + 40 || Math.abs(u) >= EASY) continue;
    y = lerp(y, lerp(riseOf(i + 1, s), riseOf(i, s), smooth(-2.4, 1.6, u)), smooth(1, k.knuckle * 0.7, w));
  }
  return y;
}

/** Bosses du parcours, moins hautes au bord. */
function bumps(u: number, s: number) {
  let y = 0;
  for (const b of BUMPS) {
    const t = (s - b.s) / b.half;
    if (Math.abs(t) < 1) y += b.h * Math.cos((t * Math.PI) / 2) ** 2 * (1 + 0.12 * noise2(u * 0.16, b.s));
  }
  return y * (1 - 0.5 * smooth(halfWidth(s) - 3, halfWidth(s) + 2, Math.abs(u)));
}

/** Neige travaillée : jamais un plan. Presque lisse sur les faces, pour que le décollage reste franc. */
function waves(u: number, s: number) {
  let calm = smooth(16, 42, s);
  for (const k of PARK_KICKERS) if (s > k.lip - k.run - 7 && s < k.lip + 9) calm *= 1 - 0.85 * smooth(k.lip - k.run - 7, k.lip - k.run + 1, s) * (1 - smooth(k.lip + 1, k.lip + 9, s)) * (1 - smooth(k.half + 0.5, k.half + 3, Math.abs(u - k.u)));
  return calm * (0.11 * noise2(u * 0.13 + 7, s * 0.085) + 0.05 * noise2(u * 0.31, s * 0.21 + 3) + 0.011 * noise2(u * 0.9, s * 0.7));
}

/** Bords de piste : bourrelet poussé par la dameuse, puis poudreuse. Versant à gauche, vallée à droite. */
function outside(u: number, s: number) {
  const o = Math.abs(u) - halfWidth(s);
  if (o <= 0) return 0;
  const wild = smooth(2, 16, o), far = Math.max(0, o - 4);
  const bumps = wild * (1.2 * noise2(u * 0.06 + 50, s * 0.06) + 0.5 * noise2(u * 0.19 + 9, s * 0.19));
  const side = u < 0 ? 0.24 * far * sat(far / 26) : -0.13 * far * sat(far / 36);
  return 0.8 * smooth(0, 3.4, o) + bumps + side + wild * smooth(26, 140, o) * 10 * noise2(u * 0.012 + 13, s * 0.012);
}

function height(x: number, z: number) {
  const s = -z, u = x - centerX(s);
  return baseHeight(s) + bumps(u, s) + waves(u, s) + outside(u, s) + carved(u, s);
}

/** Dérivation qui ne traverse jamais un lip : juste avant le bord, la pente est celle de la face. */
let lo = 0, hi = 0;
function lipBounds(s: number, u: number, e: number) {
  let a = s - e, b = s + e;
  for (const k of PARK_KICKERS)
    if (a < k.lip && b > k.lip && Math.abs(u - k.u) < k.half + 1.4) {
      if (s <= k.lip) b = k.lip; else a = k.lip;
      if (b - a < 1e-4) a = b - e;
    }
  lo = a; hi = b;
}
const E = 0.05;
function normalAt<T extends Vec3>(x: number, z: number, out: T) {
  lipBounds(-z, x - centerX(-z), E);
  const a = lo, b = hi;
  const ds = (height(x, -b) - height(x, -a)) / (b - a), dx = (height(x + E, z) - height(x - E, z)) / (2 * E), l = 1 / Math.hypot(dx, 1, ds);
  out.x = -dx * l; out.y = l; out.z = ds * l;
  return out;
}

// --- rails : posés sur la neige qui vient d'être définie
const xAt = (s: number, u: number) => centerX(s) + u;
const snow = (s: number, u: number) => height(xAt(s, u), -s);
/** Du niveau du lip, avec une pente au début et une à la fin, en degrés : droit, plongeant ou arqué. */
function rail(id: string, kind: 'tube' | 'box', easy: boolean, lip: number, length: number, [d0, d1]: readonly [number, number], radius: number, half = 0) {
  const u = easy ? EASY : HARD, s0 = lip + 0.45, y0 = snow(lip, u) - 0.03, a = Math.tan(rad(d0)), b = Math.tan(rad(d1)), x0 = xAt(s0, u);
  return new Rail({ id, kind, easy, radius, half, s0, s1: s0 + length, x: () => x0, top: (s) => { const d = s - s0; return y0 + a * d + ((b - a) * d * d) / (2 * length); } });
}
export const RAILS: readonly Rail[] = [
  rail('entrée facile', 'tube', true, RAMPS[0], 8, [-5, -6], 0.2), rail('entrée difficile', 'tube', false, RAMPS[0], 9, [-4, -5], 0.11),
  rail('tube facile', 'tube', true, RAMPS[1], 10.5, [-5, -6], 0.3), rail('tube principal', 'tube', false, RAMPS[1], 12, [-4, -5], 0.3),
  rail('incliné facile', 'tube', true, RAMPS[2], 9.5, [-6, -13], 0.24), rail('incliné difficile', 'tube', false, RAMPS[2], 12, [-4, -16], 0.14),
  rail('box large', 'box', true, RAMPS[3], 9, [-5, -7], 0.16, 0.75), rail('box arquée', 'box', false, RAMPS[3], 9.5, [1, -13], 0.12, 0.28),
];

/** Plaques lustrées par les passages, entre deux modules, au milieu : les deux lignes passent à côté. */
const PATCHES: readonly IcePatch[] = [{ s: 158, u: 0, ds: 12, du: 2.1 }, { s: 312, u: 0.5, ds: 11, du: 2 }, { s: 654, u: -6, ds: 16, du: 3 }];
/** Fin de journée : neige tassée partout, encore un peu damée au départ, poudreuse au bord. */
function surface(x: number, z: number, out: Snow) {
  const s = -z, u = x - centerX(s), w = halfWidth(s);
  Object.assign(out, PACKED);
  blend(out, GROOMED, smooth(26, 10, s));
  for (const p of PATCHES) blend(out, ICE, iceAt(p, u, s));
  return blend(out, POWDER, smooth(w - 0.3, w + 0.9, Math.abs(u)));
}

export const SNOWPARK: Course = {
  id: 'snowpark', name: 'Snowpark', altitude: 2140,
  start: { s: START_S, u: EASY }, finish: FINISH_S, sMin: S_MIN, sMax: S_MAX,
  surface, ice: PATCHES, fence: 'corde',
  powder: 2,
  // plus haute que sur Big Air : le module suivant reste visible par-dessus le skieur
  view: { size: [0.205, 0.19], low: [2.75, 2.9], drop: [0.02, 0.04] },
  kickers: PARK_KICKERS, rails: RAILS,
  height, normalAt, baseHeight, centerX, halfWidth, netOffset, kickerHalf,
};
/** Hauteur du lip au-dessus de la piste nue. */
export const parkRise = rises;
