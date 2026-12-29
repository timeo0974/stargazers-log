import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import { noise2, rng } from '../course/maths.ts';

/** Bruit périodique, pour des textures qui se répètent sans couture. */
function tileNoise(x: number, y: number, px: number, py: number) {
  const fx = x / px, fy = y / py;
  const a = noise2(x, y), b = noise2(x - px, y), c = noise2(x, y - py), d = noise2(x - px, y - py);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function normalFromHeight(h: Float32Array, n: number, strengthX: number, strengthY: number, extra?: (i: number) => number) {
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      out[i * 4] = Math.max(0, Math.min(255, 128 - dx * strengthX * 127));
      out[i * 4 + 1] = Math.max(0, Math.min(255, 128 - dy * strengthY * 127));
      out[i * 4 + 2] = Math.max(0, Math.min(255, h[i] * 255));
      out[i * 4 + 3] = extra ? extra(i) : 255;
    }
  return out;
}

function finish(data: Uint8Array, n: number, aniso: number) {
  const t = new DataTexture(data, n, n, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/**
 * Neige damée. Une tuile = 1,6 m de large sur 3,2 m de long, 21 stries.
 * Rouge et vert : inclinaison de la normale. Bleu : hauteur. Alpha : grains brillants.
 */
export const CORDUROY = { width: 1.6, length: 3.2, ridges: 21 };
export function corduroy(aniso: number) {
  const n = 512, h = new Float32Array(n * n), r = rng(7);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      const wobble = 0.1 * tileNoise(u * 6, v * 5, 6, 5);
      const phase = (u * CORDUROY.ridges + wobble) % 1;
      // dos arrondi, sillon étroit
      let ridge = Math.pow(Math.abs(Math.sin(Math.PI * phase)), 0.62);
      // la strie s'effrite par endroits
      ridge *= 0.8 + 0.2 * tileNoise(u * 28, v * 22, 28, 22);
      const crumbs = Math.max(0, tileNoise(u * 60, v * 110, 60, 110) - 0.42) * 0.85;
      h[y * n + x] = 0.12 + 0.62 * ridge + crumbs * 0.5 + 0.07 * tileNoise(u * 90, v * 170, 90, 170);
    }
  return finish(normalFromHeight(h, n, 2.6, 1.7, () => (r() > 0.988 ? 160 + r() * 95 : r() * 60)), n, aniso);
}

/** Neige non damée et relief moyen : bosses molles, à grande échelle. */
export function powder(aniso: number) {
  const n = 256, h = new Float32Array(n * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n;
      h[y * n + x] = 0.5 + 0.3 * tileNoise(u * 6, v * 6, 6, 6) + 0.14 * tileNoise(u * 15, v * 15, 15, 15) + 0.07 * tileNoise(u * 38, v * 38, 38, 38);
    }
  return finish(normalFromHeight(h, n, 5, 5), n, aniso);
}

/** Maille de filet bleue, avec un ourlet en haut et en bas. */
export function netTexture(aniso: number) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 128);
  g.strokeStyle = 'rgba(28,74,190,.95)';
  g.lineWidth = 2.6;
  g.beginPath();
  for (let i = -128; i <= 256; i += 16) {
    g.moveTo(i, 0); g.lineTo(i + 128, 128);
    g.moveTo(i + 128, 0); g.lineTo(i, 128);
  }
  g.stroke();
  g.fillStyle = 'rgb(30,84,214)';
  g.fillRect(0, 0, 256, 9);
  g.fillRect(0, 121, 256, 7);
  const t = new CanvasTexture(c);
  t.wrapS = RepeatWrapping;
  t.anisotropy = aniso;
  t.colorSpace = SRGBColorSpace;
  return t;
}
