import { Quaternion, Vector3 } from 'three';
import { clamp, damp, lerp, rad, sat, smooth, wrapAngle } from '../course/maths.ts';
import { AID, AIR, DT } from './constants.ts';

/** Familles de rotation, nommées par leur axe. Le nom complet de la figure viendra en phase 4. */
export type Axis = 'aucun' | 'spin' | 'cork' | 'bio' | 'flatspin' | 'sideflip' | 'backflip' | 'frontflip';

/** Touches vues par la rotation : chaque valeur est -1, 0 ou 1. */
export interface AirKeys {
  /** A = -1, D = +1 */
  spin: number;
  /** W (vers l'avant) */
  front: boolean;
  /** S (vers l'arrière) */
  back: boolean;
  /** flèche gauche = -1, droite = +1 */
  side: number;
  /** flèche bas : demi-vitesse */
  slow: boolean;
}
export const noKeys = (): AirKeys => ({ spin: 0, front: false, back: false, side: 0, slow: false });

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), TURN = Math.PI * 2;
const _q = new Quaternion(), _k = new Quaternion(), _t = new Quaternion(), _v = new Vector3(), _f = new Vector3(), _r = new Vector3(), _u = new Vector3();

/**
 * Orientation complète du skieur en l'air :
 *
 *   q = R(axe fixe dans le monde, phi) × base(t) × R(petit écart w) × R(axe tête-pieds, -(yaw + psi))
 *
 * - `base` : skis le long de la trajectoire. C'est elle qui fait atterrir droit quand on ne touche à rien.
 * - `phi`  : bascule autour de l'axe incliné. `psi` : vrille autour de l'axe tête-pieds.
 * - `w`    : écart de départ, rappelé vers zéro par un ressort. Il garantit l'absence de saut visible.
 *
 * Les degrés sont l'intégrale de phi et de psi. Aucun angle d'Euler n'est jamais relu.
 */
export class AirRotation {
  readonly q = new Quaternion();
  /** décalage des pieds : on tourne autour du centre de masse, pas autour des chaussures */
  readonly offset = new Vector3();
  axis: Axis = 'aucun';
  /** axe de la bascule, dans le monde, et son inclinaison par rapport à la verticale */
  readonly dir = new Vector3(0, 1, 0);
  tilt = 0;
  phi = 0; phiRate = 0; phiDone = 0;
  psi = 0; psiRate = 0;
  /** passages tête en bas */
  inverted = 0;
  private under = false;
  /** vrai pendant une bascule, jusqu'au retour droit */
  flipping = false;
  /** corps groupé, 0 … 1 */
  group = 0;
  /** un peu plus rapide après un pop réussi */
  boost = 1;
  /** l'aide peut encore corriger ça, en radians */
  aid = 0;
  aided = 0;
  /** sens de vrille voulu (touche active), pour les bras et la tête */
  want = 0;
  private yaw = 0;
  private head = 0;
  private pitch = 0;
  private follow = 1;
  private readonly w = new Vector3();
  private readonly wv = new Vector3();
  private readonly base = new Quaternion();
  // touches déjà enfoncées au décollage
  private heldSpin = 0; private heldSide = 0; private heldFront = false; private heldBack = false;
  private tricks = false;
  private big = false;

  /** Rotation totale en radians, bascule et vrille ajoutées. */
  get total() { return this.phiDone + Math.abs(this.phi) + Math.abs(this.psi); }
  get bodyUp() { return _u.copy(Y).applyQuaternion(this.q); }

  reset() {
    this.q.identity(); this.offset.set(0, 0, 0); this.axis = 'aucun'; this.dir.set(0, 1, 0); this.tilt = 0;
    this.phi = this.phiRate = this.phiDone = this.psi = this.psiRate = this.inverted = this.group = this.aid = this.aided = this.want = 0;
    this.under = this.flipping = false; this.boost = 1;
  }

