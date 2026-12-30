import { rad } from '../course/maths.ts';

/** Tous les réglages de sensation au même endroit. Unités : mètre, seconde, radian. */
export const HZ = 120;
export const DT = 1 / HZ;
export const G = 9.81;

/** Air : une seule traînée pour les deux pistes. Force / masse / v², en 1/m. */
export const DRAG = {
  /** debout : 100 km/h de vitesse limite sur 20° de neige damée */
  up: 0.0039,
  /** en schuss : 137 km/h sur la même pente */
  tuck: 0.00205,
  /** en vol */
  air: 0.003,
} as const;

export const GLIDE = {
  /** au-delà de cette charge (en g), impossible de rester groupé : la face d'un kicker redresse le skieur */
  openLoad: 1.45,
  /** relance en pas de patineur à basse vitesse (m/s², puis seuil en m/s) */
  skate: 2.4,
  skateBelow: 7,
  /** au pas contre un flanc, cap gardé par rapport à la ligne de pente (rad) */
  along: 0.45,
} as const;

export const CARVE = {
  maxLean: rad(56),
  maxLeanTuck: rad(37),
  /** pulsation du ressort d'inclinaison : ~0,35 s d'une carre à l'autre, et vitesse de bascule maximale */
  leanFreq: 9.2,
  leanRate: 6.2,
  /** rayon de coupe des skis (m) : à plat, c'est le virage le plus court qu'ils savent tailler. Plus la carre est prise, plus il raccourcit */
  sidecut: 17,
  /** au-delà de ce que la coupe permet, le skieur peut encore serrer un peu, en dérapant */
  over: 1.35,
  /** cap maximal par rapport à la ligne de pente */
  maxHeading: rad(84),
  /** au-dessous de cette vitesse, on pivote plus qu'on ne carve */
  pivotSpeed: 7,
  pivotRate: 1.7,
  /** temps de rattrapage du dérapage par les carres */
  gripTau: 0.055,
  /** part de la prise qui reste ski à plat ; la carre donne tout à partir de cet angle */
  flat: 0.5,
  bite: rad(45),
  /** les skis vibrent à grande vitesse et tiennent moins bien : début, étendue (m/s), et perte au pire */
  chatter: [22, 26, 0.3],
  /** neige arrachée, carre à fond, et supplément quand le virage n'est pas celui que les skis taillent */
  plow: 0.068,
  smear: 1.5,
  /** angulation : les skis prennent un peu plus de carre que le corps ne penche */
  angle: 1.12,
  /** angle de dérapage au-delà duquel les skis ne tournent plus davantage */
  drift: rad(38),
} as const;

/** Rebond : l'appui d'un virage est rendu au changement de carre, si le rythme est bon. */
export const REBOUND = {
  /** durée d'un virage qui rend le plus (s), et tolérance */
  beat: 0.75, spread: 0.45,
  /** allègement (s), part de l'appui rendue, gain de vitesse (m/s) */
  time: 0.17, light: 0.55, gain: 0.16,
} as const;

export const SKID = {
  angle: rad(74),
  mu: 0.88,
  /** dérive latérale commandée pendant le dérapage (m/s²) */
  steer: 6,
  tau: 0.16,
  /** le corps se penche vers l'amont pour tenir sur ses carres */
  lean: rad(20),
} as const;

/** Équilibre : le centre de masse au-dessus des skis, tenu par des muscles qui ont une limite. */
export const BALANCE = {
  /** hauteur du centre de masse (m) */
  height: 1,
  /** raideur et amortissement de la correction */
  pull: 62, damp: 13,
  /** au-delà, le corps est couché : c'est la chute (rad) */
  lost: rad(43),
  /** à partir de là, le rattrapage se voit : bras, ski levé, buste */
  show: rad(7),
  /** durée minimale entre la perte d'équilibre et la chute (s) */
  fight: 0.42,
  /** part du virage que le corps subit : entrée et sortie brusques, puis carres qui lâchent */
  turn: 0.9, lack: 1.35,
  /** correction d'une touche du bon côté (rad/s²) */
  steer: 2.6,
} as const;

