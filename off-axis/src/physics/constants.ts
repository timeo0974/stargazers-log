import { rad } from '../course/maths.ts';

/** Tous les réglages de sensation au même endroit. Unités : mètre, seconde, radian. */
export const HZ = 120;
export const DT = 1 / HZ;
export const G = 9.81;

export const GLIDE = {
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
  air: 0.3,
  /** Espace maintenu */
  press: 0.92,
  group: 0.86,
  /** sur un rail : jambes fléchies, prêtes à amortir */
  slide: 0.46,
  /** jambes presque tendues juste avant de toucher */
  reach: 0.14,
} as const;

export const POP = {
  /** secondes de compression pour une charge complète */
  charge: 0.5,
  /** pop parfait : relâché dans cette fenêtre avant le lip (s) */
  window: 0.12,
  /** vitesse ajoutée par un pop parfait, perpendiculaire à la neige (m/s) */
  speed: 2.4,
  /** gain de vitesse de rotation d'un pop parfait */
  spin: 0.1,
  /** part gardée si l'on relâche trop tôt, puis si l'on est encore comprimé au lip */
  early: 0.25,
  late: 0.35,
  /** au-delà de ce délai avant le lip, relâcher fait un simple petit saut */
  reach: 0.8,
  /** petit saut hors kicker (m/s) */
  hop: 3,
} as const;

/** Rotations en l'air. Les vitesses sont en rad/s. */
export const AIR = {
  /** vrille corps groupé ; un pop parfait la porte à 321°/s */
  spin: rad(292),
  spinOpen: rad(185),
  flip: rad(240),
  /** touche de flip relâchée : freinage moyen du corps ouvert (1/s), et sa part qui dépend de la posture (debout = plus, tête en bas = moins) */
  openDrag: 2,
  openSpot: 0.7,
  /** vrille pendant une bascule (cork, bio, flatspin) */
  twist: rad(232),
  /** touche lâchée : vitesse du corps ouvert, qui s'éteint ensuite */
  drift: rad(110),
  driftTau: 0.6,
  driftEnd: rad(4),
  /** lissage des vitesses : 95 % en 0,15 s */
  ease: 0.05,
  brake: 0.2,
  corkTilt: 52,
  /** l'axe d'un cork ou d'un bio part un peu de côté : sans ça, la tête pointe vers la caméra et la bascule ne se voit plus */
  corkSide: rad(35),
  flatTilt: 75,
  /** A ou D gardé depuis le sol ne lance une vrille qu'après ce délai */
  grace: 0.18,
  /** … et seulement pour un vrai saut (s) */
  bigAir: 1.1,
  /** dépassement toléré avant de repartir pour un tour de plus */
  settle: rad(25),
  regrip: rad(60),
  /** W pressé dans ce délai avant le lip compte pour un bio (s) */
  fresh: 0.3,
  spinMemory: rad(90),
  /** part de la trajectoire suivie par l'axe du corps pendant une bascule, puis pendant une vrille */
  followFlip: 0.25,
  followSpin: 0.6,
  spring: 7,
  /** hauteur du centre de masse au-dessus des skis, debout puis groupé */
  mass: 0.95,
  massTight: 0.72,
  /** le corps s'ouvre à ce temps de la réception */
  open: 0.45,
} as const;

/** Aide à la réception : légère, et jamais pour un saut raté. */
export const AID = { time: 0.5, max: rad(20), flip: rad(25), rate: rad(62), lost: rad(50) } as const;

export const LAND = {
  perfect: rad(17),
  clean: rad(50),
  /** corps plus penché que ça par rapport à la neige : chute */
  lean: rad(55),
  /** corps plus penché que ça : la réception n'est plus parfaite */
  leanPerfect: rad(30),
  /** vitesse perdue par une réception de travers, au pire */
  scrub: 0.34,
  /** le choc ne coûte de la vitesse qu'au-delà de ça (m/s) */
  hard: 9,
} as const;

export const FALL = { tip: 0.36, slide: 1.12, total: 1.62, keep: 0.8, mu: 0.8, minSpeed: 9 } as const;

/** Glisse sur les rails, tubes et boxes. */
export const RAIL = {
  /** accroche : écart latéral maximal à l'axe, et enfoncement toléré à l'entrée (m) */
  catch: 0.35,
  sink: 0.03,
  /** aide à l'alignement sur la rampe : écart rattrapé (m) et poussée latérale maximale (m/s²), facile puis difficile */
  guide: [0.55, 0.4],
  lead: [1.7, 0.8],
  /** largeur des jambes de part et d'autre, et allonge des skis quand ils sont en travers */
  leg: 0.16,
  ski: 0.62,
  mu: 0.018,
  drag: 0.003,
  /** au-delà de cette durée, une touche ne rattrape plus l'équilibre : elle tourne les skis (s) */
  tap: 0.17,
  turn: rad(270),
  snap: rad(460),
  /** vrille en l'air après une sortie */
  spin: rad(305),
  /** quart de tour en l'air, avant de toucher le rail : ce sont les jambes qui tournent, pas tout le corps */
  seek: rad(620),
  /** balancement pris par mètre de décalage à l'accroche */
  lever: 0.7,
  push: rad(420),
  lost: rad(38),
  /** rappel (positif = le corps part), amortissement, petites secousses */
  easy: { pull: -9, damp: 4.5, wobble: rad(26) },
  hard: { pull: 7, damp: 0.7, wobble: rad(34) },
  /** sortie avec Espace (m/s), et écart latéral pour dégager le tube */
  pop: 3.2,
  aside: 1.5,
  /** choc de côté : au-delà de cette vitesse latérale, c'est la chute (m/s) */
  bump: 1.9,
  /** corps trop penché pour tenir sur un rail */
  lean: rad(45),
} as const;
