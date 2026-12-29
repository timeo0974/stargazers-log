import { Euler, Quaternion, Vector3 } from 'three';
import { clamp, damp, lerp, rad, sat, smooth, wrapAngle } from '../course/maths.ts';
import { skiOnRail } from '../course/rail.ts';
import { ANKLE, bend, ELBOW, FOOT, FORE, HAND, HEAD, HEEL, HIP, KNEE, PELVIS, POLES, SHIN, SHOULDER, SKIS, THIGH, TORSO, UPPER, type Body } from './body.ts';
import { DT } from './constants.ts';
import { GRABS } from './grabs.ts';
import type { Snapshot } from './view.ts';

// réserves de travail : la pose est refaite 120 fois par seconde, sans créer un seul objet
const vs = Array.from({ length: 96 }, () => new Vector3()), qs = Array.from({ length: 32 }, () => new Quaternion());
let vi = 0, qi = 0;
const V = (x = 0, y = 0, z = 0) => vs[vi++].set(x, y, z);
const Q = () => qs[qi++].identity();
const about = (axis: Vector3, a: number) => Q().setFromAxisAngle(axis, a);
const X = new Vector3(1, 0, 0), UP = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), DOWN = new Vector3(0, -1, 0);
const _e = new Euler(), _p = new Vector3(), _q = new Quaternion(), skiP = [new Vector3(), new Vector3()], skiQ = [new Quaternion(), new Quaternion()], feet = [new Vector3(), new Vector3()];
const ARM = (UPPER + FORE) * 0.985;

/**
 * Pose complète du skieur, déduite de l'état physique : schuss, carving, compression, groupé, rail, grabs, rattrapage.
 * Repère local : pieds à l'origine, avant = -z, haut = normale de la neige.
 */
export class Poser {
  private air = 0;
  private lag = 0;
  private t = 0;
  // poses de saut, toutes lissées : vrille engagée (signée), bascule, détente du pop, regard en switch
  private wind = 0;
  private flip = 0;
  private tip = 0;
  private fling = 0;
  private charged = 0;
  /** glissade sur un rail, puis bras ouverts avant et après */
  private slide = 0;
  private spread = 0;
  private over = 0;
  private overSide = 1;
  private grab = 0;
  private which = 0;
  private hand = 1;
  private shift = 0;
  private arm = 0;
  /** Snowpark : genoux plus souples, mains plus près du corps. 0 … 1 */
  flex = 0;

  reset() {
    this.air = this.lag = this.wind = this.flip = this.tip = this.fling = this.charged = this.slide = this.spread = this.over = this.grab = this.shift = this.arm = 0;
    this.overSide = this.hand = 1;
  }

