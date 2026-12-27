// Petites fonctions communes : hasard reproductible, bruit, interpolation.
export const TAU = Math.PI * 2;
export const borne = (v, a, b) => v < a ? a : v > b ? b : v;
export const mel = (a, b, t) => a + (b - a) * t;
export const lisse = (a, b, x) => { const t = borne((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const vers = (a, b, vitesse, dt) => mel(b, a, Math.exp(-vitesse * dt));
export const ecartAngle = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const versAngle = (a, b, vitesse, dt) => a + ecartAngle(a, b) * (1 - Math.exp(-vitesse * dt));
export function hasard(graine) {
  let s = graine | 0;
  return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const h2 = (x, z) => { let n = Math.imul(x, 374761393) + Math.imul(z, 668265263) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967296; };
export function bruit(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), u = x - xi, v = z - zi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mel(mel(h2(xi, zi), h2(xi + 1, zi), a), mel(h2(xi, zi + 1), h2(xi + 1, zi + 1), a), b);
}
export const fbm = (x, z, n = 4) => { let s = 0, a = .5, t = 0; for (let i = 0; i < n; i++) { s += a * bruit(x, z); t += a; a *= .5; x = x * 2.03 + 17.1; z = z * 2.03 + 9.7; } return s / t; };
