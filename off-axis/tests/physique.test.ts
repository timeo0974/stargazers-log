import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { BIG_AIR, baseHeight, centerX, FINISH_S, height, KICKERS, lipRise, netOffset, normalAt, S_MIN } from '../src/course/big-air.ts';
import { rad, rng } from '../src/course/maths.ts';
import { CARVE, DRAG, DT, G, GLIDE } from '../src/physics/constants.ts';
import { GROOMED } from '../src/course/surface.ts';
import { noControls, SkierSim, type JumpInfo } from '../src/physics/skier.ts';
import { columns, rows } from '../src/render/terrain.ts';
import { pilots, type Pilot } from '../tools/tune.ts';

function run(pilot: Pilot, seconds = 120, each?: (k: SkierSim) => void) {
  const k = new SkierSim(), c = noControls(), lips: number[] = [], jumps: JumpInfo[] = [], at: number[] = [];
  k.start();
  let seen = 0;
  while (k.time < seconds && !(k.finished && k.speed < 1)) {
    pilot(k, c);
    const was = k.grounded, v = k.speed;
    k.step(c);
    each?.(k);
    if (was && !k.grounded && KICKERS.some((q) => Math.abs(k.s - q.lip) < 2)) { lips.push(v * 3.6); at.push(k.time); }
    if (k.landings !== seen) { seen = k.landings; if (k.lastJump!.kicker >= 0) jumps.push(k.lastJump!); }
  }
  return { k, lips, jumps, at };
}

describe('piste', () => {
  // 350 m au départ ; la traînée réelle (100 km/h au plus sur 20°) demande plus de pente pour garder 4 à 5 s en l'air
  it('fait 1,1 km et 440 m de dénivelé, à 3 % près', () => {
    expect(FINISH_S).toBe(1100);
    expect(-baseHeight(FINISH_S)).toBeGreaterThan(427);
    expect(-baseHeight(FINISH_S)).toBeLessThan(453);
  });

  it('a une hauteur continue partout, sauf la vive arête des lips', () => {
    for (let s = S_MIN + 1; s < 1300; s += 0.25)
      for (const u of [-18, -6, 0, 6, 18]) {
        const x = centerX(s) + u, d = Math.abs(height(x, -(s + 0.02)) - height(x, -s)) / 0.02;
        const wall = KICKERS.some((k) => s > k.lip - 0.1 && s < k.lip + 1.8);
        if (!wall) expect(d, `s=${s} u=${u}`).toBeLessThan(2.6);
      }
  });

  it('a un lip raide, plus haut que la table, et une cassure de réception', () => {
    KICKERS.forEach((k, i) => {
      const slope = (height(0, -k.lip) - height(0, -(k.lip - 0.5))) / 0.5;
      expect(Math.atan(slope)).toBeCloseTo(rad(k.lipDeg), 1);
      expect(height(0, -k.lip) - height(0, -(k.lip + 3))).toBeGreaterThan(1.5);
      expect(lipRise[i]).toBeGreaterThan(10);
    });
  });

  it('maillage et physique coïncident : moins de 1,5 cm d’écart sous les skis', () => {
    const cols = columns(BIG_AIR), rs = rows(BIG_AIR);
    let worst = 0;
    for (let s = 3; s < FINISH_S; s += 0.37)
      for (const u of [-9.3, -4.2, -0.8, 0.31, 2.7, 7.9]) {
        const j = cols.findIndex((c) => c > u) - 1, i = rs.findIndex((r) => r > s) - 1;
        const v = (a: number, b: number) => { const S = rs[a], U = cols[b]; return new Vector3(centerX(S) + U, height(centerX(S) + U, -S), -S); };
        // mêmes triangles que buildTerrain
        const fu = (u - cols[j]) / (cols[j + 1] - cols[j]), fs = (s - rs[i]) / (rs[i + 1] - rs[i]);
        const p = new Vector3();
        if (fu + fs <= 1) p.copy(v(i, j)).addScaledVector(v(i, j + 1).sub(v(i, j)), fu).addScaledVector(v(i + 1, j).sub(v(i, j)), fs);
        else p.copy(v(i + 1, j + 1)).addScaledVector(v(i + 1, j).sub(v(i + 1, j + 1)), 1 - fu).addScaledVector(v(i, j + 1).sub(v(i + 1, j + 1)), 1 - fs);
        worst = Math.max(worst, Math.abs(p.y - height(p.x, p.z)));
      }
    expect(worst).toBeLessThan(0.015);
  });
});

