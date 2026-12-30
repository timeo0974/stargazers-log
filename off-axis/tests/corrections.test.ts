import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { BIG_AIR } from '../src/course/big-air.ts';
import type { Course, Kicker } from '../src/course/course.ts';
import { SNOWPARK } from '../src/course/snowpark.ts';
import { checkpointsOf } from '../src/game/checkpoints.ts';
import { HEAD, SKIS } from '../src/physics/body.ts';
import { AID_LEVELS, DT, NET } from '../src/physics/constants.ts';
import { noControls, SkierSim } from '../src/physics/skier.ts';
import { Rig } from './rig.ts';

/** vrais kickers : les petites rampes devant un rail ne servent pas à tourner */
const real = (c: Course) => c.kickers.filter((k) => checkpointsOf(c).some((p) => p.kind === 'saut' && Math.abs(p.at - k.lip) < 1));
/** pose le skieur lancé, à `back` mètres du bord, avec la vitesse habituelle à cet endroit */
function lined(r: Rig, c: Course, k: Kicker) { const p = checkpointsOf(c).find((q) => Math.abs(q.at - k.lip) < 1)!; r.sim.place(p.s, c.centerX(k.lip) + k.u - c.centerX(p.s), p.v); }

describe('la rotation armée part toujours', () => {
  // relâchement de 0 à 0,35 s avant le bord, avec de vraies touches datées entre deux images
  const early = [0, 0.03, 0.06, 0.09, 0.12, 0.15, 0.2, 0.27, 0.34];
  for (const c of [BIG_AIR, SNOWPARK]) for (const level of AID_LEVELS) it(`${c.name}, ${level}`, () => {
    for (const hz of [30, 60, 144]) for (const k of real(c)) for (const [name, keys] of [['360', ['KeyD']], ['backflip', ['KeyS']], ['cork', ['KeyA', 'KeyS']]] as const) for (const e of early) {
      const r = new Rig(hz, c, level); lined(r, c, k); const eta = () => (k.lip - r.sim.s) / Math.max(-r.sim.vel.z, 1);
      r.until(() => eta() < e + 0.72); r.press('Space', ...keys).until(() => eta() < e + 1.6 / hz || !r.sim.grounded);
      const wait = Math.max(0, eta() - e); r.later(wait, 'Space', false); for (const q of keys) r.later(wait + e + 0.12, q, false);
      const n = r.sim.landings; r.until((s) => s.landings > n || s.fall >= 0, 9);
      const label = `${hz} Hz ${k.lip} ${k.u} ${name} relâché ${e} s avant`, turned = r.sim.landings > n ? r.sim.lastJump!.total : r.sim.rot.total;
      expect((Math.abs(turned) * 180) / Math.PI, label).toBeGreaterThan(name === 'backflip' ? 45 : 110); // le petit kicker ne donne que 1,1 s : même parfait, un backflip lâché y fait 150°
    }
  }, 30_000);

  it('un pas de calcul qui tombe pile sur le bord ne colle plus les skis au mur du kicker', () => {
    let n = 0;
    for (const c of [BIG_AIR, SNOWPARK]) for (const k0 of real(c)) for (let i = 0; i < 60; i++) {
      const k = new SkierSim(c), q = noControls(), v0 = c === BIG_AIR ? 22 + (i % 10) : 9 + (i % 6), s0 = k0.lip - 0.6 - (i % 7) * 0.14; k.start(); k.place(s0, k0.u + (((i * 7) % 11) / 11 - 0.5) * k0.half, v0);
      let step = 0; for (let j = 0; j < 40; j++) { step = -k.vel.z * DT; if (k.s + step * 2 > k0.lip) break; k.step(q); }
      k.pos.z = -(k0.lip + i * 1.7e-5 - step); k.pos.y = c.height(k.pos.x, k.pos.z); const v = k.speed; k.step(q); k.step(q); n++;
      expect(k.speed, `${c.id} ${k0.lip} à ${(i * 0.017).toFixed(3)} mm du bord`).toBeGreaterThan(v * 0.9);
    }
    expect(n).toBeGreaterThan(400);
  });

  it('un micro-contact entre le pop et le bord ne l’annule pas', () => {
    let touched = 0;
    for (const c of [BIG_AIR, SNOWPARK]) for (const k0 of real(c)) for (const bump of [0.28, 0.18, 0.1]) for (const kick of [0.4, 0.7, 1.1, 1.8]) {
      const r = new Rig(120, c, 'normal'), k = r.sim; lined(r, c, k0); const eta = () => (k0.lip - k.s) / Math.max(-k.vel.z, 1);
      r.until(() => eta() < 0.95); r.press('Space', 'KeyD').until(() => eta() < 0.3); r.lift('Space'); r.until(() => eta() < bump || !k.grounded);
      // une bosse décolle les skis de quelques centimètres, puis la face, qui monte, revient les toucher
      k.vel.addScaledVector(k.normal, kick); let was = k.grounded, back = 0, last = -9; r.each = (q) => { if (q.s < k0.lip + 1) { if (!was && q.grounded) back++; was = q.grounded; last = q.time; } };
      r.until(() => k.time > last + 0.2 && k.s > k0.lip + 1); r.lift('KeyD'); const n = k.landings; if (back) touched++;
      r.until((s) => s.landings > n || s.fall >= 0, 9);
      expect(k.landings, `${c.id} ${k0.lip} bosse ${bump}`).toBe(n + 1); expect((k.lastJump!.total * 180) / Math.PI, `${c.id} ${k0.lip} bosse à ${bump} s du bord, ${kick} m/s, ${back} retours`).toBeGreaterThan(110);
    }
    expect(touched).toBeGreaterThan(8);
  });
});

