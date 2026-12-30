import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { centerX, height, KICKERS } from '../src/course/big-air.ts';
import { deg, rad, wrapAngle } from '../src/course/maths.ts';
import { AIR, POP } from '../src/physics/constants.ts';
import type { JumpInfo, SkierSim } from '../src/physics/skier.ts';
import { Rig, type Code } from './rig.ts';

/** touches tenues en l'air : [touche, début, fin] en secondes après l'envol */
type Hold = [Code, number, number];
const play = (g: Rig, holds: Hold[]) => { for (const [c, a, b] of holds) g.later(a, c, true).later(b, c, false); return g; };
/** un saut complet sur le kicker `i`, W tenu dans l'approche puis lâché */
function jump(holds: Hold[], { i = 0, pop = true, hz = 60, w = true } = {}) {
  const g = new Rig(hz);
  if (w) g.press('KeyW');
  g.launch(i, pop).lift('KeyW');
  play(g, holds);
  return { g, j: g.land() };
}
const near = (angle: number, want: number, tol = 21) => expect(Math.abs(deg(angle) - want), `${deg(angle).toFixed(0)}° au lieu de ${want}°`).toBeLessThan(tol);
const SPIN: Record<number, Hold[]> = { 180: [['KeyD', 0.05, 0.4]], 360: [['KeyD', 0.05, 0.92]], 540: [['KeyD', 0.05, 1.5]], 720: [['KeyD', 0.05, 2.06]], 1080: [['KeyD', 0.05, 3.25]] };
/** S tenu environ trois quarts de tour, puis lâché quand la neige revient en vue */
const BACK: Hold[] = [['KeyS', 0.05, 1.25]];
const CORK: Hold[] = [['KeyD', 0.05, 1.5], ['KeyS', 0.05, 0.4]];

afterEach(() => { vi.unstubAllGlobals(); });

describe('kickers', () => {
  for (const w of [true, false]) for (const pop of [true, false])
    it(`${w ? 'avec' : 'sans'} W, ${pop ? 'avec' : 'sans'} pop : dans la pente, choc ≤ 9 m/s, écart ≤ 15°`, () => {
      const g = new Rig(), own: JumpInfo[] = [];
      if (w) g.press('KeyW');
      for (let i = 0; i < 3; i++) { g.launch(i, pop); own.push(g.land()); }
      own.forEach((j, i) => {
        const n = `K${i + 1}`;
        expect(j.kicker).toBe(i);
        expect(j.impact, n).toBeLessThan(9.05);
        expect(deg(j.slopeAngle), n).toBeLessThan(15.05);
        expect(j.airTime, n).toBeGreaterThan(3.75);
        expect(j.airTime, n).toBeLessThan(5.5);
        expect(j.distance, `${n} retombe sur le plat`).toBeGreaterThan(KICKERS[i].knuckle + 15);
        const s = KICKERS[i].lip + j.distance;
        expect((height(0, -(s + 1)) - height(0, -(s - 1))) / 2, `${n} : pente à la réception`).toBeLessThan(Math.tan(rad(-30)));
      });
      // le 2 au niveau des autres, le 3 devant en hauteur de lip
      expect(own[1].airTime).toBeGreaterThan(own[0].airTime - 0.45);
    });

  it('sans Espace, aucune vitesse n’apparaît au lip', () => {
    for (let i = 0; i < 3; i++) {
      const g = new Rig(); g.press('KeyW');
      let before = 0, gain = -9;
      g.each = (k) => { if (!k.grounded && before) { gain = Math.max(gain, k.speed - before); before = 0; } else if (k.grounded && k.s > KICKERS[i].lip - 4) before = k.speed; };
      g.launch(i, false);
      expect(gain).toBeLessThanOrEqual(1e-6);
    }
  });
});

