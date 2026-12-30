import type { SkierSim } from '../physics/skier.ts';
import { clamp, sat, smooth } from '../course/maths.ts';
import { env, filter, gain, hall, hiss, noise, tone, type Ctx } from './synth.ts';

export type Shot = 'pop' | 'grab' | 'réception' | 'chute' | 'rail' | 'sortie' | 'choc' | 'filet' | 'checkpoint' | 'bravo' | 'raté' | 'bouge' | 'choisit' | 'retour';

/** Un souffle continu passé dans un filtre : seuls son volume et sa couleur changent. */
class Bed {
  readonly level: GainNode; readonly tint: BiquadFilterNode;
  private readonly ctx: Ctx;
  constructor(ctx: Ctx, out: AudioNode, type: BiquadFilterType, f: number, q: number, offset: number) {
    this.ctx = ctx; this.level = gain(ctx, 0, out); this.tint = filter(ctx, type, f, q, this.level);
    const n = ctx.createBufferSource(); n.buffer = noise(ctx); n.loop = true; n.connect(this.tint); n.start(0, offset);
  }
  set(v: number, f: number, tau = 0.05) { const t = this.ctx.currentTime; this.level.gain.setTargetAtTime(v, t, tau); this.tint.frequency.setTargetAtTime(f, t, tau); }
}

/** Effets de la descente. Ils lisent la physique, ils ne la changent jamais. */
export class Effects {
  private readonly ctx: Ctx; private readonly out: AudioNode; private readonly room: GainNode;
  private readonly wind: Bed; private readonly gust: Bed; private readonly glide: Bed; private readonly carve: Bed; private readonly skid: Bed; private readonly tumble: Bed;
  private readonly metal: GainNode;
  private was = { grounded: true, falls: 0, landings: 0, rails: 0, railHits: 0, netHits: 0, riding: false, grab: false, thud: 0 };

  constructor(ctx: Ctx, out: AudioNode) {
    this.ctx = ctx; this.out = out;
    const air = hall(ctx, 1.1, 0.5); air.connect(gain(ctx, 0.5, out)); this.room = gain(ctx, 1, air);
    this.wind = new Bed(ctx, out, 'bandpass', 400, 0.6, 0); this.gust = new Bed(ctx, out, 'bandpass', 1500, 1.6, 0.7);
    this.glide = new Bed(ctx, out, 'bandpass', 1400, 0.5, 0.3); this.carve = new Bed(ctx, out, 'bandpass', 4200, 0.9, 1.1); this.skid = new Bed(ctx, out, 'bandpass', 900, 0.6, 1.5); this.tumble = new Bed(ctx, out, 'lowpass', 500, 0.6, 1.8);
    // rail : le même souffle, mais dans quatre résonances de tube
    this.metal = gain(ctx, 0, out); this.metal.connect(gain(ctx, 0.4, this.room));
    const n = ctx.createBufferSource(); n.buffer = noise(ctx); n.loop = true; n.start(0, 0.5);
    for (const [f, q, v] of [[430, 28, 1], [1130, 34, 0.9], [1890, 30, 0.7], [3170, 24, 0.55], [5200, 6, 0.12]]) n.connect(filter(ctx, 'bandpass', f, q, gain(ctx, v * 3.4, this.metal)));
  }

  /** remet les compteurs à ceux de la simulation : après un nouveau départ, aucun son ne part tout seul */
  sync(k: SkierSim) { this.was = { grounded: k.grounded, falls: k.falls, landings: k.landings, rails: k.rails, railHits: k.railHits, netHits: k.netHits, riding: !!k.ride.rail, grab: false, thud: 0 }; }

  /** Une fois par image. */
  update(k: SkierSim) {
    const v = k.speed, w = this.was, down = k.fall >= 0 && k.rise === 0, riding = !!k.ride.rail, snow = k.grounded && !down && !riding, fly = !k.grounded && !down;
    const fast = sat(v / 38), ice = sat((1.05 - k.skis[0].snow.grip) / 0.6), soft = sat((k.skis[0].snow.plow - 0.001) / 0.006), t = this.ctx.currentTime;
    // le vent monte comme le carré de la vitesse ; en l'air, il reste seul
    this.wind.set(0.5 * fast ** 1.8 * (fly ? 1.25 : 1) + 0.008, 260 + 900 * fast, 0.09);
    this.gust.set(0.16 * fast ** 2.4 * (fly ? 1.6 : 1) * (0.75 + 0.25 * Math.sin(t * 2.1) * Math.sin(t * 0.83)), 1100 + 1500 * fast, 0.12);
    const press = clamp(k.load, 0, 2.4), edge = Math.max(Math.abs(k.skis[0].edge) * k.skis[0].press, Math.abs(k.skis[1].edge) * k.skis[1].press), slip = sat(k.skid + k.drift * 0.9);
    this.glide.set(snow ? 0.13 * smooth(0.5, 16, v) * (0.5 + 0.5 * press) * (1 - 0.35 * soft) : 0, 900 + 1500 * sat(v / 25) + 1700 * ice - 500 * soft, 0.03);
    this.carve.set(snow ? 0.24 * smooth(0.16, 0.75, edge) * smooth(4, 20, v) * (1 - slip) * (0.6 + 0.4 * press) * (1 + 0.5 * ice) : 0, 3400 + 1900 * sat(v / 30) + 1500 * ice, 0.03);
    this.skid.set(snow ? 0.55 * slip * smooth(1.5, 14, v) * (0.8 + 0.2 * Math.sin(t * 57)) : 0, 700 + 700 * sat(v / 25) + 1300 * ice, 0.025);
    this.tumble.set(down ? 0.5 * smooth(1, 14, v) : 0, 350 + 500 * sat(v / 20), 0.05);
    this.metal.gain.setTargetAtTime(riding ? 0.34 * smooth(1, 14, k.ride.v) * (k.ride.rail!.kind === 'box' ? 0.55 : 1) : 0, t, riding ? 0.02 : 0.05);

    // --- instants
    if (w.grounded && !k.grounded && k.fall < 0 && k.pop.strength > 0.05) this.play('pop', k.pop.strength);
    if (k.rails > w.rails) this.play('rail', 0.8);
    if (k.railHits > w.railHits) this.play('choc', 0.9);
    if (w.riding && !riding && k.fall < 0) this.play('sortie', 0.6);
    if (k.landings > w.landings) this.play('réception', sat((k.lastJump?.impact ?? 3) / 9));
    if (k.netHits > w.netHits) this.play('filet', sat(v / 14 + 0.3));
    if (k.falls > w.falls) { this.play('chute', sat(v / 25 + 0.25)); if (k.cause === 'filet') this.play('filet', 1); if (k.cause === 'arbre' || k.cause === 'pylône') this.play('choc', 0.8); }
    // à terre, chaque gros à-coup du corps s'entend
    if (down && k.rag.hit > w.thud * 1.15 + 1.5) { if (w.thud > 0) this.play('réception', sat(k.rag.hit / 12) * 0.7); w.thud = k.rag.hit; } else if (!down) w.thud = 0;
    const grab = k.grab > 0.94; if (grab && !w.grab) this.play('grab', 0.8);
    w.grounded = k.grounded; w.falls = k.falls; w.landings = k.landings; w.rails = k.rails; w.railHits = k.railHits; w.netHits = k.netHits; w.riding = riding; w.grab = grab;
  }

