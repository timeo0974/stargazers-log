import { clamp, sat, smooth } from '../course/maths.ts';
import { BALANCE, DT, G, type Aid } from './constants.ts';

const { height: H, pull, damp, lost, show, fight } = BALANCE;

/**
 * Centre de masse par rapport aux skis : un pendule inversé, à gauche-droite et avant-arrière.
 * La gravité l'entraîne d'autant plus vite qu'il penche ; les muscles le ramènent, mais leur force a une limite.
 * Tout le reste en découle : un petit écart se rattrape sans effort, un grand demande un vrai combat, un trop grand est une chute.
 */
export class Balance {
  /** écart du corps par rapport à l'équilibre, en radians. `side` : positif vers la droite de la marche. `fore` : positif vers l'avant */
  side = 0; fore = 0;
  sideV = 0; foreV = 0;
  /** effort en cours, 0 … 1, et rattrapage visible, 0 … 1 */
  effort = 0;
  fight = 0;
  /** plus grand écart depuis la dernière remise à zéro (rad) */
  peak = 0;
  /** depuis quand le corps est hors de portée des muscles (s) */
  private gone = 0;

  reset() { this.side = this.fore = this.sideV = this.foreV = this.effort = this.fight = this.peak = this.gone = 0; }

  /** Pousse le corps : vitesse de bascule ajoutée, en rad/s. */
  push(side: number, fore: number) { this.sideV += side; this.foreV += fore; }

  /**
   * Point de capture : là où le corps va s'arrêter si on ne fait rien, comparé à ce que les muscles tiennent.
   * Sous 1, il se rattrape ; au-dessus, il tombe.
   */
  risk(aid: Aid, load = 1) {
    const w = Math.sqrt((G * clamp(load, 0.3, 2)) / H), at = Math.hypot(this.side + this.sideV / w, this.fore + this.foreV / w);
    return at / (aid.hold / (G / H));
  }

  /**
   * Un pas. @param load appui sur les jambes, en g : sans appui, ni la gravité ni les muscles ne font tourner le corps
   * @param side accélération latérale des pieds que le corps n'attendait pas (m/s²), positive quand elle le jette à droite ; `fore` : vers l'avant
   * @param help -1 … 1 : le joueur braque du côté où il tombe, les skis reviennent sous lui
   * @returns vrai si le corps est tombé
   */
  step(aid: Aid, load: number, side: number, fore: number, help: number) {
    const k = clamp(load, 0, 2), hold = aid.hold * k;
    // les deux axes partagent la même force
    let mx = -pull * this.side - damp * this.sideV, mz = -pull * this.fore - damp * this.foreV;
    const need = Math.hypot(mx, mz), give = need > hold && need > 1e-9 ? hold / need : 1;
    mx *= give; mz *= give;
    this.effort = hold > 0 ? sat(need / hold) : 0;
    const w = (G * k) / H;
    this.sideV += (w * Math.sin(this.side) + mx + side / H - clamp(help, -1, 1) * BALANCE.steer * Math.sign(this.side) * +(Math.abs(this.side) > 0.05)) * DT;
    this.foreV += (w * Math.sin(this.fore) + mz + fore / H) * DT;
    this.side += this.sideV * DT; this.fore += this.foreV * DT;
    const at = Math.hypot(this.side, this.fore);
    this.peak = Math.max(this.peak, at);
    const seen = Math.max(smooth(show, show * 2.6, at), 0.8 * smooth(0.75, 1, this.effort) * smooth(0.6, 1.6, Math.hypot(this.sideV, this.foreV)));
    this.fight += (seen - this.fight) * (1 - Math.exp(-DT / (seen > this.fight ? 0.05 : 0.28)));
    // un corps qui part se débat toujours un instant avant de toucher la neige
    this.gone = at > lost * 0.55 || this.risk(aid, load) > 1 ? this.gone + DT : Math.max(0, this.gone - DT * 2);
    if (at > lost && this.gone < fight) {
      // bras et jambes ralentissent la fin de la bascule
      const s = lost / at; this.side *= 1 - (1 - s) * 0.4; this.fore *= 1 - (1 - s) * 0.4; this.sideV *= 0.94; this.foreV *= 0.94;
    }
    return at > lost && this.gone >= fight;
  }
}