/**
 * Aides. Elles corrigent plus ou moins ; la neige, la gravité et l'air sont les mêmes partout.
 */
export type AidLevel = 'assiste' | 'normal' | 'realiste';
export interface Aid {
  name: string;
  /** en l'air, une touche peut lancer une rotation. Sinon, elle s'arme sur la neige */
  launch: boolean;
  /** force des jambes et du buste pour se rattraper (rad/s²) */
  hold: number;
  /** part d'un choc ou d'un écart qui arrive jusqu'au corps */
  felt: number;
  /** corps penché de côté absorbé par les chevilles et les genoux à la réception (rad). D'avant en arrière, les jambes en absorbent plus */
  give: number;
  /** aide sur la vrille et sur la bascule avant la réception (rad), et sa vitesse (rad/s) */
  yaw: number; flip: number; rate: number;
  /** touches lâchées, le skieur s'ouvre ou se regroupe de lui-même si sa bascule ne rate le tour que de tant (rad). Seule la posture agit : le moment cinétique ne change pas */
  spot: number;
  /** flip sans vrille : part de la vrille parasite qui reste, une fois l'axe tenu avec les bras */
  wobble: number;
  /** part de la trajectoire que le corps suit tout seul en l'air : 1 = il se présente toujours bien */
  follow: number;
  /** part de la pente d'arrivée à laquelle les jambes préparent les skis */
  fit: number;
  /** les carres pardonnent une faute */
  edge: number;
  /** alignement devant les rails, et équilibre dessus */
  rail: number;
  /** temps pour se remettre debout après une chute (s) */
  up: number;
  /** petit choc (moins de 5 m/s) : skis de travers acceptés jusque-là, le dérapage les ramène (rad) */
  across: number;
}
export const AIDS: Record<AidLevel, Aid> = {
  assiste: { name: 'Assisté', launch: true, hold: 8, felt: 0.42, give: rad(16), yaw: rad(20), flip: rad(25), rate: rad(62), spot: 0, wobble: 0, follow: 1, fit: 0, edge: 0.15, rail: 1, up: 0.5, across: rad(80) },
  normal: { name: 'Normal', launch: false, hold: 5.6, felt: 0.8, give: rad(11), yaw: rad(14), flip: rad(12), rate: rad(48), spot: rad(48), wobble: 0.1, follow: 1, fit: 0.7, edge: 0.7, rail: 1, up: 0.7, across: rad(58) },
  realiste: { name: 'Réaliste', launch: false, hold: 4.2, felt: 1, give: rad(7), yaw: 0, flip: 0, rate: 0, spot: rad(24), wobble: 0.5, follow: 0.9, fit: 0.45, edge: 1, rail: 0.6, up: 0.85, across: rad(50) },
};
export const AID_LEVELS = Object.keys(AIDS) as AidLevel[];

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
  /** un pop relâché dans ce délai avant le lip lance toujours la rotation armée, même si les skis quittent la face un peu trop tôt (s) */
  keep: 0.35,
  /** pendant ce temps après l'envol, retoucher la neige à moins de `soft` m/s n'est qu'un frôlement */
  graze: 0.25, soft: 4,
  /** avant le bord, retoucher la face jusqu'à tant de secondes après, à moins de tant de m/s, ne fait rien perdre : on est encore sur le kicker */
  again: 0.6, firm: 7,
} as const;

