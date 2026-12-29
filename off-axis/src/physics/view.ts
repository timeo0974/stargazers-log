import { Vector3 } from 'three';
import { lerp, wrapAngle } from '../course/maths.ts';
import type { SkierSim } from './skier.ts';

/** Photo de l'état physique. Le rendu interpole toujours entre les deux dernières. */
export class Snapshot {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly normal = new Vector3(0, 1, 0);
  yaw = 0; lean = 0; crouch = 0; tuck = 0; skid = 0; slip = 0; load = 1; air = 0;

  take(k: SkierSim) {
    this.pos.copy(k.pos); this.vel.copy(k.vel); this.normal.copy(k.normal);
    this.yaw = k.yaw; this.lean = k.lean; this.crouch = k.crouch; this.tuck = k.tuck;
    this.skid = k.skid; this.slip = k.slip; this.load = k.load; this.air = k.grounded ? 0 : k.airTime;
    return this;
  }
  copy(o: Snapshot) { return this.mix(o, o, 0); }
  mix(a: Snapshot, b: Snapshot, t: number) {
    this.pos.lerpVectors(a.pos, b.pos, t);
    this.vel.lerpVectors(a.vel, b.vel, t);
    this.normal.lerpVectors(a.normal, b.normal, t).normalize();
    this.yaw = a.yaw + wrapAngle(b.yaw - a.yaw) * t;
    this.slip = a.slip + wrapAngle(b.slip - a.slip) * t;
    this.lean = lerp(a.lean, b.lean, t); this.crouch = lerp(a.crouch, b.crouch, t); this.tuck = lerp(a.tuck, b.tuck, t);
    this.skid = lerp(a.skid, b.skid, t); this.load = lerp(a.load, b.load, t); this.air = b.air === 0 ? 0 : lerp(a.air, b.air, t);
    return this;
  }
}