  /**
   * @param tricks faux sur une simple bosse : tourner ne doit pas y lancer de vrille
   * @param big vrai saut : une touche A ou D gardée depuis le sol finit par compter
   */
  start(ground: Quaternion, vel: Vector3, keys: AirKeys, boost: number, tricks: boolean, big: boolean) {
    this.reset();
    this.boost = boost;
    this.tricks = tricks;
    this.big = big;
    this.aid = AID.max;
    this.heldSpin = keys.spin; this.heldSide = keys.side; this.heldFront = keys.front; this.heldBack = keys.back;
    this.head = Math.atan2(vel.x, -vel.z);
    this.pitch = Math.atan2(vel.y, Math.hypot(vel.x, vel.z));
    this.follow = 1;
    this.setBase();
    this.q.copy(ground);
    this.split(_k.copy(this.base).invert().multiply(ground));
    this.wv.set(0, 0, 0);
  }

  private setBase() {
    this.base.setFromAxisAngle(Y, -this.head).multiply(_t.setFromAxisAngle(X, this.pitch * this.follow));
  }

  /** Sépare une orientation relative à la base en vrille (autour de tête-pieds) et petit écart d'inclinaison. */
  private split(k: Quaternion) {
    if (Math.hypot(k.y, k.w) < 1e-6) this.yaw = 0;
    else this.yaw = wrapAngle(-2 * Math.atan2(k.y, k.w));
    _t.setFromAxisAngle(Y, this.yaw);
    _q.copy(k).multiply(_t);
    if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
    const s = Math.hypot(_q.x, _q.y, _q.z);
    const a = 2 * Math.atan2(s, _q.w);
    this.w.set(_q.x, _q.y, _q.z).multiplyScalar(s > 1e-9 ? a / s : 2);
  }

  /**
   * Lance une bascule autour d'un nouvel axe, à partir de l'orientation actuelle.
   * L'élan d'une bascule à peine commencée passe dans le ressort `w` : ni saut, ni à-coup.
   */
  private begin(axis: Axis, spin: number, side: number) {
    if (this.flipping) {
      const rest = this.phi - TURN * Math.round(this.phi / TURN);
      this.phiDone += Math.abs(this.phi - rest);
      _v.copy(this.dir).multiplyScalar(this.phiRate).applyQuaternion(_t.copy(this.base).invert());
      const yaw = this.yaw + this.psi;
      this.split(_k.copy(this.base).invert().multiply(this.q));
      this.wv.copy(_v);
      // la vrille déjà comptée reste comptée
      this.yaw = yaw + wrapAngle(this.yaw - yaw) - this.psi;
    }
    const facing = this.head + this.yaw + this.psi;
    _f.set(Math.sin(facing), 0, -Math.cos(facing));
    _r.set(-_f.z, 0, _f.x);
    const s = spin || side || 1, up = (deg: number) => { this.tilt = rad(deg); return Math.cos(this.tilt) * -s; };
    const lean = (deg: number, to: Vector3, k: number) => { this.dir.copy(Y).multiplyScalar(up(deg)).addScaledVector(to, Math.sin(this.tilt) * k); };
    // tourner à droite, vu de dessus, c'est tourner autour de -Y ; partir en arrière, c'est tourner autour de +droite
    if (axis === 'cork' || axis === 'bio') {
      // vers l'arrière pour un cork, vers l'avant pour un bio, et un peu du côté du flip correspondant
      _v.copy(_f).multiplyScalar(s * Math.cos(AIR.corkSide)).addScaledVector(_r, Math.sin(AIR.corkSide));
      lean(AIR.corkTilt, _v, axis === 'cork' ? 1 : -1);
    }
    else if (axis === 'flatspin') lean(AIR.flatTilt, _r, 1);
    else {
      this.tilt = Math.PI / 2;
      if (axis === 'sideflip') this.dir.copy(_f).multiplyScalar(side);
      else this.dir.copy(_r).multiplyScalar(axis === 'backflip' ? 1 : -1);
    }
    this.dir.normalize();
    this.axis = axis;
    this.phi = this.phiRate = 0;
    this.flipping = true;
  }