  /** Avance les poses d'un pas et écrit le corps dans `out`. */
  step(v: Snapshot, steer: number, out: Body) {
    vi = qi = 0;
    const dt = DT;
    // en switch, le corps tourne le dos à la marche : sa gauche est la droite de la piste
    const m = v.back && v.air === 0 ? -1 : 1, lean = v.lean * m, tipSide = v.side * m, tipFore = v.fore * m;
    steer *= m;
    this.air = damp(this.air, v.air > 0.08 ? 1 : 0, v.air > 0 ? 0.16 : 0.07, dt);
    this.lag = damp(this.lag, lean, 0.09, dt);
    this.t += dt;
    const ride = this.slide, a = this.air * (1 - ride), tuck = v.tuck * (1 - a);
    // --- intentions de saut
    const spin = clamp(v.psiRate / rad(260), -1, 1);
    this.wind = damp(this.wind, v.spin ? v.spin * Math.max(Math.abs(spin), 0.75) : spin * 0.7, 0.09, dt);
    this.flip = damp(this.flip, v.flip ? 1 : 0, 0.12, dt);
    this.tip = damp(this.tip, clamp(v.tip / rad(200), -1, 1), 0.1, dt);
    if (v.charge === 0 && this.charged > 0.15) this.fling = this.charged;
    this.charged = v.charge;
    this.fling = damp(this.fling, 0, 0.3, dt);
    // --- rail : les skis se calent sur le tube juste avant le contact
    const arriving = v.aim && v.air > 0 ? smooth(0.16, 0.03, v.ttl) : 0;
    this.slide = damp(this.slide, Math.max(v.rail, arriving), v.rail || arriving ? 0.022 : 0.1, dt);
    this.spread = damp(this.spread, Math.max(v.rail, v.ready * 0.85, v.aim ? 1 : 0), 0.09, dt);
    if (Math.abs(this.over) < 0.05) this.overSide = lean > 0 ? -1 : 1;
    this.over = damp(this.over, v.back && v.air === 0 ? 1 : 0, 0.14, dt);
    this.shift = damp(this.shift, v.shift, 0.05, dt);
    // rotation armée sur la neige : les épaules partent à l'opposé, prêtes à lancer
    this.arm = damp(this.arm, v.arm * m, 0.08, dt);
    this.grab = v.grab; if (v.grabKind >= 0) { this.which = v.grabKind; this.hand = v.grabHand; }
    const g = v.group * a, open = a * (1 - v.group) * smooth(0.9, 0.35, v.ttl), press = smooth(0, 0.8, v.charge) * (1 - a), { wind, fling } = this, fight = v.fight * (1 - a);
    const G = this.which, hold = GRABS[G], take = smooth(0, 1, this.grab) * a, hs = this.hand;

    // --- skis : côte à côte, sur la carre en virage, l'intérieur un peu avancé ; en bascule, ils se croisent un peu
    const l = Math.sin(lean), cross = this.flip * a * (0.55 + 0.45 * g) * (1 - take);
    const stance = lerp(lerp(0.17, 0.2, a), 0.125, cross) + 0.04 * Math.abs(l) - 0.02 * tuck + 0.05 * fight;
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1, inner = Math.max(0, side * l), p = skiP[i];
      const edge = clamp(lean * 0.95, -0.95, 0.95) + v.skid * 0.42 * -Math.sign(v.slip || 1) * m;
      p.set(side * stance, 0.004 + 0.045 * Math.abs(Math.sin(edge)) + cross * (i === 0 ? 0.075 : 0), -0.16 * inner + 0.05 * Math.max(0, -side * l) + side * 0.05 * a - side * 0.05 * cross);
      let roll = 0;
      if (ride > 0.001) {
        // posé sur la surface réelle du rail : la même fonction que le test des 3 cm
        const on = skiOnRail({ kind: v.flat ? 'box' : 'tube', radius: v.tube, half: v.flat }, v.turn, side);
        p.lerp(V(side * on.stance, on.height + 0.002, 0), ride);
        roll = -on.roll * Math.cos(v.turn) * ride;
      }
      let rx = a * (0.05 + side * 0.035) + 0.1 * g, ry = a * side * lerp(-0.06, 0.2, cross), rz = -edge * (1 - ride) + cross * side * 0.1 + roll;
      // rattrapage : le corps part d'un côté, le ski opposé se lève et s'écarte
      const up = fight * smooth(0.08, 0.5, -side * tipSide) * (1 - ride);
      p.y += 0.3 * up; p.x += side * 0.12 * up; ry += side * -0.2 * up; rz += side * 0.35 * up;
      // basculé en arrière, les spatules se lèvent ; en avant, les talons
      const heel = fight * clamp(-tipFore * 0.45, -0.26, 0.4) * (1 - ride) * (up > 0.3 ? 1 : 0.6);
      rx += heel; p.y += Math.abs(Math.sin(heel)) * 0.45;
      // grab : le ski attrapé vient vers la main
      if (take > 0.001) {
        const [down, inward, high] = side === hs * hold.ski ? hold.held : hold.free;
        rx = lerp(rx, -down, take); ry = lerp(ry, side * inward, take); rz *= 1 - take; p.y += high * take;
      }
      skiQ[i].setFromEuler(_e.set(rx, ry, rz));
      feet[i].set(0, ANKLE, HEEL).applyQuaternion(skiQ[i]).add(p);
    }

