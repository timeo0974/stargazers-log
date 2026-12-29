import { rad } from '../course/maths.ts';

/** Tous les réglages de sensation au même endroit. Unités : mètre, seconde, radian. */
export const HZ = 120;
export const DT = 1 / HZ;
export const G = 9.81;

export const GLIDE = {
  /** frottement neige-ski */
  mu: 0.015,
  /** traînée / masse, debout */
  dragUp: 0.0013,
  /** traînée / masse, en schuss */
  dragTuck: 0.0008,
  dragAir: 0.0023,
  /** au-delà de cette charge (en g), impossible de rester groupé : la face d'un kicker redresse le skieur */
  openLoad: 1.45,
  /** relance en pas de patineur à basse vitesse (m/s², puis seuil en m/s) */
  skate: 2.4,
  skateBelow: 4.5,
} as const;

export const CARVE = {
  maxLean: rad(56),
  maxLeanTuck: rad(37),
  /** pulsation du ressort d'inclinaison : ~0,3 s d'une carre à l'autre */
  leanFreq: 9.5,
  /** cap maximal par rapport à la ligne de pente */
  maxHeading: rad(84),
  /** au-dessous de cette vitesse, on pivote plus qu'on ne carve */
  pivotSpeed: 7,
  pivotRate: 1.7,
  /** temps de rattrapage du dérapage par les carres */
  gripTau: 0.055,
  /** prise latérale maximale, en multiple de l'appui */
  grip: 1.45,
  /** perte par arrachement de neige, carre à fond */
  plow: 0.055,
} as const;

export const SKID = {
  angle: rad(74),
  mu: 0.88,
  /** dérive latérale commandée pendant le dérapage (m/s²) */
  steer: 6,
  tau: 0.16,
} as const;

/** Les jambes gardent les skis au sol sur une bosse tant que le sol ne fuit pas plus vite que ça (m/s²). */
export const STICK = 7;

export const LEGS = {
  stiffness: 130,
  damping: 17,
  /** affaissement par m/s² d'appui au-delà de 1 g */
  load: 2.1,
  impact: 0.62,
  stand: 0.24,
  tuck: 0.74,
  brake: 0.4,
  air: 0.34,
} as const;
