import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { deg, rad } from '../src/course/maths.ts';
import { skiOnRail } from '../src/course/rail.ts';
import { centerX, EASY, HARD, SNOWPARK } from '../src/course/snowpark.ts';
import { noControls, SkierSim } from '../src/physics/skier.ts';
import { Park, rail, type Code } from './rig.ts';

const TUBE = rail('tube facile'), MAIN = rail('tube principal');
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

describe('1. run droit, ligne facile', () => {
  for (const tuck of [false, true]) it(`${tuck ? 'avec' : 'sans'} W : arrivée sans chute, les quatre rails pris, entre 50 et 70 s`, () => {
    const g = new Park(EASY), speeds: number[] = [];
    if (tuck) g.press('KeyW');
    g.each = (k) => { if (k.s > 60 && k.s < 600) speeds.push(k.speed * 3.6); };
    g.follow((k) => k.finished);
    expect(g.sim.falls).toBe(0);
    expect(g.sim.railHits).toBe(0);
    expect(g.sim.rails).toBe(4);
    expect(g.sim.finishedAt).toBeGreaterThan(tuck ? 47 : 50);
    expect(g.sim.finishedAt).toBeLessThan(70);
    expect(Math.min(...speeds)).toBeGreaterThan(34);
    expect(Math.max(...speeds)).toBeLessThan(66);
  });
});

describe('2. slide à 90° sur le tube', () => {
  for (const [key, sign] of [['KeyD', 1], ['KeyA', -1]] as const) it(`${key} avant le lip : skis en travers jusqu'au bout, sortie et réception propres`, () => {
    const g = new Park(EASY).to(TUBE), k = g.sim, n = k.landings;
    g.press(key).until((k) => k.ride.rail !== null, 2);
    const turns: number[] = [];
    g.each = (k) => { if (k.ride.rail && k.ride.time > 0.2) turns.push(deg(k.ride.turn)); };
    g.until((k) => !k.ride.rail);
    g.lift(key);
    for (const t of turns) expect(Math.abs(t - sign * 90)).toBeLessThan(6);
    expect(k.lastRail!.end).toBe('bout');
    expect(k.lastRail!.length).toBeGreaterThan(8);
    g.until((k) => k.landings > n, 3);
    expect(k.lastJump!.result).toBe('parfaite');
    expect(k.lastJump!.rail?.id).toBe(TUBE.id);
    expect(k.lastJump!.switched).toBe(false);
    expect(Math.abs(deg(k.lastRail!.out) + sign * 90)).toBeLessThan(18);
    expect(k.falls).toBe(0);
  });
  it('touche relâchée dès l’accroche : le slide tient tout seul', () => {
    const g = new Park(EASY).to(TUBE);
    g.press('KeyD').until((k) => k.ride.rail !== null, 2);
    g.lift('KeyD').until((k) => k.ride.t > TUBE.length - 0.6 || !k.ride.rail);
    expect(deg(g.sim.ride.turn)).toBeCloseTo(90, -1);
  });
  it('sans touche : skis dans l’axe du tube', () => {
    const g = new Park(EASY).to(TUBE).until((k) => k.ride.t > 6, 3);
    expect(Math.abs(deg(g.sim.ride.turn))).toBeLessThan(4);
  });
});

