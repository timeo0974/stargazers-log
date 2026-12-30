import { describe, expect, it } from 'vitest';
import { BIG_AIR } from '../src/course/big-air.ts';
import type { Course, Kicker } from '../src/course/course.ts';
import { SNOWPARK } from '../src/course/snowpark.ts';
import { checkpointsOf } from '../src/game/checkpoints.ts';
import { Coach, type Act } from '../src/game/coach.ts';
import { DT, type AidLevel } from '../src/physics/constants.ts';
import { noControls, SkierSim } from '../src/physics/skier.ts';

const point = (c: Course, k: Kicker) => checkpointsOf(c).find((p) => p.kind === 'saut' && Math.abs(p.at - k.lip) < 1);
const real = (c: Course) => c.kickers.filter((k) => point(c, k)), deg = (r: number) => (r * 180) / Math.PI;
const place = (c: Course, k0: Kicker, aid: AidLevel) => { const p = point(c, k0)!, k = new SkierSim(c); k.aidLevel = aid; k.start(); k.place(p.s, c.centerX(k0.lip) + k0.u - c.centerX(p.s), p.v); return k; };

/** Un joueur qui ne sait rien : il fait ce que le guide affiche, `lag` secondes après l'avoir lu. */
function pupil(c: Course, k0: Kicker, want: 'spin' | 'flip', lag: number, pop = true, aid: AidLevel = 'assiste') {
  const k = place(c, k0, aid), q = noControls(), h = new Coach(), seen: Act[] = [], past: Act[] = []; let push = false, after = 0;
  for (let i = 0; i < 12 / DT && after < 0.6; i++) {
    const act = h.step(k, q, DT); past.push(act); if (act !== seen.at(-1)) seen.push(act);
    const r = past[Math.max(0, past.length - 1 - Math.round(lag / DT))];
    q.jump = pop && k.grounded && (r === 'pop' || r === 'pop-direction' || r === 'direction');
    if (r === 'pousse' || r === 'pousse-spin' || r === 'pop-direction' || r === 'direction') push = true; else if (r === 'lache' || r === 'droit') push = false;
    const flip = want === 'flip' && r !== 'pousse-spin'; q.air.spin = q.steer = push && !flip ? 1 : 0; q.air.back = push && flip; q.brake = +q.air.back; q.air.last = -1;
    k.step(q); if (k.fall >= 0) { h.step(k, q, DT); break; } if (k.landings) after += DT;
  }
  return { ok: k.landings > 0 && k.fall < 0, degrees: Math.round(deg(k.lastJump?.total ?? 0)), seen, why: h.why };
}

describe('faire une figure sans rien savoir', () => {
  for (const c of [BIG_AIR, SNOWPARK]) it(`${c.name} : suivre le guide, en réagissant entre 0,15 et 0,45 s, réussit au moins 9 fois sur 10`, () => {
    let n = 0, ok = 0; const bad: string[] = [];
    for (const k of real(c)) for (const want of ['spin', 'flip'] as const) for (const lag of [0.15, 0.25, 0.35, ...(c === SNOWPARK ? [0.45] : [])]) { const r = pupil(c, k, want, lag); n++; if (r.ok && r.degrees > 150) ok++; else bad.push(`${k.lip} ${want} ${lag} ${r.degrees}`); }
    expect(ok / n, bad.join(', ')).toBeGreaterThanOrEqual(0.9);
  }, 30_000);
  it('pousser une direction en l’air fait toujours tourner, avec ou sans pop, sur tous les kickers', () => {
    for (const c of [BIG_AIR, SNOWPARK]) for (const k0 of real(c)) for (const key of ['spin', 'back'] as const) for (const pop of ['non', 'tenu', 'lâché']) {
      const k = place(c, k0, 'assiste'), q = noControls();
      while (!k.landings && k.fall < 0) { const eta = k.timeToLip(); q.jump = pop === 'tenu' ? eta < 0.7 || !k.grounded : pop === 'lâché' && k.grounded && eta < 0.7 && eta > 0.08; const on = !k.grounded && k.airTime > 0.15 && k.airTime < 1; q.air.spin = on && key === 'spin' ? 1 : 0; q.air.back = on && key === 'back'; q.air.last = -1; k.step(q); }
      expect(deg(k.lastJump!.total), `${c.name} ${k0.lip} ${key} ${pop}`).toBeGreaterThan(150);
    }
  });
  it('↓ poussé juste avant le bord, POP lâché, lance le backflip au lieu de freiner', () => {
    for (const c of [BIG_AIR, SNOWPARK]) for (const k0 of real(c)) { const k = place(c, k0, 'assiste'), q = noControls(); while (!k.landings && k.fall < 0) { const eta = k.timeToLip(); q.jump = k.grounded && eta < 0.8 && eta > 0.25; q.air.back = eta < 0.2 || (!k.grounded && k.airTime < 0.9); q.brake = +q.air.back; q.air.last = -1; k.step(q); } expect(k.lastJump!.axis, `${c.name} ${k0.lip}`).toBe('backflip'); expect(deg(k.lastJump!.total)).toBeGreaterThan(300); }
  });
});

