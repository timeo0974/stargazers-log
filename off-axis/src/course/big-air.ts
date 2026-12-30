import { Profile, slopeFromKeys } from './profile.ts';
import { clamp, noise2, rad, sat, smooth } from './maths.ts';
import type { Course, Kicker, Vec3 } from './course.ts';
import { blend, GROOMED, ICE, PACKED, POWDER, type IcePatch, type Snow } from './surface.ts';

/** BIG AIR : 1,1 km, 439 m de dénivelé, trois énormes kickers. */
export const START_S = 0;
export const FINISH_S = 1100;
export const S_MIN = -70;
export const S_MAX = 1330;

/** Un kicker de Big Air règle aussi la pente de la piste nue autour de lui. */
export interface BigKicker extends Kicker {
  /** pente de la piste nue sous la face, puis sous la table, en degrés */
  approach: number;
  flat: number;
  /** pente de la piste nue 9 m, 32 m et `hold` m après la cassure : elle se raidit comme la trajectoire */
  slopes: readonly [number, number, number];
  hold: number;
}

/**
 * Formes trouvées par recherche automatique, avec la vraie physique, pour six façons d'arriver : avec ou sans schuss, ou ralenti par les virages, et chaque fois avec ou sans pop.
 * Plus on saute loin, plus la neige est raide là où l'on tombe : c'est ce qui garde le choc sous 9 m/s partout.
 */
export const KICKERS: readonly BigKicker[] = [
  { lip: 345.1, u: 0, run: 38, lipDeg: 22.1, half: 10.5, table: 7.8, knuckle: 37.2, landing: 113.0, approach: -15.4, flat: -4.5, slopes: [-24.2, -39.2, -50.4], hold: 79.5 },
  { lip: 534.7, u: 0, run: 38, lipDeg: 23.9, half: 10.5, table: 12.1, knuckle: 42.1, landing: 111.2, approach: -14.2, flat: -4.2, slopes: [-21.6, -32.6, -46.8], hold: 75.6 },
  { lip: 722.7, u: 0, run: 44, lipDeg: 27.4, half: 12.5, table: 10.6, knuckle: 49.5, landing: 84.8, approach: -15.6, flat: -4.4, slopes: [-24.1, -39.1, -46.0], hold: 63.6 },
];

/** Pentes de la piste nue (sans les kickers). C'est ici que se règlent la vitesse et le rythme. */
function baseKeys(): Array<[number, number]> {
  const k: Array<[number, number]> = [
    [S_MIN, -1], [6, -1.5],
    [18, -15.5], [62, -8.3],
    [104, -9.0], [146, -11.1], [188, -7.8], [250, -55.0],
    [KICKERS[0].lip - KICKERS[0].run - 4, KICKERS[0].approach],
  ];
  KICKERS.forEach((q, i) => {
    const kn = q.lip + q.knuckle, next = KICKERS[i + 1], [a, b, c] = q.slopes;
    k.push([q.lip - 8, q.approach], [q.lip + 6, q.flat], [kn - 7, q.flat], [kn + 9, a], [kn + 32, b], [kn + q.hold, c]);
    if (next) k.push([next.lip - next.run, next.approach]);
    // après le dernier saut : le mur, où l'on prend la vitesse de pointe
    else k.push([kn + q.hold + 20, -20.3], [920, -20.3], [1057, -7]);
  });
  k.push([FINISH_S + 30, -3], [FINISH_S + 90, 3], [FINISH_S + 150, 14], [S_MAX, 16]);
  return k;
}

const bareSlope = slopeFromKeys(baseKeys());
const base = new Profile(bareSlope, S_MIN, S_MAX);
const baseOrigin = base.y(START_S);
/** Hauteur de la piste nue sur son axe. */
export const baseHeight = (s: number) => base.y(s) - baseOrigin;