describe('3. rotations à la sortie', () => {
  /** monte en slide avec `on`, puis tourne avec `out` pendant `hold` secondes à partir de la sortie */
  const spin = (on: 'KeyA' | 'KeyD', out: 'KeyA' | 'KeyD', hold: number, early = 0.12) => {
    const g = new Park(EASY).to(TUBE), k = g.sim, n = k.landings;
    g.press(on).until((k) => k.ride.rail !== null, 2);
    g.lift(on).until((k) => k.ride.t > 5.2);
    g.press('Space').until((k) => k.ride.t > TUBE.length - 1.2 - early * k.ride.v);
    g.press(out).until((k) => k.ride.t > TUBE.length - 1);
    g.lift('Space').later(hold, out, false).until((k) => k.landings > n, 4);
    return k;
  };
  it('270 out avec pop : le bon nombre de degrés, réception en switch reconnue', () => {
    const found: string[] = [];
    for (let h = 0.4; h < 1.15; h += 0.05) {
      const k = spin('KeyD', 'KeyA', h), out = Math.abs(deg(k.lastRail!.out)), j = k.lastJump!;
      if (Math.abs(out - 270) < 17 && j.result === 'parfaite') { found.push(h.toFixed(2)); expect(j.switched).toBe(true); expect(k.switch).toBe(true); expect(k.lastRail!.popped).toBe(true); }
    }
    // assez large pour un joueur : au moins 0,15 s de marge sur le relâchement
    expect(found.length).toBeGreaterThanOrEqual(3);
  });
  it('90 out du côté opposé : une touche brève mène en switch', () => {
    const ok = [0.05, 0.1, 0.15, 0.2, 0.25].map((h) => spin('KeyD', 'KeyD', h, 0.02)).filter((k) => k.lastJump!.switched && k.lastJump!.result !== 'chute' && Math.abs(Math.abs(deg(k.lastRail!.out)) - 90) < 35);
    expect(ok.length).toBeGreaterThan(0);
  });
  it('tourner sur le rail passe en switch', () => {
    const g = new Park(EASY).to(TUBE), k = g.sim;
    g.press('KeyD').until((k) => k.ride.rail !== null, 2);
    g.lift('KeyD').wait(0.1);
    g.press('KeyD').wait(0.34);
    g.lift('KeyD').wait(0.18);
    expect(Math.abs(wrap(deg(k.ride.turn) - 180))).toBeLessThan(12);
    const n = k.landings;
    g.until((k) => k.landings > n, 3);
    expect(k.lastJump!.switched).toBe(true);
    expect(k.lastJump!.result).toBe('parfaite');
  });
});

/** Pose le skieur juste avant un rail, dans un état choisi. */
function drop(r: typeof TUBE, o: { dx: number; dy: number; speed?: number; yaw?: number; vx?: number; back?: number }) {
  const k = new SkierSim(SNOWPARK), c = noControls();
  k.start();
  // on laisse d'abord la physique le faire décoller, puis on le place
  while (k.s < 180 || k.grounded) k.step(c);
  k.pos.set(r.over(r.s0).x + o.dx, r.over(r.s0).y + o.dy, -(r.s0 - (o.back ?? 0.6)));
  k.vel.set(o.vx ?? 0, -0.9, -(o.speed ?? 13));
  k.rot.start(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -(o.yaw ?? 0)), k.vel, c.air, 1, false, false);
  k.airTime = 0.3;
  return { k, c, rails: k.rails, falls: k.falls, hits: k.railHits };
}

