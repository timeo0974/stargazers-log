/** Fait descendre le Snowpark à un pilote automatique et affiche chaque module. `node tools/parc.ts [facile|difficile] [w] [pop] [slide]` */
import { deg } from '../src/course/maths.ts';
import { EASY, HARD, PARK_KICKERS, SNOWPARK, centerX } from '../src/course/snowpark.ts';
import { noControls, SkierSim } from '../src/physics/skier.ts';
import type { AidLevel } from '../src/physics/constants.ts';

export interface Run { easy: boolean; tuck: boolean; pop: boolean; slide: number; balance: boolean; aid?: AidLevel }
export function descend(o: Run, log: (t: string) => void = () => {}) {
  const k = new SkierSim(SNOWPARK), c = noControls(), line = o.easy ? EASY : HARD;
  if (o.aid) k.aidLevel = o.aid;
  k.start();
  const jumps: Array<{ s: number; air: number; dist: number; impact: number; angle: number; kmh: number; result: string }> = [], rails: Array<{ id: string; time: number; length: number; end: string; sway: number }> = [], speeds: number[] = [];
  let n = 0, riding = '', from = 0, sway = 0, steer = 0, falls = 0, hits = 0, tapped = 0, tap = 0;
  const late: number[] = [];
  while (k.time < 120 && !k.finished) {
    const v = Math.hypot(k.vel.x, k.vel.z), ahead = 3 + v * 0.55, s = k.s;
    const want = Math.atan2(centerX(s + ahead) + line - k.pos.x, ahead), dir = v > 1 ? Math.atan2(k.vel.x, -k.vel.z) : 0;
    const e = want - dir - k.lean * 0.12;
    // une vraie touche : tout ou rien, lissée comme dans Input
    const key = Math.abs(e) > 0.03 && k.grounded ? Math.sign(e) : 0;
    steer += (key - steer) * (1 - Math.exp(-1 / 120 / 0.07));
    c.steer = steer; c.air.spin = 0; c.tuck = o.tuck && k.grounded ? 1 : 0; c.air.front = c.air.up = c.tuck > 0;
    const q = PARK_KICKERS.find((q) => s < q.lip && Math.abs(q.u - line) < 1), left = q ? (q.lip - s) / Math.max(-k.vel.z, 1) : 99;
    c.jump = o.pop && k.grounded && left < 0.7 && left > 0.06;
    if (o.slide && q?.ramp && left < 0.12) c.air.spin = o.slide;
    if (o.slide && !k.grounded && k.aim) c.air.spin = o.slide;
    // sur le rail : des coups brefs à l'opposé du balancement, avec un temps de réaction de 0,2 s
    if (k.ride.rail) {
      late.push(k.ride.sway + k.ride.swayRate * 0.12);
      const seen = late.length > 24 ? late[late.length - 25] : 0;
      if (o.balance && tapped <= 0 && Math.abs(seen) > 0.07) { tapped = 0.22; tap = -Math.sign(seen); }
      tapped -= 1 / 120;
      c.air.spin = tapped > 0.12 ? tap : 0;
      steer += (c.air.spin - steer) * (1 - Math.exp(-1 / 120 / 0.07)); c.steer = steer;
    } else { late.length = 0; tapped = 0; }
    k.step(c);
    if (s > 60) speeds.push(k.speed * 3.6);
    if (k.ride.rail) { if (!riding) { riding = k.ride.rail.id; from = s; } sway = Math.max(sway, Math.abs(deg(k.ride.sway))); }
    else if (riding) { const r = k.lastRail!; rails.push({ id: r.id, time: r.time, length: r.length, end: r.end, sway }); log(`  ${r.id.padEnd(18)} pris à s ${from.toFixed(1)}  ${r.length.toFixed(1)} m  ${r.time.toFixed(2)} s  skis ${deg(r.on).toFixed(0)}→${deg(r.off).toFixed(0)}°  balance max ${sway.toFixed(0)}°  fin : ${r.end}`); riding = ''; sway = 0; }
    if (k.landings !== n) { n = k.landings; const j = k.lastJump!; jumps.push({ s, air: j.airTime, dist: j.distance, impact: j.impact, angle: deg(j.slopeAngle), kmh: j.takeoffSpeed * 3.6, result: j.result }); log(`  saut → s ${s.toFixed(0)}  ${j.airTime.toFixed(2)} s  ${j.distance.toFixed(1)} m  lip ${(j.takeoffSpeed * 3.6).toFixed(0)} km/h  choc ${j.impact.toFixed(1)}  écart ${deg(j.slopeAngle).toFixed(0)}°  ${j.result}${j.rail ? '  (sortie de rail)' : j.kicker < 0 ? '  (hors kicker)' : ''}  à t ${k.time.toFixed(1)}`); }
    if (k.falls !== falls) { falls = k.falls; log(`  CHUTE à s ${s.toFixed(1)} t ${k.time.toFixed(1)}`); }
    if (k.railHits !== hits) { hits = k.railHits; log(`  choc rail s ${s.toFixed(1)}`); }
  }
  speeds.sort((a, b) => a - b);
  const at = (f: number) => speeds[Math.floor(f * (speeds.length - 1))];
  return { time: k.finishedAt, falls: k.falls, hits: k.railHits, min: at(0), p10: at(0.1), mid: at(0.5), p90: at(0.9), max: at(1), jumps, rails, nets: k.netHits };
}
if (process.argv[1]?.endsWith('parc.ts')) {
  const a = process.argv.slice(2);
  console.log('dénivelé', (-SNOWPARK.baseHeight(700)).toFixed(0), 'm');
  for (const easy of a.includes('facile') ? [true] : a.includes('difficile') ? [false] : [true, false])
    for (const tuck of a.includes('w') ? [true] : a.includes('sansw') ? [false] : [false, true]) {
      const pop = a.includes('pop'), r = descend({ easy, tuck, pop, slide: a.includes('slide') ? 1 : 0, balance: !a.includes('mou'), aid: (['assiste', 'normal', 'realiste'] as const).find((n) => a.includes(n)) }, a.includes('court') ? undefined : console.log);
      console.log(`${easy ? 'FACILE' : 'DIFFICILE'} ${tuck ? 'W' : 'sans W'}${pop ? ' + pop' : ''} : ${r.time.toFixed(1)} s, chutes ${r.falls}, chocs ${r.hits}, vitesse ${r.min.toFixed(0)}/${r.p10.toFixed(0)}/${r.mid.toFixed(0)}/${r.p90.toFixed(0)}/${r.max.toFixed(0)} km/h\n`);
    }
}
if (process.argv.includes('rails')) for (const r of SNOWPARK.rails) {
  const h = (s: number) => r.over(s).y - SNOWPARK.height(r.over(s).x, -s);
  console.log(r.id.padEnd(18), 'long', r.length.toFixed(1), 'dessus au-dessus de la neige :', [r.s0 + 0.2, r.s0 + 2, (r.s0 + r.s1) / 2, r.s1].map((s) => h(s).toFixed(2)).join('  '));
}
