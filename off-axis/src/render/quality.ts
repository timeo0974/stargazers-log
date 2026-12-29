/** Niveaux de qualité. Tout se règle par des uniformes ou des tailles de cible : aucun shader n'est recompilé en cours de jeu. */
export interface Level {
  name: string;
  /** densité de pixels maximale */
  ratio: number;
  /** pas du relief en parallaxe de la neige, 0 = coupé */
  pom: number;
  /** nombre de cascades d'ombre, côté de chacune en pixels, lectures par pixel et par cascade */
  cascades: number; shadow: number; taps: number;
  /** part de la distance à laquelle les arbres gardent tout leur détail */
  trees: number;
  /** pas de la fumée volumétrique, 0 = coupée ; part de la définition d'écran */
  smoke: number; smokeRes: number;
  /** échantillons du flou de mouvement, 0 = coupé */
  blur: number;
  rays: boolean;
  haze: boolean;
  /** faces du reflet redessinées par image (0,25 = une face toutes les quatre images) */
  mirror: number;
}
export const LEVELS: readonly Level[] = [
  { name: 'minimal', ratio: 1, pom: 0, cascades: 1, shadow: 512, taps: 4, trees: 0, smoke: 0, smokeRes: 0.25, blur: 0, rays: false, haze: false, mirror: 0 },
  { name: 'léger', ratio: 1.25, pom: 0, cascades: 2, shadow: 768, taps: 4, trees: 0.6, smoke: 8, smokeRes: 0.25, blur: 0, rays: false, haze: false, mirror: 0.25 },
  { name: 'équilibré', ratio: 1.5, pom: 8, cascades: 2, shadow: 1024, taps: 4, trees: 1, smoke: 12, smokeRes: 0.33, blur: 5, rays: true, haze: true, mirror: 0.5 },
  { name: 'élevé', ratio: 1.75, pom: 18, cascades: 3, shadow: 1536, taps: 8, trees: 1, smoke: 20, smokeRes: 0.5, blur: 8, rays: true, haze: true, mirror: 1 },
  { name: 'ultra', ratio: 2, pom: 28, cascades: 3, shadow: 2048, taps: 8, trees: 1, smoke: 32, smokeRes: 0.5, blur: 12, rays: true, haze: true, mirror: 2 },
];

/**
 * Qualité automatique : baisse d'un cran quand les images traînent, remonte prudemment.
 * Un niveau qui a échoué n'est plus retenté : pas de va-et-vient visible.
 */
export class Governor {
  level: number;
  /** niveau imposé par le joueur, ou null en automatique */
  forced: number | null = null;
  private slow = 0;
  private smooth = 0;
  private ceiling = LEVELS.length - 1;
  private skip = 0;
  private skipMs = 0;
  /** durée d'image visée, en ms */
  private target: number;
  private steady = 0;
  constructor(start: number, target: number) { this.level = start; this.target = target; }

  force(n: number | null) { this.forced = n; if (n !== null) this.level = n; else this.ceiling = LEVELS.length - 1; this.pause(); }
  /** à appeler après un changement de scène ou un onglet caché : ces images-là ne comptent pas */
  pause(images = 40) { this.skip = images; this.skipMs = 900; this.slow = this.smooth = this.steady = 0; }

  /** @param ms durée de l'image écoulée ; renvoie vrai si le niveau vient de changer */
  sample(ms: number) {
    if (this.forced !== null) return false;
    // onglet endormi : cette image ne dit rien de la machine
    if (ms > 4000) return false;
    if (this.skip > 0 && this.skipMs > 0) { this.skip--; this.skipMs -= ms; return false; }
    // un gel isolé compte, mais ne suffit pas à lui seul à changer de niveau
    ms = Math.min(ms, 450);
    // au plus bas et pourtant réglé sur 30 images pile : c'est l'appareil qui bride (économie d'énergie). Baisser ne sert à rien, on remonte.
    this.steady = this.level === 0 && this.target < 30 && Math.abs(ms - 33.3) < 2.5 ? this.steady + ms : 0;
    if (this.steady > 2500) { this.target = 33.4; this.ceiling = LEVELS.length - 1; this.pause(); return false; }
    const t = this.target;
    this.slow = Math.max(0, this.slow + (ms > t * 1.3 ? ms : -ms * 0.7));
    this.smooth = ms < t * 1.12 ? this.smooth + ms : Math.max(0, this.smooth - ms * 6);
    if (this.slow > 1300 && this.level > 0) { this.ceiling = this.level - 1; this.level--; this.pause(); return true; }
    if (this.smooth > 7000 && this.level < this.ceiling) { this.level++; this.pause(); return true; }
    return false;
  }
}
