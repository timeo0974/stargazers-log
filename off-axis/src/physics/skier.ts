import { Matrix4, Quaternion, Vector3 } from 'three';
import { centerX, FINISH_S, height, KICKERS, netOffset, normalAt, START_S } from '../course/course.ts';
import { clamp, damp, lerp, rad, sat, smooth, wrapAngle } from '../course/maths.ts';
import { AirRotation, noKeys, type AirKeys, type Axis } from './air.ts';
import { AIR, CARVE, DT, FALL, G, GLIDE, LAND, LEGS, POP, SKID, STICK } from './constants.ts';

export interface Controls {
  /** -1 gauche … +1 droite */
  steer: number;
  /** schuss, 0 … 1 */
  tuck: number;
  /** frein, 0 … 1 */
  brake: number;
  /** Espace : maintenu = compression, relâché = pop */
  jump: boolean;
  /** touches de rotation, lues telles quelles en l'air */
  air: AirKeys;
}
export const noControls = (): Controls => ({ steer: 0, tuck: 0, brake: 0, jump: false, air: noKeys() });

export type Result = 'parfaite' | 'correcte' | 'chute';
export type PopKind = 'aucun' | 'parfait' | 'trop tôt' | 'trop tard' | 'partiel' | 'petit saut';
export interface PopInfo {
  kind: PopKind;
  /** 0 … 1 : part du pop parfait */
  strength: number;
  /** charge au moment du relâchement */
  charge: number;
  /** temps avant le lip au relâchement (s), ou -1 */
  timing: number;
}
const noPop = (): PopInfo => ({ kind: 'aucun', strength: 0, charge: 0, timing: -1 });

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
  result: Result;
  /** écart des skis à la vitesse réelle, vers l'avant ou en switch (radians, 0 … π/2) */
  off: number;
  /** écart du corps à la normale de la neige */
  tilt: number;
  /** atterri en marche arrière, puis : parti en marche arrière */
  switched: boolean;
  fromSwitch: boolean;
  axis: Axis;
  /** inclinaison de l'axe par rapport à la verticale */
  axisTilt: number;
  phi: number;
  psi: number;
  /** degrés totaux, en radians */
  total: number;
  inverted: number;
  aided: number;
  pop: PopInfo;
}

const _n = new Vector3(), _f = new Vector3(), _r = new Vector3(), _a = new Vector3(), _p = new Vector3(), _w = new Vector3(), _d = new Vector3(), _h = new Vector3();
const _m = new Matrix4(), _q = new Quaternion(), ONE = new Quaternion();

/**
 * Le skieur vu par la physique : un point de contact, une orientation de skis et une inclinaison.
 * Tout ce qui est visuel (jambes, buste, bras) est déduit de cet état ailleurs.
 */