/** Primitive de l'intensité de courbure de la face : entrée progressive, arc, puis 4 derniers mètres droits. */
function kickerFace(k: BigKicker) {
  // lipDeg est l'angle réel de la neige au bord : la piste nue s'aplatit déjà sous la face
  const total = Math.tan(rad(k.lipDeg)) - bareSlope(k.lip);
  const straight = 4, a = k.run - straight, ramp = a * 0.35, out = a * 0.12;
  const curv = (d: number) => {
    if (d <= 0 || d >= a) return 0;
    if (d < ramp) return smooth(0, ramp, d);
    if (d > a - out) return smooth(a, a - out, d);
    return 1;
  };
  const slope = new Profile(curv, 0, k.run, 0.25);
  const scale = total / slope.y(k.run);
  return new Profile((d) => slope.y(d) * scale, 0, k.run, 0.25);
}
const faces = KICKERS.map(kickerFace);
/** Hauteur du lip au-dessus de la piste nue. */
export const lipRise = KICKERS.map((k, i) => faces[i].y(k.run));
const WALL = 1.7;

/** Retour progressif de la butte de réception à la piste nue : presque linéaire, arrondi aux deux bouts. */
const landingFade = new Profile((t) => smooth(0, 0.16, t) * smooth(1, 0.72, t), 0, 1, 0.01);
const landingScale = 1 / landingFade.y(1);

/** Hauteur ajoutée par un kicker sur son axe : face, mur du lip, table, puis butte de réception. */
function kickerRise(i: number, s: number) {
  const k = KICKERS[i], d = s - (k.lip - k.run), w = s - k.lip;
  if (d <= 0 || w >= k.knuckle + k.landing) return 0;
  if (w <= 0) return faces[i].y(d);
  // juste derrière le lip, la table est toujours au moins 2 m plus bas que lui ; elle remonte ensuite vers la cassure
  const dip = Math.max(0, k.table - lipRise[i] + 2) * (1 - smooth(WALL, k.knuckle, w));
  const table = k.table * (1 - landingScale * landingFade.y(clamp((w - k.knuckle) / k.landing, 0, 1))) - dip;
  return w < WALL ? lipRise[i] + (table - lipRise[i]) * (w / WALL) : table;
}

/** Décalage latéral de l'axe de la piste : un S large dans la forêt, droit ensuite. */
export function centerX(s: number) {
  const t = (s - 28) / 232;
  if (t <= 0 || t >= 1) return 0;
  const w = Math.sin(Math.PI * t);
  return 17 * Math.sin(2 * Math.PI * t) * w * w;
}

/** Demi-largeur damée. */
export const halfWidth = (s: number) =>
  10 + 9 * smooth(8, 45, s) + 11 * smooth(215, 285, s) + 8 * smooth(FINISH_S - 40, FINISH_S + 20, s);
/** Le filet est posé juste après le bord damé. */
export const netOffset = (s: number) => halfWidth(s) + 1.6;

/** Masque latéral d'un kicker : face plate au centre, flancs raides, réception qui s'élargit. */
export function kickerHalf(k: Kicker, s: number) {
  return k.half + 5 * smooth(k.lip + 20, k.lip + k.knuckle + 20, s);
}
const flank = (k: Kicker, s: number) => 4.2 + 5 * smooth(k.lip + 20, k.lip + k.knuckle + 20, s);
/** Tous les kickers s'ajoutent : la fin d'une réception peut se fondre dans la face suivante, sans marche. */
const kickers = (u: number, s: number) => {
  let y = 0;
  for (let i = 0; i < KICKERS.length; i++) {
    const rise = kickerRise(i, s); if (!rise) continue;
    const k = KICKERS[i], h = kickerHalf(k, s); y += rise * (1 - smooth(h, h + flank(k, s), Math.abs(u)));
  }
  return y;
};

/** Ondulations très légères du damage. Nulles sur les kickers et les réceptions, qui doivent rester lisses. */
function rollers(u: number, s: number) {
  const w = smooth(26, 60, s) * (1 - smooth(225, 262, s));
  if (w <= 0) return 0;
  return w * (0.085 * Math.sin(s * 0.36 + 0.7 * Math.sin(s * 0.043)) + 0.05 * noise2(u * 0.11, s * 0.12));
}

/** Relief hors-piste : talus, versant montant à gauche, pente ouverte à droite, bosses de poudreuse. */
function outside(u: number, s: number) {
  const w = halfWidth(s), o = Math.abs(u) - w;
  if (o <= 0) return 0;
  const bank = 1.1 * smooth(0, 5, o);
  const wild = smooth(3, 22, o);
  const bumps = wild * (1.5 * noise2(u * 0.055, s * 0.055) + 0.55 * noise2(u * 0.17 + 9, s * 0.17));
  const far = Math.max(0, o - 5);
  const side = u < 0 ? 0.3 * far * sat(far / 30) : -0.1 * far * sat(far / 40);
  const ridge = wild * smooth(30, 160, o) * 9 * noise2(u * 0.012 + 3, s * 0.012);
  return bank + bumps + side + ridge;
}