describe('pop', () => {
  /** relâche Espace `t` secondes avant le lip, après `hold` secondes de compression */
  const pop = (t: number, hold = 0.6) => {
    const g = new Rig(120);
    g.until(() => g.toLip() < t + hold).press('Space').until(() => g.toLip() < t);
    if (t > 0) g.lift('Space');
    let v = new Vector3(), n = new Vector3(), add = -1, last = new Vector3();
    g.each = (k) => { if (!k.grounded && add < 0) { v.copy(k.vel).sub(last); add = v.dot(n); } last.copy(k.vel); n.copy(k.normal); };
    g.until((k) => !k.grounded);
    return { info: g.sim.pop, add, boost: g.sim.rot.boost };
  };
  it('parfait dans les 0,12 s : environ +2,5 m/s perpendiculaires à la neige, rotation 10 % plus rapide', () => {
    for (const t of [0.03, 0.07, 0.11]) {
      const p = pop(t);
      expect(p.info.kind, `${t}`).toBe('parfait');
      expect(p.add).toBeGreaterThan(2.2); expect(p.add).toBeLessThan(2.6);
      expect(p.boost).toBeCloseTo(1 + POP.spin, 3);
    }
  });
  it('trop tôt : effet réduit, de plus en plus', () => {
    const a = pop(0.2), b = pop(0.45);
    expect(a.info.kind).toBe('trop tôt'); expect(b.info.kind).toBe('trop tôt');
    expect(a.info.strength).toBeLessThan(0.95); expect(b.info.strength).toBeLessThan(a.info.strength); expect(b.info.strength).toBeGreaterThan(0.1);
  });
  it('encore comprimé au lip : petit pop automatique', () => {
    const p = pop(-1);
    expect(p.info.kind).toBe('trop tard');
    expect(p.add).toBeGreaterThan(0.6); expect(p.add).toBeLessThan(1.1);
  });
  it('se comprime en 0,5 s, puis se détend', () => {
    const g = new Rig(120); g.until((k) => k.s > 150).press('Space').wait(0.25);
    expect(g.sim.charge).toBeGreaterThan(0.45); expect(g.sim.charge).toBeLessThan(0.55);
    g.wait(0.3);
    expect(g.sim.charge).toBe(1); expect(g.sim.crouch).toBeGreaterThan(0.7);
  });
  it('hors kicker : petit saut, sans vrille ni chute, même en virage', () => {
    for (const keys of [[], ['KeyD'], ['KeyA'], ['KeyW']] as Code[][]) {
      const g = new Rig(); g.until((k) => k.s > 120).press(...keys).wait(0.3); g.press('Space').wait(0.5); g.lift('Space').wait(0.05);
      expect(g.sim.grounded).toBe(false);
      const j = g.land();
      expect(j.airTime).toBeGreaterThan(0.4); expect(j.airTime).toBeLessThan(1);
      expect(j.total).toBe(0); expect(j.result).toBe('parfaite'); expect(j.pop.kind).toBe('petit saut');
    }
  });
});

