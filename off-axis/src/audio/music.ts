import { env, filter, gain, hall, hiss, hz, tone, type Ctx } from './synth.ts';

/** Musique originale, écrite pour OFF AXIS et jouée par le code : un morceau pour le menu, un par piste. */
export type Theme = 'menu' | 'bigair' | 'snowpark';
interface Song { bpm: number; level: number; bar(n: number, t: number, beat: number, k: Kit): void }

/** Comment fabriquer un son : toujours à pleine force, au début de `at`. */
type Build = (c: Ctx, at: number, to: AudioNode) => void;
interface Take { at: number; length: number; build: Build }
type Strip = 'kick' | 'snare' | 'clap' | 'hat' | 'rim' | 'bass' | 'pad' | 'pluck' | 'bell' | 'keys' | 'sweep';
/** réglage de chaque instrument : départ vers la réverbération, vers l'écho, place à gauche ou à droite ; `true` pour la batterie */
const MIX: Record<Strip, [number, number, number, boolean?]> = {
  kick: [0, 0, 0, true], snare: [0.22, 0, 0.05, true], clap: [0.35, 0, -0.08, true], hat: [0, 0, 0.28, true], rim: [0.3, 0, -0.3, true],
  bass: [0, 0, 0], pad: [0.8, 0, 0], pluck: [0.35, 0.35, 0.22], bell: [0.7, 0.3, -0.25], keys: [0.3, 0, -0.15], sweep: [0, 0, 0],
};

/**
 * Instruments. Une note n'est calculée qu'une fois, dans une planche de sons ; la jouer ne coûte ensuite presque rien.
 * Sans planche, l'objet ne joue rien : il note seulement ce que le morceau demandera.
 */
class Kit {
  readonly takes = new Map<string, Take>();
  private end = 0;
  drums: GainNode | null = null;
  private ctx: Ctx | null = null; private sheet: AudioBuffer | null = null; private readonly strips = new Map<Strip, AudioNode>();