describe('glisse', () => {
  it('conserve l’énergie sans frottement', () => {
    const plow = CARVE.plow, { up, tuck } = DRAG;
    Object.assign(CARVE, { plow: 0 }); Object.assign(DRAG, { up: 0, tuck: 0 });
    try {
      const k = new SkierSim({ ...BIG_AIR, surface: (_x, _z, o) => Object.assign(o, GROOMED, { mu: 0, plow: 0 }) }), c = noControls();
      k.start();
      // les pas de patineur du départ, eux, donnent de l'énergie : on mesure après
      while (k.time < 1.7 || k.speed < GLIDE.skateBelow) k.step(c);
      const e = () => k.speed ** 2 / 2 + G * k.pos.y, e0 = e(), y0 = k.pos.y;
      while (k.grounded && k.s < 130) k.step(c);
      expect(Math.abs(e() - e0) / (G * (y0 - k.pos.y))).toBeLessThan(0.01);
    } finally {
      Object.assign(CARVE, { plow }); Object.assign(DRAG, { up, tuck });
    }
  });

  it('garde les skis exactement sur la neige tant qu’ils la touchent', () => {
    let worst = 0;
    run(pilots['virages larges'], 80, (k) => { if (k.grounded) worst = Math.max(worst, Math.abs(k.pos.y - height(k.pos.x, k.pos.z))); });
    expect(worst).toBeLessThan(1e-9);
  });

  it('D tourne à droite, A à gauche, avec le corps du même côté', () => {
    for (const steer of [1, -1]) {
      const k = new SkierSim(), c = noControls();
      k.start();
      while (k.s < 45) k.step(c);
      const x = k.pos.x;
      c.steer = steer;
      for (let i = 0; i < 90; i++) k.step(c);
      expect(Math.sign(k.pos.x - x)).toBe(steer);
      expect(Math.sign(k.lean)).toBe(steer);
      expect(Math.abs(k.lean)).toBeGreaterThan(0.7);
    }
  });

  it('le schuss accélère, le dérapage freine', () => {
    const after = (set: (c: ReturnType<typeof noControls>) => void) => {
      const k = new SkierSim(), c = noControls();
      k.start();
      while (k.s < 60) k.step(c);
      set(c);
      let slip = 0;
      for (let i = 0; i < 240; i++) { k.step(c); slip = Math.max(slip, Math.abs(k.slip)); }
      return { speed: k.speed, slip };
    };
    const plain = after(() => {}), tuck = after((c) => { c.tuck = 1; }), brake = after((c) => { c.brake = 1; });
    expect(tuck.speed).toBeGreaterThan(plain.speed + 0.4);
    expect(brake.speed).toBeLessThan(plain.speed * 0.72);
    expect(brake.slip).toBeGreaterThan(1);
  });

  it('ne traverse jamais les filets, même en fonçant dedans', () => {
    for (const steer of [1, -1]) {
      const { k } = run((q, c) => { c.steer = q.s > 60 ? steer : 0; }, 40, (q) => {
        expect(Math.abs(q.pos.x - centerX(q.s))).toBeLessThan(netOffset(q.s));
        expect(Number.isFinite(q.speed)).toBe(true);
      });
      expect(k.netHits).toBeGreaterThan(0);
    }
  });

  it('ne reste jamais coincé : touche maintenue, freinages, zigzags, on finit toujours par arriver', () => {
    const r = rng(4);
    const wild: Pilot[] = [
      (_k, c) => { c.steer = 1; }, (_k, c) => { c.steer = -1; },
      (k, c) => { c.steer = Math.sign(Math.sin(k.time * 0.9)); c.brake = k.time % 5 < 1.5 ? 1 : 0; },
      (_k, c) => { if (r() < 0.02) { c.steer = Math.round(r() * 2 - 1); c.tuck = Math.round(r()); c.brake = r() < 0.2 ? 1 : 0; } },
    ];
    for (const [i, w] of wild.entries()) expect(run(w, 1500).k.finished, `pilote ${i}`).toBe(true);
  }, 30_000);
});

describe('sauts', () => {
  it('décolle sur la tangente du lip, sans impulsion ajoutée', () => {
    const k = new SkierSim(), c = noControls();
    k.start();
    let v0 = 0;
    while (k.grounded || k.s < KICKERS[0].lip - 1) { v0 = k.speed; k.step(c); if (k.s > KICKERS[0].lip + 10) break; }
    expect(Math.abs(k.airTime)).toBeLessThan(0.02);
    expect(k.speed).toBeLessThanOrEqual(v0 + 1e-6);
    expect(Math.atan2(k.vel.y, Math.hypot(k.vel.x, k.vel.z))).toBeCloseTo(rad(KICKERS[0].lipDeg), 1);
  });

  it('suit une parabole : l’écart avec la formule reste faible sans air', () => {
    const k = new SkierSim(), c = noControls(), { air } = DRAG;
    k.start();
    while (!(!k.grounded && k.s > KICKERS[0].lip - 1)) k.step(c);
    const y = k.pos.y, vy = k.vel.y;
    const n = 240;
    Object.assign(DRAG, { air: 0 });
    try { for (let i = 0; i < n; i++) k.step(c); } finally { Object.assign(DRAG, { air }); }
    const t = n * DT;
    expect(k.pos.y).toBeCloseTo(y + vy * t - (G * t * t) / 2, 3);
  });

  for (const name of ['joueur normal', 'jamais schuss', 'aucune touche'])
    it(`respecte le cahier des charges : ${name}`, () => {
      const { k, lips, jumps, at } = run(pilots[name]);
      expect(jumps).toHaveLength(3);
      for (const v of lips) { expect(v).toBeGreaterThan(85); expect(v).toBeLessThan(112); }
      for (const j of jumps) { // sans jamais de schuss, on arrive plus lentement : le saut est plus court, mais retombe dans la pente
        expect(j.airTime).toBeGreaterThan(name === 'joueur normal' ? 4 : 3.45); expect(j.airTime).toBeLessThan(5.05);
        expect(j.impact).toBeLessThan(9); expect(j.distance).toBeGreaterThan(KICKERS[j.kicker].knuckle + 10); expect(j.result).toBe('parfaite'); }
      expect(at[1] - at[0]).toBeGreaterThan(7.5); expect(at[1] - at[0]).toBeLessThan(9);
      expect(at[2] - at[1]).toBeGreaterThan(7.5); expect(at[2] - at[1]).toBeLessThan(9);
      expect(k.time).toBeGreaterThan(45); expect(k.time).toBeLessThan(60);
      expect(k.maxSpeed * 3.6).toBeGreaterThan(125); expect(k.maxSpeed * 3.6).toBeLessThan(150);
    });

  it('la normale juste avant le lip est celle de la face, pas celle du vide', () => {
    const n = new Vector3();
    normalAt(0, -(KICKERS[0].lip - 0.001), n);
    expect(Math.acos(n.y)).toBeCloseTo(rad(KICKERS[0].lipDeg), 1);
  });
});