/** Rotations en l'air. Les vitesses sont en rad/s. */
export const AIR = {
  /** vrille corps groupé ; un pop parfait la porte à 321°/s */
  spin: rad(288),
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
  /** Assisté : S pressé dans ce délai avant le bord est un backflip, plus tôt c'est un freinage (s) */
  freshBack: 0.4,
  /** Assisté : une touche encore tenue après ce délai pilote la rotation ; lâchée avant, l'élan armé file tout seul (s) */
  commit: 0.3,
  /** Assisté : sur un saut plus court que ça (s), le skieur tourne plus vite d'autant, jusqu'à ce facteur. Sans ça, un petit kicker ne laisse pas le temps d'un tour */
  full: 2.1, quick: 1.8,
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

/** Aide à la réception : quand elle agit, et l'écart au-delà duquel elle renonce. */
export const AID = { time: 0.5, max: rad(20), flip: rad(25), rate: rad(62), lost: rad(46) } as const;

/**
 * Rotation libre : moments d'inertie d'un skieur équipé (kg·m²), corps ouvert puis groupé.
 * Se grouper divise l'inertie, donc accélère la rotation ; le moment cinétique, lui, ne change pas.
 */
export const INERTIA = { flip: [19, 7.6], twist: [5.2, 2.9] } as const;
/** Élan qu'on peut armer sur la neige, à fond (kg·m²/s). */
export const ARM = {
  spin: 19, flip: 28.4,
  /** armé à deux, chacun en donne moins. Vers l'avant, la bascule entraîne déjà la vrille : le bio en demande moins */
  corkSpin: 19.2, corkFlip: 21.6, bioSpin: 11.6, bioFlip: 23,
  /** compression nécessaire pour armer à fond, et retour quand la touche est lâchée (s) */
  time: 0.55, lose: 0.14,
  /** W ou S pressé jusqu'à tant de secondes avant Espace compte encore : au-delà, c'était pour le schuss ou le freinage */
  fresh: 0.35,
  /** Espace lâché trop tôt : l'élan tient encore si sa touche reste tenue et que le lip est à moins de tant de secondes, vu de tant de mètres avant le kicker */
  keep: 2.5, far: 60,
  /** écart toléré entre S et Espace pressés « ensemble » devant un kicker, avant que S ne freine (s) */
  chord: 0.2,
  /** part libérée sans pop, puis avec un pop parfait */
  weak: 0.6,
  /** virage encore possible pendant l'armement */
  steer: 0.12,
  /** sans rotation : les jambes peuvent se décaler de tant, le buste part en face (rad) */
  shift: rad(38), shiftTau: 0.13,
  /** W ou S sans rotation : le corps corrige son assiette (rad, rad/s) */
  trim: rad(32), trimRate: rad(75),
} as const;

export const LAND = {
  perfect: rad(17),
  clean: rad(50),
  /** Assisté, petit kicker : la vitesse et le choc sont faibles, on accepte des skis de travers d'autant de plus, et un corps un peu plus penché (rad) */
  short: rad(20),
  /** corps plus penché que ça par rapport à la neige : chute */
  lean: rad(55),
  /** corps plus penché que ça : la réception n'est plus parfaite */
  leanPerfect: rad(30),
  /** vitesse perdue par une réception de travers, au pire */
  scrub: 0.34,
  /** le choc ne coûte de la vitesse qu'au-delà de ça (m/s) ; au-delà du second, les jambes lâchent */
  hard: 9, crush: 14.5,
  /** le choc fait tourner un corps de travers (1/m), et la rotation restante continue en partie */
  kick: 0.3, carry: 0.26,
  /** marge en plus d'avant en arrière (rad) */
  sagittal: rad(13),
  /** skis de travers : la neige retient les pieds, le corps continue (rad/s) */
  trip: 3.2,
} as const;

/** Chute : à quelle vitesse et au bout de combien de temps on se relève. */
export const FALL = {
  /** 20 km/h */
  rise: 5.5,
  /** un ski perdu : il faut presque s'arrêter pour le remettre (m/s de moins, par ski) */
  fetch: 1.4,
  /** le corps ne roule presque plus (rad/s) */
  calm: 3.4,
  /** il plante mains et skis pour s'arrêter de rouler : à force, il se relève même en tournant encore un peu (rad/s par s) */
  tame: 4,
  /** en Assisté, temps à terre après lequel on est aidé à se relever (s) */
  help: 1.4,
  /** corps posé depuis au moins tant (s) */
  rest: 0.2,
  /** au plus : une chute interminable est abrégée */
  max: 9,
} as const;

/** Filet : au-dessus de cette hauteur on passe par-dessus (m). Violence du choc : simple choc en dessous, chute au-dessus (m/s). `slow` : 15 km/h, jamais de chute en dessous. */
export const NET = { height: 1.4, crash: 4.84, along: 0.16, slow: 15 / 3.6 } as const;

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
  spin: rad(381),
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
