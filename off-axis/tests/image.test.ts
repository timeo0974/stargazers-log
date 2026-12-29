import { describe, expect, it } from 'vitest';
import { BIG_AIR, centerX, height, KICKERS } from '../src/course/big-air.ts';
import { Governor, LEVELS } from '../src/render/quality.ts';
import { inPond as wet } from '../src/render/pond.ts';

const POND = BIG_AIR.pond!, pondLevel = POND.level, inPond = (p: { x: number; y: number; z: number }) => wet(BIG_AIR, p);

const run = (g: Governor, ms: number, seconds: number) => { let n = 0; for (let t = 0; t < seconds * 1000; t += ms) if (g.sample(ms)) n++; return n; };

describe('qualité automatique', () => {
  it('baisse quand les images sont trop lentes, jusqu’au niveau léger', () => {
    const g = new Governor(2, 1000 / 60);
    expect(run(g, 45, 20)).toBe(2);
    expect(g.level).toBe(0);
  });
  it('ne descend pas pour un seul à-coup', () => {
    const g = new Governor(2, 1000 / 60);
    run(g, 1000 / 60, 3); g.sample(180); run(g, 1000 / 60, 1);
    expect(g.level).toBeGreaterThanOrEqual(2);
  });
  it('réagit aussi sur une machine à une image par seconde', () => {
    const g = new Governor(2, 1000 / 60);
    let n = 0; while (g.level > 0 && n < 100) { g.sample(1000); n++; }
    expect(n).toBeLessThanOrEqual(8);
  });
  it('ne fait pas le yoyo entre deux niveaux', () => {
    const g = new Governor(2, 1000 / 60);
    let changes = 0;
    // fluide en « équilibré », lent au-dessus
    for (let t = 0; t < 90000;) { const ms = g.level >= 2 ? 30 : 1000 / 60; if (g.sample(ms)) changes++; t += ms; }
    expect(changes).toBeLessThanOrEqual(3);
    expect(g.level).toBe(1);
  });
  it('ne prend pas un téléphone bridé à 30 i/s pour un téléphone lent', () => {
    const g = new Governor(1, 1000 / 60);
    for (let i = 0; i < 1500; i++) g.sample(i % 3 ? 33 : 34);
    expect(g.level).toBeGreaterThanOrEqual(3);
  });
  it('laisse au plus bas un téléphone vraiment lent', () => {
    const g = new Governor(1, 1000 / 60);
    for (let i = 0; i < 1500; i++) g.sample(28 + (i % 5) * 4);
    expect(g.level).toBe(0);
  });
  it('respecte le niveau choisi par le joueur', () => {
    const g = new Governor(2, 1000 / 60);
    g.force(3);
    expect(run(g, 60, 10)).toBe(0);
    expect(g.level).toBe(3);
  });
  it('chaque niveau coûte plus cher que le précédent', () => {
    for (let i = 1; i < LEVELS.length; i++) for (const k of ['ratio', 'pom', 'cascades', 'shadow', 'taps', 'trees', 'smoke', 'blur', 'mirror'] as const) expect(LEVELS[i][k]).toBeGreaterThanOrEqual(LEVELS[i - 1][k]);
  });
});

describe('mare de fonte', () => {
  const at = (u: number, s: number) => { const x = centerX(s) + u; return { x, y: height(x, -s), z: -s }; };
  it('se trouve après l’arrivée, loin des kickers', () => {
    expect(POND.s - POND.halfS).toBeGreaterThan(1100);
    expect(Math.max(...KICKERS.map((k) => k.lip))).toBeLessThan(POND.s - 200);
  });
  it('reste une flaque : jamais plus de 12 cm d’eau, et les skis gardent le sol', () => {
    for (let s = POND.s - POND.halfS; s <= POND.s + POND.halfS; s++) for (let u = -POND.halfU; u <= POND.halfU; u++) expect(pondLevel - at(u, s).y).toBeLessThan(0.12);
  });
  it('mouille les skis au centre, pas sur la piste', () => {
    expect(inPond(at(0, POND.s))).toBe(true);
    expect(inPond(at(0, 1120))).toBe(false);
    expect(inPond(at(25, POND.s))).toBe(false);
  });
});
