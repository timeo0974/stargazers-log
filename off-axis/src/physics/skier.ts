import { Matrix4, Quaternion, Vector3 } from 'three';
import { BIG_AIR } from '../course/big-air.ts';
import type { Course } from '../course/course.ts';
import type { Rail } from '../course/rail.ts';
import { clamp, damp, lerp, rad, sat, smooth, wrapAngle } from '../course/maths.ts';
import { obstaclesOf } from '../course/obstacles.ts';
import { GROOMED, type Snow } from '../course/surface.ts';
import { AirRotation, noKeys, type AirKeys, type Axis } from './air.ts';
import { Balance } from './balance.ts';
import { Body, HEAD, HIP, SHOULDER, SKIS } from './body.ts';
import { AIDS, AIR, ARM, BALANCE, CARVE, DRAG, DT, FALL, G, GLIDE, LAND, LEGS, NET, POP, RAIL, REBOUND, SKID, STICK, type AidLevel } from './constants.ts';
import { GRABS, REACH, type GrabName } from './grabs.ts';
import { Poser } from './pose.ts';
import { Ragdoll, type FallKind } from './ragdoll.ts';
import { RailRide } from './ride.ts';
import { Snapshot } from './view.ts';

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
/** Réception jugée en continu, de la mieux tenue à la chute. */
export type Outcome = 'propre' | 'rattrapée' | 'déséquilibrée' | 'chutée';
/** Pourquoi on est tombé. */
export type Cause = 'réception' | 'carre' | 'équilibre' | 'filet' | 'arbre' | 'pylône' | 'rail';
export interface FallInfo {
  cause: Cause; kind: FallKind;
  /** vitesse au moment de la chute, puis en se relevant (m/s), et temps passé à terre (s) */
  from: number; to: number; time: number;
  /** tours faits par le corps, skis et bâtons perdus */
  turns: number; skis: number; poles: number;
}
/** Un ski : sa carre, sa part de l'appui, sa prise. Chacun lit la neige sous lui. */
export class Ski {
  readonly side: number;
  readonly snow: Snow = { ...GROOMED };
  /** angle de carre (rad), part de l'appui, part de la prise utilisée (1 = il lâche), dérapage (rad) */
  edge = 0; press = 0.5; used = 0; slip = 0;
  constructor(side: number) { this.side = side; }
}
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
  /** rail quitté juste avant ce saut */
  rail: RailInfo | null;
  /** tenue de la réception, et ce qu'elle a demandé : 0 = rien, 1 = la limite */
  outcome: Outcome;
  risk: number;
  /** grabs tenus pendant ce saut, avec leur durée (s) */
  grabs: Array<{ name: GrabName; time: number }>;
}

export interface RailInfo {
  id: string;
  /** durée et longueur de la glissade */
  time: number;
  length: number;
  /** angle des skis une fois posés, puis à la sortie (radians) */
  on: number;
  off: number;
  /** rotation entre la sortie et la neige, signée */
  out: number;
  popped: boolean;
  end: 'bout' | 'pop' | 'chute' | '';
}

const _n = new Vector3(), _f = new Vector3(), _r = new Vector3(), _a = new Vector3(), _p = new Vector3(), _w = new Vector3(), _d = new Vector3(), _h = new Vector3(), _g = new Vector3(), _gf = new Vector3();
const _m = new Matrix4(), _q = new Quaternion(), _w4 = new Quaternion(), ONE = new Quaternion();
const STILL = noKeys();
/** au-dessous de cette vitesse, on ne tombe pas : on pose un pied (m/s) */
const BALANCE_MIN = 3.6;
const outcomeOf = (risk: number): Outcome => (risk < 0.3 ? 'propre' : risk < 0.66 ? 'rattrapée' : risk < 1 ? 'déséquilibrée' : 'chutée');

