import { describe, expect, it } from 'vitest';
import { checkpointsOf, offsetOf, Progress } from '../src/game/checkpoints.ts';
import { figureName, type Figure } from '../src/game/figures.ts';
import { keepFigure, keepTime, parseRecord } from '../src/game/records.ts';
import { beat, LESSONS, Session } from '../src/game/training.ts';
import { BIG_AIR } from '../src/course/big-air.ts';
import { EASY, HARD, SNOWPARK } from '../src/course/snowpark.ts';
import { AID_LEVELS, DT } from '../src/physics/constants.ts';
import { noControls, SkierSim, type JumpInfo } from '../src/physics/skier.ts';
import { Rig } from './rig.ts';

const d = Math.PI / 180, fig = (o: Partial<Record<'phi' | 'psi' | 'total' | 'inverted', number>> & Partial<Figure>): Figure => ({ axis: 'aucun', phi: 0, psi: 0, total: 0, inverted: 0, fromSwitch: false, grabs: [], ...o });

describe('nom des figures', () => {
  it.each([
    [fig({ axis: 'cork', total: 712 * d, inverted: 1 }), 'CORK 720'],
    [fig({ axis: 'cork', total: 1068 * d, inverted: 2, fromSwitch: true, grabs: [{ name: 'mute', time: 0.6 }, { name: 'japan', time: 0.4 }, { name: 'tail', time: 0.1 }] }), 'SWITCH DOUBLE CORK 1080 / MUTE + JAPAN'],
    [fig({ axis: 'spin', psi: -365 * d, total: 365 * d }), '360'],
    [fig({ axis: 'spin', psi: 60 * d, total: 60 * d }), ''],
    [fig({ axis: 'backflip', phi: 352 * d, total: 352 * d, inverted: 1 }), 'BACKFLIP'],
    [fig({ axis: 'frontflip', phi: 725 * d, total: 725 * d, inverted: 2 }), 'DOUBLE FRONTFLIP'],
    [fig({ axis: 'bio', total: 530 * d, inverted: 1 }), 'BIO 540'],
    [fig({ grabs: [{ name: 'safety', time: 1 }] }), 'SAFETY'],
    [fig({ axis: 'spin', psi: 95 * d, total: 95 * d, out: 268 * d }), '270 OUT'],
    [fig({}), ''],
  ])('%#', (f, name) => { expect(figureName(f)).toBe(name); });

  it('un vrai cork 720 fait avec de vraies touches s’appelle CORK 720', () => {
    const r = new Rig(60); r.launch(0).press('KeyD', 'KeyS').wait(1.25); r.lift(); const j = r.land();
    expect(figureName(j)).toBe('CORK 720');
    const b = new Rig(60); b.launch(0).press('KeyS').wait(1.15); b.lift(); expect(figureName(b.land())).toBe('BACKFLIP');
    const s = new Rig(60); s.launch(0); expect(figureName(s.land())).toBe('');
  });
});

/** Descend depuis chaque checkpoint, sans toucher à rien d'autre que W. */
describe('checkpoints', () => {
  it('un avant chaque saut et chaque zone de rails', () => {
    for (const c of [BIG_AIR, SNOWPARK]) {
      const at = checkpointsOf(c), lips = [...new Set(c.kickers.map((k) => k.lip))];
      for (const lip of lips) { const near = at.filter((p) => p.s < lip && lip - p.s < 100); expect(near.length, `${c.id} ${lip}`).toBeGreaterThan(0); }
      for (const r of c.rails) expect(at.some((p) => p.kind === 'rails' && p.s < r.s0 && r.s0 - p.s < 45), r.id).toBe(true);
      expect([...at].sort((a, b) => a.s - b.s)).toEqual([...at]);
    }
  });
  it('la vitesse de reprise suffit pour chaque module, sur les deux lignes, aux trois niveaux d’aide, avec ou sans schuss', () => {
    for (const c of [BIG_AIR, SNOWPARK]) for (const p of checkpointsOf(c)) for (const side of c === BIG_AIR ? [0] : [EASY, HARD]) for (const level of AID_LEVELS) for (const tuck of [0, 1]) {
      const k = new SkierSim(c), q = noControls(), label = `${p.name} ${side} ${level} ${tuck}`; k.aidLevel = level; k.start(); k.place(p.s, offsetOf(c, p, side), p.v); q.tuck = tuck;
      for (let i = 0; i < 14 / DT && k.s < p.at + (c === BIG_AIR ? 150 : 32); i++) k.step(q);
      expect(k.falls, label).toBe(0);
      if (p.kind === 'rails') expect(k.rails, label).toBe(1); else { expect(k.landings, label).toBeGreaterThan(0); expect(['propre', 'rattrapée'], label).toContain(k.lastJump!.outcome); if (c === BIG_AIR) expect(k.lastJump!.airTime, label).toBeGreaterThan(3.7); }
    }
  });
  it('se débloquent au passage et retiennent la ligne ; le chrono continue', () => {
    const p = new Progress(SNOWPARK), k = new SkierSim(SNOWPARK), q = noControls(); k.aidLevel = 'assiste'; k.start(); let n = 0;
    for (let i = 0; i < 90 / DT && !k.finished; i++) { k.step(q); if (p.step(k.s, k.pos.x)) n++; }
    expect([n, p.last, p.open, p.side]).toEqual([7, 6, 7, EASY]);
    const t = k.time, at = p.pick(3); k.place(at.s, at.u, at.v); expect(k.time).toBe(t); expect(k.speed).toBeCloseTo(16, 3); expect(k.grounded).toBe(true);
    p.reset(); expect([p.last, p.open]).toEqual([-1, 7]);
  });
  it('même suite à chaque reprise', () => {
    const run = () => { const k = new SkierSim(SNOWPARK), q = noControls(); k.start(); for (let i = 0; i < 700; i++) k.step(q); const p = new Progress(SNOWPARK).pick(6); k.place(p.s, p.u, p.v); for (let i = 0; i < 500; i++) k.step(q); return [k.s, k.pos.y, k.landings]; };
    expect(run()).toEqual(run());
  });
});

