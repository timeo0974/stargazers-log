import { rad } from '../course/maths.ts';
import type { AirKeys } from '../physics/air.ts';
import type { SkierSim } from '../physics/skier.ts';
import { checkpointsOf } from './checkpoints.ts';

/** Ce que le joueur doit faire tout de suite. `lache` : le moment compte, c'est maintenant. */
export type Act = '' | 'pop' | 'pop-direction' | 'direction' | 'lache-pop' | 'pousse' | 'pousse-spin' | 'tiens' | 'lache' | 'droit' | 'rien';

/** Le guide parle à partir de là avant le bord (s), et demande de lâcher POP ici : le temps de lire et de réagir. */
const EARLY = 2.3, POP_AT = 0.27;
/** « Lâche ! » reste affiché au moins ce temps (s) */
const STAY = 0.5;
/** « Lâche ! » en l'air : temps de réaction laissé (s), et réception annoncée comme bonne si les skis, puis le corps après un flip, un cork (toujours un peu penché) ou un spin, sont à moins de tant de la perfection (rad) */
export const CUE = { react: 0.16, off: rad(14), flip: rad(24), cork: rad(38), spin: rad(40) };
const TWISTED = new Set<string>(['cork', 'bio']);
/** temps en l'air minimal pour commencer un flip, un tour, puis un demi-tour (s) */
const FLIP = 1.45, FULL = 1.3, HALF = 0.55;

/**
 * Guide pendant la descente : dit quoi presser avant un kicker, puis quand lâcher en l'air.
 * « Lâche ! » n'est pas une minuterie : on rejoue la fin du saut avec les touches lâchées, et on ne le dit que si la réception est bonne.
 */
export class Coach {
  act: Act = '';
  /** à terre : ce qui a manqué au dernier saut, ou vide */
  why = '';
  private wait = 0; private told = false; private good = false; private turned = false; private early = false; private idle = 0; private goal = 2; private tuck = false; private since = 9;

  reset() { this.act = ''; this.why = ''; this.wait = this.idle = 0; this.since = 9; this.told = this.good = this.turned = this.early = false; }

  /** @param c touches du moment ; à appeler à chaque pas */
  step(k: SkierSim, c: { jump: boolean; air: AirKeys }, dt: number): Act {
    if (k.fall >= 0) {
      if (this.act === 'lache' || (this.told && this.turned && !this.early)) this.why = 'Trop tard : lâche dès que c’est écrit';
      else if (this.early) this.why = 'Lâché trop tôt : tiens jusqu’à « Lâche ! »';
      this.told = this.turned = this.early = false; return (this.act = '');
    }
    // un schuss gardé depuis la neige n'est pas une direction : il ne compte qu'une fois relâché puis repris
    const a = c.air; if (k.grounded) this.tuck = (a.front || a.up) && !k.figW; else if (!a.front && !a.up) this.tuck = false;
    const dir = a.spin !== 0 || a.back || a.side !== 0 || (a.front && !this.tuck);
    if (k.grounded) return (this.act = this.ground(k, c.jump, dir));
    if (k.ride.rail || k.aim || k.takeoffKicker < 0 || !real(k, k.takeoffKicker)) return (this.act = '');
    const spun = k.rot.axis !== 'aucun';
    if (dir && spun) {
      if (!this.turned) { this.turned = true; this.goal = k.ttl * k.rot.quick > FULL ? 2 : 1; }
      if (--this.wait <= 0) { this.wait = 6; this.good = this.clean(k, a); }
      this.since = this.good && this.act !== 'lache' ? 0 : this.since + dt; if (this.good) this.told = true;
      // affiché assez longtemps pour être lu ; et sans le temps d'un tour de plus, mieux vaut lâcher que tenir
      return (this.act = this.good || (this.told && (this.since < STAY || k.ttl < 0.45)) ? 'lache' : 'tiens');
    }
    if (this.turned) { if (!this.told && this.act === 'tiens') this.early = true; return (this.act = 'droit'); }
    if (spun) return (this.act = 'tiens');
    // rien ne tourne : soit on n'a encore rien pressé, soit ce niveau d'aide demandait de s'armer sur la neige
    if (!k.aid.launch) { this.idle = dir ? this.idle + dt : this.idle; return (this.act = this.idle > 0.2 ? 'rien' : ''); }
    return (this.act = k.ttl * k.rot.quick > FLIP ? 'pousse' : k.ttl * k.rot.quick > HALF ? 'pousse-spin' : '');
  }

  private ground(k: SkierSim, jump: boolean, dir: boolean): Act {
    this.told = this.good = this.turned = this.early = false; this.wait = this.idle = 0;
    const eta = k.timeToLip(); if (eta > EARLY) return '';
    const i = k.course.kickers.findIndex((q) => q.lip > k.s && Math.abs(k.pos.x - k.course.centerX(k.s) - q.u) < q.half + 3); if (i < 0 || !real(k, i)) return '';
    this.why = '';
    if (jump && eta <= POP_AT) return 'lache-pop';
    if (k.aid.launch) return jump || eta > POP_AT ? 'pop' : '';
    return eta <= POP_AT ? '' : jump && dir ? 'pop-direction' : jump ? 'direction' : 'pop-direction';
  }

  private clean(k: SkierSim, a: AirKeys) {
    const o = k.foresee(a, CUE.react); if (o.off > CUE.off || o.tilt > (!o.flip ? CUE.spin : TWISTED.has(k.rot.axis) ? CUE.cork : CUE.flip)) return false;
    if (o.flip) return o.phi > rad(300);
    const half = Math.round(o.total / Math.PI);
    // un demi-tour ne suffit que s'il n'y a pas le temps de finir le tour
    return half >= this.goal && (half % 2 === 0 || this.goal === 1 || k.ttl * k.rot.quick < 1);
  }
}

/** vrai kicker, et non la petite rampe d'un rail */
const real = (k: SkierSim, i: number) => checkpointsOf(k.course).some((p) => p.kind === 'saut' && Math.abs(p.at - k.course.kickers[i].lip) < 1);