describe('tests demandés', () => {
  it('1. aucune touche : 3 réceptions parfaites', () => {
    const g = new Rig(), r: JumpInfo[] = [];
    for (let i = 0; i < 3; i++) { g.launch(i, false); r.push(g.land()); }
    for (const j of r) { expect(j.result).toBe('parfaite'); expect(j.switched).toBe(false); expect(j.total).toBe(0); expect(j.inverted).toBe(0); }
    // les skis suivent la trajectoire pendant tout le vol
    const k = new Rig(); let worst = 0;
    k.each = (q) => { if (!q.grounded && q.airTime > 0.3) worst = Math.max(worst, new Vector3(0, 0, -1).applyQuaternion(q.q).angleTo(q.vel)); };
    k.launch(0, false).land();
    expect(deg(worst)).toBeLessThan(3);
  });

  it('2. W maintenu du départ à l’arrivée : aucun flip', () => {
    const g = new Rig(); let max = 0; g.press('KeyW');
    g.each = (k) => { max = Math.max(max, k.rot.total); };
    g.until((k) => k.finished);
    expect(max).toBe(0); expect(g.sim.falls).toBe(0); expect(g.sim.landings).toBe(3);
  });

  for (const n of [360, 720, 1080])
    it(`3. spin ${n} : bon compte, jamais tête en bas`, () => {
      const { j } = jump(SPIN[n]);
      expect(j.axis).toBe('spin'); near(j.total, n); near(j.psi, n); expect(j.phi).toBe(0); expect(j.inverted).toBe(0);
      expect(j.switched).toBe(false); expect(j.result).toBe('parfaite');
    });

  it('3 bis. 1080 sans pop, 1440 seulement avec un pop parfait', () => {
    const all: Hold[] = [['KeyD', 0.02, 9]];
    for (let i = 0; i < 3; i++) {
      const plain = jump(all, { i, pop: false }).j, popped = jump(all, { i, pop: true }).j;
      expect(deg(plain.total), `K${i + 1} sans pop`).toBeGreaterThan(1080);
      expect(deg(plain.total), `K${i + 1} sans pop`).toBeLessThan(1440 - 50);
      expect(deg(popped.total), `K${i + 1} avec pop`).toBeGreaterThan(1440);
    }
  });

  for (const n of [180, 540])
    it(`4. ${n} : réception en switch, 3 s de glisse et un virage sans être retourné`, () => {
      const { g, j } = jump(SPIN[n]);
      near(j.total, n); expect(j.switched).toBe(true); expect(j.result).not.toBe('chute');
      expect(g.sim.switch).toBe(true);
      let forward = 0;
      g.each = (k) => { if (k.grounded && k.speed > 2 && new Vector3(0, 0, -1).applyQuaternion(k.q).dot(k.vel) > 0) forward++; };
      const carve = (r: Rig) => { const x = r.sim.pos.x; r.press('KeyD').wait(0.7); return r.sim.pos.x - x; };
      const x = carve(g);
      // même virage que de face, vers la droite de l'écran
      expect(x).toBeGreaterThan(0.8); expect(x / carve(jump([]).g)).toBeCloseTo(1, 1); expect(g.sim.lean).toBeGreaterThan(0.5);
      g.lift('KeyD').press('KeyA').wait(1.2).lift('KeyA').wait(1.1);
      expect(forward).toBe(0); expect(g.sim.switch).toBe(true); expect(g.sim.falls).toBe(0);
    });

  it('4 bis. en switch, on freine, et on saute le kicker suivant sans être retourné', () => {
    const { g } = jump(SPIN[180]);
    const v = g.sim.speed; g.press('KeyS').wait(0.8);
    expect(g.sim.speed).toBeLessThan(v - 3); expect(g.sim.switch).toBe(true);
    const h = jump(SPIN[180]).g; h.launch(1, false);
    const j = h.land();
    expect(j.fromSwitch).toBe(true); expect(j.switched).toBe(true); expect(j.result).toBe('parfaite'); expect(j.total).toBe(0);
  });

  it('5. cork 720 : 720° et un seul passage tête en bas ; double cork 1080 : deux', () => {
    const one = jump(CORK).j;
    expect(one.axis).toBe('cork'); near(one.total, 720); near(one.phi, 360, 3); near(one.psi, 360); expect(one.inverted).toBe(1); expect(one.result).toBe('parfaite');
    const two = jump([['KeyD', 0.05, 1.45], ['KeyS', 0.05, 2.3]]).j;
    expect(two.axis).toBe('cork'); near(two.total, 1080); near(two.phi, 720, 17); expect(two.inverted).toBe(2); expect(two.result).toBe('parfaite');
  });

  it('5 bis. en cork, l’axe du corps est vraiment incliné : ni toupie, ni flip', () => {
    const g = new Rig(); g.press('KeyW').launch(0).lift('KeyW'); play(g, CORK);
    const tilt: number[] = [];
    g.each = (k) => { if (!k.grounded && k.airTime < 2) tilt.push(deg(Math.acos(k.rot.bodyUp.y))); };
    g.land();
    expect(Math.max(...tilt)).toBeGreaterThan(92); expect(Math.max(...tilt)).toBeLessThan(125);
    // plus d'une demi-seconde franchement couché
    expect(tilt.filter((t) => t > 60).length / 120).toBeGreaterThan(0.5);
  });

  it('6. bio 720, flatspin 360, backflip, frontflip, sideflip : bon axe, bon sens', () => {
    const at = (holds: Hold[], t = 0.7) => {
      const g = new Rig(); g.press('KeyW').launch(0).lift('KeyW'); play(g, holds); g.wait(t);
      const up = g.sim.rot.bodyUp.clone(), tilt = deg(g.sim.rot.tilt); return { up, tilt, j: g.land() };
    };
    const bio = at([['KeyD', 0.05, 1.5], ['KeyW', 0.05, 0.4]]);
    expect(bio.j.axis).toBe('bio'); near(bio.j.total, 720); expect(bio.j.inverted).toBe(1); expect(bio.tilt).toBeCloseTo(AIR.corkTilt, 3);
    const flat = at([['KeyD', 0.05, 0.25], ['ArrowRight', 0.05, 1.3]]);
    expect(flat.j.axis).toBe('flatspin'); near(flat.j.total, 360, 26); near(flat.j.phi, 360, 5); expect(flat.j.inverted).toBe(1); expect(flat.tilt).toBeCloseTo(75, 3);
    // la tête part vers l'arrière (+z) en backflip, vers l'avant (-z) en frontflip, vers la droite (+x) avec la flèche droite
    const back = at(BACK, 0.5), front = at([['KeyW', 0.05, 1.25]], 0.5), side = at([['ArrowRight', 0.05, 1.25]], 0.5);
    expect(back.j.axis).toBe('backflip'); expect(back.up.z).toBeGreaterThan(0.6); expect(Math.abs(back.up.x)).toBeLessThan(0.05);
    expect(front.j.axis).toBe('frontflip'); expect(front.up.z).toBeLessThan(-0.4); expect(Math.abs(front.up.x)).toBeLessThan(0.05);
    expect(side.j.axis).toBe('sideflip'); expect(side.up.x).toBeGreaterThan(0.6);
    for (const f of [back, front, side]) { near(f.j.total, 360, 17); expect(f.j.inverted).toBe(1); expect(f.j.result).toBe('parfaite'); expect(f.tilt).toBe(90); }
    // en cork la tête part vers l'arrière, en bio vers l'avant
    const far = (h: Hold[]) => { const g = new Rig(); g.press('KeyW').launch(0).lift('KeyW'); play(g, h); let z = 0; g.each = (k) => { if (Math.abs(k.rot.bodyUp.z) > Math.abs(z)) z = k.rot.bodyUp.z; }; g.wait(1.4); return z; };
    expect(far(CORK)).toBeGreaterThan(0.7); expect(far([['KeyD', 0.05, 1.5], ['KeyW', 0.05, 0.4]])).toBeLessThan(-0.7);
    // D tourne vers la droite, A vers la gauche
    expect(jump(SPIN[360]).j.psi).toBeGreaterThan(0); expect(jump([['KeyA', 0.05, 0.92]]).j.psi).toBeLessThan(0);
  });

  const MIX: Record<string, Hold[]> = {
    'D puis S': [['KeyD', 0.05, 2], ['KeyS', 0.7, 1.1]], 'S puis D': [['KeyS', 0.05, 0.5], ['KeyD', 0.2, 1.5]], 'S puis D tard': [['KeyS', 0.05, 0.6], ['KeyD', 0.6, 1.5]],
    'D puis A': [['KeyD', 0.05, 1], ['KeyA', 1, 1.6]], 'D puis flèche': [['KeyD', 0.05, 1.4], ['ArrowLeft', 0.6, 0.9]], 'W puis S': [['KeyW', 0.05, 0.3], ['KeyS', 0.35, 0.8]],
  };
  for (const [name, holds] of Object.entries(MIX))
    it(`7. ${name}, ajouté en l’air : aucune discontinuité`, () => {
      const g = new Rig(); g.press('KeyW');
      const q = g.sim.q.clone(), foot = new Vector3(); let step = 0, was = 0, jerk = 0, slip = 0;
      g.each = (k) => {
        const a = deg(q.angleTo(k.q)), p = k.pos.clone().add(k.offset);
        if (k.s > 250 && k.fall < 0) { step = Math.max(step, a); slip = Math.max(slip, p.distanceTo(foot) - k.speed / 120); if (!k.grounded) jerk = Math.max(jerk, Math.abs(a - was)); }
        was = a; q.copy(k.q); foot.copy(p);
      };
      g.launch(0).lift('KeyW'); play(g, holds); g.land(); g.wait(0.5);
      expect(step, 'degrés par pas').toBeLessThan(6.5);
      expect(jerk, 'variation de vitesse par pas').toBeLessThan(1.6);
      expect(slip, 'pieds').toBeLessThan(0.16);
    });

  it('8. atterrissage à 90° : chute, debout sous 20 km/h, ou en moins de 2 s avec R', () => {
    // 450° : skis en travers de la vitesse
    const { g: slow } = jump([['KeyD', 0.05, 1.2]]); slow.until((k) => k.fall < 0, 9);
    expect(slow.sim.tumbles[0].to * 3.6).toBeLessThan(20);
    const { g, j } = jump([['KeyD', 0.05, 1.2]]);
    expect(deg(j.off)).toBeGreaterThan(50); expect(j.result).toBe('chute'); expect(g.sim.fall).toBeGreaterThanOrEqual(0);
    const t = g.sim.time; g.wait(0.4).sim.getUp(); g.until((k) => k.fall < 0, 3);
    expect(g.sim.time - t).toBeLessThan(2);
    expect(g.sim.grounded).toBe(true); expect(g.sim.switch).toBe(false); expect(g.sim.speed).toBeGreaterThan(2);
    expect(new Vector3(0, 1, 0).applyQuaternion(g.sim.q).dot(g.sim.normal)).toBeGreaterThan(0.98);
    // et le run continue jusqu'en bas, kicker suivant compris
    g.launch(1, false); expect(g.land().result).not.toBe('chute'); g.until((k) => k.finished);
  });

  it('9. même résultat à 30, 60 et 144 images par seconde', () => {
    // l'heure du lip dépend de la piste : on la mesure une fois, puis toutes les touches y sont calées à la milliseconde
    const probe = new Rig(120), start = probe.now, clock = () => (probe.now - start) / 1000;
    probe.later(0.5, 'KeyW', true).until(() => probe.toLip() < 0.9); const push = clock(); probe.press('Space').until(() => probe.toLip() < 0.1); const loose = clock();
    probe.lift('Space').until((k) => !k.grounded); const lip = clock();
    for (const [name, holds] of Object.entries({ cork: CORK, spin: SPIN[720], mélange: MIX['D puis S'], raté: [['KeyD', 0.05, 1.2]] as Hold[] })) {
      // les touches tombent entre deux images : mêmes instants, datés à la milliseconde
      const all = [30, 60, 144].map((hz) => {
        const g = new Rig(hz), t0 = g.now, at = (s: number, c: Code, d: boolean) => g.later(s - (g.now - t0) / 1000, c, d);
        at(0.5, 'KeyW', true); at(push, 'Space', true); at(loose, 'Space', false); at(lip + 0.02, 'KeyW', false);
        for (const [c, a, b] of holds) { at(lip + 0.04 + a, c, true); at(lip + 0.04 + b, c, false); }
        g.until((k) => !k.grounded && k.s > KICKERS[0].lip - 2);
        return g.land();
      });
      for (const j of all.slice(1)) {
        expect(j.axis, name).toBe(all[0].axis); expect(j.result, name).toBe(all[0].result); expect(j.inverted, name).toBe(all[0].inverted); expect(j.switched, name).toBe(all[0].switched);
        expect(Math.abs(deg(j.total) - deg(all[0].total)), name).toBeLessThan(4);
        expect(Math.abs(j.airTime - all[0].airTime), name).toBeLessThan(0.02);
        expect(j.pop.kind, name).toBe(all[0].pop.kind);
      }
    }
  });
});

