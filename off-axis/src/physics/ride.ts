import { Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, damp, rad, wrapAngle } from '../course/maths.ts';
import type { Rail } from '../course/rail.ts';
import type { AirKeys } from './air.ts';
import { DT, G, RAIL } from './constants.ts';

const _t = new Vector3(), _u = new Vector3(), _r = new Vector3(), _f = new Vector3(), _m = new Matrix4();
const QUARTER = Math.PI / 2;

/**
 * Glissade sur un rail. Le skieur est un point qui suit la courbe, avec deux angles libres :
 * celui des skis (`turn`) et celui du corps qui balance (`sway`).
 *
 * A et D servent aux deux : un coup bref rattrape l'équilibre, une touche tenue tourne les skis.
 */
export class RailRide {
  rail: Rail | null = null;
  /** distance parcourue depuis le début du rail, et vitesse le long du rail */
  t = 0;
  v = 0;
  /** angle des skis par rapport au rail : 0 = dans l'axe, ±90° = en travers, 180° = switch. Jamais ramené à ±180°. */
  turn = 0;
  turnRate = 0;
  /** balancement du corps, positif vers la droite du rail */
  sway = 0;
  swayRate = 0;
  /** décalage latéral à l'accroche, ramené à zéro en douceur */
  side = 0;
  private rest = 0;
  time = 0;
  /** où le rail a été pris, et angle des skis une fois posés */
  from = 0;
  on = 0;
  /** touche tenue depuis avant le rail : elle a servi à arriver en travers, elle ne compte plus */
  held = 0;
  private pressed = 0;
  private last = 0;
  target: number | null = null;
  readonly dir = new Vector3(0, 0, -1);
  readonly up = new Vector3(0, 1, 0);

  board(rail: Rail, t: number, v: number, turn: number, turnRate: number, side: number, sideRate: number, seek: number | null, key: number) {
    this.rail = rail; this.t = this.from = t; this.v = v; this.side = side; this.time = 0;
    // sur une box, on reste où l'on s'est posé ; sur un tube, on revient au sommet
    this.rest = clamp(side, -rail.half * 0.55, rail.half * 0.55);
    this.turn = turn; this.turnRate = turnRate;
    // arrivé en travers, ou presque : les skis finissent leur quart de tour sur le tube
    this.target = seek ?? Math.round((turn + turnRate * 0.08) / QUARTER) * QUARTER;
    this.on = this.target;
    this.held = key; this.pressed = 0; this.last = key;
    this.sway = clamp((side - this.rest) * RAIL.lever, -rad(14), rad(14));
    this.swayRate = clamp(sideRate * 0.3, -rad(40), rad(40));
  }

  /** @param steer direction progressive, @returns 'fin' au bout du rail, 'chute' si l'équilibre est perdu */
  step(steer: number, keys: AirKeys): 'glisse' | 'fin' | 'chute' {
    const r = this.rail!;
    this.time += DT;
    if (keys.spin !== this.held) this.held = 0;
    const key = this.held ? 0 : keys.spin;
    this.pressed = key && key === this.last ? this.pressed + DT : 0;
    this.last = key;

    // --- équilibre : un pendule inversé. Stable sur la ligne facile, à rattraper sur l'autre
    const k = r.easy ? RAIL.easy : RAIL.hard, tap = this.held ? 0 : !key || this.pressed < RAIL.tap ? steer : 0;
    const wobble = k.wobble * (Math.sin(this.time * 7.3 + r.s0) + 0.6 * Math.sin(this.time * 12.7 + r.s1));
    this.swayRate += (k.pull * this.sway - k.damp * this.swayRate + RAIL.push * tap + wobble) * DT;
    this.sway += this.swayRate * DT;

    // --- skis : tenue, la touche les fait tourner ; relâchée, ils finissent leur quart de tour
    if (key && this.pressed >= RAIL.tap) {
      this.turnRate = damp(this.turnRate, key * RAIL.turn, 0.06, DT);
      this.target = null;
    } else {
      this.target ??= Math.round((this.turn + this.turnRate * 0.12) / QUARTER) * QUARTER;
      this.turnRate = damp(this.turnRate, clamp((this.target - this.turn) * 15, -RAIL.snap, RAIL.snap), 0.03, DT);
    }
    this.turn += this.turnRate * DT;

    // --- glisse : la pente du rail, et presque aucun frottement
    this.v += (-G * this.dir.y - RAIL.mu * G * this.up.y - RAIL.drag * this.v * this.v) * DT;
    this.t += this.v * DT;
    this.side = damp(this.side, this.rest, 0.07, DT);
    if (this.t >= r.length) return 'fin';
    if (Math.abs(this.sway) > RAIL.lost) return 'chute';
    return 'glisse';
  }

  /** Position des skis et orientation du corps. */
  place(pos: Vector3, vel: Vector3, normal: Vector3, q: Quaternion) {
    const r = this.rail!;
    r.at(this.t, pos, _t);
    _r.set(-_t.z, 0, _t.x).normalize();
    _u.crossVectors(_r, _t);
    this.dir.copy(_t); this.up.copy(_u);
    pos.addScaledVector(_r, this.side);
    // hors de l'axe pendant l'accroche, les skis restent à hauteur du sommet : aucun à-coup vertical
    vel.copy(_t).multiplyScalar(this.v);
    normal.copy(_u);
    _f.copy(_t).multiplyScalar(Math.cos(this.turn)).addScaledVector(_r, Math.sin(this.turn));
    q.setFromRotationMatrix(_m.makeBasis(_r.crossVectors(_f, _u), _u, _f.negate()));
  }
  /** cap des skis dans le monde */
  get heading() { return wrapAngle(Math.atan2(this.dir.x, -this.dir.z) + this.turn); }
  reset() { this.rail = null; this.t = this.v = this.turn = this.turnRate = this.sway = this.swayRate = this.side = this.time = this.held = 0; this.target = null; }
}
