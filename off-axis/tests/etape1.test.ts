/** Étape 1, physique et mécanique : les chiffres demandés, mesurés avec le vrai skieur et, quand c'est possible, de vraies touches. */
import { Matrix4, Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BIG_AIR, centerX, KICKERS, netOffset } from '../src/course/big-air.ts';
import type { Course } from '../src/course/course.ts';
import { deg } from '../src/course/maths.ts';
import { obstaclesOf } from '../src/course/obstacles.ts';
import { EASY, SNOWPARK } from '../src/course/snowpark.ts';
import { SNOWS } from '../src/course/surface.ts';
import { inertia } from '../src/physics/air.ts';
import { ANKLE, FOOT, HAND, HIP } from '../src/physics/body.ts';
import { AID_LEVELS, AIDS, DT, type AidLevel } from '../src/physics/constants.ts';
import { GRABS } from '../src/physics/grabs.ts';
import { noControls, SkierSim, type Controls } from '../src/physics/skier.ts';
import { Snapshot } from '../src/physics/view.ts';
import { Park, rail, Rig, type Code } from './rig.ts';

const S20 = Math.sin(Math.PI / 9), C20 = Math.cos(Math.PI / 9), T20 = Math.tan(Math.PI / 9);
/** pente infinie de 20°, sans kicker, sans filet */
const slope = (snow = SNOWS.damée): Course => ({
  ...BIG_AIR, finish: 1e6, sMin: -100, sMax: 1e6, start: { s: 0, u: 0 }, kickers: [], rails: [], ice: [], surface: (_x, _z, o) => Object.assign(o, snow),
  height: (_x, z) => z * T20, normalAt: (_x, _z, o) => { o.x = 0; o.y = C20; o.z = -S20; return o; }, baseHeight: (s) => -s * T20, centerX: () => 0, halfWidth: () => 1e4, netOffset: () => 1e4, kickerHalf: () => 0,
});
/** skieur lancé à `v` m/s dans la pente, sans portillon */
function on(course: Course, v: number, level: AidLevel = 'normal', { yaw = 0, s = 0, u = 0 } = {}) {
  const k = new SkierSim(course); k.aidLevel = level; k.start(); (k as unknown as { push: number }).push = 0;
  k.pos.set(course.centerX(s) + u, 0, -s); k.pos.y = course.height(k.pos.x, k.pos.z); course.normalAt(k.pos.x, k.pos.z, k.normal);
  k.vel.set(Math.sin(yaw), 0, -Math.cos(yaw)); k.vel.addScaledVector(k.normal, -k.vel.dot(k.normal)).setLength(v); k.yaw = yaw; k.step(noControls());
  return k;
}
const drive = (k: SkierSim, seconds: number, set: (c: Controls, k: SkierSim) => void = () => {}) => { const c = noControls(); for (let i = 0; i < seconds / DT; i++) { set(c, k); k.step(c); } return k; };
const kmh = (k: SkierSim) => k.speed * 3.6;

describe('glisse', () => {
  it('pente de 20° : 95 à 105 km/h debout, 130 à 145 en schuss', () => {
    const up = kmh(drive(on(slope(), 25), 90)), tuck = kmh(drive(on(slope(), 25), 90, (c) => { c.tuck = 1; }));
    expect(up).toBeGreaterThan(95); expect(up).toBeLessThan(105);
    expect(tuck).toBeGreaterThan(130); expect(tuck).toBeLessThan(145);
  });
  it('damée, glacée, poudreuse, tassée : vitesse et adhérence différentes', () => {
    const v = Object.fromEntries(Object.entries(SNOWS).map(([n, s]) => [n, kmh(drive(on(slope(s), 25), 60))])), g = Object.fromEntries(Object.entries(SNOWS).map(([n, s]) => { let top = 0; drive(on(slope(s), 20), 1.6, (c, k) => { c.steer = 1; top = Math.max(top, k.load); }); return [n, top]; }));
    expect(v.glacée).toBeGreaterThan(v.damée + 1); expect(v.damée).toBeGreaterThan(v.tassée + 1); expect(v.tassée).toBeGreaterThan(v.poudreuse + 15);
    expect(g.damée).toBeGreaterThan(g.glacée + 0.4); expect(g.damée).toBeGreaterThan(g.poudreuse + 0.2);
  });
});