  /** Branche les instruments sur une sortie, avec leur réverbération et leur écho. */
  plug(ctx: Ctx, out: AudioNode, bpm: number, sheet: AudioBuffer) {
    this.ctx = ctx; this.sheet = sheet; this.strips.clear(); this.drums = gain(ctx, 1, out);
    const room = hall(ctx, 2.2, 0.42); room.connect(gain(ctx, 0.9, out)); const send = gain(ctx, 1, room), d = ctx.createDelay(1.5), back = gain(ctx, 0.36, d); d.delayTime.value = (60 / bpm) * 0.75;
    const dull = filter(ctx, 'lowpass', 2600, 0.5, back); d.connect(dull); d.connect(gain(ctx, 0.5, out)); d.connect(gain(ctx, 0.25, send));
    for (const [name, [wet, echo, pan, drum]] of Object.entries(MIX) as Array<[Strip, (typeof MIX)[Strip]]>) {
      const s = gain(ctx, 1); this.strips.set(name, s);
      if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; s.connect(p); p.connect(drum ? this.drums : out); } else s.connect(drum ? this.drums : out);
      if (wet) s.connect(gain(ctx, wet, send)); if (echo) s.connect(gain(ctx, echo, d));
    }
  }
  /** calcule la planche : tous les sons du morceau, l'un derrière l'autre */
  async record(rate = 44100) {
    const ctx = new OfflineAudioContext(1, Math.ceil((this.end + 0.05) * rate), rate); for (const k of this.takes.values()) k.build(ctx, k.at, ctx.destination);
    return ctx.startRendering();
  }
  private play(strip: Strip, key: string, length: number, t: number, v: number, build: Build) {
    const id = `${strip} ${key}`; let k = this.takes.get(id);
    if (!k) { k = { at: this.end + 0.01, length, build }; this.end = k.at + length; if (!this.sheet) this.takes.set(id, k); else return; }
    if (!this.ctx || !this.sheet) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.sheet; s.connect(gain(this.ctx, v, this.strips.get(strip)!)); s.start(t, k.at, k.length);
  }

  kick(t: number, v = 1, low = 44) { this.play('kick', `${low}`, 0.34, t, v, (c, at, to) => { const g = env(c, at, 0.95, 0.002, 0.3, to), o = tone(c, 'sine', 150, at, 0.34, g); o.frequency.exponentialRampToValueAtTime(low, at + 0.09); hiss(c, at, 0.03).connect(filter(c, 'lowpass', 3000, 0.7, env(c, at, 0.22, 0.001, 0.02, to))); }); }
  snare(t: number, v = 1, tune = 190) { this.play('snare', `${tune}`, 0.2, t, v, (c, at, to) => { hiss(c, at, 0.19).connect(filter(c, 'bandpass', 2300, 0.55, env(c, at, 0.42, 0.001, 0.17, to))); tone(c, 'triangle', tune, at, 0.12, env(c, at, 0.3, 0.001, 0.09, to)).frequency.exponentialRampToValueAtTime(tune * 0.7, at + 0.08); }); }
  clap(t: number, v = 1) { this.play('clap', '', 0.18, t, v, (c, at, to) => { for (const d of [0, 0.011, 0.024]) hiss(c, at + d, 0.15, d * 20).connect(filter(c, 'bandpass', 1500, 1.1, env(c, at + d, 0.24, 0.001, d ? 0.13 : 0.02, to))); }); }
  hat(t: number, v = 1, open = false) { this.play('hat', `${open}`, open ? 0.22 : 0.05, t, v, (c, at, to) => { hiss(c, at, open ? 0.21 : 0.045, 0.9).connect(filter(c, 'highpass', 8200, 0.7, env(c, at, 0.13, 0.001, open ? 0.2 : 0.035, to))); }); }
  rim(t: number, v = 1) { this.play('rim', '', 0.05, t, v, (c, at, to) => { tone(c, 'triangle', 1720, at, 0.045, env(c, at, 0.16, 0.001, 0.03, to)); }); }
  bass(m: number, t: number, len: number, v = 1, bite = 500) { this.play('bass', `${m} ${len.toFixed(2)} ${bite}`, len + 0.03, t, v, (c, at, to) => { const g = env(c, at, 0.4, 0.006, len, to), f = filter(c, 'lowpass', bite, 3, g); f.frequency.setValueAtTime(bite * 1.9, at); f.frequency.exponentialRampToValueAtTime(bite * 0.5, at + len); tone(c, 'sawtooth', hz(m), at, len + 0.02, f); tone(c, 'sine', hz(m), at, len + 0.02, gain(c, 0.9, g)); }); }
  pad(notes: number[], t: number, len: number, v = 1, cut = 900, rise = 0.5) {
    this.play('pad', `${notes} ${cut} ${rise}`, len * 1.18, t, v, (c, at, to) => {
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.055, at + len * rise * 0.6); g.gain.setValueAtTime(0.055, at + len * 0.75); g.gain.linearRampToValueAtTime(0.0001, at + len * 1.17); g.connect(to);
      const f = filter(c, 'lowpass', cut, 0.8, g); f.frequency.setValueAtTime(cut * 0.55, at); f.frequency.linearRampToValueAtTime(cut, at + len * 0.6); f.frequency.linearRampToValueAtTime(cut * 0.6, at + len * 1.15);
      for (const m of notes) for (const d of [-7, 6]) tone(c, 'sawtooth', hz(m), at, len * 1.17, f, d);
    });
  }
  pluck(m: number, t: number, v = 1, len = 0.28, bright = 2600) { this.play('pluck', `${m} ${len} ${bright}`, len + 0.03, t, v, (c, at, to) => { const f = filter(c, 'lowpass', bright, 2, env(c, at, 0.13, 0.003, len, to)); f.frequency.setValueAtTime(bright, at); f.frequency.exponentialRampToValueAtTime(320, at + len); tone(c, 'triangle', hz(m), at, len + 0.02, f); tone(c, 'square', hz(m), at, len + 0.02, gain(c, 0.28, f), 5); }); }
  bell(m: number, t: number, v = 1, len = 1.6) { this.play('bell', `${m} ${len}`, len + 0.03, t, v, (c, at, to) => { const o = tone(c, 'sine', hz(m), at, len + 0.02, env(c, at, 0.1, 0.002, len, to)), i = gain(c, hz(m) * 1.1); i.gain.setValueAtTime(hz(m) * 1.1, at); i.gain.exponentialRampToValueAtTime(1, at + len * 0.4); i.connect(o.frequency); tone(c, 'sine', hz(m) * 3.01, at, len, i); }); }
  /** piano électrique : une note de cloche très courte sous une note ronde */
  keys(notes: number[], t: number, len: number, v = 1) { this.play('keys', `${notes} ${len.toFixed(2)}`, len + 0.06, t, v, (c, begin, to) => { for (const [i, m] of notes.entries()) { const at = begin + i * 0.008, o = tone(c, 'sine', hz(m), at, len + 0.02, env(c, at, 0.15, 0.004, len, to)), d = gain(c, hz(m) * 1.4); d.gain.setValueAtTime(hz(m) * 1.4, at); d.gain.exponentialRampToValueAtTime(hz(m) * 0.12, at + 0.25); d.connect(o.frequency); tone(c, 'sine', hz(m), at, len + 0.02, d); } }); }
  sweep(t: number, len: number, v = 1) { this.play('sweep', len.toFixed(2), len + 0.01, t, v, (c, at, to) => { const g = c.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.09, at + len * 0.95); g.gain.linearRampToValueAtTime(0.0001, at + len); g.connect(to); const f = filter(c, 'bandpass', 500, 1.2, g); f.frequency.setValueAtTime(400, at); f.frequency.exponentialRampToValueAtTime(6500, at + len); hiss(c, at, len).connect(f); }); }
}

