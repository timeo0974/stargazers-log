import { describe, expect, it } from 'vitest';
import { BIG_AIR } from '../src/course/big-air.ts';
import { noise2 } from '../src/course/maths.ts';
import { SNOWPARK } from '../src/course/snowpark.ts';
import { LEVELS, Shift } from '../src/render/quality.ts';
import { buildRelief, DETAIL, MIRRORED, thin, type Relief } from '../src/render/relief.ts';
import { tileNoise } from '../src/render/textures.ts';

/** Arêtes du bord d'un morceau, au rang `s` : couples de sommets, dans l'ordre. */
function seam(r: Relief, level: number, chunk: number, s: number) {
  const out = new Set<string>(), { index: x, position: p } = r, on = (v: number) => Math.abs(p[v * 3 + 2] + s) < 1e-4;
  for (let i = r.ranges[level][chunk]; i < r.ranges[level][chunk + 1]; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]] as const) { const u = x[i + a], v = x[i + b]; if (on(u) && on(v)) out.add(u < v ? `${u}-${v}` : `${v}-${u}`); }
  return [...out].sort().join(' ');
}

describe.each([['Big Air', BIG_AIR], ['Snowpark', SNOWPARK]] as const)('Neige en niveaux de détail : %s', (_, course) => {
  const r = buildRelief(course), { position: p, index, ranges } = r;

  it('chaque sommet est posé sur la même hauteur que la physique', () => {
    for (let i = 0; i < p.length; i += 3) expect(Math.abs(p[i + 1] - course.height(p[i], p[i + 2]))).toBeLessThan(0.01);
  });

  it('là où l’on skie, la neige affichée reste à moins de 2 cm de celle de la physique', () => {
    let worst = 0, n = 0;
    for (let i = ranges[0][0]; i < ranges[0].at(-1)!; i += 3) {
      const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3], x = (p[a] + p[b] + p[c]) / 3, z = (p[a + 2] + p[b + 2] + p[c + 2]) / 3, s = -z, u = x - course.centerX(s);
      // à part : le mur derrière chaque lip, et les bords évasés des rampes et des réceptions, plus raides que la maille n'est fine
      if (Math.abs(u) > course.halfWidth(s) - 1) continue;
      if (course.kickers.some((k) => (s > k.lip - 0.6 && s < k.lip + 2) || (s > k.lip - k.run - 1 && s < k.lip + k.knuckle + k.landing && Math.abs(u - k.u) > k.half * 0.75))) continue;
      n++; worst = Math.max(worst, Math.abs((p[a + 1] + p[b + 1] + p[c + 1]) / 3 - course.height(x, z)));
    }
    expect(n).toBeGreaterThan(8000);
    expect(worst).toBeLessThan(0.02);
  });

  it('aucune fente entre deux morceaux, quels que soient leurs niveaux', () => {
    for (let c = 1; c < r.chunks.length; c++) {
      const want = seam(r, 0, c, r.chunks[c].from);
      expect(want.length).toBeGreaterThan(0);
      for (let l = 0; l < MIRRORED; l++) { expect(seam(r, l, c, r.chunks[c].from)).toBe(want); expect(seam(r, l, c - 1, r.chunks[c].from)).toBe(want); }
    }
  });

  it('chaque niveau est au moins 1,3 fois plus léger que le précédent', () => {
    const size = ranges.map((s) => (s.at(-1)! - s[0]) / 3);
    for (let l = 1; l < size.length; l++) expect(size[l]).toBeLessThan(size[l - 1] / 1.3);
    expect(size.length).toBe(DETAIL.length);
  });
});

describe('Changement de qualité', () => {
  const play = (a: number, b: number, dt = 1 / 60) => { const s = new Shift(LEVELS[a]), seen = [{ ...s.now }]; s.go(LEVELS[b], true); for (let t = 0; t < 2; t += dt) { s.step(dt); seen.push({ ...s.now }); } return { s, seen }; };

  it('en descente, chaque réglage glisse : jamais plus de 4 % du chemin en une image', () => {
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) if (a !== b) {
      const { seen } = play(a, b), first = seen[0], last = seen.at(-1)!;
      for (const k of ['trees', 'relief', 'props', 'deep', 'veil', 'smear', 'rays', 'haze', 'cascades'] as const) {
        const way = Math.abs(last[k] - first[k]);
        for (let i = 1; i < seen.length; i++) expect(Math.abs(seen[i][k] - seen[i - 1][k])).toBeLessThanOrEqual(way * 0.04 + 1e-9);
      }
    }
  });

  it('il finit exactement sur le niveau demandé, comme un changement immédiat', () => {
    for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
      const { s } = play(a, b), hard = new Shift(LEVELS[a]); hard.go(LEVELS[b], false);
      expect(s.moving).toBe(false); expect(s.now).toEqual(hard.now); expect(s.now).toEqual(new Shift(LEVELS[b]).now);
    }
  });

  it('un effet qui s’en va garde sa finesse jusqu’au bout', () => {
    const { seen } = play(4, 0), mid = seen[40];
    expect(mid.pom).toBe(LEVELS[4].pom); expect(mid.smoke).toBe(LEVELS[4].smoke); expect(mid.deep).toBeGreaterThan(0); expect(mid.deep).toBeLessThan(1);
    expect(seen.at(-1)!.pom).toBe(0);
  });

  it('un changement en plein milieu d’un autre repart de l’image affichée', () => {
    const s = new Shift(LEVELS[4]); s.go(LEVELS[1], true); for (let i = 0; i < 40; i++) s.step(1 / 60);
    const was = { ...s.now }; s.go(LEVELS[3], true);
    for (const k of ['trees', 'relief', 'props', 'rays', 'cascades'] as const) expect(s.now[k]).toBeCloseTo(was[k], 6);
  });
});

describe('Calculs de chargement', () => {
  it('le bruit périodique rapide donne les mêmes valeurs que la version lente', () => {
    const n = 64, px = 6, py = 11, t = tileNoise(n, px, py);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = (x / n) * px, v = (y / n) * py, fx = x / n, fy = y / n, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
      expect(t[y * n + x]).toBeCloseTo((noise2(u, v) * (1 - sx) + noise2(u - px, v) * sx) * (1 - sy) + (noise2(u, v - py) * (1 - sx) + noise2(u - px, v - py) * sx) * sy, 5);
    }
  });

  it('le tri des rangs garde les deux bouts et respecte la tolérance', () => {
    const y = Array.from({ length: 200 }, (_, i) => Math.sin(i / 9)), keep = thin(200, (i) => i, (a, b, k, t) => Math.abs(y[a] + (y[b] - y[a]) * t - y[k]) > 0.02, 50);
    expect(keep[0]).toBe(0); expect(keep.at(-1)).toBe(199); expect(keep.length).toBeLessThan(70);
    for (let i = 1; i < keep.length; i++) for (let k = keep[i - 1]; k <= keep[i]; k++) { const a = keep[i - 1], b = keep[i]; expect(Math.abs(y[a] + ((y[b] - y[a]) * (k - a)) / (b - a) - y[k])).toBeLessThanOrEqual(0.02 + 1e-9); }
  });
});