describe('le guide', () => {
  it('dit les gestes dans l’ordre', () => { expect(pupil(BIG_AIR, BIG_AIR.kickers[0], 'spin', 0.25).seen.filter(Boolean)).toEqual(['pop', 'lache-pop', 'pousse', 'tiens', 'lache', 'droit']); });
  it('sa prévision est la vraie réception', () => {
    for (const c of [BIG_AIR, SNOWPARK]) for (const k0 of real(c)) for (const key of ['spin', 'back'] as const) for (const stop of [0.5, 0.8]) {
      const k = place(c, k0, 'assiste'), q = noControls(); let want = 0, tilt = 0;
      while (!k.landings && k.fall < 0) { const on = !k.grounded && k.airTime > 0.15 && k.airTime < stop; if (!on && !want && !k.grounded && k.airTime >= stop) { const o = k.foresee(q.air, 0); want = o.total; tilt = o.tilt; } q.air.spin = on && key === 'spin' ? 1 : 0; q.air.back = on && key === 'back'; q.air.last = -1; k.step(q); }
      expect(Math.abs(deg(k.lastJump!.total - want)), `${c.name} ${k0.lip} ${key} ${stop}`).toBeLessThan(6); expect(Math.abs(deg(k.lastJump!.tilt - tilt))).toBeLessThan(8);
    }
  });
  it('en Normal, il demande d’armer avant le bord, et le dit si l’on a oublié', () => {
    const k = place(BIG_AIR, BIG_AIR.kickers[0], 'normal'), q = noControls(), h = new Coach(), seen = new Set<Act>();
    while (!k.landings) { q.air.spin = !k.grounded && k.airTime > 0.3 ? 1 : 0; seen.add(h.step(k, q, DT)); k.step(q); } expect([...seen].filter(Boolean)).toEqual(['pop-direction', 'rien']);
  });
  it('se tait devant les rails, et sur une ligne droite', () => {
    const k = new SkierSim(SNOWPARK), q = noControls(), h = new Coach(); k.aidLevel = 'assiste'; k.start(); k.place(28, SNOWPARK.start.u, 9.6); while (k.s < 120) { expect(h.step(k, q, DT)).toBe(''); k.step(q); }
  });
  it('explique une chute : lâché trop tard', () => {
    const k = place(BIG_AIR, BIG_AIR.kickers[0], 'assiste'), q = noControls(), h = new Coach(); while (k.fall < 0 && k.s < 500) { h.step(k, q, DT); q.air.back = !k.grounded && k.airTime < 1.7; k.step(q); } h.step(k, q, DT); expect(k.fall).toBeGreaterThanOrEqual(0); expect(h.why).toMatch(/Trop tard/);
  });
});
