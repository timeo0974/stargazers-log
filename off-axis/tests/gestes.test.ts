import { describe, expect, it } from 'vitest';
import { BIG_AIR } from '../src/course/big-air.ts';
import type { Course, Kicker } from '../src/course/course.ts';
import { SNOWPARK } from '../src/course/snowpark.ts';
import { checkpointsOf } from '../src/game/checkpoints.ts';
import { Coach } from '../src/game/coach.ts';
import { DT, type AidLevel } from '../src/physics/constants.ts';
import { Rig, type Code } from './rig.ts';

const DEG = 180 / Math.PI, BIG = BIG_AIR.kickers[0], PARK = SNOWPARK.kickers.filter((k) => Math.abs(k.lip - 602) < 1);

/**
 * Un vrai saut au clavier, dans l'ordre d'un joueur : Espace à `space` secondes du bord, la touche `gap` secondes après (avant si négatif),
 * Espace lâché à `let_go` du bord. La touche reste tenue jusqu'à « Lâche ! », plus 0,2 s de réaction.
 */
function jump(c: Course, k0: Kicker, keys: Code[], space: number, gap: number, letGo: number, aid: AidLevel = 'assiste') {
  const p = checkpointsOf(c).find((q) => Math.abs(q.at - k0.lip) < 1)!, r = new Rig(60, c, aid), k = r.sim, h = new Coach(); k.place(p.s, c.centerX(k0.lip) + k0.u - c.centerX(p.s), p.v);
  const eta = () => (k.grounded && k.s < k0.lip ? (k0.lip - k.s) / Math.max(-k.vel.z, 1) : -k.airTime);
  let speed = 0, armed = 0, clock = 0, cue = -1, start = -1, on = false, off = false; const n = k.landings;
  r.each = (q) => { clock += DT; if (q.grounded && q.s < k0.lip) { speed = q.speed * 3.6; armed = Math.max(armed, Math.abs(q.arm.flip)); } if (h.step(q, r.input.controls, DT) === 'lache' && cue < 0) cue = clock; };
  r.until(() => {
    const e = eta(); if (start < 0 && e < Math.max(space, space - gap)) start = r.now; const w = (r.now - start) / 1000;
    if (start >= 0) { if (!on && w >= Math.max(0, -gap)) { on = true; r.press('Space'); } if (w >= Math.max(0, gap) && cue < 0) r.press(...keys); if (on && !off && e < letGo) { off = true; r.lift('Space'); } }
    if (cue >= 0 && clock > cue + 0.2) r.lift(...keys);
    return (k.landings > n && k.lastJump!.kicker >= 0) || k.fall >= 0;
  }, 15);
  const j = k.lastJump!; return { speed, armed, air: j.airTime, axis: j.axis, total: j.total * DEG, up: k.fall < 0 };
}

describe('Espace tenu : S et W ne font qu’armer la rotation', () => {
  const plain = (c: Course, k: Kicker) => jump(c, k, [], 1.2, 0.2, 0.05).speed;
  for (const [c, k0] of [[BIG_AIR, BIG], [SNOWPARK, PARK[0]]] as const) for (const [name, keys] of [['backflip', ['KeyS']], ['frontflip', ['KeyW']]] as Array<[string, Code[]]>)
    it(`${c.name}, ${name} : Espace puis la touche, tôt ou tard, Espace lâché tôt ou tard : il tourne, sans perdre de vitesse, et retombe debout`, () => {
      const v = plain(c, k0);
      for (const space of [0.8, 1.2, 1.8, 2.3]) for (const gap of [-0.15, 0, 0.2, 0.5]) for (const letGo of [1.2, 0.9, 0.6, 0.3, 0.05]) { if (space - Math.max(gap, 0) < letGo + 0.1) continue;
        const r = jump(c, k0, keys, space, gap, letGo), id = `Espace ${space}, touche +${gap}, lâché ${letGo}`;
        expect(r.axis, id).toBe(name); expect(r.total, id).toBeGreaterThan(270); expect(r.up, id).toBe(true); expect(r.speed, id).toBeGreaterThan(v - 1.5); expect(r.speed, id).toBeLessThan(v + 1.5); }
    }, 30_000);
  it('cork : il tourne toujours, à pleine vitesse, et retombe debout au moins 9 fois sur 10', () => {
    let n = 0, up = 0; for (const [c, k0] of [[BIG_AIR, BIG], [SNOWPARK, PARK[0]]] as const) { const v = plain(c, k0);
      for (const side of ['KeyD', 'KeyA'] as const) for (const space of [0.8, 1.2, 1.8, 2.3]) for (const gap of [0, 0.2, 0.5]) for (const letGo of [1.2, 0.9, 0.3, 0.05]) { if (space - gap < letGo + 0.1) continue;
        const r = jump(c, k0, [side, 'KeyS'], space, gap, letGo), id = `${c.name} ${side} Espace ${space}, touches +${gap}, lâché ${letGo}`; expect(r.axis, id).toBe('cork'); expect(r.total, id).toBeGreaterThan(330); expect(r.speed, id).toBeGreaterThan(v - 3); n++; if (r.up) up++; } }
    expect(up / n).toBeGreaterThanOrEqual(0.9);
  }, 30_000);
  it('aux trois niveaux, S ne freine plus dès qu’Espace est tenu, et l’élan s’arme à fond', () => {
    for (const aid of ['assiste', 'normal', 'realiste'] as const) { const free = jump(BIG_AIR, BIG, [], 1.6, 0, 0.05, aid), r = jump(BIG_AIR, BIG, ['KeyS'], 1.6, 0.2, 0.05, aid); expect(r.armed).toBeGreaterThan(0.95); expect(Math.abs(r.speed - free.speed), aid).toBeLessThan(1); expect(r.air).toBeGreaterThan(4); }
  });
  it('loin d’un kicker, S freine de nouveau dès qu’Espace est lâché ; sans Espace, il freine toujours', () => {
    const r = new Rig(); r.until((k) => k.s > 120); const v = r.sim.speed; r.press('Space', 'KeyS').wait(0.6); expect(r.sim.speed).toBeGreaterThan(v - 0.5); r.lift('Space').wait(2); expect(r.sim.speed).toBeLessThan(v * 0.6);
    const f = new Rig(); f.until((k) => k.timeToLip() < 1.6); const w = f.sim.speed; f.press('KeyS').wait(0.8); expect(f.sim.speed).toBeLessThan(w * 0.8);
  });
  it('W gardé depuis le schuss reste un schuss : saut droit', () => { const r = new Rig(); r.press('KeyW'); r.until(() => r.toLip() < 0.9).press('Space').until(() => r.toLip() < 0.08); r.lift('Space'); expect(r.land().axis).toBe('aucun'); });
  it('après la réception, S freine de nouveau, même jamais relâché', () => {
    // pas de figure ici : S est pressé en l'air trop tard pour tourner, puis gardé
    const after = (brake: boolean) => { const r = new Rig(60, BIG_AIR, 'normal'); r.until(() => r.toLip() < 0.9).press('Space').until(() => r.toLip() < 0.08); r.lift('Space').wait(1.5); if (brake) r.press('KeyS'); expect(r.land().axis).toBe('aucun'); return r.wait(3).sim.speed; };
    expect(after(true)).toBeLessThan(after(false) * 0.6);
  });
});