/**
 * Le skieur vu par la physique : deux skis, un centre de masse qui peut leur échapper, et un corps complet.
 * Debout, la pose découle de l'état ; à terre, c'est le ragdoll qui décide.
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
  readonly ride = new RailRide();
  /** rail visé par la trajectoire en cours, et dernier rail glissé */
  aim: Rail | null = null;
  lastRail: RailInfo | null = null;
  /** accroches, chocs contre un rail */
  rails = 0;
  railHits = 0;
  /** rail qu'on vient de quitter : il ne raccroche pas */
  private left: Rail | null = null;
  private readonly was = new Vector3();
  private jumpFree = true;
  private jumping = false;
  /** 0 … 1 : face à un rail, genoux fléchis et bras qui s'ouvrent */
  ready = 0;
  /** niveau d'aide, et correction avant la réception (coupée dans certains tests) */
  aidLevel: AidLevel = 'normal';
  assist = true;
  get aid() { return AIDS[this.aidLevel]; }
  readonly skis = [new Ski(-1), new Ski(1)] as const;
  readonly balance = new Balance();
  /** le corps entier, à ce pas et au précédent */
  readonly body = new Body();
  private readonly bodyWas = new Body();
  private readonly live = new Body();
  private readonly photo = new Snapshot();
  readonly poser = new Poser();
  readonly rag = new Ragdoll();
  /** rotation armée sur la neige, -1 … 1 : vrille (droite positive), bascule (avant positif) */
  readonly arm = { spin: 0, flip: 0 };
  /** grab : 0 … 1, lequel, de quelle main */
  grab = 0; grabKind = -1; grabHand = 1;
  private grabbed: Array<{ name: GrabName; time: number }> = [];
  /** appui de la neige seule, en g. `load` y ajoute la force du virage */
  weight = 1;
  /** appui emmagasiné dans le virage, allègement en cours, temps depuis le dernier changement de carre */
  private stored = 0; private light = 0; private lightFor = 0; private since = 0;
  /** changements de carre rendus avec du rebond */
  rebounds = 0;
  private due = 0; private slowDue = 0; private tip = 0; private tipRate = 0;
  /** dérapage involontaire, 0 … 1 */
  drift = 0;
  /** faute de carre récente, puis réception récente (s) */
  private caught = 0; private landed = 9;
  cause: Cause = 'équilibre';
  readonly tumbles: FallInfo[] = [];
  /** se relève : 0 … 1 */
  rise = 0;
  private hurry = false;
  private fellAt = 0;
  /** replacé sur la piste après une chute dehors : la caméra suit d'un coup */
  cuts = 0;
  /** compression, 0 … 1 */
  charge = 0;
  pop: PopInfo = noPop();
  /** temps estimé avant la réception (s) */
  ttl = 0;
  /** temps depuis le début de la chute, ou -1 */
  fall = -1;
  falls = 0;
  private readonly settle = new Quaternion();
  /** dérapage de réception : temps restant, et vitesse encore à perdre */
  private slide = 0;
  /** presque arrêté depuis tant de secondes */
  private stuck = 0;
  private scrub = 0;
  private fromSwitch = false;
  /** depuis combien de temps W (ou le joystick levé) est tenu */
  private upFor = 0; private backFor = 0;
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
  /** kicker du dernier envol, ou -1 */
  takeoffKicker = -1;

  /** piste chargée : on en change avec `use` */
  course: Course;
  constructor(course: Course = BIG_AIR) { this.course = course; this.reset(); }
  use(course: Course) { this.course = course; this.reset(); }

  get speed() { return this.vel.length(); }
  get s() { return -this.pos.z; }
  get finished() { return this.finishedAt >= 0; }

  reset() {
    const c = this.course, x = c.centerX(c.start.s) + c.start.u, z = -c.start.s;
    this.pos.set(x, c.height(x, z), z);
    this.vel.set(0, 0, 0);
    c.normalAt(x, z, this.normal);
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
    this.charge = this.ttl = this.slide = this.scrub = this.look = this.upFor = this.backFor = 0; this.kept = null;
    this.fall = -1;
    this.pop = noPop();
    this.rot.reset(); this.ride.reset();
    this.aim = this.left = this.lastRail = null; this.rails = this.railHits = this.ready = 0;
    this.settle.identity();
    this.offset.set(0, 0, 0);
    this.stand(this.q);
    this.balance.reset(); this.poser.reset();
    this.poser.flex = c.powder > 1 ? 1 : 0;
    this.arm.spin = this.arm.flip = this.grab = this.stored = this.light = this.lightFor = this.since = this.due = this.slowDue = this.tip = this.tipRate = this.drift = this.caught = this.rise = this.cuts = this.rebounds = 0;
    this.grabKind = -1; this.landed = 9; this.weight = 1; this.hurry = false; this.figS = this.figW = this.heldW = false; this.tumbles.length = 0; this.grabbed = [];
    for (const k of this.skis) { k.edge = k.slip = k.used = 0; k.press = 0.5; }
    for (let i = 0; i < 40; i++) this.record(0);
  }

  /**
   * Repart en pleine descente : `s` et `u` sur la piste, déjà lancé à `v` m/s, droit vers le bas.
   * Le chrono, la pointe et le nombre de chutes continuent.
   */
  place(s: number, u: number, v: number) {
    const { time, maxSpeed, falls } = this, c = this.course;
    this.reset();
    this.running = true; this.time = time; this.maxSpeed = maxSpeed; this.falls = falls;
    const x = c.centerX(s) + u;
    this.pos.set(x, c.height(x, -s), -s); c.normalAt(x, -s, this.normal);
    this.vel.set(0, 0, -1).addScaledVector(this.normal, this.normal.z).setLength(v);
    this.was.copy(this.pos);
    this.tip = Math.asin(clamp((this.normal.x * this.vel.x + this.normal.z * this.vel.z) / v, -1, 1));
    this.stand(this.q); this.poser.reset();
    for (let i = 0; i < 40; i++) this.record(0);
  }

  /** Pose du corps à cet instant. Celle du pas précédent est gardée : l'écart donne la vitesse de chaque membre. */
  private record(steer: number) {
    this.bodyWas.copy(this.body);
    if (this.fall < 0) this.poser.step(this.photo.take(this), steer, this.body);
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
    if (!this.running) { this.legs(LEGS.stand); this.stand(this.q); this.record(0); return; }
    this.time += DT;
    this.upFor = c.air.front || c.air.up ? this.upFor + DT : 0; this.backFor = c.air.back ? this.backFor + DT : 0;
    const { finish } = this.course;
    if (!this.finished && this.s >= finish) this.finishedAt = this.time;

    // Après la ligne, le skieur s'arrête tout seul en dérapage.
    const auto = this.finished && this.s > finish + 14;
    this.claim(c, auto);
    // S pressé juste avant Espace : devant un kicker, on laisse à l'autre doigt le temps d'arriver avant de déraper
    const early = c.air.back && this.backFor <= ARM.chord && this.grounded && this.timeToLip(ARM.far) < ARM.keep;
    const brake = auto ? 1 : this.figS || early ? 0 : c.brake;
    const steer = auto ? clamp((this.course.centerX(this.s) - this.pos.x) * 0.05, -0.6, 0.6) : c.steer;
    const wantTuck = auto || brake > 0.1 || this.figW ? 0 : c.tuck;
    this.tuck = damp(this.tuck, wantTuck, wantTuck > this.tuck ? 0.22 : 0.14, DT);

    this.was.copy(this.pos);
    this.jumping = c.jump;
    this.landed += DT; this.caught = Math.max(0, this.caught - DT);
    if (this.fall >= 0) this.tumble();
    else if (this.ride.rail) this.slideRail(c);
    else if (this.grounded) {
      const armed = this.press(c, auto);
      if (this.grounded) this.ground(armed ? steer * ARM.steer : steer, brake, c.air);
    } else this.air(c.air);

    if (this.fall < 0) {
      if (this.course.rails.length && !this.ride.rail) this.fend();
      this.nets();
      this.bump();
    }
    this.maxSpeed = Math.max(this.maxSpeed, this.speed);
    this.record(c.steer);
  }

  /** Se relever tout de suite, sans attendre la fin de la glissade. */
  getUp() { if (this.fall >= 0) this.hurry = true; }

  /**
   * Espace tenu, S et W ne font plus qu'armer la rotation : ni frein, ni schuss. Une touche prise ainsi le reste jusqu'à ce qu'on la lâche,
   * même si Espace est lâché avant le bord. Sans kicker devant, elle reprend son rôle dès qu'Espace est lâché.
   * Seule exception, W gardé depuis le schuss : il reste un schuss et n'arme rien.
   */
  private claim(c: Controls, auto: boolean) {
    const { air } = c, up = air.front || air.up;
    if (this.fall >= 0 || auto) { this.figS = this.figW = false; return; }
    if (this.grounded) {
      if (c.jump) {
        if (this.charge === 0) this.heldW = this.upFor > ARM.fresh;
        if (!up) this.heldW = false;
        this.figS ||= air.back; this.figW ||= air.front && !this.heldW;
      } else {
        const lip = this.timeToLip(ARM.far);
        // POP vient d'être lâché devant le bord : une touche pressée maintenant est aussi pour la figure
        if (this.pop.timing >= 0 && this.pop.timing <= ARM.keep && lip < ARM.keep) { this.figS ||= air.back && this.backFor <= this.pop.timing + 0.1; this.figW ||= air.front && !this.heldW && this.upFor <= this.pop.timing + 0.1; }
        // passé à côté du kicker : ce pop ne servira plus
        else if (lip > ARM.keep) { this.figS = this.figW = false; if (this.pop.timing >= 0) this.pop = noPop(); }
      }
    }
    if (!air.back) this.figS = false;
    if (!up) this.figW = false;
  }
  /** S, W : tenue pour la figure, pas pour freiner ni pour le schuss */
  figS = false; figW = false;

  /** Temps avant le lip du kicker que l'on est en train de monter, ou Infinity. @param far mètres regardés avant le pied du kicker */
  timeToLip(far = 15) {
    const s = this.s, u = this.pos.x - this.course.centerX(s), v = -this.vel.z;
    if (v < 1.5) return Infinity;
    const k = this.course.kickers.find((q) => s > q.lip - q.run - far && s < q.lip && Math.abs(u - q.u) < q.half + 3);
    return k ? (k.lip - s) / v : Infinity;
  }

  /**
   * Espace : on se comprime, puis on se détend. Sur un kicker, l'élan sert au lip ; ailleurs, c'est un petit saut.
   * Pendant la compression, A et D arment la vrille, S et W (repressés) la bascule : le buste s'enroule, les skis restent dans l'axe.
   * @returns vrai si une rotation est en train de s'armer
   */
  private press(c: Controls, auto: boolean) {
    const { arm } = this;
    if (c.jump && !auto) {
      this.charge = Math.min(1, this.charge + DT / POP.charge);
      if (this.pop.kind !== 'aucun') this.pop = noPop();
      const w = this.figW && c.air.front, b = this.figS, flip = w && b ? c.air.last || -1 : w ? 1 : b ? -1 : 0;
      // en Assisté, A et D seuls tournent encore les skis loin d'un kicker : la vrille ne s'y arme pas par accident
      const ok = !this.aid.launch || flip !== 0 || this.timeToLip() < 1.6, spin = ok ? c.air.spin : 0;
      const wind = (now: number, to: number) => (to && now * to >= 0 ? clamp(now + (to * DT) / ARM.time, -1, 1) : damp(now, 0, ARM.lose, DT));
      arm.spin = wind(arm.spin, spin); arm.flip = wind(arm.flip, flip);
      return spin !== 0 || flip !== 0 || Math.abs(arm.spin) > 0.15;
    }
    if (this.charge <= 0) {
      // l'élan armé tient jusqu'au lip si le pop était proche, ou tant que sa touche reste tenue devant un kicker. Sinon il se perd
      if (this.pop.timing < 0 || this.pop.timing > POP.reach) {
        const near = this.pop.timing >= 0 && this.timeToLip(ARM.far) < ARM.keep;
        if (!near || c.air.spin * arm.spin <= 0) arm.spin = damp(arm.spin, 0, ARM.lose, DT);
        if (!near || (arm.flip < 0 ? !this.figS : !this.figW)) arm.flip = damp(arm.flip, 0, ARM.lose, DT);
      }
      // Assisté : POP vient d'être lâché devant le bord, une direction annonce déjà la figure. Ni virage ni freinage
      if (this.aid.launch && this.pop.timing >= 0 && this.pop.timing <= POP.reach && (c.air.spin || c.air.back)) return true;
      return Math.abs(arm.spin) > 0.15;
    }
    // déjà armé, avec un kicker devant : lâcher trop tôt donne un pop faible, pas un petit saut qui ferait tout perdre
    const charge = this.charge, wound = Math.max(Math.abs(arm.spin), Math.abs(arm.flip)) > 0.15 || this.figS || this.figW;
    let timing = this.timeToLip(); if (wound && timing === Infinity) timing = this.timeToLip(ARM.far);
    this.charge = 0;
    this.crouchVel -= 5.5 * charge;
    if (timing < (wound ? ARM.keep : POP.reach)) {
      const time = timing <= POP.window ? 1 : lerp(1, POP.early, smooth(POP.window, POP.window + 0.38, timing));
      this.pop = { kind: timing > POP.window ? 'trop tôt' : charge > 0.95 ? 'parfait' : 'partiel', strength: time * charge, charge, timing };
    } else if (!auto) {
      this.pop = { kind: 'petit saut', strength: charge, charge, timing: -1 };
      this.vel.addScaledVector(this.normal, POP.hop * lerp(0.45, 1, charge));
      this.leave(c.air, true);
    }
    return false;
  }
  private heldW = false;

  private ground(steer: number, brake: number, keys: AirKeys) {
    // à la dernière foulée devant un rail, A et D préparent la rotation au lieu de carver
    if (steer && this.onRamp(0.32)) steer *= 0.1;
    this.ready = this.course.rails.length ? damp(this.ready, this.onRamp(0.65) ? 1 : 0, 0.12, DT) : 0;
    const { pos, vel, normal: n, skis, balance, aid } = this;
    const speed = vel.length(), quick = sat(speed / 9);
    // appui perpendiculaire à la neige, puis charge totale des jambes, en m/s²
    const gn = Math.max(this.weight, 0.15) * G * (1 - this.light), support = Math.max(this.load, 0.15) * G;

    // --- inclinaison : la touche demande un angle, le corps met un instant à y tomber.
    //     Un virage taillé suit la coupe des skis : à petite vitesse, elle ne porte qu'un petit angle
    const cut = Math.asin(sat((CARVE.over * speed * speed) / (CARVE.sidecut * G)));
    const maxLean = Math.min(lerp(CARVE.maxLean, CARVE.maxLeanTuck, this.tuck), cut);
    const leanTarget = steer * maxLean * (1 - 0.55 * brake) + this.skidSide * this.skid * brake * SKID.lean * quick;
    const w = CARVE.leanFreq * (1 + 0.25 * this.light), wasLean = this.lean;
    this.leanVel = clamp(this.leanVel + (w * w * (leanTarget - this.lean) - 2 * w * this.leanVel) * DT, -CARVE.leanRate, CARVE.leanRate);
    this.lean += this.leanVel * DT;
    this.edgeChange(wasLean, speed);

    // --- cap : en carving, le virage découle de l'inclinaison (pendule inversé)
    this.skid = damp(this.skid, speed > 1.2 ? brake : 0, brake > this.skid ? SKID.tau : this.slide > 0 ? 0.26 : 0.11, DT);
    if (this.slide > 0) {
      // réception de travers : la vitesse se perd pendant tout le dérapage, pas d'un coup
      this.slide -= DT;
      vel.multiplyScalar(1 - this.scrub * DT);
    }
    if (brake > 0.05 && this.skid < 0.25 && Math.abs(steer) > 0.2) this.skidSide = Math.sign(steer);
    const course = speed > 0.6 ? Math.atan2(vel.x, -vel.z) : this.yaw;
    const pivot = sat(1 - speed / CARVE.pivotSpeed), want = gn * Math.tan(this.lean);
    let rate = want / Math.max(speed, 5) + steer * CARVE.pivotRate * pivot;
    // skis à plat : ils cherchent doucement la ligne de pente
    rate += -Math.sin(this.yaw) * 0.22 * (1 - Math.abs(steer)) * sat(speed / 5);
    // on ne remonte pas la pente : au-delà d'une traversée, les skis n'ont plus rien pour tourner
    const limit = lerp(CARVE.maxHeading * 0.65, CARVE.maxHeading, sat(speed / 8));
    if (rate * this.yaw > 0) rate *= 1 - smooth(limit * 0.68, limit, Math.abs(this.yaw));
    // ils partent déjà de travers : tourner davantage ne sert plus à rien
    const off0 = wrapAngle(this.yaw - course);
    if (rate * off0 > 0) rate *= 1 - smooth(CARVE.drift * 0.3, CARVE.drift, Math.abs(off0));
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

    // --- les deux skis : chacun sa neige, sa carre, son appui et sa prise
    const hard = sat(Math.abs(this.lean) / CARVE.maxLean), buzz = 1 - CARVE.chatter[2] * sat((speed - CARVE.chatter[0]) / CARVE.chatter[1]);
    let mu = 0, plow = 0, grip = 0, hold = 0;
    for (const k of skis) {
      this.course.surface(pos.x + _r.x * 0.17 * k.side, pos.z + _r.z * 0.17 * k.side, k.snow);
      k.edge = this.lean * CARVE.angle;
      // le ski extérieur porte le virage ; un corps qui part d'un côté charge le ski de ce côté
      k.press = clamp(0.5 - 0.3 * hard * Math.sign(this.lean) * k.side + 0.45 * balance.side * k.side, 0.04, 0.96);
      const own = gn * k.press * k.snow.grip * buzz * (CARVE.flat + (1 - CARVE.flat) * sat(Math.abs(k.edge) / CARVE.bite)) * (1 - this.skid) * (this.slide > 0 ? 0 : 1);
      const ask = (-vr / CARVE.gripTau) * k.press, got = clamp(ask, -own, own);
      k.used = own > 0.01 ? sat(Math.abs(ask) / own) : 1; k.slip = this.slip;
      hold += got; grip += own; mu += k.snow.mu * k.press; plow += k.snow.plow * k.press;
    }
    this.due = damp(this.due, want, CARVE.gripTau, DT);
    const lack = this.skid < 0.3 && this.slide <= 0 ? Math.max(0, Math.abs(this.due) - grip) * sat((Math.abs(vr) / CARVE.gripTau - grip) / 3) : 0;
    if (lack > 3 && aid.edge > 0.5) this.caught = 0.9;
    this.drift = damp(this.drift, Math.max(sat(lack / 4), smooth(0.12, 0.5, Math.abs(this.slip)) * (1 - this.skid)), 0.06, DT);

    // --- forces
    _a.set(0, -G, 0);
    let tripped = 0;
    if (speed > 1e-3) {
      const open = sat((this.load - GLIDE.openLoad) / 0.7);
      const drag = lerp(DRAG.up, DRAG.tuck, this.tuck * (1 - open)) + plow;
      const side = Math.sin(this.slip), lean = (this.lean / CARVE.maxLean) ** 2;
      // la coupe des skis dessine un virage ; s'en écarter, trop serré ou trop large, arrache de la neige
      const own = CARVE.sidecut * Math.cos(Math.min(Math.abs(this.lean) * CARVE.angle, 1.4)), path = Math.abs(want) / (speed * speed), fit = path * own;
      const smear = fit > 1 ? Math.min(1, fit - 1) : 1 - fit;
      mu += SKID.mu * side * side + CARVE.plow * lean * (1 + CARVE.smear * smear);
      const slow = Math.min(drag * speed * speed + mu * support, speed / DT);
      _a.addScaledVector(vel, -slow / speed);
      // carres : elles ramènent la vitesse dans l'axe des skis, dans la limite de l'accroche (pas pendant un dérapage de réception, qui dévierait la trajectoire)
      _a.addScaledVector(_r, hold);
      // en dérapage, la touche dirige la trajectoire
      if (this.skid > 0.05) {
        const lat = steer * SKID.steer * this.skid * sat(speed / 8);
        _a.x += Math.cos(course) * lat;
        _a.z += Math.sin(course) * lat;
      }
      // faute de carre : les skis glissent de travers et le corps penche du côté où ils vont. La carre aval plante
      const wrong = this.lean * vr > 0 ? sat((Math.abs(this.lean) - 0.1) / 0.24) * sat((Math.abs(vr) - 2.6) / 4) : 0;
      if (wrong > 0.02 && this.slide <= 0) {
        tripped = Math.sign(vr) * wrong * 20 * aid.edge;
        _a.addScaledVector(_r, -vr * wrong * 7);
        if (wrong * aid.edge > 0.25) this.caught = 0.9;
      }
      // neige qui change d'un coup sous les skis : le corps, lui, continue
      this.slowDue = damp(this.slowDue, slow, 0.3, DT);
    }
    if (this.assist && Math.abs(steer) < 0.1) _a.x += this.guide() * aid.rail;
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
      } else if (brake < 0.1 || this.stuck > 1) {
        // le nez dans la pente et sans élan : on se retourne vers le bas, touche ou pas, en longeant le flanc plutôt qu'en le descendant de travers
        this.stuck = speed < 1.6 ? this.stuck + DT : 0;
        const fall = Math.atan2(n.x, -n.z), climb = smooth(0, 0.12, _f.y);
        const turn = Math.max(climb * 7, this.stuck > 0.35 ? 3.3 : 0);
        if (turn > 0) this.yaw += wrapAngle(clamp(fall, -GLIDE.along, GLIDE.along) - this.yaw) * (1 - Math.exp(-DT * turn));
        _a.addScaledVector(_f, GLIDE.skate * (1 - speed / GLIDE.skateBelow));
      }
    }

    // --- déplacement, puis contact avec la neige
    const before = vel.dot(n);
    vel.addScaledVector(_a, DT);
    const free = pos.y + vel.y * DT;
    pos.x += vel.x * DT;
    pos.z += vel.z * DT;
    const floor = this.course.height(pos.x, pos.z);
    this.course.normalAt(pos.x, pos.z, _n);
    const vn = vel.dot(_n);
    const support2 = -vn / DT;

    // le centimètre de marge compte : quand un pas tombe pile sur le bord, la neige y est encore à la hauteur des skis, et ils resteraient collés au mur du kicker
    if (support2 < -STICK && (free > floor || (free > floor - 0.01 && this.course.kickers.some((k) => -this.was.z < k.lip && this.s >= k.lip)))) {
      // le sol se dérobe : décollage sur la tangente exacte, sans rien ajouter
      pos.y = Math.max(free, floor);
      this.leave(keys, false);
      return;
    }
    pos.y = floor;
    // la neige tourne la vitesse sans la voler : seule la gravité perpendiculaire est absorbée
    const turned = vn - before + G * _n.y * DT;
    vel.addScaledVector(_n, -vn);
    const tangent = vel.length();
    if (tangent > 1e-3) vel.multiplyScalar(Math.sqrt(tangent * tangent + Math.min(turned * turned, 0.35)) / tangent);
    n.copy(_n);
    this.weight = damp(this.weight, clamp(support2 / G, 0, 7), 0.02, DT);
    // la force du virage s'ajoute à celle de la pente : c'est elle qui écrase les jambes
    this.load = Math.hypot(this.weight * (1 - this.light), Math.min(Math.abs(hold), Math.abs(want) + 2) / G);

    // --- équilibre : tout ce que le corps n'attendait pas le fait partir
    const down = tangent > 0.5 ? (n.x * vel.x + n.z * vel.z) / tangent : 0, tipRate = clamp((Math.asin(clamp(down, -1, 1)) - this.tip) / DT, -4, 4);
    balance.push(0, clamp((this.tipRate - tipRate) * 0.2 * aid.felt, -0.2, 0.2));
    this.tip = Math.asin(clamp(down, -1, 1)); this.tipRate = tipRate;
    const slowNow = speed > 1e-3 ? -_a.dot(_h.copy(vel).normalize()) + G * down * n.y : 0;
    const held = speed > BALANCE_MIN ? 1 : 0;
    const lost = balance.step(aid, clamp(this.load, 0.4, 1.5), (tripped + (Math.sign(this.due) * lack * BALANCE.lack + clamp(this.due - want, -9, 9) * BALANCE.turn) * aid.felt) * held, clamp(slowNow - this.slowDue, -9, 9) * 0.34 * aid.felt * held * +(this.slide <= 0), steer * Math.sign(balance.side));
    if (!held) { const calm = Math.exp(-DT / 0.12); balance.side *= calm; balance.fore *= calm; balance.sideV *= calm; balance.foreV *= calm; }

    this.legs(lerp(lerp(LEGS.stand, LEGS.tuck, this.tuck) + (LEGS.brake - LEGS.stand) * this.skid + (LEGS.slide + 0.12 - LEGS.stand) * this.ready * (1 - this.tuck), LEGS.press, smooth(0, 0.7, this.charge)));
    this.settle.slerp(ONE, 1 - Math.exp(-DT / 0.1));
    this.stand(this.q).premultiply(this.settle);
    this.offset.multiplyScalar(Math.exp(-DT / 0.07));
    if (this.landed > 0.9 && this.lastJump?.outcome === 'chutée') this.lastJump.outcome = 'déséquilibrée';
    if (lost) this.crash(this.landed < 1.6 ? 'réception' : this.caught > 0 ? 'carre' : 'équilibre');
  }

  /** Changement de carre : un virage bien appuyé et bien rythmé rend son énergie, les jambes se détendent et tout s'allège. */
  private edgeChange(was: number, speed: number) {
    this.since += DT;
    this.stored = damp(this.stored, sat((this.load - 1.12) / 0.55), this.load > 1.12 ? 0.22 : 0.45, DT);
    if (was * this.lean < 0 && Math.abs(this.leanVel) > 1.8 && speed > 6) {
      const beat = Math.exp(-(((this.since - REBOUND.beat) / REBOUND.spread) ** 2)), k = this.stored * beat;
      if (k > 0.25) {
        this.rebounds++; this.lightFor = REBOUND.time; this.crouchVel -= 2.4 * k;
        this.vel.multiplyScalar(1 + (REBOUND.gain * k) / Math.max(speed, 6));
      }
      this.stored *= 0.3; this.since = 0; this.bounce = k;
    }
    this.lightFor = Math.max(0, this.lightFor - DT);
    this.light = this.lightFor > 0 ? REBOUND.light * this.bounce * Math.sin((Math.PI * this.lightFor) / REBOUND.time) : 0;
  }
  private bounce = 0;

  /** Côté par lequel contourner la face où l'on est arrêté (-1 ou 1), ou 0 s'il n'y a pas de face. */
  private wayAround() {
    const s = this.s, u = this.pos.x - this.course.centerX(s);
    const face = this.course.kickers.find((k) => s > k.lip - k.run && s < k.lip && Math.abs(u - k.u) < k.half + 5);
    return face && this.normal.z > 0.02 ? (u < face.u ? -1 : 1) : 0;
  }

  /** Face à un rail, presque aligné et sans touche : une légère dérive finit de centrer les skis. Elle ne rattrape jamais plus d'un demi-mètre. */
  private guide() {
    if (!this.course.rails.length || this.vel.z > -4) return 0;
    const s = this.s, r = this.course.rails.find((r) => s < r.s0 && s > r.s0 + this.vel.z * 1.5 && Math.abs(this.pos.x - r.over(r.s0).x) < 2);
    if (!r) return 0;
    const t = (r.s0 - s) / -this.vel.z, dx = this.pos.x - r.over(r.s0).x, miss = dx + this.vel.x * t, k = r.easy ? 0 : 1;
    if (Math.abs(miss) > RAIL.guide[k] + r.half) return 0;
    return clamp(-dx * 5 - this.vel.x * 3.4, -RAIL.lead[k], RAIL.lead[k]);
  }

  /** Sur la rampe d'un rail, bien en face, à moins de `ahead` secondes du lip. */
  private onRamp(ahead: number) {
    if (!this.course.rails.length || this.vel.z > -2) return false;
    const s = this.s, near = this.course.rails.find((r) => s < r.s0 && s > r.s0 - 0.6 + this.vel.z * ahead);
    return !!near && Math.abs(this.pos.x + (this.vel.x * (near.s0 - s)) / -this.vel.z - near.over(near.s0).x) < RAIL.catch + near.half;
  }

  private leave(keys: AirKeys, hop: boolean) {
    this.grounded = false;
    this.airTime = 0;
    this.takeoff.copy(this.pos);
    this.takeoffSpeed = this.vel.length();
    this.apexY = this.pos.y;
    const s = this.s;
    // avec un pop ou un élan armé, quitter la face un peu avant le bord compte aussi : rien de ce qui est armé ne se perd
    const { arm, aid } = this, ready = !hop && (this.charge > 0 || this.pop.strength > 0 || arm.spin !== 0 || arm.flip !== 0), early = ready ? Math.max(1, -this.vel.z * POP.keep) : 1;
    this.takeoffKicker = this.course.kickers.findIndex((k) => s >= k.lip - early && s < k.lip + 2 && Math.abs(this.pos.x - this.course.centerX(s) - k.u) < k.half + 3);
    this.kept = ready && this.takeoffKicker >= 0 ? { spin: arm.spin, flip: arm.flip, charge: this.charge, pop: this.pop, lip: this.course.kickers[this.takeoffKicker].lip } : null;
    if (this.takeoffKicker >= 0) {
      // encore comprimé au lip : la détente part toute seule, mais faiblement
      if (this.charge > 0) this.pop = { kind: 'trop tard', strength: POP.late * this.charge, charge: this.charge, timing: 0 };
      // le pop, et lui seul, ajoute de la vitesse. Sans Espace, il vaut zéro : on part sur la tangente du lip
      if (this.pop.strength > 0) { this.vel.addScaledVector(this.normal, POP.speed * this.pop.strength * (this.course.kickers[this.takeoffKicker].pop ?? 1)); this.crouchVel -= 4 * this.pop.strength; }
    } else if (!hop) this.pop = noPop();
    this.charge = 0;
    this.slide = 0;
    this.fromSwitch = this.switch;
    this.predict();
    const big = this.takeoffKicker >= 0 || this.ttl > AIR.bigAir;
    this.rot.start(this.q, this.vel, keys, 1 + POP.spin * (this.takeoffKicker >= 0 ? this.pop.strength : 0), big || hop, big, this.upFor > 0 && this.upFor <= AIR.fresh, aid.launch && this.takeoffKicker >= 0 && (this.figS || this.backFor <= AIR.freshBack), aid.launch && this.takeoffKicker >= 0 && this.figW);
    // l'élan armé part avec le pop. Devant un rail, il ne sert qu'à mettre les skis en travers
    if (aid.launch && this.takeoffKicker >= 0 && !this.aim) this.rot.quick = clamp(AIR.full / Math.max(this.ttl, 0.1), 1, AIR.quick);
    if (!this.aim && (this.takeoffKicker >= 0 || (hop && !aid.launch))) this.rot.release(arm.spin, arm.flip, this.takeoffKicker >= 0 ? lerp(ARM.weak, 1, this.pop.strength) : 0.75 * this.pop.strength, aid);
    arm.spin = arm.flip = 0;
    // le déséquilibre du dernier pas part avec lui
    if (aid.follow < 1 && !this.rot.spinL && !this.rot.flipL) this.rot.trim = clamp(-this.balance.fore * 0.8, -ARM.trim, ARM.trim);
    this.balance.reset(); this.stored = this.light = this.lightFor = this.drift = 0;
    this.grab = 0; this.grabKind = -1; this.grabbed = [];
  }

  /** Estime le temps restant avant la neige en prolongeant la trajectoire. */
  private predict() {
    const h = 1 / 40, p = _p.copy(this.pos), v = _w.copy(this.vel);
    const rails = this.course.rails.length ? this.course.rails.filter((r) => r !== this.left && r.s1 > this.s && r.s0 < this.s + 90) : [];
    this.aim = null;
    let gap = 1;
    for (let i = 0; i < 280; i++) {
      const s0 = -p.z, y0 = p.y, x0 = p.x;
      const k = DRAG.air * v.length();
      v.x -= v.x * k * h; v.y -= (G + v.y * k) * h; v.z -= v.z * k * h;
      p.addScaledVector(v, h);
      for (const r of rails) {
        const s = -p.z;
        if (s < r.s0 || s0 > r.s1) continue;
        // premier instant où les skis sont au-dessus du rail, puis traversée de son dessus
        const a = Math.max(0, (r.s0 - s0) / (s - s0)), at = (f: number) => { const o = r.over(s0 + (s - s0) * f); return { dy: y0 + (p.y - y0) * f - o.y, dx: x0 + (p.x - x0) * f - o.x }; };
        const A = at(a), B = at(1);
        if (A.dy < -RAIL.sink || B.dy > 0 || s > r.s1) continue;
        const f = a + (1 - a) * clamp(A.dy / Math.max(A.dy - B.dy, 1e-6), 0, 1), H = at(f);
        if (Math.abs(H.dx) < RAIL.catch + r.half) { this.aim = r; this.ttl = (i + f) * h; this.spot.vel.copy(v); this.spot.normal.set(0, 1, 0); return; }
      }
      const now = p.y - this.course.height(p.x, p.z);
      if (now <= 0) {
        this.ttl = (i + gap / Math.max(gap - now, 1e-6)) * h;
        this.spot.vel.copy(v); this.course.normalAt(p.x, p.z, this.spot.normal);
        return;
      }
      gap = now;
    }
    this.ttl = 7;
  }

  private readonly ghost = new AirRotation();
  /** ce que donnerait la réception prévue par `foresee` : skis de travers, corps penché, rotation totale et bascule (rad) */
  readonly omen = { off: 0, tilt: 0, total: 0, phi: 0, flip: false };
  /** En l'air : si les touches restent tenues encore `hold` secondes, puis sont toutes lâchées, comment retombe-t-on ? Le vrai skieur ne change pas. */
  foresee(keys: AirKeys, hold: number) {
    const g = this.ghost.copy(this.rot), v = _g.copy(this.vel); let air = this.airTime;
    for (let left = this.ttl; left > 0; left -= DT, hold -= DT) {
      const drag = 1 - DRAG.air * v.length() * DT; v.multiplyScalar(drag); v.y -= G * DT; air += DT;
      g.step(hold > 0 ? keys : STILL, v, air, left, this.assist, this.spot, this.aid);
    }
    const n = this.spot.normal, f = _gf.set(0, 0, -1).applyQuaternion(g.q); f.addScaledVector(n, -f.dot(n)).normalize(); v.addScaledVector(n, -v.dot(n)).normalize();
    const o = this.omen; o.off = Math.acos(clamp(Math.abs(f.dot(v)), 0, 1)); o.tilt = Math.acos(clamp(g.bodyUp.dot(n), -1, 1)); o.total = g.total; o.phi = g.phiDone + Math.abs(g.phi); o.flip = g.phiDone > 0 || g.flipping;
    return o;
  }

  private air(keys: AirKeys) {
    const held = keys.spin;
    const { pos, vel, rot } = this;
    const speed = vel.length();
    this.airTime += DT;
    _a.set(0, -G, 0).addScaledVector(vel, -DRAG.air * speed);
    pos.addScaledVector(vel, DT).addScaledVector(_a, 0.5 * DT * DT);
    vel.addScaledVector(_a, DT);
    this.apexY = Math.max(this.apexY, pos.y);
    this.load = this.weight = damp(this.load, 0, 0.03, DT);
    this.balance.fight = damp(this.balance.fight, 0, 0.12, DT); this.balance.side = damp(this.balance.side, 0, 0.12, DT); this.balance.fore = damp(this.balance.fore, 0, 0.12, DT);
    this.skid = damp(this.skid, 0, 0.15, DT);
    this.lean = damp(this.lean, 0, 0.3, DT);
    this.leanVel = 0;
    // la prévision est refaite vingt fois par seconde ; entre deux, on décompte
    this.ttl = Math.max(0, this.ttl - DT);
    if ((this.look = (this.look + 1) % 6) === 0) this.predict();
    if (this.aim && !rot.flipping && rot.axis === 'aucun') {
      // un rail arrive : A ou D met les skis en travers, à 90° et pas plus
      const base = this.switch ? Math.PI * Math.sign(rot.facing || 1) : 0;
      if (keys.spin) rot.seek = base + (keys.spin * Math.PI) / 2;
      else if (rot.seek === null) rot.seek = base;
      keys = STILL;
    } else if (rot.seek !== null && !this.aim) rot.seek = null;
    this.reachFor(keys.grab);
    rot.step(keys, vel, this.airTime, this.ttl, this.assist, this.spot, this.aid, this.grab > 0.25 ? lerp(rot.group, GRABS[this.grabKind].group, this.grab) : -1);
    this.q.copy(rot.q);
    this.offset.copy(rot.offset);
    const stretch = (this.pop.strength > 0 || this.left !== null) && this.airTime < 0.28;
    this.legs(this.ttl < 0.32 ? LEGS.reach : stretch ? 0.02 : lerp(LEGS.air, LEGS.group, rot.group));
    if (this.course.rails.length && this.catchRail(held)) return;
    const snow = this.course.height(pos.x, pos.z);
    if (pos.y <= snow) { if (!this.kept || !this.graze(snow)) this.land(snow); }
    else if (pos.y < snow + 2 && this.airTime > 0.15 && this.hitsFirst()) this.land(snow, true);
  }
  /**
   * Micro-contact juste après l'envol. Avant le bord, les skis reprennent la face avec l'élan et le pop intacts : ils partiront au vrai décollage.
   * Après le bord, ils effleurent la table et la rotation continue.
   * @returns faux si le choc est trop fort : c'est alors une vraie réception
   */
  private graze(snow: number) {
    const { pos, vel, kept } = this, n = this.course.normalAt(pos.x, pos.z, _n), into = -vel.dot(n);
    if (!kept) return false;
    // tant que le bord est devant, on est encore sur le kicker, même après un petit bond
    const before = this.s <= kept.lip; if (this.airTime > (before ? POP.again : POP.graze) || into > (before ? POP.firm : POP.soft)) return false;
    pos.y = snow; vel.addScaledVector(n, into);
    if (!before) return true;
    this.grounded = true; this.normal.copy(n); this.airTime = this.ttl = 0; this.load = this.weight = 1; this.grab = 0; this.grabKind = -1; this.aim = null;
    Object.assign(this.arm, { spin: kept.spin, flip: kept.flip }); this.charge = kept.charge; this.pop = kept.pop; this.kept = null;
    this.yaw = Math.atan2(vel.x, -vel.z);
    this.stand(_q); this.settle.copy(this.q).multiply(_q.invert());
    this.tip = Math.asin(clamp((n.x * vel.x + n.z * vel.z) / Math.max(vel.length(), 0.5), -1, 1)); this.tipRate = this.due = this.slowDue = this.leanVel = 0;
    return true;
  }
  /** ce qui était armé au dernier envol : un micro-contact ne le fait pas perdre */
  private kept: { spin: number; flip: number; charge: number; pop: PopInfo; lip: number } | null = null;
  /** La tête, une épaule ou une hanche arrive-t-elle sur la neige avant les skis ? */
  private hitsFirst() {
    const { body: { j, p }, vel, course: { height } } = this, low = (a: Float64Array, i: number, r: number) => a[i + 1] + vel.y * DT - r < height(a[i] + vel.x * DT, a[i + 2] + vel.z * DT);
    return low(p, HEAD * 3, 0.15) || low(j, SHOULDER * 3, 0.13) || low(j, SHOULDER * 3 + 3, 0.13) || low(j, HIP * 3, 0.15) || low(j, HIP * 3 + 3, 0.15);
  }

  /** Grab : la main va chercher le ski, le tient, puis lâche à temps pour la réception. */
  private reachFor(key: number) {
    const free = this.airTime > 0.1 && this.ttl > REACH.clear;
    // on lâche un grab avant d'en prendre un autre
    if (key >= 0 && free && this.grab < 0.04 && this.grabKind !== key) {
      this.grabKind = key; this.grabHand = (this.rot.want || this.rot.spinL || 1) > 0 ? 1 : -1;
      this.grabbed.push({ name: GRABS[key].name, time: 0 });
    } else if (key >= 0 && free && this.grab < 0.04 && this.grabKind === key && !this.gripping) this.grabbed.push({ name: GRABS[key].name, time: 0 });
    const on = key >= 0 && free && key === this.grabKind;
    this.gripping = on;
    this.grab = damp(this.grab, on ? 1 : 0, on ? REACH.take : REACH.drop, DT);
    if (this.grab < 0.02 && !on) { this.grab = 0; this.grabKind = -1; }
    if (this.grab > 0.94 && this.grabbed.length) this.grabbed[this.grabbed.length - 1].time += DT;
  }
  private gripping = false;

  /** Accroche : seulement par le dessus, et à moins de 35 cm de l'axe. */
  private catchRail(key: number) {
    const { pos, vel, was, rot, ride } = this, s = this.s, s0 = -was.z;
    for (const r of this.course.rails) {
      if (r === this.left || s < r.s0 || s > r.s1) continue;
      const o = r.over(s), dy = pos.y - o.y, dx = pos.x - o.x, before = s0 < r.s0 ? was.y + ((pos.y - was.y) * (r.s0 - s0)) / (s - s0) - r.over(r.s0).y : was.y - r.over(s0).y;
      if (dy > 0 || before < -RAIL.sink || Math.abs(dx) >= RAIL.catch + r.half) continue;
      const facing = rot.facing, rate = rot.facingRate, tilt = Math.acos(clamp(rot.bodyUp.y, -1, 1));
      ride.board(r, r.along(s), 0, facing, rate, dx, vel.x, rot.seek, key);
      r.at(ride.t, _p, _d);
      ride.v = vel.dot(_d);
      const impact = Math.max(0, _h.copy(vel).addScaledVector(_d, -ride.v).length() * (vel.dot(_d) > 0 ? 1 : 0));
      if (tilt > RAIL.lean || ride.v < 1) { ride.reset(); this.left = r; this.strike(Math.sign(dx) || 1, 0.6); return true; }
      this.crouchVel += impact * LEGS.impact * 0.9;
      _q.copy(this.q);
      ride.place(pos, vel, this.normal, this.q);
      // l'orientation du saut rejoint celle du rail sans à-coup
      this.settle.copy(_q).multiply(_w4.copy(this.q).invert());
      this.q.copy(_q);
      this.load = 1 + impact * 0.3; this.weight = 1; this.airTime = 0; this.ttl = 0; this.slide = 0; this.lean = this.skid = 0; this.balance.reset(); this.grab = 0; this.grabKind = -1;
      this.jumpFree = !this.jumping; this.charge = 0; this.aim = null; this.rails++;
      this.pop = noPop();
      this.lastRail = { id: r.id, time: 0, length: 0, on: ride.on, off: 0, out: 0, popped: false, end: '' };
      return true;
    }
    return false;
  }

  /** Un pas sur le rail. */
  private slideRail(c: Controls) {
    const { ride, pos, vel } = this, r = ride.rail!, info = this.lastRail!;
    const what = ride.step(c.steer, c.air);
    this.load = damp(this.load, 1, 0.04, DT);
    info.time = ride.time; info.length = Math.min(ride.t, r.length) - ride.from; info.off = ride.turn;
    if (!c.jump) this.jumpFree = true;
    let push = 0;
    if (c.jump && this.jumpFree) this.charge = Math.min(1, this.charge + DT / POP.charge);
    else if (this.charge > 0) { push = this.charge; this.charge = 0; }
    ride.t = Math.min(ride.t, r.length);
    ride.place(pos, vel, this.normal, this.q);
    this.yaw = ride.heading;
    this.settle.slerp(ONE, 1 - Math.exp(-DT / 0.09));
    this.q.premultiply(this.settle);
    this.offset.multiplyScalar(Math.exp(-DT / 0.06));
    this.legs(lerp(LEGS.slide, LEGS.press, smooth(0, 0.8, this.charge)));
    if (what === 'chute') {
      info.end = 'chute';
      const side = Math.sign(ride.sway);
      vel.addScaledVector(_r.set(-ride.dir.z, 0, ride.dir.x).normalize(), side * 2.4);
      // il tombe du côté où il penchait, avec la vitesse de sa bascule
      this.record(c.steer);
      this.left = r; ride.reset(); this.yaw = Math.atan2(vel.x, -vel.z);
      this.crash('rail', true);
    } else if (push || what === 'fin' || ride.v < 0.9) this.leaveRail(c, push, what === 'fin');
  }

  /** Sortie : au bout, ou plus tôt avec un pop. La rotation en cours continue. */
  private leaveRail(c: Controls, push: number, end: boolean) {
    const { ride, vel, pos } = this, r = ride.rail!, info = this.lastRail!;
    if (push > 0 || !end) {
      const k = push > 0 ? lerp(0.5, 1, push) : 0.4;
      vel.addScaledVector(ride.up, RAIL.pop * k);
      this.crouchVel -= 4 * k;
      this.pop = { kind: 'petit saut', strength: k, charge: push, timing: -1 };
      // trop tôt pour finir au-dessus du bout : on s'écarte du tube, du côté où l'on penche
      const flight = ((2 * RAIL.pop * k) / G) * ride.v;
      if (r.length - ride.t < flight * 0.95) info.end = 'bout';
      else vel.addScaledVector(_r.set(-ride.dir.z, 0, ride.dir.x).normalize(), (Math.sign(c.steer * +(Math.abs(c.steer) > 0.3)) || Math.sign(ride.sway) || 1) * RAIL.aside);
    }
    info.end = push > 0 ? 'pop' : 'bout'; info.popped = push > 0;
    // les genoux et le buste rattrapent un balancement ; ce qui dépasse part en l'air avec lui
    const tippy = ride.sway;
    const key = ride.held ? 0 : c.air.spin, held = ride.held, rate = ride.turnRate, turn = ride.target ?? ride.turn, spin = ride.target === null ? key : 0;
    this.left = r;
    // le déséquilibre se paie : le corps part un peu du côté où il penchait
    vel.addScaledVector(_r.set(-ride.dir.z, 0, ride.dir.x).normalize(), Math.sin(ride.sway) * 1.6);
    ride.reset();
    this.grounded = false; this.airTime = 0; this.charge = 0;
    this.takeoff.copy(pos); this.takeoffSpeed = vel.length(); this.apexY = pos.y; this.takeoffKicker = -1;
    this.fromSwitch = Math.abs(wrapAngle(turn)) > Math.PI / 2 + 0.2;
    this.predict();
    this.rot.start(this.q, vel, c.air, 1 + POP.spin * push, true, false);
    this.rot.leaveRail(rate, spin, turn, this.aid);
    if (held) this.rot.ignoreSpin(held);
    this.balance.reset(); this.swayOut = tippy; this.grab = 0; this.grabKind = -1; this.grabbed = [];
  }

  /** balancement qui restait en quittant le rail (rad) */
  private swayOut = 0;

  /** Choc contre un rail : les pieds s'arrêtent, le corps continue et tombe du côté où il arrivait. */
  private strike(side: number, keep: number) {
    this.railHits++;
    this.vel.x = this.vel.x * 0.3 + side * 1.6; this.vel.y = Math.min(this.vel.y, 0.6);
    const lost = this.vel.z * (1 - keep);
    this.vel.z *= lerp(keep, 1, 0.45);
    this.crash('rail');
    this.rag.shove(_h.set(0, 0, -lost * 0.5), Ragdoll.feet);
  }

  /** Les rails sont solides : de côté ils dévient, de face ou de haut ils font tomber. */
  private fend() {
    const { pos, vel, was } = this, s = this.s;
    for (const r of this.course.rails) {
      if (s < r.s0 - 0.25 || s > r.s1 + 0.1) continue;
      const o = r.over(clamp(s, r.s0, r.s1)), dx = pos.x - o.x, thick = r.radius * 2;
      if (pos.y > o.y - RAIL.sink || pos.y + 1.1 < o.y - thick) continue;
      const across = Math.abs(Math.sin(this.heading - Math.atan2(vel.x, -vel.z)));
      const body = r.half + (r.kind === 'tube' ? r.radius : 0) + RAIL.leg, reach = body + (r === this.left ? 0 : RAIL.ski * (this.grounded ? 0 : across));
      if (Math.abs(dx) >= reach) continue;
      const side = Math.sign(dx) || 1, front = -was.z < r.s0 - 0.25 + 0.3 && s < r.s0 + 0.2;
      if (r === this.left) {
        // il vient de le quitter : il glisse le long du rail sans jamais le traverser ni s'y coincer
        if (front && Math.abs(dx) < body * 0.8) { pos.z = was.z; vel.z *= 0.8; }
        pos.x += side * Math.min(body - Math.abs(dx) > 0 ? body - Math.abs(dx) : 0, 4 * DT);
        if (vel.x * side < 1.6) vel.x = side * 1.6;
        continue;
      }
      const into = -vel.x * side;
      if (front && Math.abs(dx) < body * 0.85) { pos.z = was.z; this.strike(side, 0.18); return; }
      if (into > RAIL.bump || (!this.grounded && (across > 0.35 || was.y > r.over(clamp(-was.z, r.s0, r.s1)).y - 0.05))) { this.strike(side, 0.62); return; }
      // simple frottement : il est repoussé le long du rail
      pos.x = o.x + side * Math.max(Math.abs(dx), Math.min(body, Math.abs(dx) + 3 * DT));
      if (into > 0) { vel.x += side * into * 1.35; vel.multiplyScalar(0.985); this.railHits++; if (this.grounded) this.yaw = Math.atan2(vel.x, -vel.z); }
      if (this.grounded) pos.y = this.course.height(pos.x, pos.z);
    }
  }

  /** Cap des skis dans le monde. */
  get heading() { _f.set(0, 0, -1).applyQuaternion(this.q); return Math.atan2(_f.x, -_f.z); }

  private land(snow: number, body = false) {
    const { pos, vel, normal: n, rot, aid, balance } = this;
    if (!body) pos.y = snow;
    this.course.normalAt(pos.x, pos.z, n);
    const speed = vel.length();
    const impact = Math.max(0, -vel.dot(n));
    _w.copy(vel);
    vel.addScaledVector(n, impact);
    // un choc franc coûte un peu de vitesse
    vel.multiplyScalar(1 - clamp((impact - LAND.hard) * 0.02, 0, 0.3));

    // --- skis contre la vitesse réelle, corps contre la normale de la pente
    const up = _h.set(0, 1, 0).applyQuaternion(this.q), tilt = Math.acos(clamp(up.dot(n), -1, 1));
    _f.set(0, 0, -1).applyQuaternion(this.q);
    _f.addScaledVector(n, -_f.dot(n)).normalize();
    _d.copy(vel).normalize();
    _r.crossVectors(_d, n);
    // angle signé des skis par rapport à la vitesse, positif vers la droite
    const slip = Math.atan2(_f.dot(_r), _f.dot(_d));
    const back = Math.abs(slip) > Math.PI / 2, off = back ? wrapAngle(slip + Math.PI) : slip;
    // au pas, des skis de travers n'accrochent rien : on se remet droit
    const firm = smooth(2, 7, Math.hypot(speed, impact)), dev = Math.abs(off) * firm;
    const real = this.airTime > 0.25, short = sat((rot.quick - 1) / 0.4), clean = lerp(aid.across, LAND.clean + LAND.short * short, smooth(3.5, 5, impact));
    const crushed = impact > LAND.crush * (aid.launch ? 1.25 : 1);
    const course = Math.atan2(vel.x, -vel.z);

    // --- tout ce qui n'est pas aligné devient du déséquilibre : corps penché, choc hors de l'axe, rotation restante, skis en travers
    const side = Math.asin(clamp(up.dot(_r), -1, 1)), fore = Math.asin(clamp(up.dot(_d), -1, 1)), part = smooth(aid.give * 0.45, aid.give * 1.9, Math.abs(side)), long = aid.give + LAND.sagittal, part2 = smooth(long * 0.45, long * 1.9, Math.abs(fore));
    balance.reset();
    const omega = rot.omega(_a).cross(up), kick = impact * LAND.kick * aid.felt;
    balance.side = side * part * aid.felt; balance.fore = fore * part2 * aid.felt;
    const trip = dev > rad(9) ? -Math.sign(off) * Math.sin(dev - rad(9)) * sat(speed / 24) * LAND.trip * aid.felt : 0;
    balance.push(kick * Math.sin(side) * part + omega.dot(_r) * LAND.carry * aid.felt + trip + clamp(rot.psiRate, -5, 5) * 0.05 * aid.felt + (this.left ? Math.sin(this.swayOut) * 1.2 * aid.felt : 0), kick * Math.sin(fore) * part2 + omega.dot(_d) * LAND.carry * aid.felt);
    this.swayOut = 0;
    balance.side *= firm; balance.fore *= firm; balance.sideV *= firm; balance.foreV *= firm;
    let risk = Math.max(balance.risk(aid), sat((impact - 7) / (LAND.crush - 7)) * 0.98 * aid.felt, sat(dev / clean) * 0.5 * aid.felt);
    const broken = (body && firm > 0.5) || dev > clean || tilt * firm > LAND.lean + LAND.short * 0.6 * short || crushed;
    if (aid.launch && !broken && risk > 0.92) {
      // Assisté : tant que les angles restent raisonnables, les jambes tiennent
      const k = 0.92 / risk; balance.side *= k; balance.fore *= k; balance.sideV *= k; balance.foreV *= k; risk = 0.92;
    }
    if (broken) risk = Math.max(risk, 1);
    const result: Result = broken || risk >= 1 ? 'chute' : dev > LAND.perfect || tilt > LAND.leanPerfect || Math.abs(rot.miss) > LAND.perfect || risk > 0.66 ? 'correcte' : 'parfaite';

    this.grounded = true;
    if (this.left && this.lastRail) this.lastRail.out = rot.spun;
    this.load = 1 + impact * 0.35; this.weight = this.load;
    if (real) {
      this.crouchVel += impact * LEGS.impact;
      this.landed = 0;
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
        rail: this.left && this.lastRail && Math.hypot(pos.x - this.takeoff.x, pos.z - this.takeoff.z) < 60 && this.takeoffKicker < 0 ? this.lastRail : null,
        outcome: outcomeOf(risk), risk, grabs: this.grabbed,
      };
      this.landings++;
      // retombé d'un kicker : S encore tenu redevient un frein
      if (this.takeoffKicker >= 0) this.figS = this.figW = false;
    } else if (risk < 1) balance.reset();
    this.pop = noPop();
    this.left = this.aim = null;
    this.grab = 0; this.grabKind = -1;
    // trop loin pour des muscles : le corps part tel quel, avec toute sa vitesse
    if (broken && real) { vel.copy(_w); this.crash('réception'); return; }
    this.switch = back;
    if (dev > LAND.perfect) {
      // de travers : les skis gardent leur angle et le dérapage les ramène
      this.yaw = course + off;
      this.skid = Math.min(1, dev / SKID.angle);
      this.skidSide = Math.sign(off) || 1;
    } else this.yaw = course;
    const lost = Math.max(tilt, Math.abs(rot.miss) + rad(13));
    const wrong = Math.max(sat((dev - LAND.perfect) / (clean - LAND.perfect)), sat((lost - LAND.leanPerfect) / (LAND.lean - LAND.leanPerfect)));
    const rough = result !== 'parfaite';
    this.slide = rough ? 0.7 : 0;
    this.scrub = rough ? -Math.log(1 - lerp(0.05, LAND.scrub, wrong)) / 0.7 : 0;
    // l'écart restant entre le corps en l'air et la position debout se referme en un instant ; le déséquilibre, lui, reste à rattraper
    this.stand(_q).premultiply(_w4.setFromAxisAngle(_d, balance.side)).premultiply(_w4.setFromAxisAngle(_r, -balance.fore));
    this.settle.copy(this.q).multiply(_q.invert());
    this.tip = Math.asin(clamp(speed > 1 ? (n.x * vel.x + n.z * vel.z) / vel.length() : 0, -1, 1)); this.tipRate = 0; this.due = 0; this.slowDue = 0; this.stored = 0; this.since = 0;
    this.leanVel = 0;
  }

  /**
   * Chute : le corps passe au ragdoll, avec la pose, la vitesse et la rotation de cet instant.
   * @param posed la pose de ce pas a déjà été calculée
   */
  private crash(cause: Cause, posed = false) {
    if (this.fall >= 0) return;
    if (!posed) this.record(0);
    this.falls++; this.cause = cause;
    this.grounded = true; this.charge = 0; this.airTime = 0; this.arm.spin = this.arm.flip = 0;
    this.fall = 0; this.rise = 0; this.hurry = false;
    this.fellAt = this.vel.length();
    this.rag.start(this.course, this.bodyWas, this.body, this.vel);
    // debout, on suit les pieds ; à terre, le centre du corps : le passage se fait en douceur, la caméra ne saute pas
    const at = this.rag.pos, snow = this.course.height(at.x, at.z);
    this.lag.set(this.pos.x - at.x, this.pos.y - (snow + Math.max(0, at.y - snow - 0.5)), this.pos.z - at.z);
    // carre plantée ou filet : les pieds s'arrêtent, le haut du corps continue
    if (cause === 'carre') this.rag.shove(_h.copy(this.vel).multiplyScalar(-0.45), Ragdoll.feet);
    this.skid = this.slide = this.lean = this.leanVel = this.drift = this.light = this.grab = 0; this.grabKind = -1;
    this.settle.identity(); this.offset.set(0, 0, 0);
    if (this.lastJump && this.landed < 1.6) { this.lastJump.outcome = 'chutée'; this.lastJump.result = 'chute'; }
  }

  /** Un pas à terre : le ragdoll roule et glisse, la neige l'arrête, puis le skieur se relève. */
  private tumble() {
    const { pos, vel, normal: n, rag, course: { height, normalAt } } = this;
    this.fall += DT;
    if (this.rise === 0) {
      rag.step();
      vel.copy(rag.vel);
      pos.x = rag.pos.x; pos.z = rag.pos.z;
      const snow = height(pos.x, pos.z), high = rag.pos.y - snow;
      pos.y = snow + Math.max(0, high - 0.5);
      this.lag.multiplyScalar(Math.exp(-DT / 0.16));
      pos.add(this.lag);
      // le filet se tend sous le corps ; le point suivi par la caméra, lui, reste sur la piste
      const mid = this.course.centerX(this.s), side = this.course.netOffset(this.s) - 0.05;
      if (this.course.fence === 'filet') pos.x = clamp(pos.x, mid - side, mid + side);
      pos.y = Math.max(pos.y, height(pos.x, pos.z));
      normalAt(pos.x, pos.z, _n);
      n.lerp(_n, 1 - Math.exp(-DT / 0.05)).normalize();
      this.load = damp(this.load, 1, 0.05, DT);
      rag.write(this.body);
      const speed = vel.length();
      if (speed > 1.5) this.yaw = Math.atan2(vel.x, -vel.z);
      const calm = speed < FALL.rise - FALL.fetch * (+!rag.bound[0] + +!rag.bound[1]) * smooth(5, 3, this.fall) && rag.down > FALL.rest && (high < 0.9 || rag.down > 0.35) && rag.spin < FALL.calm + FALL.tame * Math.max(0, this.fall - 0.7);
      // Assisté : passé ce délai, on est remis debout dès 20 km/h, même en roulant encore un peu
      const helped = this.aid.launch && this.fall > FALL.help && speed < FALL.rise && high < 1.4;
      if (calm || helped || this.hurry || this.fall > FALL.max) this.getting();
      return;
    }
    // --- debout : la pose rejoint celle du skieur, en glissant au pas
    this.rise = Math.min(1, this.rise + DT / (this.hurry ? this.aid.up * 0.5 : this.aid.up));
    _f.set(Math.sin(this.yaw), 0, -Math.cos(this.yaw)).addScaledVector(n, -(Math.sin(this.yaw) * n.x - Math.cos(this.yaw) * n.z)).normalize();
    const go = damp(vel.length(), Math.max(vel.length(), 2), 0.3, DT);
    vel.copy(_f).multiplyScalar(go);
    pos.addScaledVector(vel, DT); pos.y = height(pos.x, pos.z);
    normalAt(pos.x, pos.z, n);
    this.stand(this.q); this.load = damp(this.load, 1, 0.05, DT); this.weight = 1;
    this.legs(lerp(0.85, LEGS.stand + 0.1, this.rise));
    this.poser.step(this.photo.take(this), 0, this.live);
    rag.lead(this.live, this.rise); rag.write(this.body);
    if (this.rise >= 1) {
      this.tumbles.push({ cause: this.cause, kind: this.kindOf, from: this.fellAt, to: vel.length(), time: this.fall, turns: rag.turns, skis: this.lostSkis, poles: this.lostPoles });
      this.fall = -1; this.rise = 0; this.left = null; this.body.copy(this.live);
    }
  }
  private readonly lag = new Vector3();
  private kindOf: FallKind = 'glissade'; private lostSkis = 0; private lostPoles = 0;

  /** Début du relevé : direction, et place sur la piste. */
  private getting() {
    const { pos, vel, rag, balance, course } = this;
    this.kindOf = rag.kind; this.lostSkis = +!rag.bound[0] + +!rag.bound[1]; this.lostPoles = +!rag.held[0] + +!rag.held[1];
    this.rise = 1e-6;
    this.switch = false; balance.reset(); this.settle.identity(); this.poser.reset();
    if (this.hurry && vel.length() > 5) vel.setLength(5);
    // face à la pente, sauf s'il glisse encore franchement dans une autre direction
    const way = Math.atan2(vel.x, -vel.z), slow = sat(vel.length() / 4);
    this.yaw = clamp(Math.abs(way) < 1.3 ? way * slow : 0, -1, 1);
    // tombé dehors, ou contre un rail : on le remet sur la neige libre la plus proche
    const x0 = pos.x, y0 = pos.y, c = course.centerX(this.s), lim = course.netOffset(this.s) - 1.6;
    if (Math.abs(pos.x - c) > lim) { pos.x = c + Math.sign(pos.x - c) * lim; if (Math.abs(pos.x - x0) > 3) this.cuts++; }
    for (const r of course.rails) if (this.s > r.s0 - 1.4 && this.s < r.s1 + 0.4) {
      const dx = pos.x - r.over(clamp(this.s, r.s0, r.s1)).x, gap = r.half + r.radius + 0.75;
      if (Math.abs(dx) < gap) pos.x += (Math.sign(dx) || 1) * (gap - Math.abs(dx));
    }
    obstaclesOf(course).near(pos.x, pos.z, (o) => { const d = Math.hypot(pos.x - o.x, pos.z - o.z), r = o.r + 0.7; if (d < r) { pos.x += ((pos.x - o.x) / (d || 1)) * (r - d); pos.z += ((pos.z - o.z) / (d || 1)) * (r - d); } });
    pos.y = course.height(pos.x, pos.z); course.normalAt(pos.x, pos.z, this.normal);
    rag.fetch();
    if (Math.abs(pos.x - x0) > 3) rag.shift(pos.x - x0, pos.y - y0, 0);
  }

  /** Arbres et pylônes : au pas, on les contourne ; plus vite, on s'y écrase. */
  private bump() {
    const { pos, vel, course } = this;
    if (Math.abs(pos.x - course.centerX(this.s)) < course.halfWidth(this.s) - 1.6) return;
    obstaclesOf(course).near(pos.x, pos.z, (o) => {
      if (this.fall >= 0 || pos.y > o.top) return;
      const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz), r = o.r + 0.3;
      if (d >= r) return;
      const into = -(vel.x * dx + vel.z * dz) / (d || 1);
      if (into > 2.8) { this.crash(o.kind); return; }
      pos.x = o.x + (dx / (d || 1)) * r; pos.z = o.z + (dz / (d || 1)) * r;
      if (into > 0) { vel.x += (dx / (d || 1)) * into * 1.1; vel.z += (dz / (d || 1)) * into * 1.1; this.balance.push(Math.sign(dx) * -into * 0.15, 0); }
      if (this.grounded) { pos.y = course.height(pos.x, pos.z); if (vel.length() > 0.5) this.yaw = Math.atan2(vel.x, -vel.z); }
    });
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

  /** Jusqu'où le corps et les skis dépassent `pos` vers le côté `side` (m). */
  private wide(side: number) {
    const { body: { j, p, q }, was } = this; let far = 0;
    const slope = this.course.centerX(this.s + 0.5) - this.course.centerX(this.s - 0.5);
    const see = (x: number, z: number) => { far = Math.max(far, (x - was.x + (z - was.z) * slope) * side); };
    for (let i = 0; i < 12; i++) see(j[i * 3], j[i * 3 + 2]);
    see(p[HEAD * 3] + side * 0.14, p[HEAD * 3 + 2]);
    for (let i = 0; i < 2; i++) { const k = (SKIS + i) * 3, h = (SKIS + i) * 4; for (let end = -0.88; end < 1; end += 1.76) { _h.set(0, 0, end).applyQuaternion(_q.fromArray(q, h)); see(p[k] + _h.x, p[k + 2] + _h.z); } }
    return Math.min(far, 1);
  }
  private nets() {
    const { centerX, netOffset, height, fence } = this.course, { pos, vel } = this, s = this.s, c = centerX(s), u = pos.x - c, side = Math.sign(u) || 1;
    if (Math.abs(u) < netOffset(s) - 1.8) return;
    // ni une main ni une spatule ne traverse : la place prise vers le filet dépend de la pose et du cap
    const limit = netOffset(s) - Math.max(0.45, this.wide(side) + 0.04);
    if (Math.abs(u) <= limit) return;
    // passé par-dessus, ou déjà dehors : le filet ne retient que ceux qui viennent de la piste
    if (Math.abs(u) > limit + 0.7 && Math.abs(this.was.x - centerX(-this.was.z)) > netOffset(-this.was.z) - 0.4) return;
    if (!this.grounded && pos.y > height(pos.x, pos.z) + NET.height) return;
    // vitesse relative à l'axe local du filet
    const slope = centerX(s + 0.5) - centerX(s - 0.5), out = ((vel.x + vel.z * slope) * side) / Math.hypot(1, slope);
    pos.x = c + side * limit;
    if (this.grounded) pos.y = height(pos.x, pos.z);
    if (out <= 0) return;
    if (out > 1.5) this.netHits++;
    // de face ou en long, c'est la violence du choc qui décide. Une corde casse, un filet retient
    if (out + this.speed * NET.along > NET.crash && this.speed > NET.slow) { if (fence === 'corde') pos.x = c + side * (limit + 0.3); this.crash('filet'); return; }
    // frôlé, il renvoie doucement vers la piste ; plus on le tend, plus il freine
    vel.x -= side * (out * 1.3 + 0.5);
    vel.multiplyScalar(1 - clamp(out * 0.05, 0.0005, 0.4));
    this.balance.push(side * out * 0.16 * this.aid.felt, 0);
    if (this.grounded) this.yaw = Math.atan2(vel.x, -vel.z);
  }
}