describe('entraînement', () => {
  it('suivre les touches affichées réussit chaque figure, en Assisté et en Normal, avec jusqu’à 0,08 s de retard', () => {
    for (const level of ['assiste', 'normal'] as const) for (const l of LESSONS) for (const late of [0, 0.04, 0.08]) {
      const k = new SkierSim(SNOWPARK), c = noControls(), s = new Session(l.id); k.aidLevel = level; k.start(); s.begin(k); let out: ReturnType<Session['step']> = null;
      for (let i = 0; i < 10 / DT && !out; i++) {
        const b = beat(k) - late, on = (key: string) => l.cues(level).some((q) => q.key === key && b >= q.from && b < q.to);
        c.jump = on('pop'); c.air.spin = c.steer = on('droite') ? 1 : 0; c.air.back = on('arriere'); c.brake = c.air.back ? 1 : 0; c.air.last = -1; c.air.grab = on('grab') ? 0 : -1;
        k.step(c); out = s.step(k, DT);
      }
      expect(out && out !== 'encore' && out.ok, `${level} ${l.name} ${late} : ${JSON.stringify(out)}`).toBe(true); expect([s.tries, s.wins]).toEqual([1, 1]);
    }
  });
  it('ne rien faire ne valide rien, donne un conseil, puis propose un nouvel essai', () => {
    for (const l of LESSONS) { const k = new SkierSim(SNOWPARK), c = noControls(), s = new Session(l.id), seen: unknown[] = []; k.start(); s.begin(k); for (let i = 0; i < 12 / DT && seen.at(-1) !== 'encore'; i++) { k.step(c); const r = s.step(k, DT); if (r) seen.push(r); } expect(seen).toHaveLength(2); expect(seen[0]).toMatchObject({ ok: false }); expect((seen[0] as { text: string }).text.length).toBeGreaterThan(10); }
  });
});

describe('records', () => {
  it('seule une descente entière, plus rapide, devient un record', () => {
    const r = parseRecord(null); expect(keepTime(r, 60, false)).toBe(false); expect(keepTime(r, 60, true)).toBe(true); expect(keepTime(r, 61, true)).toBe(false); expect(keepTime(r, 55, true)).toBe(true); expect(r.time).toBe(55);
  });
  it('une chute ne compte pas comme figure', () => {
    const r = parseRecord('{}'), j = { ...fig({ axis: 'cork', total: 720 * d, inverted: 1 }), outcome: 'chutée' } as unknown as JumpInfo; expect(keepFigure(r, j)).toBe(false); expect(keepFigure(r, { ...j, outcome: 'propre' })).toBe(true); expect(r.figure).toBe('CORK 720');
  });
  it('un enregistrement abîmé est ignoré', () => { for (const t of ['', 'x', '[]', '{"time":-3,"open":"<b>","figure":"<img>"}', '{"time":null}']) expect(parseRecord(t)).toMatchObject({ time: null, open: 0, degrees: 0 }); expect(parseRecord('{"figure":"<img src=x>"}').figure).not.toMatch(/[<>a-z]/); });
});