describe('virages', () => {
  it('penché à 56° : 1,6 à 2 g, sur deux skis dont l’extérieur porte presque tout', () => {
    for (const v of [15, 20, 27]) {
      let top = 0, lean = 0; const k = drive(on(slope(), v), 1.4, (c, k) => { c.steer = 1; top = Math.max(top, k.load); lean = Math.max(lean, k.lean); });
      expect(deg(lean)).toBeGreaterThan(54); expect(deg(lean)).toBeLessThan(58);
      expect(top, `${v} m/s`).toBeGreaterThan(1.6); expect(top, `${v} m/s`).toBeLessThan(2);
      const [left, right] = k.skis; expect(left.press).toBeGreaterThan(0.7); expect(left.press + right.press).toBeCloseTo(1, 5);
    }
  });
  it('slalom serré : au moins 15 % plus lent que la ligne droite, sans tomber', () => {
    for (const v of [15, 20.6]) for (const half of [0.5, 0.6, 0.7, 0.85, 1]) {
      const straight = drive(on(slope(), v), 10), k = drive(on(slope(), v), 10, (c, k) => { c.steer = Math.floor(k.time / half) % 2 ? 1 : -1; });
      expect(1 - k.speed / straight.speed, `${v} m/s, ${half} s`).toBeGreaterThanOrEqual(0.15); expect(k.falls).toBe(0);
    }
  });
  it('même slalom sur Big Air, avec de vraies touches', () => {
    const run = (weave: boolean) => {
      const g = new Rig(60, BIG_AIR, 'normal'); let from = 0, at = 0;
      g.until((k) => k.s > 60); from = g.sim.speed; at = g.sim.time;
      g.until((k) => {
        if (!weave) return k.s > 230;
        const u = k.pos.x - centerX(k.s + k.speed) + k.vel.x, right = Math.abs(u) > 5 ? u < 0 : Math.floor((k.time - at) / 0.55) % 2 === 0;
        if (right) g.lift('KeyA').press('KeyD'); else g.lift('KeyD').press('KeyA');
        return k.s > 230;
      });
      return { from, to: g.sim.speed, falls: g.sim.falls };
    };
    const a = run(false), b = run(true);
    expect(b.falls).toBe(0); expect(1 - b.to / a.to).toBeGreaterThan(0.15);
  });
  it('trop pour l’adhérence : le ski dérape peu à peu et freine', () => {
    const ice = drive(on(slope(SNOWS.glacée), 22, 'assiste'), 1.5, (c) => { c.steer = 1; }), snow = drive(on(slope(), 22, 'assiste'), 1.5, (c) => { c.steer = 1; });
    expect(ice.drift).toBeGreaterThan(0.5); expect(snow.drift).toBeLessThan(0.1); expect(ice.skis[0].used).toBeGreaterThan(0.99);
    const flat = drive(on(slope(SNOWS.glacée), 22, 'assiste'), 1.5); expect(ice.speed).toBeLessThan(flat.speed - 2);
  });
  it('changer de carre prend du temps, et rend de l’élan si le rythme est bon', () => {
    const k = drive(on(slope(), 20), 1, (c) => { c.steer = 1; }); let t = 0; const c = noControls(); c.steer = -1;
    while (k.lean > -0.8 && t < 2) { k.step(c); t += DT; }
    expect(t).toBeGreaterThan(0.25); expect(t).toBeLessThan(0.7);
    const good = drive(on(slope(), 20), 8, (c, k) => { c.steer = Math.floor(k.time / 0.7) % 2 ? 1 : -1; }), rushed = drive(on(slope(), 20), 8, (c, k) => { c.steer = Math.floor(k.time / 0.2) % 2 ? 1 : -1; });
    expect(good.rebounds).toBeGreaterThan(6); expect(rushed.rebounds).toBeLessThan(good.rebounds / 2);
  });
});

