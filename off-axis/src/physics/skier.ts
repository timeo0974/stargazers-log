import { Vector3 } from 'three';
import { centerX, FINISH_S, height, KICKERS, netOffset, normalAt, START_S } from '../course/course.ts';
import { clamp, damp, lerp, sat, smooth, wrapAngle } from '../course/maths.ts';
import { CARVE, DT, G, GLIDE, LEGS, SKID, STICK } from './constants.ts';

export interface Controls {
  /** -1 gauche … +1 droite */
  steer: number;
  /** schuss, 0 … 1 */
  tuck: number;
  /** frein, 0 … 1 */
  brake: number;
}
export const noControls = (): Controls => ({ steer: 0, tuck: 0, brake: 0 });

export interface JumpInfo {
  airTime: number;
  distance: number;
  /** hauteur maximale au-dessus du point d'envol */
  apex: number;
  takeoffSpeed: number;
  /** vitesse perdue perpendiculairement à la neige, en m/s */
  impact: number;
  /** angle entre les skis et la trajectoire à la réception, en radians */
  slip: number;
  /** angle entre la trajectoire et la pente à la réception, en radians */
  slopeAngle: number;
  /** index du kicker, ou -1 */
  kicker: number;
}

const _n = new Vector3(), _f = new Vector3(), _r = new Vector3(), _a = new Vector3();

/**
 * Le skieur vu par la physique : un point de contact, une orientation de skis et une inclinaison.
 * Tout ce qui est visuel (jambes, buste, bras) est déduit de cet état ailleurs.
 */
export class SkierSim {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly normal = new Vector3(0, 1, 0);
  /** cap des skis : 0 = vers le bas de la piste (-z), positif = vers la droite */
  yaw = 0;
  lean = 0;
  private leanVel = 0;
  /** part de dérapage commandée, 0 … 1 */
  skid = 0;
  private skidSide = 1;
  tuck = 0;
  /** flexion des jambes : 0 = tendu, 1 = replié */
  crouch: number = LEGS.stand;
  private crouchVel = 0;
  grounded = true;
  airTime = 0;
  /** appui en g : 1 = debout à plat, 0 = en l'air */
  load = 1;
  /** angle signé entre les skis et la vitesse */
  slip = 0;
  time = 0;
  /** temps depuis le franchissement de l'arrivée, ou -1 */
  finishedAt = -1;
  running = false;
  private push = 0;
  maxSpeed = 0;
  lastJump: JumpInfo | null = null;
  /** incrémenté à chaque réception : la caméra et les effets s'en servent */
  landings = 0;
  netHits = 0;
  private readonly takeoff = new Vector3();
  private takeoffSpeed = 0;
  private apexY = 0;
  private takeoffKicker = -1;

  constructor() { this.reset(); }

  get speed() { return this.vel.length(); }
  get s() { return -this.pos.z; }
  get finished() { return this.finishedAt >= 0; }

  reset() {
    const x = centerX(START_S), z = -START_S;
    this.pos.set(x, height(x, z), z);
    this.vel.set(0, 0, 0);
    normalAt(x, z, this.normal);
    this.yaw = this.lean = this.leanVel = this.skid = this.tuck = this.crouchVel = this.airTime = this.slip = 0;
    this.crouch = LEGS.stand;
    this.skidSide = 1;
    this.grounded = true;
    this.load = 1;
    this.time = 0;
    this.finishedAt = -1;
    this.running = false;
    this.push = 0;
    this.maxSpeed = 0;
    this.lastJump = null;
    this.landings = this.netHits = 0;
  }

  /** Ouvre le portillon : une poussée de bâtons sur le plateau, puis la pente fait le reste. */
  start() {
    if (this.running) return;
    this.running = true;
    this.push = 1.5;
  }

  step(c: Controls) {
    if (!this.running) { this.legs(LEGS.stand); return; }
    this.time += DT;
    if (!this.finished && this.s >= FINISH_S) this.finishedAt = this.time;

    // Après la ligne, le skieur s'arrête tout seul en dérapage.
    const auto = this.finished && this.s > FINISH_S + 14;
    const brake = auto ? 1 : c.brake;
    const steer = auto ? clamp((centerX(this.s) - this.pos.x) * 0.05, -0.6, 0.6) : c.steer;
    const wantTuck = auto || brake > 0.1 ? 0 : c.tuck;
    this.tuck = damp(this.tuck, wantTuck, wantTuck > this.tuck ? 0.22 : 0.14, DT);

    if (this.grounded) this.ground(steer, brake);
    else this.air();

    this.nets();
    this.maxSpeed = Math.max(this.maxSpeed, this.speed);
  }

