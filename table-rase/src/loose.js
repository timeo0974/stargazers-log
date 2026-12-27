// Les blocs en l'air : ils retombent mollement sur le relief, puis filent dans la poche du joueur.
import { G, rand, lerp, on } from './state.js';
import { g, BH, TYPES, under } from './grid.js';
import { loose as R, colorAt, LCAP, eye, cam } from './gfx.js';
import { SND } from './audio.js';
const N = 2600, F = () => new Float32Array(N);
export const L = { n: 0, x: F(), y: F(), z: F(), vx: F(), vy: F(), vz: F(), qx: F(), qy: F(), qz: F(), qw: F(), wx: F(), wy: F(), wz: F(), t: F(), age: F(), life: F(), sx: F(), sy: F(), sz: F(), a: F(), b: F(), mode: new Uint8Array(N), ty: new Uint8Array(N), kind: new Uint8Array(N), id: new Int32Array(N), ref: new Array(N) };
const KEYS = Object.keys(L).filter(k => k !== 'n'), cnt = new Int32Array(TYPES.length);
export const target = { x: 0, y: 0, z: 0, hit: null };
/** mode : 0 libre, 1 vole vers le compteur, 2 aspirée vers ref, 3 prise dans une tornade (ref). */
export function launch(i, x, y, z, vx, vy, vz, spin = 8, life = .7, mode = 0, ref = null) {
  const t = g.ty[i]; if (L.n >= N || cnt[t] >= LCAP) { target.hit?.(1, x, y, z, true); return false; } cnt[t]++; const k = L.n++;
  L.x[k] = x; L.y[k] = y; L.z[k] = z; L.vx[k] = vx; L.vy[k] = vy; L.vz[k] = vz; L.qx[k] = L.qy[k] = L.qz[k] = 0; L.qw[k] = 1; L.wx[k] = rand(-spin, spin); L.wy[k] = rand(-spin, spin); L.wz[k] = rand(-spin, spin); L.t[k] = L.age[k] = 0; L.life[k] = life; L.mode[k] = mode; L.ty[k] = t; L.kind[k] = g.kind[i]; L.id[k] = g.col[i]; L.ref[k] = ref; L.a[k] = rand(6.283); L.b[k] = rand(); if (mode === 1) fly(k); else if (mode === 3) { L.sy[k] = 0; L.sz[k] = y; } return true;
}
const fly = k => { L.mode[k] = 1; L.sx[k] = L.x[k]; L.sy[k] = L.y[k]; L.sz[k] = L.z[k]; L.t[k] = 0; L.life[k] = rand(.42, .66); L.vx[k] = rand(-1, 1); L.vy[k] = rand(.6, 1.3); };
const kill = k => { cnt[L.ty[k]]--; const l = --L.n; if (k !== l) for (const q of KEYS) L[q][k] = L[q][l]; L.ref[l] = null; };
export function releaseRef(r, f) { for (let k = 0; k < L.n; k++) if (L.ref[k] === r) { L.ref[k] = null; L.mode[k] = 0; L.t[k] = 0; L.life[k] = rand(.25, .8); f?.(k); } }
/** La fenêtre glisse : les blocs en l'air restent où ils sont dans le monde. (En mode 3, sz est une hauteur.) */
on('shift', d => { for (let k = 0; k < L.n; k++) { L.x[k] -= d.x; L.z[k] -= d.z; if (L.mode[k] === 1) { L.sx[k] -= d.x; L.sz[k] -= d.z; } } target.x -= d.x; target.z -= d.z; });
export function clearLoose() { L.n = 0; cnt.fill(0); L.ref.fill(null); }
export function updLoose(dt) {
  const { W, D } = g, W2 = W / 2, D2 = D / 2; let knocks = 0, kx = 0, kz = 0, kv = 0;
  if (dt > 0) for (let k = L.n - 1; k >= 0; k--) {
    const m = L.mode[k]; L.t[k] += dt; L.age[k] += dt;
    if (m === 1) { const q = L.t[k] / L.life[k]; if (q >= 1) { const x = L.x[k], y = L.y[k], z = L.z[k]; kill(k); target.hit?.(1, x, y, z); continue; } const e = q * q * (2.2 - 1.2 * q), u = 1 - e, s = Math.sin(q * 3.1416), w = Math.hypot(target.x - L.sx[k], target.z - L.sz[k]) * .16; L.x[k] = L.sx[k] * u + target.x * e + L.vx[k] * w * s; L.y[k] = L.sy[k] * u + target.y * e + L.vy[k] * 3 * s; L.z[k] = L.sz[k] * u + target.z * e; }
    else if (m === 0) {
      { const q = Math.exp(-1.5 * dt); L.vx[k] *= q; L.vz[k] *= q; L.vy[k] = L.vy[k] * Math.exp(-.8 * dt) - 34 * dt; } let x = L.x[k] + L.vx[k] * dt, y = L.y[k] + L.vy[k] * dt, z = L.z[k] + L.vz[k] * dt; const a = Math.floor(x + W2), b = Math.floor(z + D2);
      if (a >= 0 && b >= 0 && a < W && b < D) { const u = under(x, z, L.y[k] + .25), h = u + .55; if (u < 0 || y < h) { if (u >= 0) { const v = -L.vy[k]; y = h; if (v > 6) { L.vy[k] = v * rand(.05, .16); knocks++; if (v > kv) { kv = v; kx = x; kz = z; } L.wx[k] *= -.6; L.wz[k] *= .6; } else { L.vy[k] = 0; const f = Math.exp(-14 * dt); L.wx[k] *= f; L.wy[k] *= f; L.wz[k] *= f; L.qx[k] *= f; L.qz[k] *= f; } L.vx[k] *= .72; L.vz[k] *= .72; } else { x = L.x[k]; z = L.z[k]; L.vx[k] *= -.45; L.vz[k] *= -.45; if (under(x, z, y + .25) < 0) { y = L.y[k]; L.vy[k] *= -.3; } } } }
      L.x[k] = x; L.y[k] = y; L.z[k] = z; if (L.t[k] > L.life[k] || y < -26) fly(k);
    } else if (m === 2) {
      const r = L.ref[k]; if (!r || r.dead) { L.mode[k] = 0; L.t[k] = 0; L.life[k] = .5; continue; } const dx = r.x - L.x[k], dy = r.y - L.y[k], dz = r.z - L.z[k], d = Math.hypot(dx, dy, dz) || 1; if (d < r.eat || L.t[k] > 3.5) { r.n = (r.n || 0) + 1; const x = L.x[k], y = L.y[k], z = L.z[k]; kill(k); r.on?.(x, y, z); target.hit?.(1, x, y, z, true); continue; }
      const f = r.f * Math.min(1, L.t[k] * 3 + .25), sw = r.sw / Math.sqrt(d + 1); L.vx[k] += (dx / d * f - dz / d * f * sw) * dt; L.vy[k] += (dy / d * f + (L.t[k] < .12 ? 30 : 0)) * dt; L.vz[k] += (dz / d * f + dx / d * f * sw) * dt; const q = Math.exp(-r.drag * dt); L.vx[k] *= q; L.vy[k] *= q; L.vz[k] *= q; L.x[k] += L.vx[k] * dt; L.y[k] += L.vy[k] * dt; L.z[k] += L.vz[k] * dt; if (L.y[k] < .5) { L.y[k] = .5; L.vy[k] = Math.abs(L.vy[k]); }
    } else {
      const r = L.ref[k]; if (!r || r.dead) { L.mode[k] = 0; L.t[k] = 0; L.life[k] = .5; continue; } L.sy[k] += (7 + L.b[k] * 7) * dt; const h = L.sy[k], rr = (1.6 + h * .3) * (.75 + L.b[k] * .5), sp = 9.5 - Math.min(5, h * .22); L.a[k] += sp * dt; const q = 1 - Math.exp(-9 * dt), X = r.x + Math.cos(L.a[k]) * rr + r.lx * h, Z = r.z + Math.sin(L.a[k]) * rr + r.lz * h, Y = L.sz[k] + h; const ox = L.x[k], oz = L.z[k]; L.x[k] = lerp(ox, X, q); L.y[k] = lerp(L.y[k], Y, q); L.z[k] = lerp(oz, Z, q); if (h > 17 + L.b[k] * 5) { L.mode[k] = 0; L.t[k] = 0; L.life[k] = rand(.15, .55); L.vx[k] = (L.x[k] - ox) / dt * .7; L.vz[k] = (L.z[k] - oz) / dt * .7; L.vy[k] = 9; }
    }
    // rotation
    const wx = L.wx[k], wy = L.wy[k], wz = L.wz[k]; if (wx || wy || wz) { const h = dt * .5; let a = L.qx[k], b = L.qy[k], c = L.qz[k], d = L.qw[k]; const na = a + (wx * d + wy * c - wz * b) * h, nb = b + (wy * d + wz * a - wx * c) * h, nc = c + (wz * d + wx * b - wy * a) * h, nd = d - (wx * a + wy * b + wz * c) * h, l = 1 / Math.sqrt(na * na + nb * nb + nc * nc + nd * nd); L.qx[k] = na * l; L.qy[k] = nb * l; L.qz[k] = nc * l; L.qw[k] = nd * l; }
  }
  if (knocks) SND.rattle(knocks, kv, kx, kz);
  R.begin(); for (let k = 0; k < L.n; k++) { let s = 1; if (L.mode[k] === 1) { const q = L.t[k] / L.life[k]; s = cam.fp > .5 ? (q < .12 ? 1 + q : lerp(1.1, .12, Math.min(1, (q - .12) / .8))) : q < .15 ? 1 + q * 1.4 : lerp(1.2, .3, (q - .15) / .85); } else if (L.mode[k] === 2) { const r = L.ref[k]; if (r) { const d = Math.hypot(r.x - L.x[k], r.y - L.y[k], r.z - L.z[k]); s = Math.min(1, .25 + d / (r.eat * 4)); } } if (cam.fp > .5) { const e = Math.hypot(L.x[k] - eye.x, L.y[k] - eye.y, L.z[k] - eye.z); if (e < 8.5) s *= Math.max(.05, Math.min(1, (e - .6) / 7.9)); } R.put(L.ty[k], L.x[k], L.y[k], L.z[k], s, L.qx[k], L.qy[k], L.qz[k], L.qw[k], colorAt(L.id[k]), L.kind[k] + Math.min(.89, L.age[k] * 1.9)); } R.end();
}