describe('équilibre', () => {
  it('avant une chute : environ 0,5 s de rattrapage visible, bras qui battent et ski levé', () => {
    const k = on(slope(), 20); drive(k, 0.5); k.balance.push(2.6, 0.3);
    let seen = 0, hands = 0, ski = 0; const c = noControls();
    while (k.fall < 0 && seen < 3) { k.step(c); if (k.balance.fight > 0.15) seen += DT; hands = Math.max(hands, k.body.j[HAND * 3 + 1] - k.body.j[HIP * 3 + 1], k.body.j[HAND * 3 + 4] - k.body.j[HIP * 3 + 1]); for (const f of [FOOT, FOOT + 1]) ski = Math.max(ski, k.body.j[f * 3 + 1] - k.course.height(k.body.j[f * 3], k.body.j[f * 3 + 2]) - ANKLE); }
    expect(k.fall).toBeGreaterThanOrEqual(0); expect(k.cause).toBe('équilibre');
    expect(seen).toBeGreaterThan(0.38); expect(seen).toBeLessThan(0.9);
    expect(hands, 'mains au-dessus des hanches').toBeGreaterThan(0.35); expect(ski, 'ski levé').toBeGreaterThan(0.12);
  });
  it('un écart plus petit se rattrape', () => {
    const k = on(slope(), 20); drive(k, 0.5); k.balance.push(1.3, 0.2); let top = 0; drive(k, 2, () => { top = Math.max(top, k.balance.fight); });
    expect(k.falls).toBe(0); expect(top).toBeGreaterThan(0.2); expect(Math.abs(deg(k.balance.side))).toBeLessThan(2);
  });
  it('glace tenue à fond de carre : on glisse en Assisté, on tombe en Réaliste', () => {
    const go = (l: AidLevel) => drive(on(slope(SNOWS.glacée), 20, l), 2.2, (c) => { c.steer = 1; });
    expect(go('assiste').falls).toBe(0); const r = go('realiste'); expect(r.falls).toBe(1); expect(r.cause).toBe('carre');
  });
});

