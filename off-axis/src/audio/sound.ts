import type { SkierSim } from '../physics/skier.ts';
import { Effects, type Shot } from './effects.ts';
import { Music, prepare, type Theme } from './music.ts';
import { gain, type Ctx } from './synth.ts';

/** Table de mixage : musique d'un côté, effets de l'autre, et un limiteur avant la sortie pour ne jamais saturer. */
export class Mixer {
  readonly music: Music; readonly effects: Effects; readonly tunes: GainNode; readonly noises: GainNode;
  constructor(ctx: Ctx, out: AudioNode = ctx.destination) {
    const lid = ctx.createDynamicsCompressor(); lid.threshold.value = -9; lid.knee.value = 6; lid.ratio.value = 14; lid.attack.value = 0.003; lid.release.value = 0.16; lid.connect(gain(ctx, 0.82, out));
    this.tunes = gain(ctx, 0.6, lid); this.noises = gain(ctx, 0.8, lid);
    this.music = new Music(ctx, this.tunes); this.effects = new Effects(ctx, this.noises);
  }
}

/** Son du jeu. Un navigateur n'autorise le son qu'après un premier appui : tout commence là. */
export class Sound {
  private ctx: AudioContext | null = null;
  private mix: Mixer | null = null;
  private theme: Theme | null = null;
  /** volumes choisis, 0 … 1 */
  private tunes = 0.6; private noises = 0.8;
  private asleep = false;
  get on() { return this.ctx?.state === 'running'; }

  /** À appeler depuis un appui : crée la sortie son, ou la réveille. */
  wake() {
    if (this.asleep) return;
    if (!this.ctx) {
      try { this.ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return; }
      this.mix = new Mixer(this.ctx); this.apply();
      if (this.theme) void this.mix.music.play(this.theme).catch(() => {});
      setInterval(() => { if (this.on) this.mix!.music.fill(this.ctx!.currentTime + 1.2); }, 200);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }
  /** Onglet caché : silence, et la batterie du téléphone respire. */
  sleep(on: boolean) { this.asleep = on; if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume()).catch(() => {}); }

  volumes(tunes: number, noises: number) { this.tunes = tunes; this.noises = noises; this.apply(); }
  private apply() {
    if (!this.mix || !this.ctx) return; const t = this.ctx.currentTime;
    // l'oreille entend en puissance : à mi-course, on doit entendre la moitié
    this.mix.tunes.gain.setTargetAtTime(this.tunes ** 1.7, t, 0.03); this.mix.noises.gain.setTargetAtTime(this.noises ** 1.7 * 1.1, t, 0.03);
  }
  play(theme: Theme) { this.theme = theme; void (this.mix ? this.mix.music.play(theme) : prepare(theme)).catch(() => {}); }
  /** calcule d'avance un morceau, pour qu'il parte sans délai */
  ready(theme: Theme) { void prepare(theme).catch(() => {}); }
  shot(s: Shot, v = 1) { if (this.on) this.mix!.effects.play(s, v); }
  sync(k: SkierSim) { this.mix?.effects.sync(k); }
  update(k: SkierSim) { if (!this.on) return; this.mix!.effects.update(k); this.mix!.music.float(!k.grounded && k.fall < 0 && k.airTime > 0.25 && !k.ride.rail); }
  /** Pause : les effets se taisent, la musique passe derrière une porte. */
  rest() { this.mix?.effects.hush(); this.mix?.music.float(true); }
  hush() { this.mix?.effects.hush(); this.mix?.music.float(false); }
}