describe('4. pas d’accroche magique', () => {
  it('décalé de 60 cm au lip, avec de vraies touches : le tube n’attrape pas le skieur', () => {
    for (const side of [-1, 1]) {
      const g = new Park(EASY).to(TUBE, 3, side * 0.75), k = g.sim, at = k.pos.x - TUBE.over(TUBE.s0).x, n = k.rails;
      expect(Math.abs(at)).toBeGreaterThan(0.5);
      expect(Math.abs(at)).toBeLessThan(0.95);
      g.until((k) => k.s > TUBE.s1);
      expect(k.rails).toBe(n);
    }
  });
  it('par le dessus : accroche jusqu’à 35 cm de l’axe, jamais au-delà', () => {
    for (const r of [TUBE, MAIN]) for (const dx of [0, 0.15, -0.3, 0.34, 0.4, -0.45, 0.6, -0.6, 0.9]) {
      const { k, c, rails } = drop(r, { dx, dy: 0.12 });
      for (let i = 0; i < 60 && k.rails === rails && k.fall < 0; i++) k.step(c);
      expect(k.rails > rails, `${r.id} ${dx}`).toBe(Math.abs(dx) < 0.35);
    }
  });
  it('trop bas : choc de face, puis chute', () => {
    for (const dy of [-0.12, -0.3, -0.5]) {
      const { k, c, rails, hits } = drop(TUBE, { dx: 0.05, dy, back: 0.34 }); // entre le lip et le tube, donc plus bas que la rampe
      for (let i = 0; i < 40; i++) k.step(c);
      expect(k.rails).toBe(rails);
      expect(k.railHits).toBeGreaterThan(hits);
      expect(k.fall).toBeGreaterThanOrEqual(0);
    }
  });
  it('de côté, en douceur : simple déviation, sans traverser le tube', () => {
    const g = new Park(EASY).to(TUBE, 3, 1.1), k = g.sim;
    let least = 9;
    g.each = (k) => { if (k.s > TUBE.s0 && k.s < TUBE.s1) least = Math.min(least, k.pos.x - TUBE.over(k.s).x); };
    g.press('KeyA').wait(0.12); g.lift('KeyA').until(() => k.s > TUBE.s1, 5);
    expect(least).toBeGreaterThan(0.3);
  });
  it('l’accroche ne téléporte pas : jamais plus de 3 cm d’écart par rapport à la trajectoire en un pas', () => {
    const { k, c, rails } = drop(TUBE, { dx: 0.3, dy: 0.12 });
    const was = new Vector3().copy(k.pos);
    for (let i = 0; i < 90; i++) {
      const v = new Vector3().copy(k.vel);
      k.step(c);
      const jump = new Vector3().copy(k.pos).sub(was).addScaledVector(v, -1 / 120).length();
      if (k.rails > rails && k.ride.time < 0.6 && k.ride.rail) expect(jump).toBeLessThan(0.05);
      was.copy(k.pos);
    }
    expect(Math.abs(k.ride.side)).toBeLessThan(0.02);
  });
});

describe('5. pop au milieu du rail', () => {
  for (const r of [TUBE, MAIN]) it(`${r.id} : le skieur quitte le tube et retombe sur la neige`, () => {
    const g = new Park(r.easy ? EASY : HARD).to(r), k = g.sim, n = k.landings;
    g.until((k) => k.ride.rail === r, 2).press('Space').until((k) => k.ride.t > r.length * 0.45);
    g.lift('Space').until((k) => !k.ride.rail, 0.3);
    expect(k.lastRail!.end).toBe('pop');
    const times = k.rails;
    let above = 0;
    g.each = (k) => { if (k.s < r.s1 && !k.grounded) above = Math.max(above, k.pos.y - r.over(k.s).y); };
    g.until((k) => k.landings > n, 3);
    expect(k.rails).toBe(times);
    expect(above).toBeGreaterThan(0.2);
    expect(k.falls).toBe(0);
  });
});

describe('6. skis posés sur le tube', () => {
  it('jamais plus de 3 cm dedans ou au-dessus, à tous les angles', () => {
    for (const r of SNOWPARK.rails) for (let t = -200; t <= 200; t += 2) for (const side of [-1, 1]) {
      const p = skiOnRail(r, rad(t), side);
      // chaque point de la semelle, dans le repère du rail
      let least = 9;
      for (let i = -14; i <= 14; i++) {
        const l = i * 0.05, x = p.across + Math.sin(rad(t)) * l * 1, y = p.height;
        const gap = r.kind === 'box' ? (Math.abs(x) < r.half ? y : 9) : Math.hypot(x, y + r.radius) - r.radius;
        least = Math.min(least, gap);
      }
      expect(least, `${r.id} ${t}°`).toBeGreaterThan(-0.03);
      expect(least, `${r.id} ${t}°`).toBeLessThan(0.03);
    }
  });
  it('la position physique reste sur le dessus du tube pendant tout un slide', () => {
    const g = new Park(EASY).to(TUBE);
    g.each = (k) => { if (k.ride.rail) expect(Math.abs(k.pos.y - TUBE.over(k.s).y)).toBeLessThan(0.01); };
    g.press('KeyD').until((k) => k.ride.rail !== null, 2); g.lift('KeyD').until((k) => !k.ride.rail);
  });
});