describe('1. dix chutes différentes', () => {
  const CASES: Array<[string, number, number, number]> = [['travers 60°', 60, 0, 29], ['travers 90°', 90, 0, 29], ['70° en avant', 0, -70, 29], ['100° en arrière', 0, 100, 29], ['tête en bas', 0, 180, 29], ['travers 60°, lent', 60, 0, 15], ['travers 60°, vite', 60, 0, 45], ['60° en avant, lent', 0, -60, 12], ['sur le dos', 0, 80, 36], ['travers 120°', 120, 0, 33]];
  it('vitesses, durées et poses finales différentes ; aucun membre étiré, rien sous la neige', () => {
    const all = CASES.map(([name, yaw, pitch, v]) => {
      const k = on(slope(), v), c = noControls(), raw = k as unknown as { leave(a: unknown, h: boolean): void; land(y: number): void; record(n: number): void };
      k.vel.addScaledVector(k.normal, -4); raw.leave(c.air, false); k.airTime = 1;
      k.rot.q.setFromAxisAngle(new Vector3(1, 0, 0), (pitch * Math.PI) / 180 - Math.PI / 9).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (yaw * Math.PI) / 180)); k.q.copy(k.rot.q);
      raw.record(0); raw.record(0); k.pos.addScaledVector(k.vel, DT); raw.land(k.course.height(k.pos.x, k.pos.z));
      expect(k.fall, name).toBeGreaterThanOrEqual(0);
      let stretch = 0, deep = 0, t = 0; const pose = new Float64Array(33);
      while (k.fall >= 0 && t < 12) { k.step(c); t += DT; if (k.fall >= 0 && k.rise === 0) { const q = k.rag.check(); stretch = Math.max(stretch, q.stretch); deep = Math.max(deep, q.deep); for (let i = 0; i < 33; i++) pose[i] = k.body.j[i] - k.body.j[HIP * 3 + (i % 3)]; } }
      expect(stretch, `${name} : étirement`).toBeLessThan(0.04); expect(deep, `${name} : enfoncé`).toBeLessThan(0.03);
      const f = k.tumbles[0]; expect(f.to * 3.6, name).toBeLessThan(20.5);
      return { name, pose, ...f };
    });
    const apart = (f: (a: (typeof all)[number], b: (typeof all)[number]) => number, least: number, what: string) => { for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(f(all[i], all[j]), `${what} : ${all[i].name} / ${all[j].name}`).toBeGreaterThan(least); };
    // écart moyen entre deux poses finales, par articulation
    apart((a, b) => { let d = 0; for (let i = 0; i < 11; i++) d += Math.hypot(a.pose[i * 3] - b.pose[i * 3], a.pose[i * 3 + 1] - b.pose[i * 3 + 1], a.pose[i * 3 + 2] - b.pose[i * 3 + 2]) / 11; return d; }, 0.08, 'pose finale');
    apart((a, b) => Math.abs(a.time - b.time) + Math.abs(a.from - b.from) / 10 + Math.abs(a.turns - b.turns), 0.02, 'durée, vitesse et tours');
    // selon l'énergie : des chutes où l'on garde ses skis, d'autres où ils partent
    expect(new Set(all.map((a) => a.kind)).size).toBeGreaterThan(1); expect(new Set(all.map((a) => a.skis)).size).toBeGreaterThan(1);
    const times = all.map((a) => a.time); expect(Math.max(...times) - Math.min(...times)).toBeGreaterThan(1.5); expect(new Set(times.map((t) => t.toFixed(1))).size).toBeGreaterThan(6);
  });
  it('chaque cause fait tomber : filet, arbre, pylône, rail, carre', () => {
    const seen = new Set<string>();
    for (const course of [SNOWPARK, BIG_AIR]) for (const kind of ['arbre', 'pylône']) {
      let done = false;
      for (let s = 60; s < course.finish - 60 && !done; s += 6) for (const side of [-1, 1]) obstaclesOf(course).near(course.centerX(s) + side * (course.halfWidth(s) + 2), -s, (o) => {
        if (done || o.kind !== kind || Math.abs(o.x - course.centerX(-o.z)) < course.halfWidth(-o.z) - 1) return;
        const k = on(course, 14, 'normal', { s: -o.z - 3, u: o.x - course.centerX(-o.z - 3) }); drive(k, 0.6); if (k.falls && k.cause === kind) { seen.add(kind); done = true; }
      });
    }
    expect(seen).toContain('arbre'); expect(seen).toContain('pylône');
    // trop bas devant le tube : les tibias dedans
    const r = rail('tube facile'), p = r.over(r.s0), k = on(SNOWPARK, 11, 'normal', { s: r.s0 - 0.34, u: p.x - SNOWPARK.centerX(r.s0 - 0.34) }); k.pos.y = p.y - 0.3; k.vel.set(0, 0, -11); (k as unknown as { leave(a: unknown, h: boolean): void }).leave(noControls().air, false); drive(k, 0.4); expect(k.cause).toBe('rail');
  });
  it('R relève tout de suite', () => {
    const g = new Rig(60, BIG_AIR, 'normal'); g.press('KeyW').until((k) => k.s > 240); g.sim.balance.push(4, 0); g.until((k) => k.fall >= 0, 2).wait(0.2); g.sim.getUp(); const t = g.now; g.until((k) => k.fall < 0, 2);
    expect(g.now - t).toBeLessThan(500);
  });
});

describe('2. filet', () => {
  it('80 km/h : chute. 15 km/h : simple choc. Le corps ne passe pas au travers', () => {
    for (const s of [150, 290, 640]) for (const side of [-1, 1]) for (const angle of [90, 45, 20]) for (const v of [15, 80]) {
      const yaw = (side * angle * Math.PI) / 180, k = on(BIG_AIR, v / 3.6, 'normal', { s, u: side * (netOffset(s) - 1.6), yaw });
      let out = 0; drive(k, 2.5, () => { out = Math.max(out, Math.abs(k.pos.x - centerX(k.s)) - netOffset(k.s)); });
      const name = `s ${s}, ${v} km/h, ${angle}°, côté ${side}`;
      expect(k.falls, name).toBe(v > 50 ? 1 : 0); if (v > 50) expect(k.cause, name).toBe('filet'); if (v < 50) expect(out, name).toBeLessThan(0.05);
    }
  });
});