/** LA fonction de hauteur de Big Air. */
export function height(x: number, z: number) {
  const s = -z, u = x - centerX(s);
  return baseHeight(s) + rollers(u, s) + outside(u, s) + kickers(u, s);
}

/** bornes trouvées par `sBounds` : appelé des centaines de fois par image, il ne crée aucun objet */
let lo = 0, hi = 0;
/** Bornes de dérivation qui ne traversent jamais un lip : la pente vue juste avant le bord est celle de la face. */
function sBounds(s: number, e: number) {
  let a = s - e, b = s + e;
  for (const k of KICKERS)
    if (a < k.lip && b > k.lip) {
      if (s <= k.lip) b = k.lip;
      else a = k.lip;
      if (b - a < 1e-4) a = b - e;
    }
  lo = a; hi = b;
}

const E = 0.05;

/** Normale unitaire du terrain. */
export function normalAt<T extends Vec3>(x: number, z: number, out: T) {
  sBounds(-z, E);
  const a = lo, b = hi;
  const dhds = (height(x, -b) - height(x, -a)) / (b - a);
  const dhdx = (height(x + E, z) - height(x - E, z)) / (2 * E);
  // h(x, z) avec s = -z : dh/dz = -dh/ds
  const l = 1 / Math.hypot(dhdx, 1, dhds);
  out.x = -dhdx * l;
  out.y = l;
  out.z = dhds * l;
  return out;
}

/** Plaques de glace à l'ombre des virages, d'un seul côté : on peut toujours les éviter. */
const PATCHES: readonly IcePatch[] = [{ s: 122, u: -8, ds: 15, du: 5 }, { s: 206, u: 9, ds: 17, du: 6 }, { s: 1012, u: -9, ds: 24, du: 6 }];
/** Neige damée du matin ; tassée sur les lips et les réceptions ; poudreuse hors piste. */
function surface(x: number, z: number, out: Snow) {
  const s = -z, u = x - centerX(s), w = halfWidth(s);
  Object.assign(out, GROOMED);
  for (const k of KICKERS) if (s > k.lip - 10 && s < k.lip + k.knuckle + 90) blend(out, PACKED, 0.5 * smooth(k.half + 4, k.half, Math.abs(u)) * Math.max(smooth(k.lip - 10, k.lip - 4, s) * smooth(k.lip + 3, k.lip, s), smooth(k.knuckle + k.lip, k.knuckle + k.lip + 12, s) * smooth(k.knuckle + k.lip + 90, k.knuckle + k.lip + 60, s)));
  for (const p of PATCHES) blend(out, ICE, iceAt(p, u, s));
  return blend(out, POWDER, smooth(w - 0.3, w + 0.9, Math.abs(u)));
}
/** 0 … 1 : cœur d'une plaque, aux bords découpés */
export function iceAt(p: IcePatch, u: number, s: number) {
  const a = (u - p.u) / p.du, b = (s - p.s) / p.ds, d = a * a + b * b;
  return d > 1.7 ? 0 : smooth(1, 0.72, Math.sqrt(d) + 0.16 * noise2(u * 0.7 + p.s, s * 0.35));
}

export const BIG_AIR: Course = {
  id: 'bigair', name: 'Big Air', altitude: 2920,
  start: { s: START_S, u: 0 }, finish: FINISH_S, sMin: S_MIN, sMax: S_MAX,
  surface, ice: PATCHES, fence: 'filet',
  view: { size: [0.25, 0.215], low: [1.32, 2.3], drop: [0.4, 0.2] },
  kickers: KICKERS, rails: [],
  powder: 1,
  // le creux juste après l'arrivée : quelques centimètres d'eau, posés sur la même hauteur que la neige
  pond: { s: 1160, halfU: 13.5, halfS: 10, level: height(centerX(1160), -1160) + 0.1 },
  height, normalAt, baseHeight, centerX, halfWidth, netOffset, kickerHalf,
};