export class SkierSim {
  readonly pos = new Vector3();
  readonly vel = new Vector3();
  readonly normal = new Vector3(0, 1, 0);
  /** cap de la marche : 0 = vers le bas de la piste (-z), positif = vers la droite. En switch, le skieur lui tourne le dos. */
  yaw = 0;
  /** ski en marche arrière */
  switch = false;
  /** orientation complète du corps (-z = devant lui, y = tête) */
  readonly q = new Quaternion();
  /** décalage des pieds par rapport à `pos`, non nul pendant une bascule ou une chute */
  readonly offset = new Vector3();
  readonly rot = new AirRotation();
  /** aide à la réception */
  assist = true;
  /** compression, 0 … 1 */
  charge = 0;
  pop: PopInfo = noPop();
  /** temps estimé avant la réception (s) */
  ttl = 0;
  /** temps depuis le début de la chute, ou -1 */
  fall = -1;
  falls = 0;
  private readonly settle = new Quaternion();
  private readonly fallFrom = new Quaternion();
  private readonly fallOff = new Vector3();
  private fallSide = 1;
  private fallTurn = 0;
  /** dérapage de réception : temps restant, et vitesse encore à perdre */
  private slide = 0;
  private scrub = 0;
  private fromSwitch = false;
  /** depuis combien de temps W (ou le joystick levé) est tenu */
  private upFor = 0;
  /** point de chute prévu */
  private readonly spot = { vel: new Vector3(), normal: new Vector3(0, 1, 0) };
  private look = 0;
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
    this.landings = this.netHits = this.falls = 0;
    this.switch = this.fromSwitch = false;
    this.charge = this.ttl = this.slide = this.scrub = this.look = this.upFor = 0;
    this.fall = -1;
    this.pop = noPop();
    this.rot.reset();
    this.settle.identity();
    this.offset.set(0, 0, 0);
    this.stand(this.q);
  }

  /** Orientation d'un skieur debout sur la neige. */
  private stand(out: Quaternion) {
    const n = this.normal, face = this.yaw + (this.switch ? Math.PI : 0);
    _f.set(Math.sin(face), 0, -Math.cos(face));
    _f.addScaledVector(n, -_f.dot(n)).normalize();
    _r.crossVectors(_f, n);
    return out.setFromRotationMatrix(_m.makeBasis(_r, n, _p.copy(_f).negate()));
  }

  /** Ouvre le portillon : une poussée de bâtons sur le plateau, puis la pente fait le reste. */
  start() {
    if (this.running) return;
    this.running = true;
    this.push = 1.5;
  }

  step(c: Controls) {
    if (!this.running) { this.legs(LEGS.stand); this.stand(this.q); return; }
    this.time += DT;
    this.upFor = c.air.front || c.air.up ? this.upFor + DT : 0;
    if (!this.finished && this.s >= FINISH_S) this.finishedAt = this.time;

    // Après la ligne, le skieur s'arrête tout seul en dérapage.
    const auto = this.finished && this.s > FINISH_S + 14;
    const brake = auto ? 1 : c.brake;
    const steer = auto ? clamp((centerX(this.s) - this.pos.x) * 0.05, -0.6, 0.6) : c.steer;
    const wantTuck = auto || brake > 0.1 ? 0 : c.tuck;
    this.tuck = damp(this.tuck, wantTuck, wantTuck > this.tuck ? 0.22 : 0.14, DT);

    if (this.fall >= 0) this.tumble();
    else if (this.grounded) {
      this.press(c, auto);
      if (this.grounded) this.ground(steer, brake, c.air);
    } else this.air(c.air);

    this.nets();
    this.maxSpeed = Math.max(this.maxSpeed, this.speed);
  }

  /** Temps avant le lip du kicker que l'on est en train de monter, ou Infinity. */
  private timeToLip() {
    const s = this.s, u = Math.abs(this.pos.x - centerX(s)), v = -this.vel.z;
    if (v < 3) return Infinity;
    const k = KICKERS.find((q) => s > q.lip - q.run - 15 && s < q.lip && u < q.half + 3);
    return k ? (k.lip - s) / v : Infinity;
  }

  /** Espace : on se comprime, puis on se détend. Sur un kicker, l'élan sert au lip ; ailleurs, c'est un petit saut. */
  private press(c: Controls, auto: boolean) {
    if (c.jump && !auto) {
      this.charge = Math.min(1, this.charge + DT / POP.charge);
      if (this.pop.kind !== 'aucun') this.pop = noPop();
      return;
    }
    if (this.charge <= 0) return;
    const charge = this.charge, timing = this.timeToLip();
    this.charge = 0;
    this.crouchVel -= 5.5 * charge;
    if (timing < POP.reach) {
      const time = timing <= POP.window ? 1 : lerp(1, POP.early, smooth(POP.window, POP.window + 0.38, timing));
      this.pop = { kind: timing > POP.window ? 'trop tôt' : charge > 0.95 ? 'parfait' : 'partiel', strength: time * charge, charge, timing };
    } else if (!auto) {
      this.pop = { kind: 'petit saut', strength: charge, charge, timing: -1 };
      this.vel.addScaledVector(this.normal, POP.hop * lerp(0.45, 1, charge));
      this.leave(c.air, true);
    }
  }

  private ground(steer: number, brake: number, keys: AirKeys) {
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
    this.skid = damp(this.skid, speed > 1.2 ? brake : 0, brake > this.skid ? SKID.tau : this.slide > 0 ? 0.26 : 0.11, DT);
    if (this.slide > 0) {
      // réception de travers : la vitesse se perd pendant tout le dérapage, pas d'un coup
      this.slide -= DT;
      vel.multiplyScalar(1 - this.scrub * DT);
    }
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
      // carres : elles ramènent la vitesse dans l'axe des skis, dans la limite de l'accroche (pas pendant un dérapage de réception, qui dévierait la trajectoire)
      const grip = CARVE.grip * support * (1 - this.skid) * (this.slide > 0 ? 0 : 1);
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
      this.leave(keys, false);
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
    this.legs(lerp(lerp(LEGS.stand, LEGS.tuck, this.tuck) + (LEGS.brake - LEGS.stand) * this.skid, LEGS.press, smooth(0, 0.7, this.charge)));
    this.settle.slerp(ONE, 1 - Math.exp(-DT / 0.1));
    this.stand(this.q).premultiply(this.settle);
    this.offset.multiplyScalar(Math.exp(-DT / 0.07));
  }

  /** Côté par lequel contourner la face où l'on est arrêté (-1 ou 1), ou 0 s'il n'y a pas de face. */
  private wayAround() {
    const s = this.s, u = this.pos.x - centerX(s);
    const face = KICKERS.some((k) => s > k.lip - k.run && s < k.lip && Math.abs(u) < k.half + 5);
    return face && this.normal.z > 0.02 ? (u < 0 ? -1 : 1) : 0;
  }

  private leave(keys: AirKeys, hop: boolean) {
    this.grounded = false;
    this.airTime = 0;
    this.takeoff.copy(this.pos);
    this.takeoffSpeed = this.vel.length();
    this.apexY = this.pos.y;
    const s = this.s;
    this.takeoffKicker = KICKERS.findIndex((k) => s >= k.lip - 1 && s < k.lip + 2 && Math.abs(this.pos.x - centerX(s)) < k.half + 3);
    if (this.takeoffKicker >= 0) {
      // encore comprimé au lip : la détente part toute seule, mais faiblement
      if (this.charge > 0) this.pop = { kind: 'trop tard', strength: POP.late * this.charge, charge: this.charge, timing: 0 };
      // le pop, et lui seul, ajoute de la vitesse. Sans Espace, il vaut zéro : on part sur la tangente du lip
      if (this.pop.strength > 0) { this.vel.addScaledVector(this.normal, POP.speed * this.pop.strength); this.crouchVel -= 4 * this.pop.strength; }
    } else if (!hop) this.pop = noPop();
    this.charge = 0;
    this.slide = 0;
    this.fromSwitch = this.switch;
    this.predict();
    const big = this.takeoffKicker >= 0 || this.ttl > AIR.bigAir;
    this.rot.start(this.q, this.vel, keys, 1 + POP.spin * (this.takeoffKicker >= 0 ? this.pop.strength : 0), big || hop, big, this.upFor > 0 && this.upFor <= AIR.fresh);
  }

  /** Estime le temps restant avant la neige en prolongeant la trajectoire. */
  private predict() {
    const h = 1 / 40, p = _p.copy(this.pos), v = _w.copy(this.vel);
    let gap = 1;
    for (let i = 0; i < 280; i++) {
      const k = GLIDE.dragAir * v.length();
      v.x -= v.x * k * h; v.y -= (G + v.y * k) * h; v.z -= v.z * k * h;
      p.addScaledVector(v, h);
      const now = p.y - height(p.x, p.z);
      if (now <= 0) {
        this.ttl = (i + gap / Math.max(gap - now, 1e-6)) * h;
        this.spot.vel.copy(v); normalAt(p.x, p.z, this.spot.normal);
        return;
      }
      gap = now;
    }
    this.ttl = 7;
  }

  private air(keys: AirKeys) {
    const { pos, vel, rot } = this;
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
    // la prévision est refaite vingt fois par seconde ; entre deux, on décompte
    this.ttl = Math.max(0, this.ttl - DT);
    if ((this.look = (this.look + 1) % 6) === 0) this.predict();
    rot.step(keys, vel, this.airTime, this.ttl, this.assist, this.spot);
    this.q.copy(rot.q);
    this.offset.copy(rot.offset);
    const stretch = this.pop.strength > 0 && this.airTime < 0.28;
    this.legs(this.ttl < 0.32 ? LEGS.reach : stretch ? 0.02 : lerp(LEGS.air, LEGS.group, rot.group));
    const snow = height(pos.x, pos.z);
    if (pos.y <= snow) this.land(snow);
  }

  private land(snow: number) {
    const { pos, vel, normal: n, rot } = this;
    pos.y = snow;
    normalAt(pos.x, pos.z, n);
    const speed = vel.length();
    const impact = Math.max(0, -vel.dot(n));
    vel.addScaledVector(n, impact);
    // un choc franc coûte un peu de vitesse
    vel.multiplyScalar(1 - clamp((impact - LAND.hard) * 0.02, 0, 0.3));

    // --- skis contre la vitesse réelle, corps contre la normale de la pente
    const tilt = Math.acos(clamp(_h.set(0, 1, 0).applyQuaternion(this.q).dot(n), -1, 1));
    _f.set(0, 0, -1).applyQuaternion(this.q);
    _f.addScaledVector(n, -_f.dot(n)).normalize();
    _d.copy(vel).normalize();
    // angle signé des skis par rapport à la vitesse, positif vers la droite
    const slip = Math.atan2(_f.dot(_r.crossVectors(_d, n)), _f.dot(_d));
    const back = Math.abs(slip) > Math.PI / 2, off = back ? wrapAngle(slip + Math.PI) : slip, dev = Math.abs(off);
    const real = this.airTime > 0.25;
    const result: Result = dev > LAND.clean || tilt > LAND.lean ? 'chute' : dev > LAND.perfect || tilt > LAND.leanPerfect || Math.abs(rot.miss) > LAND.perfect ? 'correcte' : 'parfaite';
    const course = Math.atan2(vel.x, -vel.z);

    this.grounded = true;
    this.load = 1 + impact * 0.35;
    if (real) {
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
        result, off: dev, tilt, switched: back, fromSwitch: this.fromSwitch,
        axis: rot.axis, axisTilt: rot.tilt, phi: rot.phiDone + rot.phi, psi: rot.psi, total: rot.total, inverted: rot.inverted, aided: Math.sign(rot.aided || 1) * rot.helped, pop: this.pop,
      };
      this.landings++;
    }
    this.pop = noPop();
    if (result === 'chute') { this.crash(course); return; }
    this.switch = back;
    if (result === 'correcte' && dev > LAND.perfect) {
      // de travers : les skis gardent leur angle et le dérapage les ramène
      this.yaw = course + off;
      this.skid = dev / SKID.angle;
      this.skidSide = Math.sign(off) || 1;
    } else this.yaw = course;
    const lost = Math.max(tilt, Math.abs(rot.miss) + rad(13));
    const wrong = Math.max(sat((dev - LAND.perfect) / (LAND.clean - LAND.perfect)), sat((lost - LAND.leanPerfect) / (LAND.lean - LAND.leanPerfect)));
    this.slide = result === 'correcte' ? 0.7 : 0;
    this.scrub = result === 'correcte' ? -Math.log(1 - lerp(0.05, LAND.scrub, wrong)) / 0.7 : 0;
    // l'écart restant entre le corps en l'air et la position debout se referme en un instant
    this.settle.copy(this.q).multiply(this.stand(_q).invert());
  }

  /** Chute : le skieur bascule sur le côté, glisse, puis se relève face à la pente. */
  private crash(course: number) {
    this.falls++;
    this.fall = 0;
    this.fallFrom.copy(this.q);
    this.fallOff.copy(this.offset);
    this.vel.multiplyScalar(FALL.keep);
    this.skid = this.slide = this.lean = this.leanVel = 0;
    // il tombe du côté où il penche déjà, un peu vers l'aval
    const n = this.normal;
    _d.set(Math.sin(course), 0, -Math.cos(course));
    _d.addScaledVector(n, -_d.dot(n)).normalize();
    _h.set(0, 1, 0).applyQuaternion(this.q).addScaledVector(_d, 0.5);
    _r.crossVectors(n, _d);
    this.fallTurn = Math.atan2(_h.dot(_r), _h.dot(_d));
    if (Math.abs(this.fallTurn) < 0.3) this.fallTurn = 0.3 * (Math.sign(this.fallTurn) || 1);
    this.lying(_q, course);
    _f.set(0, 0, -1);
    this.fallSide = _f.clone().applyQuaternion(this.q).dot(_f.applyQuaternion(_q)) < 0 ? -this.fallSide : this.fallSide;
  }

  /** Couché sur le côté, les skis à plat dans la neige. `fallTurn` = direction de la tête par rapport à la glissade. */
  private lying(out: Quaternion, course: number) {
    const n = this.normal, c = Math.cos(this.fallTurn), s = Math.sin(this.fallTurn);
    _d.set(Math.sin(course), 0, -Math.cos(course));
    _d.addScaledVector(n, -_d.dot(n)).normalize();
    _r.crossVectors(n, _d);
    _h.set(0, 0, 0).addScaledVector(_d, c).addScaledVector(_r, s);
    _a.copy(n).multiplyScalar(this.fallSide);
    return out.setFromRotationMatrix(_m.makeBasis(_a, _h, _p.crossVectors(_a, _h)));
  }

  private tumble() {
    const { pos, vel, normal: n } = this;
    this.fall += DT;
    const t = this.fall, speed = vel.length(), rise = smooth(FALL.slide, FALL.total, t);
    _a.set(0, -G, 0);
    if (speed > 0.1) _a.addScaledVector(vel, -Math.min(FALL.mu * (1 - rise) * G + 0.002 * speed * speed, speed / DT) / speed);
    // il se relance lui-même en se relevant
    if (rise > 0 && speed < FALL.minSpeed) { _f.set(0, 0, -1).addScaledVector(n, n.z).normalize(); _a.addScaledVector(_f, 16); }
    vel.addScaledVector(_a, DT);
    const free = pos.y + vel.y * DT;
    pos.x += vel.x * DT; pos.z += vel.z * DT;
    const snow = height(pos.x, pos.z);
    normalAt(pos.x, pos.z, _n);
    n.lerp(_n, 1 - Math.exp(-DT / 0.03)).normalize();
    if (free > snow + 0.02) pos.y = free;
    else { pos.y = snow; const vn = vel.dot(_n); if (vn < 0) vel.addScaledVector(_n, -vn); }
    this.load = damp(this.load, 1, 0.05, DT);
    const course = speed > 1 ? Math.atan2(vel.x, -vel.z) : this.yaw;
    // la glissade le ramène pieds devant
    this.fallTurn += (Math.sign(this.fallTurn) * Math.PI - this.fallTurn) * (1 - Math.exp(-DT / 0.4));
    this.lying(this.q, course);
    this.offset.copy(n).multiplyScalar(0.24);
    if (t < FALL.tip) {
      const k = smooth(0, FALL.tip, t);
      this.q.copy(_q.copy(this.fallFrom).slerp(this.q, k));
      this.offset.lerpVectors(this.fallOff, this.offset, k);
    } else if (rise > 0) {
      this.switch = false;
      this.yaw = course;
      this.q.slerp(this.stand(_q), rise);
      this.offset.multiplyScalar(1 - rise);
    }
    this.legs(t < FALL.slide ? 0.62 : LEGS.stand);
    if (t >= FALL.total) {
      this.fall = -1;
      this.switch = false;
      this.yaw = course;
      this.settle.identity();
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
      if (this.grounded && this.fall < 0) this.yaw = Math.atan2(this.vel.x, -this.vel.z);
      if (out > 1.5) this.netHits++;
    }
  }
}