/** longueur d'un morceau avant qu'il ne reprenne, en mesures */
const BARS = 64;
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
      for (let s = 0; s < 16; s++) { const lift = s % 4 === 2 && pick(n, s) > 0.55 ? 12 : 0; if (!(calm && s % 2)) k.pluck(c[up[(s + (n % 2) * 4) % 16]] + 12 + lift, t + s * b * 0.25, (s % 4 === 0 ? 1.3 : 0.85) * (full ? 1 : 0.7), 0.2, i < 8 ? 1700 : 2900); }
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
      k.keys(c.slice(1), t, b * 1.7, 1.5);
      if (pick(n, 1) > 0.35) k.keys(c.slice(2), t + b * 1.5 + late, b * 0.5, 0.95);
      if (pick(n, 2) > 0.5) k.keys(c.slice(1, 4), t + b * 3 + late, b * 0.7, 1.1);
      if (i >= 2) {
        if (!break_) { k.kick(t, 0.95, 47); k.kick(t + b * 1.5 + late, 0.6, 47); k.kick(t + b * 2.5 + (n % 2 ? 0 : late), 0.85, 47); }
        k.snare(t + b, 0.95, 205); k.snare(t + b * 3, 1, 205); if (pick(n, 3) > 0.6) k.snare(t + b * 3.75 + late, 0.25, 205);
        for (let s = 0; s < 8; s++) k.hat(t + s * b * 0.5 + (s % 2 ? late : 0), s % 2 ? 0.55 : 0.85, s === 7 && n % 4 === 3);
      }
      const walk: Array<[number, number, number]> = [[0, 0, 0.55], [1.5, 0, 0.25], [2.5, 7, 0.3], [3, 12, 0.22], [3.5, 10, 0.2]];
      for (const [q, up, len] of walk) if (q !== 3 || pick(n, 5) > 0.4) k.bass(c[0] + up, t + q * b + (q % 1 ? late : 0), len, 0.6, 520);
      if (i >= 8 && i < 15) { const riff = [76, 79, 81, 79, 76, 74, 72, 74]; for (let s = 0; s < 8; s++) if (pick(n % 4, s + 40) > 0.55) k.pluck(riff[(s + n) % 8], t + s * b * 0.5 + (s % 2 ? late : 0), 1.35, 0.24, 2100); }
      if (i === 1) k.sweep(t + b * 2, b * 2, 0.6);
    },
  },
};

/** Planches de sons déjà calculées, une par morceau. Le calcul se fait à côté du jeu, sans attendre le premier appui. */
const sheets = new Map<Theme, Promise<{ kit: Kit; sheet: AudioBuffer }>>();
export function prepare(theme: Theme) {
  let s = sheets.get(theme);
  if (!s) {
    // assez de mesures pour entendre toutes les variations du morceau
    const kit = new Kit(), song = SONGS[theme]; for (let n = 0; n < BARS; n++) song.bar(n, 0, 60 / song.bpm, kit);
    s = kit.record().then((sheet) => ({ kit, sheet })); sheets.set(theme, s); s.catch(() => sheets.delete(theme));
  }
  return s;
}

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

  async play(theme: Theme, begin?: number) {
    if (theme === this.theme) return;
    if (this.fade) { const f = this.fade; f.gain.cancelScheduledValues(this.ctx.currentTime); f.gain.setTargetAtTime(0, this.ctx.currentTime, 0.35); setTimeout(() => f.disconnect(), 4500); }
    this.theme = theme; this.kit = null; this.fade = null;
    const { kit, sheet } = await prepare(theme);
    // on a déjà changé d'écran pendant le calcul
    if (this.theme !== theme || this.kit) return;
    const s = SONGS[theme], at = begin ?? this.ctx.currentTime + 0.05; this.fade = gain(this.ctx, 0, this.out); this.fade.gain.setValueAtTime(0, at); this.fade.gain.linearRampToValueAtTime(s.level, at + 0.6);
    this.tilt = filter(this.ctx, 'lowpass', this.air ? 1100 : 18000, 0.5, this.fade); kit.plug(this.ctx, this.tilt, s.bpm, sheet); if (this.air) kit.drums!.gain.value = 0.12;
    this.kit = kit; this.next = at + 0.05; this.n = 0; this.fill(at + 0.5);
  }
  /** pose toutes les mesures qui commencent avant `until` */
  fill(until = this.ctx.currentTime + 0.6) {
    if (!this.theme || !this.kit) return;
    const s = SONGS[this.theme], beat = 60 / s.bpm;
    // l'onglet dormait : on reprend maintenant, sans rattraper les mesures perdues
    if (this.next < this.ctx.currentTime) this.next = this.ctx.currentTime + 0.05;
    while (this.next < until) { s.bar(this.n++ % BARS, this.next, beat, this.kit); this.next += beat * 4; }
  }
  /** En vol, la batterie s'efface et les aigus se voilent : le vent prend la place. */
  float(on: boolean) {
    if (on === this.air) return; this.air = on; if (!this.kit?.drums || !this.tilt) return; const t = this.ctx.currentTime;
    this.kit.drums.gain.setTargetAtTime(on ? 0.12 : 1, t, on ? 0.12 : 0.04); this.tilt.frequency.setTargetAtTime(on ? 1100 : 18000, t, on ? 0.18 : 0.06);
  }
}