    // --- bassin : il tombe vers l'intérieur du virage, les jambes suivent
    const bump = Math.sin(this.t * 23) * 0.004 * sat(v.vel.length() / 30) * (1 - a);
    const sit = clamp(Math.max(v.crouch, 0.2 * this.flex * (1 - a)) + 0.3 * v.ready * (1 - a) * (1 - ride) + 0.22 * fight, 0, 1);
    const H = lerp(lerp(0.95, 0.5, sit) + bump, hold.hip, take), roll = lean * 0.92 + tipSide * 0.9;
    const back = lerp(lerp(0.03, 0.27, sit) - 0.05 * a - 0.06 * g + 0.04 * press, hold.back, take);
    const twist = clamp(-v.slip * 0.62 * v.skid, -0.9, 0.9) - steer * 0.12 * (1 - a)
      // les épaules partent avant les skis ; en switch elles s'ouvrent vers l'aval
      - wind * a * 0.62 + this.over * this.overSide * 0.5 + this.shift * 1.35 + this.arm * 0.55 * (1 - a);
    const hip = V(Math.sin(roll) * H, Math.cos(roll) * H * Math.cos(tipFore * 0.6), back - Math.sin(tipFore * 0.9) * H);
    // sur le rail, tout le corps balance de part et d'autre du tube, dans le repère des skis
    const tc = Math.cos(v.turn), ts = Math.sin(v.turn), sway = v.sway * ride, w = wrapAngle(v.turn), aw = Math.abs(w), sw = Math.sign(w) || 1;
    if (ride > 0.001) {
      hip.x += tc * Math.sin(sway) * H; hip.z -= ts * Math.sin(sway) * H; hip.y *= Math.cos(sway);
      // un peu en arrière sur la jambe amont, comme quand on se retient de basculer vers le bas
      hip.addScaledVector(V(-ts, 0, -tc), -0.05 * ride);
    }
    // le buste regarde le bas de la piste, quel que soit l'angle des skis
    const face = sw * (aw < 1.75 ? aw * 0.78 : lerp(1.36, 0.6, (aw - 1.75) / 1.4)) * ride, gaze = sw * Math.min(aw * 0.94, 1.42) * ride;
    let pitch = lerp(lerp(0.3, 0.85, sit), 1.2, tuck) + 0.16 * a + 0.2 * press - 0.34 * fling - 0.2 * open - 0.3 * this.tip * a - 0.2 * this.over;
    let tilt = this.lag * 0.62 + wind * a * 0.16;
    // le buste part plus loin que le bassin, puis se jette du côté opposé pour revenir
    const lash = Math.sin(this.t * 10.5) * 0.22 * fight;
    tilt += tipSide * 0.75 + lash; pitch += tipFore * 0.85 + 0.12 * fight + Math.cos(this.t * 8.2) * 0.1 * fight;
    pitch = lerp(pitch, hold.pitch, take); tilt = lerp(tilt, hs * hold.ski * hold.roll * (hold.ski < 0 ? 1 : 1), take);
    const turn = lerp(twist + face, -hs * hold.ski * hold.twist * (hold.ski < 0 ? 1 : -1), take);
    const chest = V(Math.sin(tilt) * 0.07, Math.cos(tilt) * 0.09, 0).add(hip);
    const lurch = about(V(-ts, 0, -tc), sway * 0.55);
    const q = about(Z, -tilt).premultiply(lurch).multiply(about(UP, turn)).multiply(about(X, -pitch));
    const pelvisQ = Q().copy(q).slerp(Q(), 0.5);

    // --- la main attrape vraiment le ski : si le bras est trop court, la jambe amène le ski jusqu'à elle
    const grip = V();
    if (take > 0.001) {
      const i = hs * hold.ski > 0 ? 1 : 0, out = i === 0 ? -1 : 1, sh = V(hs * 0.215, 0.42, 0).applyQuaternion(q).add(chest);
      grip.set(out * hold.at.x, hold.at.y, hold.at.z).applyQuaternion(skiQ[i]).add(skiP[i]);
      const d = V().subVectors(sh, grip), far = d.length() - ARM * 0.97;
      if (far > 0) { d.setLength(far * take); skiP[i].add(d); feet[i].add(d); grip.add(d); }
    }

    // --- tête : au sol le regard reste sur la piste ; en l'air il précède la rotation, puis cherche la réception
    const neck = V(0, 0.6, -0.02).applyQuaternion(q).add(chest);
    const look = about(Z, -this.lag * 0.32 - wind * a * 0.12 - tipSide * 0.35)
      .multiply(about(UP, turn * 0.9 + gaze - steer * 0.2 * (1 - a) - wind * a * 0.62 + this.over * this.overSide * 1.05))
      .multiply(about(X, -lerp(0.12, 0.3, tuck) + 0.62 * this.tip * a - 0.28 * open - 0.15 * g * (1 - this.flip) + 0.12 * press - tipFore * 0.4 - 0.5 * take));
    const head = V(0, 0.125, -0.035 - 0.05 * tuck).applyQuaternion(look).add(neck);

    // --- tout passe dans le monde
    const root = V().copy(v.pos).add(v.offset), rq = v.q;
    const world = (p: Vector3) => _p.copy(p).applyQuaternion(rq).add(root);
    out.setPart(TORSO, world(chest), _q.copy(rq).multiply(q));
    out.setPart(HEAD, world(head), _q.copy(rq).multiply(look));
    out.setPart(PELVIS, world(hip), _q.copy(rq).multiply(pelvisQ));

