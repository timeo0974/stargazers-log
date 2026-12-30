/** Briques de son : tout est calculé ici, aucun fichier n'est chargé. */
export type Ctx = BaseAudioContext;
export const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

const noises = new WeakMap<Ctx, AudioBuffer>();
/** Deux secondes de souffle blanc, partagées par tous les sons. */
export function noise(ctx: Ctx) {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = b.getChannelData(0); let s = 4242;
    for (let i = 0; i < d.length; i++) { s = (s * 16807) % 2147483647; d[i] = (s / 2147483647) * 2 - 1; }
    noises.set(ctx, b);
  }
  return b;
}
export function hiss(ctx: Ctx, at: number, length: number, offset = 0) {
  const n = ctx.createBufferSource(); n.buffer = noise(ctx); n.loop = true; n.start(at, offset % 2); n.stop(at + length); return n;
}
export function gain(ctx: Ctx, v: number, to?: AudioNode) { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
export function filter(ctx: Ctx, type: BiquadFilterType, f: number, q = 0.7, to?: AudioNode) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; if (to) b.connect(to); return b; }
/** Enveloppe : monte en `a`, redescend en `d` secondes. */
export function env(ctx: Ctx, at: number, peak: number, a: number, d: number, to: AudioNode) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(0.0001, at + a + d); g.connect(to); return g;
}
export function tone(ctx: Ctx, type: OscillatorType, f: number, at: number, length: number, to: AudioNode, cents = 0) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); o.detune.value = cents; o.connect(to); o.start(at); o.stop(at + length); return o;
}
/** Réverbération : un souffle qui s'éteint, différent à gauche et à droite. */
export function hall(ctx: Ctx, seconds: number, bright: number) {
  const n = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c); let s = 99 + c * 777, low = 0;
    for (let i = 0; i < n; i++) { s = (s * 16807) % 2147483647; const t = i / n; low += ((s / 2147483647) * 2 - 1 - low) * (bright * (1 - 0.7 * t)); d[i] = low * (1 - t) ** 2.6; }
  }
  const v = ctx.createConvolver(); v.buffer = b; return v;
}
