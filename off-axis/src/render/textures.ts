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

/**
 * Anciennes traces d'un park en fin de journée, vues de dessus : 32 m de large, 128 m de long, raccord en boucle.
 * Gris moyen = neige intacte ; plus sombre = fond de trace ; plus clair = bourrelet.
 */
export function oldTracks(aniso: number) {
  const W = 1024, H = 4096, c = document.createElement('canvas'), r = rng(77);
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true })!, px = W / 32;
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, W, H);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const path = (f: (s: number) => number, a: number, b: number, off: number, width: number, style: string) => {
    g.strokeStyle = style; g.lineWidth = Math.max(1, width * px);
    for (const lap of [-128, 0, 128]) {
      g.beginPath();
      for (let s = a; s <= b; s += 1) { const e = 0.5, m = (f(s + e) - f(s - e)), l = Math.hypot(1, m), x = (f(s) + (off / l) + 16) * px, y = (s + lap - (off * m) / l) * px; if (s === a) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
    }
  };
  const runs = 66;
  for (let i = 0; i < runs; i++) {
    // la plupart visent une des deux lignes, quelques-unes traversent toute la piste
    const wild = r() < 0.34, home = (r() < 0.5 ? -4.5 : 4.5) + (r() - 0.5) * (wild ? 14 : 5.5), a = r() * 128, len = wild ? 24 + r() * 60 : 40 + r() * 86;
    const w1 = 0.9 + r() * 3.4, p1 = r() * 6.28, k1 = (Math.PI * 2) / (18 + r() * 44), lean = wild ? (r() - 0.5) * 0.36 : (r() - 0.5) * 0.06;
    const f = (s: number) => home + w1 * Math.sin((s - a) * k1 + p1) + lean * (s - a - len / 2);
    const edge = 0.3 + r() * 0.5, gap = 0.13 + r() * 0.09, fresh = 0.2 + 0.8 * r() ** 2.2;
    if (r() < 0.2) {
      // dérapage : une large bande raclée, bourrelet d'un côté
      const wide = 0.7 + r() * 0.9, b = a + 5 + r() * 9;
      path(f, a, b, 0, wide, `rgba(98,98,98,${0.3 * fresh})`); path(f, a, b, wide / 2, 0.14, `rgba(214,214,214,${0.7 * fresh})`);
      continue;
    }
    for (const side of [-gap, gap]) {
      path(f, a, a + len, side + 0.07, 0.075, `rgba(196,196,196,${edge * fresh})`);
      path(f, a, a + len, side - 0.07, 0.075, `rgba(196,196,196,${edge * fresh})`);
      path(f, a, a + len, side, 0.095, `rgba(70,70,70,${0.62 * fresh})`);
    }
  }
  // rouge et vert : pente en travers et en long, bleu : hauteur. Une seule lecture suffit au rendu
  const src = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4), at = (x: number, y: number) => src[(((y + H) % H) * W + Math.min(W - 1, Math.max(0, x))) * 4];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    out[i] = 128 + (at(x + 1, y) - at(x - 1, y)) / 2; out[i + 1] = 128 + (at(x, y + 1) - at(x, y - 1)) / 2; out[i + 2] = at(x, y); out[i + 3] = 255;
  }
  const t = new DataTexture(out, W, H, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