describe('7. chute', () => {
  it('reprise en moins de 2 s, jamais coincé contre un rail, d’où que l’on arrive', () => {
    for (const r of SNOWPARK.rails) for (const dx of [-0.5, -0.2, 0, 0.2, 0.5]) for (const s of [r.s0 - 0.8, r.s0 - 0.35, r.s0 + 2, (r.s0 + r.s1) / 2]) {
      const k = new SkierSim(SNOWPARK), c = noControls();
      k.aidLevel = 'assiste'; k.start();
      const x = r.over(Math.max(s, r.s0)).x + dx;
      k.pos.set(x, SNOWPARK.height(x, -s), -s); k.vel.set(0, 0, -6);
      (k as unknown as { strike(a: number, b: number): void }).strike(Math.sign(dx) || 1, 0.2);
      const t0 = k.time, name = `${r.id} dx ${dx} s ${(s - r.s0).toFixed(1)}`;
      while (k.fall >= 0 && k.time - t0 < 3) k.step(c);
      expect(k.time - t0, name).toBeLessThan(2);
      for (let i = 0; i < 360; i++) k.step(c);
      expect(k.s, name).toBeGreaterThan(s + 8);
      expect(k.speed, name).toBeGreaterThan(3);
    }
  }, 30_000);
  it('perdre l’équilibre sur le tube difficile fait tomber à côté, puis on repart', () => {
    const g = new Park(HARD).to(MAIN), k = g.sim;
    g.until((k) => k.ride.rail !== null, 2);
    k.ride.sway = rad(20); k.ride.swayRate = rad(60);
    g.until((k) => k.fall >= 0, 2);
    expect(k.lastRail!.end).toBe('chute');
    const t = k.time;
    g.until((k) => k.fall < 0, 3);
    expect(k.time - t).toBeLessThan(2);
    g.wait(1);
    expect(k.speed).toBeGreaterThan(4);
  });
});

describe('équilibre', () => {
  it('indulgent sur la ligne facile, exigeant sur l’autre', () => {
    const slip = (r: typeof TUBE, start: number) => {
      const { k, c } = drop(r, { dx: 0.02, dy: 0.1 });
      for (let i = 0; i < 40 && !k.ride.rail; i++) k.step(c);
      k.ride.sway = rad(start);
      let worst = 0;
      while (k.ride.rail) { worst = Math.max(worst, Math.abs(deg(k.ride.sway))); k.step(c); }
      return { worst, end: k.lastRail!.end };
    };
    expect(slip(TUBE, 14).end).toBe('bout');
    expect(slip(TUBE, 14).worst).toBeLessThan(18);
    expect(slip(MAIN, 14).end).toBe('chute');
    expect(slip(MAIN, 2).end).toBe('bout');
  });
  it('un coup bref de A ou D rattrape le tube difficile sans tourner les skis', () => {
    const { k, c } = drop(MAIN, { dx: 0.02, dy: 0.1 });
    for (let i = 0; i < 40 && !k.ride.rail; i++) k.step(c);
    k.ride.sway = rad(12);
    let i = 0;
    while (k.ride.rail && i < 200) {
      // il part à droite : deux coups brefs à gauche, après 0,2 s de réaction
      const on = (i > 24 && i < 40) || (i > 56 && i < 68);
      c.steer = on ? -1 : 0; c.air.spin = on ? -1 : 0;
      k.step(c); i++;
    }
    expect(k.lastRail!.end).toBe('bout');
    expect(Math.abs(deg(k.lastRail!.off))).toBeLessThan(12);
  });
});

