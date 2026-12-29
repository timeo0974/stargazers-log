/**
 * Les quatre neiges du jeu. Une seule physique pour les deux pistes : seule la neige sous chaque ski change.
 */
export interface Snow {
  /** frottement de la semelle, en part de l'appui */
  mu: number;
  /** freinage de la neige déplacée, en plus de l'air (1/m) */
  plow: number;
  /** prise des carres : force latérale maximale, en part de l'appui, carre à fond */
  grip: number;
  /** enfoncement d'un corps couché (m), et freinage du corps qui glisse */
  sink: number; body: number;
  /** part de chaque neige, pour le bruit, les traces et la couleur. Le reste est de la neige damée. */
  ice: number; powder: number; packed: number;
}
const snow = (mu: number, plow: number, grip: number, sink: number, body: number, ice = 0, powder = 0, packed = 0): Snow => ({ mu, plow, grip, sink, body, ice, powder, packed });

/** Neige damée du matin : rapide et accrocheuse. */
export const GROOMED = snow(0.04, 0, 1.85, 0.03, 0.62);
/** Plaque de glace : plus rapide encore, mais les carres n'y tiennent pas. */
export const ICE = snow(0.024, 0, 0.8, 0, 0.3, 1);
/** Poudreuse du bord de piste : les skis s'enfoncent, elle freine et amortit. */
export const POWDER = snow(0.1, 0.0042, 1.2, 0.16, 1.05, 0, 1);
/** Neige tassée par des centaines de passages, molle en fin de journée : elle colle un peu. */
export const PACKED = snow(0.07, 0, 1.7, 0.04, 0.7, 0, 0, 1);

export const SNOWS = { damée: GROOMED, glacée: ICE, poudreuse: POWDER, tassée: PACKED } as const;
const KEYS = Object.keys(GROOMED) as Array<keyof Snow>;

/** Passe `out` de sa neige actuelle vers `to`, à hauteur de `t` (0 … 1). */
export function blend(out: Snow, to: Snow, t: number) {
  if (t <= 0) return out;
  for (const k of KEYS) out[k] += (to[k] - out[k]) * t;
  return out;
}
/** Nom de la neige dominante. */
export const snowName = (s: Snow) => (s.ice > 0.5 ? 'glacée' : s.powder > 0.5 ? 'poudreuse' : s.packed > 0.5 ? 'tassée' : 'damée');

/** Plaque de glace : centre et demi-axes. Toujours sur une partie de la largeur, pour pouvoir l'éviter. */
export interface IcePatch { s: number; u: number; ds: number; du: number }
