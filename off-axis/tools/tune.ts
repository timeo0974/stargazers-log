/** Réglage de la piste sans rien dessiner : des pilotes automatiques descendent et on lit les chiffres. */
import { SkierSim, noControls, type Controls } from '../src/physics/skier.ts';
import { altitudeAt, baseHeight, centerX, FINISH_S, KICKERS, lipRise } from '../src/course/course.ts';
import { clamp } from '../src/course/maths.ts';

export type Pilot = (k: SkierSim, c: Controls) => void;
const follow = (k: SkierSim) => {
  const s = k.s + 6 + k.speed * 0.7, want = Math.atan2(centerX(s) - k.pos.x, s - k.s);
  return clamp((want - Math.atan2(k.vel.x, -k.vel.z)) * 3.2, -1, 1);
};
const nearKicker = (s: number) => KICKERS.some((q) => s > q.lip - 75 && s < q.lip + 2);
export const pilots: Record<string, Pilot> = {
  'schuss tout le temps': (k, c) => { c.steer = follow(k); c.tuck = 1; },
  'joueur normal': (k, c) => { c.steer = follow(k); c.tuck = nearKicker(k.s) ? 0 : 1; },
  'jamais schuss': (k, c) => { c.steer = follow(k); c.tuck = 0; },
  'aucune touche': (_k, c) => { c.steer = 0; c.tuck = 0; },
  'virages larges': (k, c) => { c.steer = nearKicker(k.s) || !k.grounded ? follow(k) : clamp(follow(k) + Math.sin(k.time * 2.1) * 0.8, -1, 1); c.tuck = 0; },
};
const kmh = (v: number) => (v * 3.6).toFixed(0).padStart(4);
if (process.argv[1]?.endsWith('tune.ts')) {
  for (const s of [0, 262, ...KICKERS.flatMap((q) => [q.lip - q.run, q.lip, q.lip + q.knuckle]), FINISH_S]) process.stdout.write(`s${s}: ${baseHeight(s).toFixed(0)}  `);
  console.log();
  console.log('dénivelé départ-arrivée', (-baseHeight(FINISH_S)).toFixed(0), 'm, arrivée à', altitudeAt(baseHeight(FINISH_S)).toFixed(0), 'm, lips', lipRise.map((v) => v.toFixed(1)).join(' '));
  for (const [name, pilot] of Object.entries(pilots)) {
    const k = new SkierSim(), c = noControls();
    k.start();
    let was = 0, line = '', lastLip = 0, peakG = 0, peakAt = 0, max = 0;
    while (k.time < 140 && !(k.finished && k.speed < 1)) {
      pilot(k, c);
      const wasGround = k.grounded, sp = k.speed, t = k.time;
      k.step(c);
      if (k.grounded && k.load > peakG) peakG = k.load;
      if (k.speed > max) { max = k.speed; peakAt = k.s; }
      if (wasGround && !k.grounded && KICKERS.some((q) => Math.abs(k.s - q.lip) < 2)) {
        line += `\n   lip ${kmh(sp)} km/h à t=${t.toFixed(1)} (écart ${(t - lastLip).toFixed(1)} s)`;
        lastLip = t;
      }
      if (k.landings !== was) {
        was = k.landings;
        const j = k.lastJump!;
        line += `  → ${j.kicker >= 0 ? 'K' + (j.kicker + 1) : 'bosse'} air ${j.airTime.toFixed(2)} s, ${j.distance.toFixed(0)} m, apex +${j.apex.toFixed(1)}, choc ${j.impact.toFixed(1)} m/s (${((j.slopeAngle * 180) / Math.PI).toFixed(0)}°), repart à ${kmh(k.speed)}`;
      }
    }
    console.log(`\n${name} : ligne à ${k.finishedAt.toFixed(1)} s, arrêt à ${k.time.toFixed(1)} s (s=${k.s.toFixed(0)}), pointe ${kmh(max)} km/h à s=${peakAt.toFixed(0)}, appui max ${peakG.toFixed(1)} g, filets ${k.netHits}${line}`);
  }
}

