/** Niveaux de qualité. Tout se règle par des uniformes ou des tailles de cible : aucun shader n'est recompilé en cours de jeu. */
export interface Level {
  name: string;
  /** densité de pixels maximale */
  ratio: number;
  /** pas du relief en parallaxe de la neige, 0 = coupé */
  pom: number;
  /** nombre de cascades d'ombre, côté de chacune en pixels, lectures par pixel et par cascade */
  cascades: number; shadow: number; taps: number;
  /** distance jusqu'à laquelle les arbres sont dessinés en entier, en mètres : au-delà, des images plates */
  trees: number;
  /** part des distances de détail de la neige ; mobilier visible jusqu'à (m) ; montagnes en pleine finesse */
  relief: number; props: number; peaks: boolean;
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
  { name: 'minimal', ratio: 1, pom: 0, cascades: 1, shadow: 512, taps: 4, trees: 22, relief: 0.5, props: 260, peaks: false, smoke: 0, smokeRes: 0.25, blur: 0, rays: false, haze: false, mirror: 0 },
  { name: 'léger', ratio: 1.25, pom: 0, cascades: 2, shadow: 768, taps: 4, trees: 30, relief: 0.7, props: 340, peaks: true, smoke: 8, smokeRes: 0.25, blur: 0, rays: false, haze: false, mirror: 0.25 },
  { name: 'équilibré', ratio: 1.5, pom: 8, cascades: 2, shadow: 1024, taps: 4, trees: 42, relief: 1, props: 480, peaks: true, smoke: 12, smokeRes: 0.33, blur: 5, rays: true, haze: true, mirror: 0.5 },
  { name: 'élevé', ratio: 1.75, pom: 18, cascades: 3, shadow: 1536, taps: 8, trees: 60, relief: 1, props: 700, peaks: true, smoke: 20, smokeRes: 0.5, blur: 8, rays: true, haze: true, mirror: 1 },
  { name: 'ultra', ratio: 2, pom: 28, cascades: 3, shadow: 2048, taps: 8, trees: 60, relief: 1.25, props: 900, peaks: true, smoke: 32, smokeRes: 0.5, blur: 12, rays: true, haze: true, mirror: 2 },
];

/** Réglages de l'image en ce moment. */
export interface Now {
  trees: number; relief: number; props: number; peaks: boolean;
  /** pas du relief en parallaxe, et part de sa profondeur */
  pom: number; deep: number;
  smoke: number; veil: number;
  blur: number; smear: number;
  rays: number; haze: number;
  /** cascades d'ombre : 2,4 = deux entières, et la troisième à 40 % */
  cascades: number;
}
const LAG = 1.6, GLIDE = ['trees', 'relief', 'props', 'deep', 'veil', 'smear', 'rays', 'haze', 'cascades'] as const;
const goal = (l: Level): Now => ({ trees: l.trees, relief: l.relief, props: l.props, peaks: l.peaks, pom: l.pom, deep: l.pom > 0 ? 1 : 0, smoke: l.smoke, veil: l.smoke > 0 ? 1 : 0, blur: l.blur, smear: l.blur > 0 ? 1 : 0, rays: l.rays ? 1 : 0, haze: l.haze ? 1 : 0, cascades: l.cascades });

/** Passage d'un niveau à l'autre : tout ce qui se voit glisse en une seconde et demie au lieu de basculer d'une image à la suivante. */
export class Shift {
  readonly now: Now;
  private from: Now; private to: Now;
  private t = 1;
  constructor(l: Level) { this.now = goal(l); this.from = goal(l); this.to = goal(l); }

  /** @param soft pendant la descente ; sinon tout change d'un coup */
  go(l: Level, soft: boolean) {
    this.from = { ...this.now }; this.to = goal(l); this.t = soft ? 0 : 1;
    // le plus fin des deux nombres de pas pendant le passage : l'effet qui s'efface reste propre jusqu'au bout
    for (const k of ['pom', 'smoke', 'blur'] as const) this.now[k] = soft ? Math.max(this.now[k], this.to[k]) : this.to[k];
    this.apply();
  }
  get moving() { return this.t < 1; }
  step(dt: number) {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / LAG);
    this.apply();
  }
  private apply() {
    const { now, from, to } = this, k = this.t * this.t * (3 - 2 * this.t);
    for (let i = 0; i < GLIDE.length; i++) { const q = GLIDE[i]; now[q] = this.t >= 1 ? to[q] : from[q] + (to[q] - from[q]) * k; }
    now.peaks = k < 0.5 ? from.peaks : to.peaks;
    if (this.t >= 1) { now.pom = to.pom; now.smoke = to.smoke; now.blur = to.blur; }
  }
}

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