    // --- jambes et bras
    for (let i = 0; i < 2; i++) {
      const side = i === 0 ? -1 : 1;
      out.setPart(SKIS + i, world(skiP[i]), _q.copy(rq).multiply(skiQ[i]));
      const hj = V(side * 0.105, -0.03, 0).applyQuaternion(pelvisQ).add(hip);
      const knee = bend(hj, feet[i], THIGH, SHIN, V(side * (0.2 + 0.12 * g + 0.25 * fight) + l * 0.55, 0.12, -1), V());
      out.setJoint(HIP + i, world(hj)); out.setJoint(KNEE + i, world(knee)); out.setJoint(FOOT + i, world(feet[i]));

      const sh = V(side * 0.215, 0.42, 0).applyQuaternion(q).add(chest);
      const h = V(side * (0.4 - 0.1 * this.flex + 0.05 * Math.abs(l)), 0.17 + side * l * -0.16, -0.33 - 0.05 * this.flex);
      h.lerp(V(side * 0.085, 0.36, -0.44), smooth(0.15, 0.9, tuck)).lerp(V(side * 0.6, 0.3 + side * 0.03, -0.2), a);
      // compression : les bras partent en arrière ; détente : ils montent
      h.lerp(V(side * 0.4, -0.06, 0.24), press * 0.85);
      h.lerp(V(side * 0.46, 0.66, -0.3), sat(fling * 1.15) * 0.8);
      // groupé : mains près des genoux
      h.lerp(V(side * 0.27, 0.03, -0.36), g * 0.8);
      // vrille : un bras barre le torse, l'autre ouvre la rotation derrière la hanche
      const lead = side * wind > 0 ? 1 : 0, wa = Math.abs(wind) * a * (1 - 0.8 * open);
      h.lerp(lead ? V(side * 0.36, 0.1, 0.2) : V(side * -0.06, 0.24, -0.32), wa * 0.9);
      h.lerp(V(side * 0.62, 0.36, -0.14), open * 0.75);
      // grab : l'autre bras s'ouvre en grand
      if (side !== hs) h.lerp(V(side * 0.6, 0.55, 0.12), take * 0.85);
      // rail : bras écartés et asymétriques. L'un monte à hauteur d'épaule, l'autre reste bas ; le balancement les fait battre
      const arms = this.spread;
      if (arms > 0.01) {
        const front = ride > 0.3 ? (side * -sw > 0 ? 1 : 0) : i, flat = 1 - smooth(0.5, 1.2, aw) * ride;
        const wide = front ? V(side * lerp(0.8, 0.66, flat), lerp(0.56, 0.34, flat), lerp(-0.14, -0.22, flat)) : V(side * lerp(0.76, 0.66, flat), lerp(0.24, 0.26, flat), lerp(-0.02, -0.1, flat));
        wide.y += side * clamp(-sway * tc * 1.1, -0.3, 0.3) + 0.035 * Math.sin(this.t * 9 + i * 2);
        h.lerp(wide, arms * (1 - 0.6 * press));
      }
      h.y -= 0.12 * sat(v.load - 1.4) * (1 - tuck) * (1 - press);
      // rattrapage : les bras battent en grands cercles, décalés l'un de l'autre ; celui du côté opposé à la chute monte le plus haut
      if (fight > 0.01) {
        const c = this.t * 13 + i * 2.4, high = smooth(-0.3, 0.3, -side * tipSide);
        h.lerp(V(side * (0.58 + 0.16 * Math.cos(c)), 0.34 + 0.24 * high + 0.3 * Math.sin(c), -0.08 + 0.32 * Math.cos(c) - tipFore * 0.4), fight);
      }
      // les mains suivent le buste, mais moins penchées que lui
      const hq = Q().copy(q).slerp(about(UP, turn), 0.55 * (1 - 0.7 * Math.max(g, wa)));
      const hand = h.applyQuaternion(hq).add(chest);
      if (side === hs && take > 0.001) hand.lerp(grip, smooth(0, 0.92, take));
      const reach = V().subVectors(hand, sh);
      if (reach.length() > ARM) hand.copy(sh).addScaledVector(reach.normalize(), ARM);
      const elbow = bend(sh, hand, UPPER, FORE, V(side, -0.6, 0.55), V());
      out.setJoint(SHOULDER + i, world(sh)); out.setJoint(ELBOW + i, world(elbow)); out.setJoint(HAND + i, world(hand));
      const dir = V(side * lerp(0.2, 0.06, tuck), lerp(-0.72, -0.16, tuck), lerp(0.72, 1, tuck)).lerp(V(side * 0.35, -0.45, 0.85), a).lerp(V(side * 0.55, 0.1, 0.8), Math.max(g, press, take) * 0.7).lerp(V(side * 0.7, -0.3, 0.6), fight * 0.8).normalize();
      out.setPart(POLES + i, world(hand), _q.copy(rq).multiply(Q().setFromUnitVectors(DOWN, dir)));
    }
    return out;
  }
}
