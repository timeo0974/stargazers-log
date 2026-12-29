import { describe, expect, it } from 'vitest';
import { Euler, Quaternion, Vector3 } from 'three';
import { ChaseCamera } from '../src/camera/chase.ts';
import { height, KICKERS } from '../src/course/big-air.ts';
import { noControls, SkierSim } from '../src/physics/skier.ts';
import { Snapshot } from '../src/physics/view.ts';
import { pilots } from '../tools/tune.ts';

/** Descend la piste avec la caméra, à 60 images par seconde. */
function film(aspect: number, each: (cam: ChaseCamera, k: SkierSim, v: Snapshot, i: number) => void, pilot = 'joueur normal', turn?: (t: number) => Quaternion) {
  const k = new SkierSim(), c = noControls(), cam = new ChaseCamera(), v = new Snapshot().take(k);
  cam.resize(aspect * 1000, 1000);
  cam.snap(v);
  k.start();
  for (let i = 0; i < 60 * 62 && !(k.finished && k.speed < 1); i++) {
    for (let j = 0; j < 2; j++) { pilots[pilot](k, c); k.step(c); }
    v.take(k);
    if (turn && !k.grounded) { v.q.copy(turn(k.airTime)); v.offset.set(0, k.airTime % 1, 0); }
    cam.update(v, 1 / 60, k.landings, k.lastJump?.impact ?? 0);
    each(cam, k, v, i);
  }
}
/** hauteur d'écran occupée par le skieur, et sa position verticale (-1 bas, +1 haut) */
function onScreen(cam: ChaseCamera, v: Snapshot, tall = 1.6) {
  const a = v.pos.clone().project(cam.cam), b = v.pos.clone().addScaledVector(new Vector3(0, 1, 0), tall).project(cam.cam);
  return { size: Math.abs(b.y - a.y) / 2, x: a.x, low: a.y, high: b.y };
}

describe('caméra', () => {
  for (const [name, aspect] of [['paysage 16:9', 16 / 9], ['portrait 9:16', 9 / 16]] as const) {
    it(`${name} : skieur au quart de l’écran au sol, jamais hors cadre`, () => {
      const sizes: number[] = [];
      film(aspect, (cam, k, v) => {
        const o = onScreen(cam, v);
        expect(Math.abs(o.x), `x à s=${k.s.toFixed(0)}`).toBeLessThan(0.62);
        expect(o.low, `pieds à s=${k.s.toFixed(0)}`).toBeGreaterThan(-0.98);
        expect(o.high, `tête à s=${k.s.toFixed(0)}`).toBeLessThan(0.7);
        if (k.grounded && k.speed > 8 && k.time > 3) sizes.push(o.size);
      });
      const mean = sizes.reduce((a, b) => a + b, 0) / sizes.length;
      expect(mean).toBeGreaterThan(0.19);
      expect(mean).toBeLessThan(0.29);
    });
  }

  it('reste au-dessus de la neige', () => {
    for (const p of ['joueur normal', 'virages larges'])
      film(16 / 9, (cam, k) => {
        const c = cam.cam.position;
        expect(c.y - height(c.x, c.z), `s=${k.s.toFixed(0)}`).toBeGreaterThan(0.45);
      }, p);
  });

  it('ne tourne jamais avec le skieur en l’air', () => {
    const a: number[] = [], b: number[] = [], look = new Vector3();
    const rec = (out: number[]) => (cam: ChaseCamera) => { cam.cam.getWorldDirection(look); out.push(look.x, look.y, look.z, cam.cam.up.x); };
    film(16 / 9, rec(a));
    film(16 / 9, rec(b), 'joueur normal', (t) => new Quaternion().setFromEuler(new Euler(t * 5, t * 9, t)));
    expect(b).toEqual(a);
  });

  it('en l’air, recule et garde la réception dans l’image', () => {
    const p = new Vector3();
    let ground = 0, air = 0, seen = 0, total = 0;
    film(16 / 9, (cam, k, v) => {
      const d = cam.cam.position.distanceTo(v.pos);
      if (k.grounded && k.s > KICKERS[0].lip - 40 && k.s < KICKERS[0].lip) ground = Math.max(ground, d);
      if (!k.grounded && k.airTime > 1.2 && k.s < KICKERS[1].lip - 40) {
        air = Math.max(air, d);
        // point de réception prévu, sur la trajectoire balistique
        const q = k.pos.clone(), w = k.vel.clone();
        while (q.y > height(q.x, q.z)) { q.addScaledVector(w, 1 / 60); w.y -= 9.81 / 60; }
        p.copy(q).project(cam.cam);
        total++;
        if (Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && p.z < 1) seen++;
      }
    });
    expect(air).toBeGreaterThan(ground * 1.3);
    expect(seen / total).toBeGreaterThan(0.95);
  });

  it('bouge sans à-coup : jamais plus de 3° d’une image à l’autre', () => {
    const last = new Vector3(), now = new Vector3();
    let worst = 0;
    film(16 / 9, (cam, _k, _v, i) => { cam.cam.getWorldDirection(now); if (i > 2) worst = Math.max(worst, now.angleTo(last)); last.copy(now); });
    expect((worst * 180) / Math.PI).toBeLessThan(3);
  });
});