  /** Pause, menu : tout ce qui est continu se tait. */
  hush() { for (const b of [this.wind, this.gust, this.glide, this.carve, this.skid, this.tumble]) b.level.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06); this.metal.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04); }

  play(what: Shot, v = 1, at = this.ctx.currentTime + 0.002) {
    const { ctx, out, room } = this, puff = (peak: number, a: number, d: number, type: BiquadFilterType, f0: number, f1: number, q = 0.8, wet = 0) => {
      const g = env(ctx, at, peak * v, a, d, out); if (wet) g.connect(gain(ctx, wet, room));
      const f = filter(ctx, type, f0, q, g); f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + a + d); hiss(ctx, at, a + d + 0.05, at * 3).connect(f);
    }, beep = (f: number, peak: number, d: number, type: OscillatorType = 'sine', delay = 0, to = f) => { const g = env(ctx, at + delay, peak * v, 0.004, d, out); g.connect(gain(ctx, 0.25, room)); const o = tone(ctx, type, f, at + delay, d + 0.05, g); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, at + delay + d); };
    const clang = (base: number, peak: number, d: number) => { for (const [m, k] of [[1, 1], [2.76, 0.7], [5.4, 0.42], [8.93, 0.2]]) beep(base * m, peak * k, d / Math.sqrt(m), 'sine'); };
    if (what === 'pop') { puff(0.5, 0.03, 0.2, 'bandpass', 500, 2600, 0.9); beep(120, 0.5, 0.12, 'sine', 0, 60); }
    else if (what === 'grab') { puff(0.34, 0.004, 0.09, 'bandpass', 2600, 900, 1.2); beep(310, 0.24, 0.06, 'triangle', 0, 190); }
    else if (what === 'réception') { beep(105, 0.95, 0.22, 'sine', 0, 38); puff(0.75, 0.004, 0.3, 'lowpass', 2600, 260, 0.7, 0.15); puff(0.2, 0.02, 0.55, 'highpass', 3500, 1800); }
    else if (what === 'chute') { beep(85, 1, 0.3, 'sine', 0, 32); puff(0.95, 0.005, 0.5, 'lowpass', 1800, 160, 0.7, 0.2); puff(0.3, 0.01, 0.12, 'bandpass', 1900, 700, 1.5); }
    else if (what === 'rail') { clang(392, 0.2, 0.9); puff(0.35, 0.002, 0.08, 'highpass', 3000, 2000); beep(140, 0.45, 0.08, 'sine', 0, 80); }
    else if (what === 'sortie') { clang(523, 0.13, 0.6); }
    else if (what === 'choc') { clang(246, 0.34, 1.3); beep(110, 0.7, 0.16, 'sine', 0, 50); puff(0.5, 0.002, 0.12, 'bandpass', 1500, 600); }
    else if (what === 'filet') { for (const [i, d] of [0, 0.05, 0.11, 0.18].entries()) beep(150 - i * 14, 0.4 / (i + 1), 0.24, 'triangle', d, 86); puff(0.42, 0.01, 0.42, 'bandpass', 1300, 480, 1.4); puff(0.18, 0.004, 0.5, 'highpass', 5200, 3600); }
    else if (what === 'checkpoint') { beep(784, 0.17, 0.3, 'triangle'); beep(1175, 0.17, 0.5, 'triangle', 0.09); }
    else if (what === 'bravo') { for (const [i, f] of [659, 784, 988, 1319].entries()) beep(f, 0.16, 0.5, 'triangle', i * 0.075); }
    else if (what === 'raté') { beep(330, 0.17, 0.22, 'triangle', 0, 300); beep(247, 0.17, 0.4, 'triangle', 0.13, 220); }
    else if (what === 'bouge') { beep(1250, 0.07, 0.045, 'triangle'); puff(0.05, 0.001, 0.025, 'highpass', 6000, 5000); }
    else if (what === 'choisit') { beep(620, 0.14, 0.09, 'triangle', 0, 930); beep(930, 0.13, 0.2, 'triangle', 0.06, 1240); }
    else if (what === 'retour') { beep(700, 0.12, 0.13, 'triangle', 0, 420); }
  }
}