  private ground(steer: number, brake: number) {
    const { pos, vel, normal: n } = this;
    const speed = vel.length();
    const support = Math.max(this.load, 0.15) * G;

    // --- inclinaison : la touche demande un angle, le corps met un instant à y tomber
    const maxLean = lerp(CARVE.maxLean, CARVE.maxLeanTuck, this.tuck);
    const leanTarget = steer * maxLean * sat(speed / 9) * (1 - 0.55 * brake);
    const w = CARVE.leanFreq;
    this.leanVel += (w * w * (leanTarget - this.lean) - 2 * w * this.leanVel) * DT;
    this.lean += this.leanVel * DT;

    // --- cap : en carving, le virage découle de l'inclinaison (pendule inversé)
    this.skid = damp(this.skid, speed > 1.2 ? brake : 0, brake > this.skid ? SKID.tau : 0.11, DT);
    if (brake > 0.05 && this.skid < 0.25 && Math.abs(steer) > 0.2) this.skidSide = Math.sign(steer);
    const course = speed > 0.6 ? Math.atan2(vel.x, -vel.z) : this.yaw;
    const pivot = sat(1 - speed / CARVE.pivotSpeed);
    let rate = (G * Math.tan(this.lean)) / Math.max(speed, 5) + steer * CARVE.pivotRate * pivot;
    // skis à plat : ils cherchent doucement la ligne de pente
    rate += -Math.sin(this.yaw) * 0.22 * (1 - Math.abs(steer)) * sat(speed / 5);
    // on ne remonte pas la pente : au-delà d'une traversée, les skis n'ont plus rien pour tourner
    const limit = lerp(CARVE.maxHeading * 0.65, CARVE.maxHeading, sat(speed / 8));
    if (rate * this.yaw > 0) rate *= 1 - smooth(limit * 0.68, limit, Math.abs(this.yaw));
    this.yaw += rate * (1 - this.skid) * DT;
    if (this.skid > 0.01) {
      const target = course + this.skidSide * SKID.angle * this.skid;
      this.yaw += wrapAngle(target - this.yaw) * (1 - Math.exp(-DT / 0.07)) * sat(this.skid * 3);
    }

    // --- repère des skis dans le plan de la neige
    _f.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _f.addScaledVector(n, -_f.dot(n)).normalize();
    _r.crossVectors(_f, n);
    const vr = vel.dot(_r);
    this.slip = speed > 0.8 ? wrapAngle(this.yaw - course) : 0;

    // --- forces
    _a.set(0, -G, 0);
    if (speed > 1e-3) {
      const open = sat((this.load - GLIDE.openLoad) / 0.7);
      const drag = lerp(GLIDE.dragUp, GLIDE.dragTuck, this.tuck * (1 - open));
      const side = Math.sin(this.slip);
      const mu = GLIDE.mu + SKID.mu * this.skid * side * side + CARVE.plow * (this.lean / CARVE.maxLean) ** 2;
      const slow = Math.min(drag * speed * speed + mu * support, speed / DT);
      _a.addScaledVector(vel, -slow / speed);
      // carres : elles ramènent la vitesse dans l'axe des skis, dans la limite de l'accroche
      const grip = CARVE.grip * support * (1 - this.skid);
      _a.addScaledVector(_r, -clamp(vr / CARVE.gripTau, -grip, grip));
      // en dérapage, la touche dirige la trajectoire
      if (this.skid > 0.05) {
        const lat = steer * SKID.steer * this.skid * sat(speed / 8);
        _a.x += Math.cos(course) * lat;
        _a.z += Math.sin(course) * lat;
      }
    }
    if (this.push > 0) {
      this.push -= DT;
      // deux poussées de bâtons, pas une fusée
      _a.addScaledVector(_f, 3.4 * Math.max(0, Math.sin(((1.5 - this.push) / 1.5) * Math.PI * 2)) + 0.9);
    }

    // presque arrêté sur du plat : quelques pas de patineur, pour ne jamais rester coincé
    if (!this.finished && speed < GLIDE.skateBelow) {
      const way = this.wayAround();
      if (way) {
        // trop lent pour monter le kicker : on le quitte par le côté le plus proche
        this.yaw += wrapAngle(way * 1.3 - this.yaw) * (1 - Math.exp(-DT / 0.35));
        _a.addScaledVector(_f, GLIDE.skate * 1.6);
      } else if (brake < 0.1) _a.addScaledVector(_f, GLIDE.skate * (1 - speed / GLIDE.skateBelow));
    }

    // --- déplacement, puis contact avec la neige
    const before = vel.dot(n);
    vel.addScaledVector(_a, DT);
    const free = pos.y + vel.y * DT;
    pos.x += vel.x * DT;
    pos.z += vel.z * DT;
    const snow = height(pos.x, pos.z);
    normalAt(pos.x, pos.z, _n);
    const vn = vel.dot(_n);
    const support2 = -vn / DT;

    if (support2 < -STICK && free > snow) {
      // le sol se dérobe : décollage sur la tangente exacte, sans rien ajouter
      pos.y = free;
      this.leave();
      return;
    }
    pos.y = snow;
    // la neige tourne la vitesse sans la voler : seule la gravité perpendiculaire est absorbée
    const turned = vn - before + G * _n.y * DT;
    vel.addScaledVector(_n, -vn);
    const tangent = vel.length();
    if (tangent > 1e-3) vel.multiplyScalar(Math.sqrt(tangent * tangent + Math.min(turned * turned, 0.35)) / tangent);
    n.copy(_n);
    this.load = damp(this.load, clamp(support2 / G, 0, 7), 0.02, DT);
    this.legs(lerp(LEGS.stand, LEGS.tuck, this.tuck) + (LEGS.brake - LEGS.stand) * this.skid);
  }