it('Snowpark sans aucune touche, ou avec W seul : arrivée sans chute aux trois niveaux', () => {
  for (const level of AID_LEVELS) for (const tuck of [0, 1]) {
    const k = new SkierSim(SNOWPARK), c = noControls(); k.aidLevel = level; k.start(); c.tuck = tuck; c.air.front = c.air.up = !!tuck;
    for (let i = 0; i < 90 / DT && !k.finished; i++) k.step(c);
    expect([k.finished, k.falls], `${level} ${tuck}`).toEqual([true, 0]); expect(k.finishedAt).toBeLessThan(62);
  }
});

describe('filet', () => {
  /** @returns chute au contact, et point du corps ou des skis fixés le plus loin de l'autre côté (m) */
  function hit(level: (typeof AID_LEVELS)[number], degrees: number, kmh: number, s: number, side: number) {
    const c = BIG_AIR, k = new SkierSim(c), q = noControls(), yaw = (side * degrees * Math.PI) / 180, v = kmh / 3.6, a = new Vector3(), r = new Quaternion(); k.aidLevel = level; k.start();
    k.place(s, side * (c.netOffset(s) - 1.45), v); k.vel.set(Math.sin(yaw), 0, -Math.cos(yaw)); k.vel.addScaledVector(k.normal, -k.vel.dot(k.normal)).setLength(v); k.yaw = yaw;
    let out = -9, fell = false, at = -1;
    const see = (x: number, y: number, z: number) => { if (y < c.height(x, z) + NET.height) out = Math.max(out, (x - c.centerX(-z)) * side - c.netOffset(-z)); };
    for (let i = 0; i < 2.5 / DT; i++) {
      k.step(q); if (at < 0 && (k.netHits || k.falls)) at = i; if (at >= 0 && i - at < 6 && k.falls) fell = true;
      // relancé par la pente après le choc : ce n'est plus le même contact
      if (at >= 0 && !fell && k.speed > Math.max(v, 1) * 1.05) break;
      const b = k.body; for (let j = 0; j < 12; j++) see(b.j[j * 3], b.j[j * 3 + 1], b.j[j * 3 + 2]); see(b.p[HEAD * 3], b.p[HEAD * 3 + 1], b.p[HEAD * 3 + 2]);
      for (let j = 0; j < 2; j++) if (k.fall < 0 || k.rag.bound[j]) for (const e of [-0.86, 0.86]) { const o = (SKIS + j) * 3; a.set(0, 0, e).applyQuaternion(r.fromArray(b.q, (SKIS + j) * 4)); see(b.p[o] + a.x, b.p[o + 1] + a.y, b.p[o + 2] + a.z); }
    }
    return { fell, out, touched: at >= 0 };
  }
  const spots = [[150, -1], [290, 1], [440, -1], [640, 1]] as const;
  it('jusqu’à 15 km/h, simple choc, à tous les angles et aux trois niveaux', () => {
    for (const level of AID_LEVELS) for (const angle of [90, 60, 45, 30, 20]) for (const kmh of [8, 12, 15]) for (const [s, side] of spots) expect(hit(level, angle, kmh, s, side).fell, `${level} ${angle}° ${kmh} km/h s ${s}`).toBe(false);
  });
  it('de face : chute dès 25 km/h ; à 80 km/h, chute même en biais', () => {
    for (const level of AID_LEVELS) for (const [s, side] of spots) { expect(hit(level, 90, 25, s, side).fell).toBe(true); for (const angle of [90, 45, 20]) expect(hit(level, angle, 80, s, side).fell, `${angle}°`).toBe(true); }
  });
  it('le corps et les skis fixés ne passent jamais au travers, à moins de 3 cm près', () => {
    let worst = -9; for (const angle of [90, 60, 45, 30, 20, 10]) for (const kmh of [10, 15, 25, 40, 80, 120]) for (const [s, side] of spots) { const o = hit('normal', angle, kmh, s, side); if (o.touched) worst = Math.max(worst, o.out); }
    expect(worst).toBeLessThan(0.03); expect(worst).toBeGreaterThan(-0.5);
  });
});