describe('4. moment cinétique', () => {
  it('constant à 2 % près en l’air, hors aides, mesuré sur l’orientation réelle', () => {
    const keep = AIDS.realiste.follow; Object.assign(AIDS.realiste, { follow: -1 }); // sans l'aide qui couche le corps sur sa trajectoire
    try {
      const KEYS: Record<string, Code[]> = { spin: ['KeyD'], backflip: ['KeyS'], frontflip: ['KeyW'], cork: ['KeyD', 'KeyS'], bio: ['KeyA', 'KeyW'] };
      for (const [name, keys] of Object.entries(KEYS)) for (const how of ['groupé', 'ouvert', 'groupé puis ouvert', 'grab']) {
        const g = new Rig(120, BIG_AIR, 'realiste'); g.until(() => g.toLip() < 0.8).press('Space').wait(0.05).press(...keys).until(() => g.toLip() < 0.07).lift('Space').until((k) => !k.grounded && k.s > KICKERS[0].lip - 2);
        if (how === 'ouvert' || how === 'grab') g.lift(...keys); if (how === 'grab') g.later(0.3, 'ShiftLeft', true); if (how === 'groupé puis ouvert') for (const c of keys) g.later(1.2, c, false);
        const was = new Quaternion(), d = new Quaternion(), w = new Vector3(), u = new Vector3(), L = new Vector3(), L0 = new Vector3(); let off = 0, turn = 0, slow = 99, fast = 0, n = 0;
        g.each = (k) => {
          if (!k.grounded && k.airTime > 0.3) {
            if (n++) {
              d.copy(k.rot.q).multiply(was.invert()); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
              const s = Math.hypot(d.x, d.y, d.z), a = 2 * Math.atan2(s, d.w); w.set(d.x, d.y, d.z).multiplyScalar(s > 1e-12 ? a / s / DT : 0);
              u.set(0, 1, 0).applyQuaternion(k.rot.q); const I = inertia(k.rot.group, k.rot.wide), along = w.dot(u);
              L.copy(w).multiplyScalar(I.flip).addScaledVector(u, along * (I.twist - I.flip));
              if (n === 2) L0.copy(L); off = Math.max(off, Math.abs(L.length() / L0.length() - 1)); turn = Math.max(turn, L.angleTo(L0)); slow = Math.min(slow, w.length()); fast = Math.max(fast, w.length());
            }
            was.copy(k.rot.q);
          }
        };
        g.land();
        expect(L0.length(), `${name}, ${how}`).toBeGreaterThan(8);
        expect(off, `${name}, ${how} : module`).toBeLessThan(0.02); expect(deg(turn), `${name}, ${how} : direction`).toBeLessThan(2);
        if (how === 'groupé puis ouvert') expect(fast / slow, `${name} : se grouper accélère`).toBeGreaterThan(1.25);
      }
    } finally { Object.assign(AIDS.realiste, { follow: keep }); }
  });
  it('la rotation s’arme sur la neige : en Normal, une touche pressée en l’air ne lance rien', () => {
    const arm = new Rig(60, BIG_AIR, 'normal'); arm.until(() => arm.toLip() < 0.75).press('Space', 'KeyD').until(() => arm.toLip() < 0.08).lift('Space').until((k) => !k.grounded).wait(1.5); expect(Math.abs(deg(arm.sim.rot.psi))).toBeGreaterThan(300);
    const late = new Rig(60, BIG_AIR, 'normal'); late.launch(0).press('KeyD').wait(1.5); expect(late.sim.rot.total).toBeLessThan(0.35);
    const easy = new Rig(60, BIG_AIR, 'assiste'); easy.launch(0).press('KeyD').wait(1.5); expect(Math.abs(deg(easy.sim.rot.psi))).toBeGreaterThan(300);
  });
});