  /** Côté par lequel contourner la face où l'on est arrêté (-1 ou 1), ou 0 s'il n'y a pas de face. */
  private wayAround() {
    const s = this.s, u = this.pos.x - centerX(s);
    const face = KICKERS.some((k) => s > k.lip - k.run && s < k.lip && Math.abs(u) < k.half + 5);
    return face && this.normal.z > 0.02 ? (u < 0 ? -1 : 1) : 0;
  }

  private leave() {
    this.grounded = false;
    this.airTime = 0;
    this.takeoff.copy(this.pos);
    this.takeoffSpeed = this.vel.length();
    this.apexY = this.pos.y;
    const s = this.s;
    this.takeoffKicker = KICKERS.findIndex((k) => s >= k.lip - 1 && s < k.lip + 2 && Math.abs(this.pos.x - centerX(s)) < k.half + 3);
  }

  private air() {
    const { pos, vel } = this;
    const speed = vel.length();
    this.airTime += DT;
    _a.set(0, -G, 0).addScaledVector(vel, -GLIDE.dragAir * speed);
    pos.addScaledVector(vel, DT).addScaledVector(_a, 0.5 * DT * DT);
    vel.addScaledVector(_a, DT);
    this.apexY = Math.max(this.apexY, pos.y);
    this.load = damp(this.load, 0, 0.03, DT);
    this.skid = damp(this.skid, 0, 0.15, DT);
    this.lean = damp(this.lean, 0, 0.3, DT);
    this.leanVel = 0;
    this.legs(LEGS.air);
    const snow = height(pos.x, pos.z);
    if (pos.y <= snow) this.land(snow);
  }

  private land(snow: number) {
    const { pos, vel, normal: n } = this;
    pos.y = snow;
    normalAt(pos.x, pos.z, n);
    const speed = vel.length();
    const impact = Math.max(0, -vel.dot(n));
    vel.addScaledVector(n, impact);
    const slip = wrapAngle(this.yaw - Math.atan2(vel.x, -vel.z));
    // un choc franc coûte un peu de vitesse
    vel.multiplyScalar(1 - clamp((impact - 6) * 0.014, 0, 0.3));
    this.grounded = true;
    this.load = 1 + impact * 0.35;
    if (this.airTime > 0.25) {
      this.crouchVel += impact * LEGS.impact;
      this.lastJump = {
        airTime: this.airTime,
        distance: Math.hypot(pos.x - this.takeoff.x, pos.z - this.takeoff.z),
        apex: this.apexY - this.takeoff.y,
        takeoffSpeed: this.takeoffSpeed,
        impact,
        slip,
        slopeAngle: Math.asin(clamp(impact / Math.max(speed, 0.1), 0, 1)),
        kicker: this.takeoffKicker,
      };
      this.landings++;
    }
  }

  /** Jambes = ressort amorti : elles plient sous l'appui des kickers et à la réception. */
  private legs(target: number) {
    const push = this.grounded ? LEGS.load * (this.load - 1) * G : 0;
    this.crouchVel += (LEGS.stiffness * (target - this.crouch) - LEGS.damping * this.crouchVel + push) * DT;
    this.crouch += this.crouchVel * DT;
    if (this.crouch < 0 || this.crouch > 1) {
      this.crouch = sat(this.crouch);
      this.crouchVel = 0;
    }
  }

  private nets() {
    const s = this.s, c = centerX(s), u = this.pos.x - c, limit = netOffset(s) - 0.5;
    if (Math.abs(u) <= limit) return;
    const side = Math.sign(u);
    this.pos.x = c + side * limit;
    if (this.grounded) this.pos.y = height(this.pos.x, this.pos.z);
    // vitesse relative à l'axe local du filet
    const slope = (centerX(s + 0.5) - centerX(s - 0.5));
    const out = (this.vel.x + this.vel.z * slope) * side;
    if (out > 0) {
      this.vel.x -= side * out * 1.3;
      this.vel.multiplyScalar(1 - clamp(out * 0.02, 0.004, 0.4));
      if (this.grounded) this.yaw = Math.atan2(this.vel.x, -this.vel.z);
      if (out > 1.5) this.netHits++;
    }
  }
}