describe('pièges de commande', () => {
  it('W gardé depuis le sol ne compte que réappuyé', () => {
    const start = () => { const g = new Rig(); return g.press('KeyW').launch(0); };
    const held = start(); held.wait(1.5); expect(held.sim.rot.total).toBe(0);
    const again = start().wait(0.2).lift('KeyW').wait(0.1).press('KeyW').wait(0.5); expect(again.sim.rot.axis).toBe('frontflip');
    const spin = start().wait(0.2).press('KeyD').wait(0.5); expect(spin.sim.rot.axis).toBe('spin'); expect(spin.sim.rot.phi).toBe(0);
  });
  describe('W enfoncé du départ à la réception', () => {
    /** W tenu depuis le départ, jamais lâché sauf si le scénario le dit */
    const w = (holds: Hold[], i = 0) => { const g = new Rig(); g.press('KeyW').launch(i); play(g, holds); return g.land(); };
    for (const i of [0, 1, 2]) {
      it(`K${i + 1}, D : spin, 0 passage tête en bas`, () => { const j = w(SPIN[720], i); expect(j.axis).toBe('spin'); expect(j.phi).toBe(0); expect(j.inverted).toBe(0); near(j.total, 720); expect(j.result).toBe('parfaite'); });
      it(`K${i + 1}, D + S bref : cork 720, 1 passage`, () => { const j = w(CORK, i); expect(j.axis).toBe('cork'); near(j.total, 720); near(j.phi, 360, 3); expect(j.inverted).toBe(1); expect(j.result).toBe('parfaite'); });
      it(`K${i + 1}, S seul : backflip`, () => { const j = w(BACK, i); expect(j.axis).toBe('backflip'); expect(j.inverted).toBe(1); near(j.total, 360, 17); expect(j.result).toBe('parfaite'); });
      it(`K${i + 1}, aucune autre touche : saut droit`, () => { const j = w([], i); expect(j.axis).toBe('aucun'); expect(j.total).toBe(0); expect(j.result).toBe('parfaite'); });
      it(`K${i + 1}, W relâché puis réappuyé avec D : bio`, () => {
        const g = new Rig(); g.press('KeyW').launch(i).lift('KeyW').wait(0.05); play(g, [['KeyW', 0.05, 0.4], ['KeyD', 0.05, 1.5]]);
        const j = g.land(); expect(j.axis).toBe('bio'); near(j.total, 720); expect(j.inverted).toBe(1); expect(j.result).toBe('parfaite');
      });
    }
  });
  it('bio : W réappuyé dans les 0,3 s avant le lip compte, plus tôt non', () => {
    const go = (t: number) => { const g = new Rig(120); g.press('KeyW').until(() => g.toLip() < 0.9).lift('KeyW').until(() => g.toLip() < t).press('KeyW').until((k) => !k.grounded && k.s > KICKERS[0].lip - 3).wait(0.05).press('KeyD').wait(0.5); return g.sim.rot; };
    expect(go(0.2).axis).toBe('bio'); expect(go(0.6).axis).toBe('spin');
    // et W seul, pressé juste avant le lip, ne lance toujours pas de flip
    const g = new Rig(120); g.until(() => g.toLip() < 0.2).press('KeyW').until((k) => !k.grounded).wait(1); expect(g.sim.rot.total).toBe(0);
  });
  it('W et S tenus ensemble : la dernière pressée gagne', () => {
    const go = (first: Code, then: Code, spin = false) => { const g = new Rig(); g.launch(0).wait(0.05); if (spin) g.press('KeyD'); g.press(first).wait(0.02).press(then).wait(0.4); return g.sim.rot; };
    expect(go('KeyS', 'KeyW').axis).toBe('frontflip'); expect(go('KeyW', 'KeyS').axis).toBe('backflip');
    // la dernière lâchée, l'autre reprend
    const g = new Rig(); g.launch(0).wait(0.05).press('KeyS').wait(0.3).press('KeyW').wait(0.1); const slowing = g.sim.rot.axis; g.lift('KeyW').wait(0.3);
    expect(slowing).toBe('frontflip'); expect(g.sim.rot.axis).toBe('backflip'); expect(g.sim.rot.phiRate).toBeGreaterThan(rad(150));
  });
  it('S : un freinage gardé ne lance rien, mais pressé juste avant le bord en Assisté, c’est un backflip', () => {
    const g = new Rig().launch(0, false); // S tenu juste au bord
    expect(g.sim.rot.total).toBe(0);
    const h = new Rig(); h.until(() => h.toLip() < 0.8).press('KeyS').until((k) => !k.grounded).wait(1.2); expect(h.sim.rot.total).toBe(0);
    const f = new Rig(); f.until(() => f.toLip() < 0.12).press('KeyS').until((k) => !k.grounded).wait(1.2); expect(f.sim.rot.axis).toBe('backflip'); expect(f.sim.rot.total).toBeGreaterThan(3);
  });
  it('une petite correction avant le lip ne lance pas de spin, un D tenu si', () => {
    for (const over of [0.02, 0.08, 0.14]) {
      const g = new Rig(); g.until(() => g.toLip() < 0.22).press('KeyD').until((k) => !k.grounded).wait(over); g.lift('KeyD').wait(0.6);
      expect(g.sim.rot.total, `lâché ${over} s après le lip`).toBe(0); expect(g.land().result).toBe('parfaite');
    }
    const g = new Rig(); g.until(() => g.toLip() < 0.22).press('KeyD').until((k) => !k.grounded).wait(0.9); expect(g.sim.rot.axis).toBe('spin'); expect(deg(g.sim.rot.psi)).toBeGreaterThan(90);
  });
  it('flèche bas : rotation à demi-vitesse', () => {
    const turn = (slow: boolean) => { const g = new Rig(); g.launch(0); if (slow) g.press('ArrowDown'); g.press('KeyD').wait(1.6); return Math.abs(g.sim.rot.psiRate); };
    expect(turn(true) / turn(false)).toBeCloseTo(0.5, 1);
  });
  it('virages serrés sur toute la piste : aucune vrille involontaire au sol', () => {
    const g = new Rig(); let worst = 0;
    g.each = (k) => { if (!k.grounded && k.s < 270) worst = Math.max(worst, k.rot.total); };
    for (let i = 0; g.sim.s < 270; i++) { const c = i % 2 ? 'KeyA' : 'KeyD'; g.press(c).wait(0.45).lift(c); if (g.sim.time > 60) break; }
    expect(worst).toBe(0);
    // ce pilote ne regarde pas où il va : à cette vitesse, le filet fait maintenant tomber, mais rien d'autre
    for (const t of g.sim.tumbles) expect(t.cause).toBe('filet');
  });
});

