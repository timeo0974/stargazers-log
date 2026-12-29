/** Big Air au chiffre près : temps en l'air, distance et choc des 3 kickers, avec et sans W, avec et sans pop. `node tools/mesure.ts > tests/big-air.json` */
import { KICKERS } from '../src/course/big-air.ts';
import { noControls, SkierSim } from '../src/physics/skier.ts';

export function measure() {
  const out: Record<string, number[][]> = {};
  for (const tuck of [1, 0]) for (const pop of [false, true]) {
    const k = new SkierSim(), c = noControls(), rows: number[][] = [];
    let n = 0;
    c.tuck = tuck; k.start();
    while (k.time < 80 && !k.finished) {
      const q = KICKERS.find((q) => k.s < q.lip), left = q ? (q.lip - k.s) / Math.max(-k.vel.z, 1) : 99;
      c.jump = pop && k.grounded && left < 0.75 && left > 0.06;
      k.step(c);
      if (k.landings !== n) { n = k.landings; const j = k.lastJump!; rows.push([j.kicker, j.airTime, j.distance, j.impact, j.slopeAngle, j.takeoffSpeed]); }
    }
    rows.push([k.finishedAt, k.maxSpeed, k.pos.x, k.pos.y]);
    out[`${tuck ? 'W' : 'sans W'}, ${pop ? 'avec' : 'sans'} pop`] = rows;
  }
  return out;
}
if (process.argv[1]?.endsWith('mesure.ts')) console.log(JSON.stringify(measure(), null, 1));
