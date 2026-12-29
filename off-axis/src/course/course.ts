import type { Rail } from './rail.ts';

export interface Vec3 { x: number; y: number; z: number }

/** Tremplin : face courbe, lip, table, puis butte de réception qui rejoint la piste nue. */
export interface Kicker {
  /** abscisse du lip */
  lip: number;
  /** décalage latéral du centre par rapport à l'axe de la piste */
  u: number;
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
  /** part du pop que rend ce lip : petite devant un rail, pour ne pas sauter par-dessus */
  pop?: number;
}

/** Frottements : la neige d'un park, molle et usée, freine bien plus que celle d'une piste de vitesse. */
export interface Snow {
  mu: number;
  /** traînée / masse debout, en schuss, puis en l'air */
  dragUp: number; dragTuck: number; dragAir: number;
}

/** Creux rempli d'eau de fonte : centre, demi-axes et niveau de l'eau. */
export interface Pool { s: number; halfU: number; halfS: number; level: number }

/**
 * Tout ce qui fait une piste. La physique, le maillage, la caméra, les traces et le décor ne connaissent que ça.
 *
 * Repère : x vers la droite, y vers le haut, la piste descend vers -z.
 * `s` = -z est la distance horizontale depuis le départ, `u` le décalage latéral par rapport à l'axe. y = 0 au départ.
 */
export interface Course {
  id: 'bigair' | 'snowpark';
  name: string;
  /** altitude du départ, en mètres */
  altitude: number;
  start: { s: number; u: number };
  finish: number;
  sMin: number;
  sMax: number;
  snow: Snow;
  /** poudreuse soulevée : 1 = neige damée ferme de Big Air, plus = neige molle */
  powder: number;
  /** vitesse de rotation en l'air : les petits sauts d'un park se tournent plus vite */
  spin: number;
  kickers: readonly Kicker[];
  rails: readonly Rail[];
  pond?: Pool;
  /** prise de vue : part de la hauteur d'écran occupée par le skieur (sol, air), hauteur de la caméra (sol, air), place du skieur sous le centre (sol, air) */
  view: { size: readonly [number, number]; low: readonly [number, number]; drop: readonly [number, number] };
  /** LA fonction de hauteur : le maillage, la physique, les traces, les arbres et la caméra passent tous par elle. */
  height(x: number, z: number): number;
  normalAt<T extends Vec3>(x: number, z: number, out: T): T;
  /** hauteur de la piste nue sur son axe */
  baseHeight(s: number): number;
  centerX(s: number): number;
  /** demi-largeur damée */
  halfWidth(s: number): number;
  netOffset(s: number): number;
  /** demi-largeur d'un kicker, qui s'élargit après le lip */
  kickerHalf(k: Kicker, s: number): number;
}

export const altitudeAt = (c: Course, y: number) => c.altitude + y;
/** Distance restante jusqu'à la ligne d'arrivée. */
export const distanceLeft = (c: Course, s: number) => Math.min(Math.max(c.finish - s, 0), c.finish);