describe('réceptions', () => {
  it('l’aide corrige 20° au plus, peut se couper, et ne sauve pas un saut raté', () => {
    const seen = { helped: 0, max: 0 };
    for (let h = 1.7; h < 2.5; h += 0.05) {
      const run = (assist: boolean) => { const g = new Rig(); g.sim.assist = assist; g.press('KeyW').launch(0).lift('KeyW'); play(g, [['KeyD', 0.05, h]]); return g.land(); };
      const on = run(true), off = run(false);
      expect(off.aided).toBe(0); expect(deg(Math.abs(on.aided))).toBeLessThanOrEqual(20.01);
      if (off.result === 'chute') expect(on.result, `D tenu ${h.toFixed(2)} s`).toBe('chute');
      else { expect(on.off).toBeLessThanOrEqual(off.off + 0.01); seen.helped++; }
      seen.max = Math.max(seen.max, Math.abs(deg(on.aided)));
    }
    expect(seen.helped).toBeGreaterThan(5); expect(seen.max).toBeGreaterThan(15);
  });

  it('parfaite : rien de perdu ; correcte : dérapage visible et perte progressive ; plus de travers = plus de perte', () => {
    const go = (h: number) => {
      const g = new Rig(); g.sim.assist = false; g.press('KeyW').launch(0).lift('KeyW'); if (h) play(g, [['KeyD', 0.05, h]]);
      const j = g.land(), v0 = g.sim.speed, slip0 = Math.abs(g.sim.slip); let slip = slip0;
      g.each = (k) => { slip = Math.max(slip, Math.abs(k.slip)); };
      g.wait(0.1); const v1 = g.sim.speed; g.wait(0.7); return { j, v0, v1, v: g.sim.speed, slip: deg(slip), side: Math.abs(g.sim.pos.x - centerX(g.sim.s)) };
    };
    const clean = go(0), some = [1.92, 1.96, 2.0, 2.12, 2.16, 2.2, 2.24].map(go).filter((r) => r.j.result === 'correcte').sort((a, b) => a.j.off - b.j.off);
    expect(clean.j.result).toBe('parfaite'); expect(clean.v).toBeGreaterThan(clean.v0 * 0.985);
    expect(some.length).toBeGreaterThan(2);
    const [a, b] = [some[0], some[some.length - 1]];
    expect(b.slip).toBeGreaterThan(17); expect(b.v).toBeLessThan(a.v); expect(a.v).toBeLessThan(clean.v);
    // progressive : pas d'arrêt net au contact
    expect(b.v0 - b.v1).toBeLessThan((b.v0 - b.v) * 0.75 + 1.5);
    // le dérapage ne dévie pas la trajectoire
    for (const r of some) expect(r.side).toBeLessThan(1);
  });

  for (const key of ['KeyS', 'KeyW'] as Code[]) for (const i of [0, 1, 2]) for (const pop of [true, false])
    it(`${key === 'KeyS' ? 'backflip' : 'frontflip'}, K${i + 1}${pop ? ', pop' : ''} : 50 à 65 % de réussite en relâchant toutes les 0,2 s, de 0,2 à 4,6 s`, () => {
      const seen = { parfaite: 0, correcte: 0, chute: 0 };
      for (let n = 1; n <= 23; n++) {
        const run = (assist: boolean) => { const g = new Rig(); g.sim.assist = assist; g.press('KeyW').launch(i, pop).lift('KeyW'); play(g, [[key, 0.05, 0.05 + n * 0.2]]); return g.land(); };
        const on = run(true), off = run(false);
        seen[on.result]++;
        // 25° au plus, et jamais un saut raté sauvé ni un tour fini à la place du joueur
        expect(deg(Math.abs(on.aided))).toBeLessThanOrEqual(25.01);
        if (off.result === 'chute') expect(on.result, `${key} K${i + 1} ${n * 0.2} s`).toBe('chute');
      }
      const rate = (seen.parfaite + seen.correcte) / 23;
      expect(rate, `${key} K${i + 1} ${pop ? 'pop' : ''} ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(0.5);
      expect(rate, `${key} K${i + 1} ${pop ? 'pop' : ''} ${JSON.stringify(seen)}`).toBeLessThanOrEqual(0.65);
      for (const k of ['parfaite', 'correcte', 'chute'] as const) expect(seen[k], k).toBeGreaterThan(1);
    });
  it('backflip simple : au moins 0,6 s de marge pour un débutant, avec ou sans pop', () => {
    for (const pop of [true, false]) {
      let good = 0; for (let h = 0.3; h < 1.8; h += 0.05) if (jump([['KeyS', 0.05, 0.05 + h]], { pop }).j.result !== 'chute') good += 0.05;
      expect(good, `pop ${pop}`).toBeGreaterThan(0.6);
    }
  });

  it('flip pas fini : chute, corps trop penché', () => {
    const { j } = jump([['KeyS', 3.6, 9]]);
    expect(deg(j.tilt)).toBeGreaterThan(55); expect(j.result).toBe('chute');
  });

  it('le skieur tombé ne sort jamais du terrain et finit toujours la piste', () => {
    for (let i = 0; i < 3; i++) for (const h of [1.2, 1.7, 2.9]) {
      const g = new Rig(); g.launch(i); play(g, [['KeyD', 0.05, h], ['KeyS', 2.5, 9]]); g.land();
      let bad = 0; g.each = (k: SkierSim) => { if (!Number.isFinite(k.speed) || Math.abs(wrapAngle(k.yaw)) > 1.6 && k.grounded) bad++; };
      g.lift(); g.until((k) => k.finished, 60); expect(bad).toBe(0);
    }
  });
});
