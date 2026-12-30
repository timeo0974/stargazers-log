import { PerspectiveCamera, Vector3 } from 'three';
import { BIG_AIR } from '../course/big-air.ts';
import type { Course } from '../course/course.ts';
import { clamp, damp, lerp, noise2, rad, sat, smooth, wrapAngle } from '../course/maths.ts';
import type { Snapshot } from '../physics/view.ts';

/** Taille du skieur en position normale de glisse, genoux fléchis, casque compris. */
const TALL = 1.6;

/**
 * Caméra de poursuite. Elle suit la trajectoire, jamais l'orientation du skieur :
 * il peut tourner dans tous les sens, l'horizon ne bouge pas.
 */
export class ChaseCamera {
  readonly cam = new PerspectiveCamera(60, 1, 0.12, 12000);
  /** réglage d'accessibilité : 0 supprime vibrations et chocs */
  shake = 1;
  course: Course;
  private dir = 0;
  private pitch = 0;
  private dist = 6;
  private fov = 60;
  private air = 0;
  private rise = 0;
  private bump = 0;
  private bumpVel = 0;
  private side = 0;
  private rail = 0;
  private roll = 0;
  private t = 0;
  private seen = 0;
  private readonly at = new Vector3();
  private readonly focus = new Vector3();

  constructor(course: Course = BIG_AIR) { this.course = course; }

  get distance() { return this.dist; }
  get verticalFov() { return this.fov; }

  resize(w: number, h: number) {
    this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix();
  }

  /** Place la caméra d'un coup, sans transition (départ, recommencer). */
  snap(v: Snapshot) {
    this.dir = v.yaw;
    this.pitch = Math.atan2(this.course.height(v.pos.x + Math.sin(v.yaw) * 6, v.pos.z - Math.cos(v.yaw) * 6) - v.pos.y, 6) * 0.5;
    this.air = this.rise = this.bump = this.bumpVel = this.side = this.roll = this.rail = 0;
    this.fov = this.baseFov(0);
    this.dist = this.distanceFor(this.course.view.size[0], this.fov);
    for (let i = 0; i < 90; i++) this.update(v, 1 / 60, 0, 0);
  }

  private baseFov(speed: number) {
    // portrait 9:16 : on élargit le champ vertical, sinon la piste sort de l'écran
    const tall = smooth(1.15, 0.6, this.cam.aspect);
    const k = smooth(4, 48, speed);
    return lerp(lerp(56, 66, tall), lerp(80, 88, tall), k);
  }
  private distanceFor(size: number, fov: number) { return TALL / (size * 2 * Math.tan(rad(fov) / 2)); }

