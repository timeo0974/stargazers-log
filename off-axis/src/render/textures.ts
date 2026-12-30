import { CanvasTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import { hash2, rng } from '../course/maths.ts';

/**
 * Bruit périodique, pour des textures qui se répètent sans couture : `n` × `n` valeurs couvrant `px` × `py` mailles.
 * C'est `noise2` fondu avec lui-même, décalé d'une période. Les quatre bruits partagent leurs poids :
 * les seize nombres tirés au sort d'une maille ne sont calculés qu'une fois pour tous les pixels qu'elle contient.
 */
export function tileNoise(n: number, px: number, py: number) {
  const out = new Float32Array(n * n), h = new Float64Array(16), ease = (f: number) => f * f * f * (f * (f * 6 - 15) + 10);
  for (let y = 0; y < n; y++) {
    const v = (y / n) * py, iy = Math.floor(v), uy = ease(v - iy), fy = y / n, sy = fy * fy * (3 - 2 * fy);
    for (let x = 0, cell = -1; x < n; x++) {
      const u = (x / n) * px, ix = Math.floor(u), ux = ease(u - ix), fx = x / n, sx = fx * fx * (3 - 2 * fx);
      if (ix !== cell) {
        cell = ix;
        for (let k = 0; k < 4; k++) { const cx = ix - (k & 1) * px, cy = iy - (k >> 1) * py; h[k * 4] = hash2(cx, cy); h[k * 4 + 1] = hash2(cx + 1, cy); h[k * 4 + 2] = hash2(cx, cy + 1); h[k * 4 + 3] = hash2(cx + 1, cy + 1); }
      }
      const at = (k: number) => { const a = h[k], b = h[k + 1], c = h[k + 2], d = h[k + 3]; return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy; };
      out[y * n + x] = ((at(0) * (1 - sx) + at(4) * sx) * (1 - sy) + (at(8) * (1 - sx) + at(12) * sx) * sy) * 2 - 1;
    }
  }
  return out;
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
  const n = 512, h = new Float32Array(n * n), r = rng(7), sway = tileNoise(n, 6, 5), worn = tileNoise(n, 28, 22), grit = tileNoise(n, 60, 110), dust = tileNoise(n, 90, 170);
  for (let y = 0, i = 0; y < n; y++)
    for (let x = 0; x < n; x++, i++) {
      const phase = ((x / n) * CORDUROY.ridges + 0.1 * sway[i]) % 1;
      // dos arrondi, sillon étroit
      let ridge = Math.pow(Math.abs(Math.sin(Math.PI * phase)), 0.62);
      // la strie s'effrite par endroits
      ridge *= 0.8 + 0.2 * worn[i];
      const crumbs = Math.max(0, grit[i] - 0.42) * 0.85;
      h[i] = 0.12 + 0.62 * ridge + crumbs * 0.5 + 0.07 * dust[i];
    }
  return finish(normalFromHeight(h, n, 2.6, 1.7, () => (r() > 0.988 ? 160 + r() * 95 : r() * 60)), n, aniso);
}

/** Neige non damée et relief moyen : bosses molles, à grande échelle. */
export function powder(aniso: number) {
  const n = 256, wide = tileNoise(n, 6, 6), mid = tileNoise(n, 15, 15), fine = tileNoise(n, 38, 38), h = wide.map((v, i) => 0.5 + 0.3 * v + 0.14 * mid[i] + 0.07 * fine[i]);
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
  /** points d'une trace, tous les mètres : place, puis direction du côté */
  const spots = new Float32Array(4 * 200);
  let count = 0, low = 0, high = 0;
  const follow = (f: (s: number) => number, a: number, b: number) => {
    count = 0; low = a; high = b;
    for (let s = a; s <= b; s += 1) { const m = f(s + 0.5) - f(s - 0.5), l = Math.hypot(1, m), o = count++ * 4; spots[o] = f(s) + 16; spots[o + 1] = s; spots[o + 2] = 1 / l; spots[o + 3] = -m / l; }
  };
  const path = (off: number, width: number, style: string) => {
    g.strokeStyle = style; g.lineWidth = Math.max(1, width * px);
    // la tuile se répète : une trace qui sort en bas rentre en haut
    for (const lap of [-128, 0, 128]) {
      if (high + lap < -2 || low + lap > 130) continue;
      g.beginPath();
      for (let i = 0; i < count; i++) { const o = i * 4, x = (spots[o] + off * spots[o + 2]) * px, y = (spots[o + 1] + lap + off * spots[o + 3]) * px; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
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
      follow(f, a, b); path(0, wide, `rgba(98,98,98,${0.3 * fresh})`); path(wide / 2, 0.14, `rgba(214,214,214,${0.7 * fresh})`);
      continue;
    }
    follow(f, a, a + len);
    for (const side of [-gap, gap]) {
      path(side + 0.07, 0.075, `rgba(196,196,196,${edge * fresh})`);
      path(side - 0.07, 0.075, `rgba(196,196,196,${edge * fresh})`);
      path(side, 0.095, `rgba(70,70,70,${0.62 * fresh})`);
    }
  }
  // rouge et vert : pente en travers et en long, bleu : hauteur. Une seule lecture suffit au rendu
  const src = new Uint32Array(g.getImageData(0, 0, W, H).data.buffer), out = new Uint8Array(W * H * 4), px4 = new Uint32Array(out.buffer);
  for (let y = 0; y < H; y++) {
    const o = y * W, above = ((y + H - 1) % H) * W, below = ((y + 1) % H) * W;
    let left = src[o] & 255, here = left;
    for (let x = 0; x < W; x++) {
      const right = x + 1 < W ? src[o + x + 1] & 255 : here;
      px4[o + x] = (128 + (right - left) / 2) | ((128 + ((src[below + x] & 255) - (src[above + x] & 255)) / 2) << 8) | (here << 16) | 0xff000000;
      left = here; here = right;
    }
  }
  const t = new DataTexture(out, W, H, RGBAFormat);
  t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
