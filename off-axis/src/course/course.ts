import { Profile, slopeFromKeys } from './profile.ts';
import { clamp, noise2, rad, sat, smooth } from './maths.ts';

/**
 * Repère : x vers la droite, y vers le haut, la piste descend vers -z.
 * `s` = -z est la distance horizontale depuis le départ. y = 0 au départ, soit 2920 m d'altitude.
 */
export const START_ALTITUDE = 2920;
export const START_S = 0;
export const FINISH_S = 1100;
export const S_MIN = -70;
export const S_MAX = 1330;

export interface Kicker {
  /** abscisse du lip */
  lip: number;
  /** longueur de la courbe d'envol */
  run: number;
  /** angle du lip au-dessus de l'horizontale, en degrés */
  lipDeg: number;
  /** demi-largeur de la face */
  half: number;
  /** hauteur de la table au-dessus de la piste nue */
  table: number;
  /** distance du lip à la cassure de réception */
  knuckle: number;
  /** distance sur laquelle la butte de réception rejoint la piste nue */
  landing: number;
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
export const KICKERS: readonly Kicker[] = [
  { lip: 320, run: 38, lipDeg: 25, half: 10.5, table: 9.4, knuckle: 61.5, landing: 94.8, approach: -6, flat: -2.4, slopes: [-15.7, -31, -41.2], hold: 69.5 },
  { lip: 532, run: 38, lipDeg: 29.5, half: 10.5, table: 10, knuckle: 75.7, landing: 68.9, approach: -3, flat: 1.5, slopes: [-14, -30.7, -36.4], hold: 62.2 },
  { lip: 766.3, run: 44, lipDeg: 27, half: 12.5, table: 7.9, knuckle: 80, landing: 110, approach: -6.6, flat: -0.7, slopes: [-25.1, -35.1, -39.9], hold: 47.5 },
];

/** Pentes de la piste nue (sans les kickers). C'est ici que se règlent la vitesse et le rythme. */
function baseKeys(): Array<[number, number]> {
  const k: Array<[number, number]> = [
    [S_MIN, -1], [6, -1.5],
    [18, -25.5], [62, -23],
    [104, -16.5], [146, -21.5], [188, -16.5], [250, -22.5],
    [278, KICKERS[0].approach],
  ];
  KICKERS.forEach((q, i) => {
    const kn = q.lip + q.knuckle, next = KICKERS[i + 1], [a, b, c] = q.slopes;
    k.push([q.lip - 8, q.approach], [q.lip + 6, q.flat], [kn - 7, q.flat], [kn + 9, a], [kn + 32, b], [kn + q.hold, c]);
    if (next) k.push([next.lip - next.run, next.approach]);
    // après le dernier saut : le mur, où l'on prend la vitesse de pointe
    else k.push([kn + q.hold + 20, -34.3], [1012, -34.3], [1057, -7]);
  });
  k.push([FINISH_S + 30, -3], [FINISH_S + 90, 3], [FINISH_S + 150, 14], [S_MAX, 16]);
  return k;
}

const base = new Profile(slopeFromKeys(baseKeys()), S_MIN, S_MAX);
const baseOrigin = base.y(START_S);
/** Hauteur de la piste nue sur son axe. */
export const baseHeight = (s: number) => base.y(s) - baseOrigin;

/** Primitive de l'intensité de courbure de la face : entrée progressive, arc, puis 4 derniers mètres droits. */
function kickerFace(k: Kicker) {
  const total = Math.tan(rad(k.lipDeg)) - Math.tan(rad(k.approach));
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

/** Hauteur ajoutée par les kickers sur leur axe : face, mur du lip, table, puis butte de réception. */
function kickerRise(s: number) {
  for (let i = 0; i < KICKERS.length; i++) {
    const k = KICKERS[i], d = s - (k.lip - k.run), w = s - k.lip;
    if (d <= 0 || w >= k.knuckle + k.landing) continue;
    if (w <= 0) return faces[i].y(d);
    const table = k.table * (1 - landingScale * landingFade.y(clamp((w - k.knuckle) / k.landing, 0, 1)));
    return w < WALL ? lipRise[i] + (table - lipRise[i]) * (w / WALL) : table;
  }
  return 0;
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
const kickerMask = (u: number, s: number) => {
  for (const k of KICKERS)
    if (s > k.lip - k.run && s < k.lip + k.knuckle + k.landing) {
      const h = kickerHalf(k, s);
      return 1 - smooth(h, h + flank(k, s), Math.abs(u));
    }
  return 0;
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

/**
 * LA fonction de hauteur. Le maillage, la physique, les traces, les arbres et la caméra passent tous par elle.
 */
export function height(x: number, z: number) {
  const s = -z, u = x - centerX(s);
  let y = baseHeight(s) + rollers(u, s) + outside(u, s);
  const m = kickerMask(u, s);
  if (m > 0) y += m * kickerRise(s);
  return y;
}

/** Bornes de dérivation qui ne traversent jamais un lip : la pente vue juste avant le bord est celle de la face. */
function sBounds(s: number, e: number): [number, number] {
  let a = s - e, b = s + e;
  for (const k of KICKERS)
    if (a < k.lip && b > k.lip) {
      if (s <= k.lip) b = k.lip;
      else a = k.lip;
      if (b - a < 1e-4) a = b - e;
    }
  return [a, b];
}

const E = 0.05;
export interface Vec3 { x: number; y: number; z: number }

/** Normale unitaire du terrain. */
export function normalAt(x: number, z: number, out: Vec3) {
  const [a, b] = sBounds(-z, E);
  const dhds = (height(x, -b) - height(x, -a)) / (b - a);
  const dhdx = (height(x + E, z) - height(x - E, z)) / (2 * E);
  // h(x, z) avec s = -z : dh/dz = -dh/ds
  const l = 1 / Math.hypot(dhdx, 1, dhds);
  out.x = -dhdx * l;
  out.y = l;
  out.z = dhds * l;
  return out;
}

export const altitudeAt = (y: number) => START_ALTITUDE + y;
/** Distance restante jusqu'à la ligne d'arrivée. */
export const distanceLeft = (s: number) => clamp(FINISH_S - s, 0, FINISH_S);