  /** @param landings compteur de réceptions, @param impact choc de la dernière en m/s */
  update(v: Snapshot, dt: number, landings: number, impact: number) {
    this.t += dt;
    const speed = v.vel.length(), flat = Math.hypot(v.vel.x, v.vel.z), flying = v.air > 0.12;
    this.air = damp(this.air, flying ? 1 : 0, flying ? 0.42 : 0.3, dt);
    const a = smooth(0, 1, this.air);

    // --- direction : celle de la vitesse, lissée
    // presque à l'arrêt, la vitesse n'indique plus rien : on garde la dernière direction
    const want = flat > 2.5 ? Math.atan2(v.vel.x, -v.vel.z) : this.dir;
    this.dir += wrapAngle(want - this.dir) * (1 - Math.exp(-dt / lerp(0.2, 0.6, a)));
    const path = Math.atan2(v.vel.y, Math.max(flat, 2));
    // au sol la caméra suit la pente ; en l'air elle bascule vers la réception sans plonger avec le skieur
    const pitchWant = flying ? clamp(path * 0.55 - 0.13, rad(-33), rad(4)) : clamp(path, rad(-36), rad(24)) * sat(flat / 5);
    this.pitch = damp(this.pitch, pitchWant, flying ? 0.5 : 0.16, dt);

    // --- champ de vision et recul
    this.fov = damp(this.fov, this.baseFov(speed) + 3 * a, 0.35, dt);
    this.dist = damp(this.dist, this.distanceFor(lerp(this.course.view.size[0], this.course.view.size[1], a), this.fov), 0.18, dt);

    // --- choc de réception : un ressort vertical bref et borné
    if (landings !== this.seen) {
      if (landings > this.seen) this.bumpVel -= clamp(impact * 0.16, 0.3, 1.9) * this.shake;
      this.seen = landings;
    }
    this.bumpVel += (-190 * this.bump - 19 * this.bumpVel) * dt;
    this.bump = clamp(this.bump + this.bumpVel * dt, -0.16, 0.1);

    const sinD = Math.sin(this.dir), cosD = Math.cos(this.dir);
    // en virage, le skieur glisse un peu vers le bord de l'image et l'horizon penche à peine
    // sur un rail, la caméra se décale vers l'intérieur de la piste : on voit le tube et les skis en travers
    this.rail = damp(this.rail, v.rail, 0.3, dt);
    const aside = this.rail > 0.01 ? -Math.sign(v.pos.x - this.course.centerX(-v.pos.z)) * 1.15 * this.rail : 0;
    this.side = damp(this.side, -Math.sin(v.lean) * 0.55 + aside, 0.22, dt);
    this.roll = damp(this.roll, -v.lean * 0.055, 0.2, dt);

    const back = Math.cos(this.pitch) * this.dist, low = lerp(this.course.view.low[0], this.course.view.low[1], a) + 0.25 * this.rail;
    const c = this.cam.position;
    c.set(
      v.pos.x - sinD * back + cosD * this.side,
      v.pos.y - Math.sin(this.pitch) * this.dist + low,
      v.pos.z + cosD * back + sinD * this.side,
    );
    // jamais sous la neige, ni collée au dos d'une bosse entre elle et le skieur
    let need = 0;
    for (let i = 0; i < 3; i++) {
      const f = i * 0.35;
      const x = lerp(c.x, v.pos.x, f), z = lerp(c.z, v.pos.z, f), y = lerp(c.y, v.pos.y + 1, f);
      need = Math.max(need, (this.course.height(x, z) + lerp(0.95, 0.35, f) - y) / (1 - f));
    }
    this.rise = need > this.rise ? damp(this.rise, need, 0.04, dt) : damp(this.rise, need, 0.25, dt);
    c.y = Math.max(c.y + this.rise, this.course.height(c.x, c.z) + 0.7) + this.bump;

    // --- cadrage : le skieur au tiers bas de l'image, la suite de la piste au-dessus
    this.focus.set(v.pos.x, v.pos.y + lerp(0.9, 1.0, a), v.pos.z);
    const dx = this.focus.x - c.x, dy = this.focus.y - c.y, dz = this.focus.z - c.z;
    const seenAt = Math.atan2(dy, Math.hypot(dx, dz));
    const half = rad(this.fov) / 2, tall = smooth(1.15, 0.6, this.cam.aspect);
    const drop = Math.atan(Math.tan(half) * lerp(this.course.view.drop[0] * lerp(1, 0.85, tall), this.course.view.drop[1], a));
    const tilt = clamp(seenAt + drop, rad(-58), rad(30));
    this.at.set(sinD * Math.cos(tilt), Math.sin(tilt), -cosD * Math.cos(tilt));

    // --- vibrations à haute vitesse, au sol surtout
    const k = this.shake * smooth(25, 52, speed) * lerp(1, 0.25, a);
    if (k > 0) {
      const t = this.t * 15;
      c.x += noise2(t, 3.1) * 0.014 * k;
      c.y += noise2(t, 8.7) * 0.02 * k;
      this.at.x += noise2(t * 0.8, 14.2) * 0.0026 * k;
      this.at.y += noise2(t * 0.8, 21.9) * 0.0034 * k;
    }
    this.cam.up.set(Math.sin(this.roll) * cosD, Math.cos(this.roll), Math.sin(this.roll) * sinD);
    this.cam.lookAt(this.at.add(c));
    if (Math.abs(this.cam.fov - this.fov) > 0.01) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
    this.cam.updateMatrixWorld();
  }
}