describe('grabs', () => {
  const KEYS: Array<[Code, number]> = [['ShiftLeft', 0], ['KeyQ', 1], ['KeyE', 2], ['KeyF', 3]];
  it('la main touche vraiment le ski : moins de 2 cm, pendant toute la prise', () => {
    for (const [key, i] of KEYS) {
      const g = new Rig(60, BIG_AIR, 'normal'); g.launch(0).wait(0.4).press(key).wait(0.6); let worst = 0, held = 0; const v = new Snapshot();
      g.each = (k) => { v.snap(k); if (k.grab > 0.95) { worst = Math.max(worst, gap(v)); held++; } }; g.wait(1);
      expect(g.sim.grabKind).toBe(i); expect(held).toBeGreaterThan(100); expect(worst, GRABS[i].name).toBeLessThan(0.02);
      g.each = () => {}; g.lift(key); expect(g.land().grabs[0].name).toBe(GRABS[i].name);
    }
  });
  it('la pose change la vitesse : un mute groupe et accélère, un tail ouvre', () => {
    const spin = (key: Code | null) => { const g = new Rig(60, BIG_AIR, 'normal'); g.until(() => g.toLip() < 0.75).press('Space', 'KeyD').until(() => g.toLip() < 0.08).lift('Space').until((k) => !k.grounded).lift('KeyD').wait(0.4); if (key) g.press(key); g.wait(0.9); return Math.abs(g.sim.rot.psiRate); };
    const open = spin(null), mute = spin('ShiftLeft'), tail = spin('KeyQ'); expect(mute).toBeGreaterThan(open * 1.2); expect(mute).toBeGreaterThan(tail * 1.08);
  });
});

/** distance entre la main et le point du ski qu'elle tient, sur le corps affiché */
function gap(v: Snapshot) {
  const g = GRABS[v.grabKind], side = v.grabHand * g.ski > 0 ? 1 : 0, p = new Vector3(), q = new Quaternion(), h = new Vector3(); v.body.part(3 + side, p, q);
  return p.add(new Vector3((side ? 1 : -1) * g.at.x, g.at.y, g.at.z).applyQuaternion(q)).distanceTo(v.body.joint(HAND + (v.grabHand > 0 ? 1 : 0), h));
}

describe('réception jugée en continu', () => {
  it('plus on arrive de travers, plus c’est grave : propre, rattrapée, déséquilibrée, chutée', () => {
    const seen: string[] = [];
    for (let a = 0; a <= 100; a += 4) {
      const k = on(slope(), 26), c = noControls(), raw = k as unknown as { leave(a: unknown, h: boolean): void; land(y: number): void }; k.vel.addScaledVector(k.normal, -4); raw.leave(c.air, false); k.airTime = 1;
      const f = new Vector3(0, -S20, -C20), n = k.normal.clone(); k.rot.q.setFromRotationMatrix(new Matrix4().makeBasis(new Vector3().crossVectors(f, n), n, f.clone().negate())).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (a * Math.PI) / 180)); k.q.copy(k.rot.q);
      raw.land(k.course.height(k.pos.x, k.pos.z)); drive(k, 1.4); seen.push(k.lastJump!.outcome);
    }
    const rank = ['propre', 'rattrapée', 'déséquilibrée', 'chutée'], r = seen.map((o) => rank.indexOf(o));
    for (let i = 1; i < r.length; i++) expect(r[i], seen.join(' ')).toBeGreaterThanOrEqual(r[i - 1]);
    expect(new Set(seen).size, seen.join(' ')).toBe(4);
  });
});

