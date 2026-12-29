import { Quaternion, Vector3 } from 'three';
import { lerp, wrapAngle } from '../course/maths.ts';
import { Body } from './body.ts';
import type { SkierSim } from './skier.ts';

const NUM = ['lean', 'crouch', 'tuck', 'skid', 'load', 'charge', 'group', 'phiRate', 'psiRate', 'tip', 'ready', 'sway', 'side', 'fore', 'fight', 'grab', 'shift', 'arm', 'rise'] as const;

const _x = new Vector3();

/** Photo de l'état physique. Le rendu interpole toujours entre les deux dernières. */
export class Snapshot {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly normal = new Vector3(0, 1, 0);
  /** orientation complète du corps, et décalage des pieds par rapport à `pos` */
  readonly q = new Quaternion();
  readonly offset = new Vector3();
  yaw = 0; lean = 0; crouch = 0; tuck = 0; skid = 0; slip = 0; load = 1; air = 0;
  charge = 0; group = 0; phiRate = 0; psiRate = 0;
  /** bascule ressentie par le corps : positive quand la tête part en arrière (rad/s) */
  tip = 0;
  /** temps avant la réception ; 9 au sol */
  ttl = 9;
  /** sens de vrille demandé */
  spin = 0;
  back = false; flip = false;
  /** sur un rail : 1, angle des skis, balancement, rayon et demi-largeur du rail. `ready` : prêt à monter dessus. `cross` : skis encore en travers après la sortie */
  rail = 0; turn = 0; sway = 0; ready = 0; tube = 0.3; flat = 0; aim = false;
  /** temps depuis le début de la chute, ou -1, et part du corps déjà relevée */
  fall = -1; rise = 0;
  /** déséquilibre du centre de masse (rad), et rattrapage en cours, 0 … 1 */
  side = 0; fore = 0; fight = 0;
  /** grab : 0 … 1, lequel, et de quelle main (-1 gauche, 1 droite) */
  grab = 0; grabKind = -1; grabHand = 1;
  /** jambes décalées du buste en l'air ; épaules armées sur la neige (-1 … 1) */
  shift = 0; arm = 0;
  /** le corps entier, tel que la physique l'a posé */
  readonly body = new Body();

  take(k: SkierSim) {
    this.pos.copy(k.pos); this.vel.copy(k.vel); this.normal.copy(k.normal); this.q.copy(k.q); this.offset.copy(k.offset);
    this.yaw = k.yaw; this.lean = k.lean; this.crouch = k.crouch; this.tuck = k.tuck;
    this.skid = k.skid; this.slip = k.slip; this.load = k.load; this.air = k.grounded ? 0 : k.airTime;
    this.charge = k.charge; this.back = k.switch; this.fall = k.fall;
    const r = k.rot, up = !k.grounded;
    this.group = up ? r.group : 0; this.phiRate = up ? r.phiRate : 0; this.psiRate = up ? r.psiRate : 0; this.spin = up ? r.want : 0; this.flip = up && r.flipping;
    this.tip = up ? r.phiRate * _x.set(1, 0, 0).applyQuaternion(k.q).dot(r.dir) : 0;
    this.ttl = up ? k.ttl : 9;
    const d = k.ride.rail ?? k.aim;
    this.rail = k.ride.rail ? 1 : 0; this.aim = !!k.aim; this.turn = k.ride.rail ? k.ride.turn : up ? r.facing : 0; this.sway = k.ride.sway; this.ready = k.ready;
    if (d) { this.tube = d.radius; this.flat = d.half; }
    if (this.rail) this.air = 0;
    const b = k.balance;
    this.side = b.side; this.fore = b.fore; this.fight = b.fight; this.rise = k.rise;
    this.grab = k.grab; this.grabKind = k.grabKind; this.grabHand = k.grabHand;
    this.shift = up ? r.shift : 0; this.arm = k.arm.spin;
    return this;
  }
  /** Comme `take`, avec le corps entier. */
  snap(k: SkierSim) { this.take(k); this.body.copy(k.body); return this; }
  copy(o: Snapshot) { return this.mix(o, o, 0); }
  mix(a: Snapshot, b: Snapshot, t: number) {
    this.pos.lerpVectors(a.pos, b.pos, t);
    this.vel.lerpVectors(a.vel, b.vel, t);
    this.normal.lerpVectors(a.normal, b.normal, t).normalize();
    this.offset.lerpVectors(a.offset, b.offset, t);
    this.q.slerpQuaternions(a.q, b.q, t);
    this.yaw = a.yaw + wrapAngle(b.yaw - a.yaw) * t;
    this.slip = a.slip + wrapAngle(b.slip - a.slip) * t;
    for (const k of NUM) this[k] = lerp(a[k], b[k], t);
    this.air = b.air === 0 ? 0 : lerp(a.air, b.air, t);
    this.rail = b.rail; this.aim = b.aim; this.tube = b.tube; this.flat = b.flat; this.turn = Math.abs(b.turn - a.turn) < 1 ? lerp(a.turn, b.turn, t) : b.turn;
    this.ttl = b.ttl; this.spin = b.spin; this.back = b.back; this.flip = b.flip; this.fall = b.fall; this.grabKind = b.grabKind; this.grabHand = b.grabHand;
    this.body.mix(a.body, b.body, t);
    return this;
  }
}
