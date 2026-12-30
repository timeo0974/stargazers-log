import { env, filter, gain, hall, hiss, hz, tone, type Ctx } from './synth.ts';

/** Musique originale, écrite pour OFF AXIS et jouée par le code : un morceau pour le menu, un par piste. */
export type Theme = 'menu' | 'bigair' | 'snowpark';
interface Song { bpm: number; level: number; bar(n: number, t: number, beat: number, k: Kit): void }

/** Instruments. Chaque note est un petit montage jeté après usage. */
class Kit {
  readonly ctx: Ctx;
  /** batterie, basse et nappes sont séparées : en l'air, la batterie s'efface */
  readonly drums: GainNode; readonly body: GainNode; readonly send: GainNode; readonly echo: GainNode;
  constructor(ctx: Ctx, out: AudioNode, bpm: number) {
    this.ctx = ctx; this.drums = gain(ctx, 1, out); this.body = gain(ctx, 1, out);
    const room = hall(ctx, 2.8, 0.42); room.connect(gain(ctx, 0.9, out)); this.send = gain(ctx, 1, room);
    const d = ctx.createDelay(1.5), back = gain(ctx, 0.36, d); d.delayTime.value = (60 / bpm) * 0.75;
    const dull = filter(ctx, 'lowpass', 2600, 0.5, back); d.connect(dull); d.connect(gain(ctx, 0.5, out)); d.connect(gain(ctx, 0.25, this.send)); this.echo = gain(ctx, 1, d);
  }
  kick(t: number, v = 1, low = 44) { const g = env(this.ctx, t, 0.95 * v, 0.002, 0.3, this.drums), o = tone(this.ctx, 'sine', 150, t, 0.36, g); o.frequency.exponentialRampToValueAtTime(low, t + 0.09); const c = env(this.ctx, t, 0.22 * v, 0.001, 0.02, this.drums); hiss(this.ctx, t, 0.03).connect(filter(this.ctx, 'lowpass', 3000, 0.7, c)); }
  snare(t: number, v = 1, tune = 190) { const g = env(this.ctx, t, 0.42 * v, 0.001, 0.17, this.drums); g.connect(gain(this.ctx, 0.22, this.send)); hiss(this.ctx, t, 0.2, t).connect(filter(this.ctx, 'bandpass', 2300, 0.55, g)); const b = env(this.ctx, t, 0.3 * v, 0.001, 0.09, this.drums); tone(this.ctx, 'triangle', tune, t, 0.12, b).frequency.exponentialRampToValueAtTime(tune * 0.7, t + 0.08); }
  clap(t: number, v = 1) { for (const d of [0, 0.011, 0.024]) { const g = env(this.ctx, t + d, 0.24 * v, 0.001, d ? 0.13 : 0.02, this.drums); g.connect(gain(this.ctx, 0.35, this.send)); hiss(this.ctx, t + d, 0.16, t + d).connect(filter(this.ctx, 'bandpass', 1500, 1.1, g)); } }
  hat(t: number, v = 1, open = false) { const g = env(this.ctx, t, 0.13 * v, 0.001, open ? 0.2 : 0.035, this.drums); hiss(this.ctx, t, open ? 0.24 : 0.05, t * 7).connect(filter(this.ctx, 'highpass', 8200, 0.7, g)); }
  rim(t: number, v = 1) { const g = env(this.ctx, t, 0.16 * v, 0.001, 0.03, this.drums); g.connect(gain(this.ctx, 0.3, this.send)); tone(this.ctx, 'triangle', 1720, t, 0.05, g); }
  bass(m: number, t: number, len: number, v = 1, bite = 500) { const g = env(this.ctx, t, 0.4 * v, 0.006, len, this.body), f = filter(this.ctx, 'lowpass', bite, 3, g); f.frequency.setValueAtTime(bite * 1.9, t); f.frequency.exponentialRampToValueAtTime(bite * 0.5, t + len); tone(this.ctx, 'sawtooth', hz(m), t, len + 0.05, f); tone(this.ctx, 'sine', hz(m), t, len + 0.05, gain(this.ctx, 0.9, g)); }
  pad(notes: number[], t: number, len: number, v = 1, cut = 900, rise = 0.5) {
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.055 * v, t + len * rise * 0.6); g.gain.setValueAtTime(0.055 * v, t + len * 0.75); g.gain.linearRampToValueAtTime(0.0001, t + len * 1.18);
    g.connect(this.body); g.connect(gain(this.ctx, 0.8, this.send)); const f = filter(this.ctx, 'lowpass', cut, 0.8, g); f.frequency.setValueAtTime(cut * 0.55, t); f.frequency.linearRampToValueAtTime(cut, t + len * 0.6); f.frequency.linearRampToValueAtTime(cut * 0.6, t + len * 1.15);
    for (const m of notes) for (const c of [-7, 6]) tone(this.ctx, 'sawtooth', hz(m), t, len * 1.2, f, c);
  }
  pluck(m: number, t: number, v = 1, len = 0.28, bright = 2600) { const g = env(this.ctx, t, 0.13 * v, 0.003, len, this.body); g.connect(gain(this.ctx, 0.35, this.echo)); g.connect(gain(this.ctx, 0.35, this.send)); const f = filter(this.ctx, 'lowpass', bright, 2, g); f.frequency.setValueAtTime(bright, t); f.frequency.exponentialRampToValueAtTime(320, t + len); tone(this.ctx, 'triangle', hz(m), t, len + 0.05, f); tone(this.ctx, 'square', hz(m), t, len + 0.05, gain(this.ctx, 0.28, f), 5); }
  bell(m: number, t: number, v = 1, len = 1.6) { const g = env(this.ctx, t, 0.1 * v, 0.002, len, this.body); g.connect(gain(this.ctx, 0.7, this.send)); g.connect(gain(this.ctx, 0.3, this.echo)); const c = tone(this.ctx, 'sine', hz(m), t, len + 0.1, g), i = gain(this.ctx, hz(m) * 1.1); i.gain.setValueAtTime(hz(m) * 1.1, t); i.gain.exponentialRampToValueAtTime(1, t + len * 0.4); i.connect(c.frequency); tone(this.ctx, 'sine', hz(m) * 3.01, t, len, i); }
  /** piano électrique : une note de cloche très courte sous une note ronde */
  keys(notes: number[], t: number, len: number, v = 1) { for (const [i, m] of notes.entries()) { const at = t + i * 0.008, g = env(this.ctx, at, 0.1 * v, 0.004, len, this.body); g.connect(gain(this.ctx, 0.3, this.send)); const c = tone(this.ctx, 'sine', hz(m), at, len + 0.1, g), d = this.ctx.createGain(); d.gain.setValueAtTime(hz(m) * 1.5 * v, at); d.gain.exponentialRampToValueAtTime(hz(m) * 0.12, at + 0.25); d.connect(c.frequency); tone(this.ctx, 'sine', hz(m), at, len + 0.1, d); } }
  sweep(t: number, len: number, v = 1) { const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.09 * v, t + len * 0.95); g.gain.linearRampToValueAtTime(0.0001, t + len); g.connect(this.body); const f = filter(this.ctx, 'bandpass', 500, 1.2, g); f.frequency.setValueAtTime(400, t); f.frequency.exponentialRampToValueAtTime(6500, t + len); hiss(this.ctx, t, len).connect(f); }
}