describe('6. aides', () => {
  it('en Assisté, un débutant finit les deux pistes : touches au hasard, retards, erreurs', () => {
    let falls = 0; const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    for (const seed of seeds) {
      let r = seed * 7919; const rnd = () => { r = (r * 1103515245 + 12345) % 2147483648; return r / 2147483648; };
      const g = new Rig(60, BIG_AIR, 'assiste'); let next = 0;
      g.until((k) => {
        if (g.now >= next) { // une décision toutes les 0,25 à 0,6 s, avec 30 % de n'importe quoi
          next = g.now + 250 + rnd() * 350; const u = k.pos.x - centerX(k.s + k.speed * 0.8) + k.vel.x * 0.8, wild = rnd() < 0.3; g.lift();
          if (wild) { const c = (['KeyA', 'KeyD', 'KeyS', 'Space', 'KeyW'] as Code[])[Math.floor(rnd() * 5)]; g.press(c); } else if (u > 3) g.press('KeyA'); else if (u < -3) g.press('KeyD');
          if (rnd() < 0.4) g.press('KeyW');
        }
        return k.finished;
      }, 240);
      expect(g.sim.finished, `graine ${seed}`).toBe(true); falls += g.sim.falls;
    }
    expect(falls / seeds.length).toBeLessThan(4.6);
    for (const seed of [1, 2, 3]) { let r = seed; const g = new Park(EASY, 60, 'assiste'); g.follow((k) => { r = (r * 16807) % 2147483647; if (r % 400 === 0) g.press('Space'); else if (r % 400 === 9) g.lift('Space'); return k.finished; }, seed - 2, 200); expect(g.sim.finished).toBe(true); expect(g.sim.falls).toBeLessThan(4); }
  });
  it('en Normal, une figure armée à fond et lâchée au décollage retombe sur ses skis, sur les 3 kickers', () => {
    const tricks: Array<[Code[], string, number, number]> = [[['KeyS'], 'backflip', 360, 1], [['KeyW'], 'frontflip', 360, 1], [['KeyD', 'KeyS'], 'cork', 720, 1], [['KeyA', 'KeyW'], 'bio', 900, 1]];
    for (const i of [0, 1, 2])
      for (const [keys, axis, degrees, inverted] of tricks)
        for (const late of [0, 0.1]) {
          const g = new Rig(60, BIG_AIR, 'normal');
          g.until(() => g.toLip(i) < 0.8).press('Space').wait(0.05).press(...keys).until(() => g.toLip(i) < 0.07).lift('Space');
          g.until((k) => !k.grounded && k.airTime > 0.03).wait(late).lift(...keys);
          const j = g.land(), at = `K${i + 1} ${axis} +${late}`;
          expect(j.axis, at).toBe(axis);
          expect(j.inverted, at).toBe(inverted);
          expect(Math.abs(deg(j.total) - degrees), at).toBeLessThan(45);
          expect(j.result, at).not.toBe('chute');
        }
  });

  it('mêmes lois aux trois niveaux : même vitesse, même charge, même virage', () => {
    const out = AID_LEVELS.map((l) => { const k = drive(on(slope(), 20, l), 3, (c, k) => { c.steer = k.time < 1.4 ? 1 : 0; c.tuck = +(k.time > 2); }); return [k.speed, k.pos.x, k.s, k.load]; });
    for (const o of out.slice(1)) o.forEach((v, i) => expect(v).toBeCloseTo(out[0][i], 6));
  });
});

describe('7. 30, 60 et 144 images par seconde', () => {
  it('figure armée, grab, réception ratée et chute : même résultat', () => {
    const probe = new Rig(120, BIG_AIR, 'normal'), t0 = probe.now, clock = () => (probe.now - t0) / 1000; probe.until(() => probe.toLip() < 0.75); const a = clock(); probe.press('Space').until(() => probe.toLip() < 0.08); const b = clock();
    for (const keys of [['KeyD'], ['KeyS'], ['KeyD', 'KeyS']] as Code[][]) {
      const all = [30, 60, 144].map((hz) => {
        const g = new Rig(hz, BIG_AIR, 'normal'); g.later(a, 'Space', true).later(b, 'Space', false).later(b + 0.9, 'ShiftLeft', true).later(b + 1.9, 'ShiftLeft', false); for (const c of keys) g.later(a + 0.02, c, true).later(b + 0.7, c, false);
        g.until((k) => !k.grounded && k.s > KICKERS[0].lip - 2); const j = g.land(); let at: number[] = []; g.each = (k) => { if (!at.length && k.time >= 40) at = [k.falls, k.tumbles.length, k.s, k.speed, k.landings]; }; g.until((k) => k.time >= 40.1); return [deg(j.total), j.airTime, j.risk, ...at];
      });
      for (const o of all.slice(1)) o.forEach((v, i) => expect(Math.abs(v - all[0][i]), `${keys.join('+')} valeur ${i}`).toBeLessThan(i === 5 ? 0.6 : i === 0 ? 0.5 : 0.05));
    }
  });
});