  /**
   * Un pas à 120 Hz.
   * @param ttl temps estimé avant la réception
   * @param assist aide à la réception
   */
  step(keys: AirKeys, vel: Vector3, airTime: number, ttl: number, assist: boolean) {
    // --- 1. touches : ce qui était enfoncé au sol ne compte pas tout de suite
    if (keys.spin !== this.heldSpin) this.heldSpin = 0;
    if (keys.side !== this.heldSide) this.heldSide = 0;
    if (!keys.front) this.heldFront = false;
    if (!keys.back) this.heldBack = false;
    if (airTime >= AIR.grace && this.big) this.heldSpin = this.heldSide = 0;
    const spin = this.tricks && !this.heldSpin ? keys.spin : 0, side = this.tricks && !this.heldSide ? keys.side : 0;
    // W ou S gardé depuis le sol : seulement avec A ou D
    const front = this.tricks && keys.front && (!this.heldFront || spin !== 0), back = this.tricks && keys.back && (!this.heldBack || spin !== 0);
    const flip = (front ? 1 : 0) - (back ? 1 : 0);
    this.want = spin;

    // --- 2. choix de l'axe
    if (side || flip) {
      const s = spin || (Math.abs(this.psiRate) > AIR.spinMemory ? Math.sign(this.psiRate) : 0);
      const axis: Axis = side ? (s ? 'flatspin' : 'sideflip') : flip < 0 ? (s ? 'cork' : 'backflip') : s ? 'bio' : 'frontflip';
      if (!this.flipping) this.begin(axis, s, side);
      else if (axis !== this.axis && spin && this.tilt === Math.PI / 2) {
        // D ajouté à un flip à peine lancé : il devient cork, bio ou flatspin. Plus tard, D ajoute seulement de la vrille.
        const rest = Math.abs(this.phi - TURN * Math.round(this.phi / TURN)), kin = { cork: 'backflip', bio: 'frontflip', flatspin: 'sideflip' } as Partial<Record<Axis, Axis>>;
        if (rest < AIR.regrip && kin[axis] === this.axis) this.begin(axis, s, side);
      }
    } else if (spin && this.axis === 'aucun') this.axis = 'spin';

    // --- 3. corps groupé
    const drives = this.axis === 'cork' || this.axis === 'backflip' ? back : this.axis === 'bio' || this.axis === 'frontflip' ? front : side !== 0;
    const goal = TURN * Math.max(1, Math.ceil((this.phi - AIR.settle) / TURN)), left = goal - this.phi;
    const tight = (spin || (this.flipping && (drives || left > rad(70)))) && ttl > AIR.open ? 1 : 0;
    this.group = damp(this.group, tight, tight ? 0.27 : 0.2, DT);
    const pace = (keys.slow ? 0.5 : 1) * this.boost;

    // --- 4. bascule : tant que la touche est tenue, elle enchaîne ; relâchée, elle finit son tour et s'arrête droit
    if (this.flipping) {
      const full = AIR.flip * lerp(0.8, 1, this.group) * pace;
      const want = drives && this.tricks ? full : clamp(left * 6.5, -rad(60), full);
      this.phiRate = damp(this.phiRate, want, AIR.ease, DT);
      this.phi += this.phiRate * DT;
      if (!drives && Math.abs(left) < rad(0.4) && Math.abs(this.phiRate) < rad(6)) {
        this.phiDone += TURN * Math.round(this.phi / TURN);
        const rest = this.phi - TURN * Math.round(this.phi / TURN);
        this.w.addScaledVector(_v.copy(this.dir).applyQuaternion(_t.copy(this.base).invert()), rest);
        this.phi = this.phiRate = 0;
        this.flipping = false;
      }
    }

    // --- 5. vrille
    if (spin) {
      let full = lerp(AIR.spinOpen, AIR.spin, this.group);
      // en bascule, l'élan est partagé ; un simple coup de touche donne un 360 sans vrille ajoutée
      if (this.flipping) full = AIR.twist * (this.tilt < Math.PI / 2 ? smooth(rad(30), rad(100), this.phi + this.phiDone) : 1);
      const against = this.psiRate * spin < 0;
      this.psiRate = damp(this.psiRate, spin * full * pace, against ? AIR.brake : AIR.ease, DT);
    } else {
      // corps ouvert : la vrille ralentit nettement, puis s'éteint presque
      const v = Math.abs(this.psiRate), sign = Math.sign(this.psiRate), cap = AIR.drift * pace;
      let n = v > cap ? damp(v, cap, 0.09, DT) : v;
      if (n > AIR.driftEnd) n = damp(n, AIR.driftEnd, AIR.driftTau, DT);
      this.psiRate = sign * n;
    }
    this.psi += this.psiRate * DT;

    // --- 6. rien n'est lancé : les skis se remettent dans l'axe de la trajectoire
    const err = this.off(this.yaw + this.psi), free = !spin && !side && !flip;
    if (this.axis === 'aucun') this.yaw -= err * (1 - Math.exp(-DT / 0.45));
    // --- 7. aide à la réception : touches lâchées, 20° au plus, et jamais pour un saut déjà raté
    else if (assist && free && ttl < AID.time && this.aid > 0 && (!this.flipping || Math.abs(left) < rad(50))) {
      const at = this.off(this.yaw + this.psi + this.psiRate * ttl);
      if (Math.abs(at) < AID.lost) {
        const d = clamp(-at, -Math.min(AID.rate * DT, this.aid), Math.min(AID.rate * DT, this.aid));
        this.psi += d; this.aid -= Math.abs(d); this.aided += d;
      }
    }

    // --- 8. base : elle suit la trajectoire, mais reste presque droite pendant une bascule pour garder l'axe fixe
    const flying = this.flipping && (drives || Math.abs(left) > rad(70));
    this.follow = damp(this.follow, flying ? AIR.followFlip : this.psiRate * this.want !== 0 && ttl > 1 ? AIR.followSpin : 1, flying ? 0.16 : 0.24, DT);
    this.head += wrapAngle(Math.atan2(vel.x, -vel.z) - this.head) * (1 - Math.exp(-DT / 0.2));
    this.pitch = Math.atan2(vel.y, Math.hypot(vel.x, vel.z));
    this.setBase();
    const o = AIR.spring;
    this.wv.addScaledVector(this.w, -o * o * DT).multiplyScalar(Math.exp(-2 * o * DT));
    this.w.addScaledVector(this.wv, DT);

    // --- 9. orientation
    const a = this.w.length();
    this.q.copy(this.base);
    if (a > 1e-9) this.q.multiply(_t.setFromAxisAngle(_v.copy(this.w).divideScalar(a), a));
    this.offset.copy(Y).applyQuaternion(this.q);
    this.q.multiply(_t.setFromAxisAngle(Y, -(this.yaw + this.psi)));
    if (this.phi) this.q.premultiply(_t.setFromAxisAngle(this.dir, this.phi));
    const up = this.bodyUp;
    this.offset.sub(up).multiplyScalar(lerp(AIR.mass, AIR.massTight, this.group));

    // --- 10. passages tête en bas, comptés sur l'orientation réelle
    if (!this.under && up.y < -0.02) { this.under = true; this.inverted++; }
    else if (this.under && up.y > 0.2) this.under = false;
  }

  /** Écart entre les skis et la trajectoire, vers l'avant ou en switch, au plus proche. */
  private off(yaw: number) {
    const d = wrapAngle(yaw);
    return Math.abs(d) <= Math.PI / 2 ? d : wrapAngle(d + Math.PI);
  }
  /** Bascule encore à faire avant d'être droit. */
  get left() { return this.flipping ? TURN * Math.max(1, Math.ceil((this.phi - AIR.settle) / TURN)) - this.phi : 0; }
  /** 0 = ouvert, 1 = tour en cours : sert aux poses. */
  get speed() { return sat((Math.abs(this.phiRate) + Math.abs(this.psiRate)) / AIR.spin); }
}