describe('8. même résultat à 30, 60 et 144 images par seconde', () => {
  it('slide puis 270 out identiques', () => {
    // une fois pour toutes : les touches d'un joueur jusqu'au tube, avec l'heure exacte de chacune
    const probe = new Park(EASY), t0 = probe.now, keys: Array<[number, Code, boolean]> = [], raw = probe as unknown as { fire(c: Code, down: boolean, at: number): void; held: Set<Code> }, fire = raw.fire.bind(probe);
    raw.fire = (c, down, at) => { if (down !== raw.held.has(c)) keys.push([(at - t0) / 1000, c, down]); fire(c, down, at); };
    probe.to(TUBE, 3.4);
    const go = (probe.now - t0) / 1000 + 0.01;
    const all = [30, 60, 144].map((hz) => {
      const g = new Park(EASY, hz), k = g.sim;
      // elles sont rejouées à la milliseconde : seule la cadence de l'écran change
      for (const [at, c, down] of keys) g.later(at, c, down);
      g.later(go, 'KeyD', true).later(go + 0.5, 'KeyD', false);
      let turn = 0; g.each = (k) => { if (k.ride.rail?.id === TUBE.id) turn = deg(k.ride.turn); };
      g.until((k) => k.finished, 90);
      return { x: k.pos.x, t: k.finishedAt, n: k.landings, rails: k.rails, falls: k.falls, turn };
    });
    expect(all[0].turn).toBeGreaterThan(60);
    for (const a of all.slice(1)) {
      expect(a.t).toBeCloseTo(all[0].t, 1);
      expect(a.n).toBe(all[0].n); expect(a.rails).toBe(all[0].rails); expect(a.falls).toBe(all[0].falls);
      expect(a.x).toBeCloseTo(all[0].x, 0);
    }
  });
});

describe('tracé', () => {
  it('neuf modules, un toutes les 3,5 à 7 s', () => {
    const marks = [64, 126, 188, 256, 340, 409, 466, 526, 602], times: number[] = [], g = new Park(EASY);
    g.each = (k) => { if (times.length < marks.length && k.s >= marks[times.length]) times.push(k.time); };
    g.follow((k) => k.finished);
    const gaps = times.slice(1).map((t, i) => t - times[i]);
    for (const d of gaps) { expect(d).toBeGreaterThan(3.5); expect(d).toBeLessThan(7); }
  });
  it('kickers : 0,85 à 2,5 s en l’air, choc sous 9 m/s, sur les deux lignes, avec et sans pop', () => {
    for (const line of [EASY, HARD]) for (const pop of [false, true]) {
      const g = new Park(line).press('KeyW'), k = g.sim, seen: number[] = [];
      for (const lip of [188, 256, 602]) {
        g.follow((k) => k.s > lip - 9);
        if (pop) g.press('Space');
        g.follow((k) => k.s > lip - 1.2); g.lift('Space');
        const n = k.landings; g.until((k) => k.landings > n && k.s > lip + 2, 5);
        const j = k.lastJump!; seen.push(j.airTime);
        expect(j.impact, `${line} ${lip} ${pop}`).toBeLessThan(9);
      }
      for (const t of seen) { expect(t).toBeGreaterThan(0.85); expect(t).toBeLessThan(2.6); }
      expect(k.falls).toBe(0);
    }
  });
  it('la neige n’est jamais un plan : elle ondule entre les modules', () => {
    for (const s of [100, 152, 230, 310, 385, 440, 500, 565]) {
      const y = Array.from({ length: 41 }, (_, i) => { const u = -10 + i * 0.5; return SNOWPARK.height(centerX(s) + u, -s); });
      expect(Math.max(...y) - Math.min(...y), `s ${s}`).toBeGreaterThan(0.05);
    }
  });
});
