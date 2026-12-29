import { afterEach, describe, expect, it, vi } from 'vitest';
import { Loop } from '../src/core/loop.ts';

/** Fait tourner la vraie boucle avec un écran simulé et rend le nombre de pas de physique. */
function play(hz: number, seconds: number) {
  let next: ((now: number) => void) | null = null, ticks = 0;
  const alphas: number[] = [];
  vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => { next = f; return 1; });
  new Loop(() => { ticks++; }, (_dt, alpha) => { alphas.push(alpha); }).run();
  for (let i = 0; i <= Math.round(hz * seconds); i++) { const f = next!; f(1000 + (i * 1000) / hz); }
  return { ticks, alphas };
}

describe('boucle à pas fixe', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it.each([30, 60, 90, 144])('10 s de jeu durent 10 s sur un écran à %i Hz', (hz) => {
    const { ticks, alphas } = play(hz, 10);
    expect(Math.abs(ticks - 1200)).toBeLessThanOrEqual(1);
    expect(Math.min(...alphas)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...alphas)).toBeLessThanOrEqual(1);
  });
  it('à 4 images par seconde, le jeu ralentit au lieu de sauter', () => {
    expect(Math.abs(play(4, 10).ticks - 40 * 12)).toBeLessThanOrEqual(1);
  });
});