/** tirage stable : la même mesure donne toujours les mêmes variations */
const pick = (n: number, k: number) => { const x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

const SONGS: Record<Theme, Song> = {
  // Refuge avant l'aube : nappes larges, cloches de glace, un battement lent
  menu: {
    bpm: 78, level: 0.86,
    bar(n, t, b, k) {
      const c = [[50, 57, 60, 65, 67], [46, 53, 57, 62, 65], [41, 53, 57, 60, 67], [48, 55, 59, 62, 64]][Math.floor(n / 2) % 4], half = n % 2;
      if (!half) k.pad(c.slice(1), t, b * 8, 1.25, 1000, 0.7);
      k.bass(c[0] - 12, t, b * 2.6, 0.55, 260);
      const line = [4, 2, 3, 1, 4, 3, 2, 3];
      for (let i = 0; i < 8; i++) if (pick(n, i) > 0.42) k.bell(c[line[(i + n) % 8]] + 12, t + i * b * 0.5, 0.5 + 0.4 * pick(n, i + 20), 1.8);
      if (n >= 4) { k.kick(t, 0.5, 40); if (half) k.kick(t + b * 2.5, 0.35, 40); k.rim(t + b * 2, 0.7); for (let i = 0; i < 4; i++) k.hat(t + (i + 0.5) * b, 0.4); }
      if (n % 8 === 7) k.pluck(c[3] + 12, t + b * 3, 0.7, 0.5, 1800);
    },
  },
  // Big Air : lever du soleil, tempo de course, arpège qui monte et basse qui pompe
  bigair: {
    bpm: 126, level: 0.74,
    bar(n, t, b, k) {
      const i = n % 32, c = [[40, 59, 64, 67, 71], [36, 60, 64, 67, 74], [43, 59, 62, 67, 71], [38, 57, 62, 66, 69]][Math.floor(n / 2) % 4], full = i >= 4, calm = i >= 24 && i < 28;
      if (n % 2 === 0) k.pad(c.slice(1), t, b * 8, calm ? 1.5 : 1, calm ? 1900 : 1200);
      const up = [1, 2, 3, 4, 3, 2, 4, 3, 1, 3, 2, 4, 3, 4, 2, 3];
      for (let s = 0; s < 16; s++) { const lift = s % 4 === 2 && pick(n, s) > 0.55 ? 12 : 0; if (!(calm && s % 2)) k.pluck(c[up[(s + (n % 2) * 4) % 16]] + 12 + lift, t + s * b * 0.25, (s % 4 === 0 ? 0.95 : 0.6) * (full ? 1 : 0.7), 0.2, 1500 + 1700 * Math.min(1, i / 16)); }
      if (full && !calm) {
        for (let s = 0; s < 4; s++) { k.kick(t + s * b, 0.95); k.hat(t + (s + 0.5) * b, 1, true); k.hat(t + (s + 0.25) * b, 0.5); k.hat(t + (s + 0.75) * b, 0.55); }
        k.clap(t + b, 0.9); k.clap(t + b * 3, 0.9);
        for (let s = 0; s < 8; s++) if (s % 2 || pick(n, s) > 0.7) k.bass(c[0] + (s === 7 && n % 2 ? 7 : 0), t + s * b * 0.5, 0.2, 0.95, 620);
      } else k.bass(c[0], t, b * 3.4, 0.7, 380);
      // thème : quatre mesures, joué une fois sur deux
      if (i >= 12 && i < 24 && Math.floor(i / 4) % 2) { const tune: Array<[number, number]> = [[[0, 83], [1.5, 79], [2.5, 81]], [[0, 78], [2, 76]], [[0, 79], [1.5, 76], [2.5, 74]], [[0, 71], [3, 74]]][i % 4] as Array<[number, number]>; for (const [q, m] of tune) k.bell(m, t + q * b, 1.1, 1.3); }
      if (i === 3 || i === 27) k.sweep(t, b * 4, 1);
    },
  },
  // Snowpark : après-midi entre amis, batterie traînante, piano électrique et basse ronde
  snowpark: {
    bpm: 92, level: 0.8,
    bar(n, t, b, k) {
      const late = b * 0.09, i = n % 16, c = [[33, 55, 60, 64, 71], [38, 54, 60, 64, 69], [31, 53, 59, 62, 69], [36, 55, 59, 64, 67]][n % 4], break_ = i === 15;
      k.keys(c.slice(1), t, b * 1.7, 0.95);
      if (pick(n, 1) > 0.35) k.keys(c.slice(2), t + b * 1.5 + late, b * 0.5, 0.6);
      if (pick(n, 2) > 0.5) k.keys(c.slice(1, 4), t + b * 3 + late, b * 0.7, 0.7);
      if (i >= 2) {
        if (!break_) { k.kick(t, 0.95, 47); k.kick(t + b * 1.5 + late, 0.6, 47); k.kick(t + b * 2.5 + (n % 2 ? 0 : late), 0.85, 47); }
        k.snare(t + b, 0.95, 205); k.snare(t + b * 3, 1, 205); if (pick(n, 3) > 0.6) k.snare(t + b * 3.75 + late, 0.25, 205);
        for (let s = 0; s < 8; s++) k.hat(t + s * b * 0.5 + (s % 2 ? late : 0), s % 2 ? 0.55 : 0.85, s === 7 && n % 4 === 3);
      }
      const walk: Array<[number, number, number]> = [[0, 0, 0.55], [1.5, 0, 0.25], [2.5, 7, 0.3], [3, 12, 0.22], [3.5, 10, 0.2]];
      for (const [q, up, len] of walk) if (q !== 3 || pick(n, 5) > 0.4) k.bass(c[0] + up, t + q * b + (q % 1 ? late : 0), len, 0.72, 520);
      if (i >= 8 && i < 15) { const riff = [76, 79, 81, 79, 76, 74, 72, 74]; for (let s = 0; s < 8; s++) if (pick(n % 4, s + 40) > 0.55) k.pluck(riff[(s + n) % 8], t + s * b * 0.5 + (s % 2 ? late : 0), 0.85, 0.24, 2100); }
      if (i === 1) k.sweep(t + b * 2, b * 2, 0.6);
    },
  },
};

/** Joue un morceau sans fin : les notes sont posées un peu à l'avance, mesure par mesure. */
export class Music {
  theme: Theme | null = null;
  private readonly ctx: Ctx;
  private readonly out: AudioNode;
  private kit: Kit | null = null;
  private fade: GainNode | null = null;
  private tilt: BiquadFilterNode | null = null;
  private next = 0; private n = 0; private air = false;
  constructor(ctx: Ctx, out: AudioNode) { this.ctx = ctx; this.out = out; }

  play(theme: Theme | null, at = this.ctx.currentTime + 0.05) {
    if (theme === this.theme) return;
    if (this.fade) { const f = this.fade; f.gain.cancelScheduledValues(at); f.gain.setTargetAtTime(0, at, 0.35); setTimeout(() => f.disconnect(), 4500); }
    this.theme = theme; this.kit = null; this.fade = null; if (!theme) return;
    const s = SONGS[theme]; this.fade = gain(this.ctx, 0, this.out); this.fade.gain.setValueAtTime(0, at); this.fade.gain.linearRampToValueAtTime(s.level, at + 0.6);
    this.tilt = filter(this.ctx, 'lowpass', 18000, 0.5, this.fade); this.kit = new Kit(this.ctx, this.tilt, s.bpm); this.next = at + 0.05; this.n = 0; this.air = false;
    this.fill(at + 0.5);
  }
  /** pose toutes les mesures qui commencent avant `until` */
  fill(until = this.ctx.currentTime + 0.6) {
    if (!this.theme || !this.kit) return;
    const s = SONGS[this.theme], beat = 60 / s.bpm;
    // l'onglet dormait : on reprend maintenant, sans rattraper les mesures perdues
    if (this.next < this.ctx.currentTime) this.next = this.ctx.currentTime + 0.05;
    while (this.next < until) { s.bar(this.n++, this.next, beat, this.kit); this.next += beat * 4; }
  }
  /** En vol, la batterie s'efface et les aigus se voilent : le vent prend la place. */
  float(on: boolean) {
    if (on === this.air || !this.kit || !this.tilt) return; this.air = on; const t = this.ctx.currentTime;
    this.kit.drums.gain.setTargetAtTime(on ? 0.12 : 1, t, on ? 0.12 : 0.04); this.tilt.frequency.setTargetAtTime(on ? 1100 : 18000, t, on ? 0.18 : 0.06);
  }
}
