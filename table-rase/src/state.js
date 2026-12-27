// État partagé, petits outils de calcul, sauvegarde.
export const G = { mode: 'boot', t: 0, dt: 0, rdt: 0, hit: 0, slow: 1, slowT: 0, combo: 0, comboT: 0, comboMax: 0, manual: false };
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, rand = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const num = v => Math.floor(v).toLocaleString('fr-FR').replace(/\u202f/g, ' ');
const L = {}; export const on = (e, f) => { (L[e] ||= []).push(f); }, emit = (e, a) => { for (const f of L[e] || []) f(a); };

/** Très grands nombres en court : 12 400, 1,24 M, 3,1 Md. */
export const court = v => { const f = (k, u, d) => (Math.floor(v / k * 10 ** d) / 10 ** d).toLocaleString('fr-FR') + ' ' + u; return v < 1e4 ? num(v) : v < 1e6 ? f(1e3, 'k', v < 1e5 ? 1 : 0) : v < 1e9 ? f(1e6, 'M', v < 1e7 ? 2 : v < 1e8 ? 1 : 0) : f(1e9, 'Md', v < 1e10 ? 2 : 1); };

/* ---------- actions différées, en temps de jeu ---------- */
/** x, z : lieu de l'action. Il suit la fenêtre quand elle glisse, et f le reçoit à jour. Une action peut vider la file (nouvelle partie). */
const Q = []; export const later = (s, f, x = 0, z = 0) => { Q.push({ t: G.t + s, f, x, z }); };
export const runLater = () => { for (let i = Q.length - 1; i >= 0; i--) if (Q[i]?.t <= G.t) { const q = Q[i]; Q[i] = Q[Q.length - 1]; Q.pop(); q.f(q.x, q.z); } };
export const clearLater = () => { Q.length = 0; }; on('shift', d => { for (const q of Q) { q.x -= d.x; q.z -= d.z; } });

/* ---------- sauvegarde : l'essentiel d'un côté, une petite clé par parcelle entamée de l'autre ---------- */
const KEY = 'tablerase.v2', PK = KEY + '.p.', DEF = () => ({ v: 2, coins: 0, total: 0, n: 0, tools: { main: [0, 0] }, evo: {}, eq: {}, rob: [0, 0, 0], sk: {}, album: {}, parc: 0, pos: null, best: 0, t: 0, cur: 'main', seen: {}, hist: null, set: { sfx: .9, mus: .5, vib: 2, shake: 1, look: 1 } });
export let save = DEF(); let mem = false; /** Parcelles entamées : adresse → « blocs restants:bits », ou « 0 » quand elle est vide. */ export const parts = new Map(); const todo = new Set();
export function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'), d = DEF(); if (s?.v === 2) save = { ...d, ...s, set: { ...d.set, ...s.set } }; else { const o = JSON.parse(localStorage.getItem('tablerase.v1') || 'null'); if (o?.set) { save.set = { ...d.set, ...o.set, vib: o.set.vib === false ? 0 : 2 }; if (o.total) save.seen.v1 = 1; } } for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PK)) parts.set(k.slice(PK.length), localStorage.getItem(k)); } } catch { mem = true; }
}
export const setPart = (k, v) => { parts.set(k, v); todo.add(k); emit('part', k); };
/** Oublie ce qui a été cassé dans une parcelle. */
export const jette = k => { if (!parts.delete(k)) return; todo.delete(k); try { localStorage.removeItem(PK + k); } catch { } emit('part', k); };
/** Reprend une partie gardée ailleurs : s la progression, p ses parcelles entamées. Les réglages de cet appareil restent. */
export function adopte(s, p) { const d = DEF(), set = save.n ? save.set : { ...d.set, ...s.set }; if (!mem) try { for (const k of parts.keys()) if (!p.has(k)) localStorage.removeItem(PK + k); } catch { } save = { ...d, ...s, set }; parts.clear(); todo.clear(); for (const [k, v] of p) { parts.set(k, v); todo.add(k); } store(); }
export function store() { if (mem) return; const s = JSON.stringify(save); try { localStorage.setItem(KEY, s); } catch { if (!place(s)) return; } try { for (const k of todo) { localStorage.setItem(PK + k, parts.get(k)); todo.delete(k); } } catch { } } // mémoire pleine : la progression passe d'abord, les parcelles ensuite
/** Mémoire pleine : oublie des parcelles entamées (leurs blocs reviennent) jusqu'à ce que la progression tienne. */
function place(s) { const L = [...parts].filter(([, v]) => v[0] !== '0').map(([k]) => k); for (let q = 0; q < L.length; q += 12) { for (const k of L.slice(q, q + 12)) { try { localStorage.removeItem(PK + k); } catch { } todo.delete(k); } try { localStorage.setItem(KEY, s); return true; } catch { } } return false; }
export function wipe() { const { set, ep = 0 } = save; save = DEF(); save.set = set; save.ep = ep + 1; if (!mem) try { for (const k of parts.keys()) localStorage.removeItem(PK + k); } catch { } parts.clear(); todo.clear(); store(); emit('efface'); }
/** Tableau de bits compact pour retenir les blocs déjà enlevées. */
export const pack = (n, f) => { const b = new Uint8Array(Math.ceil(n / 8)); for (let i = 0; i < n; i++) if (f(i)) b[i >> 3] |= 1 << (i & 7); let s = ''; for (const v of b) s += String.fromCharCode(v); return btoa(s); };
export const unpack = s => { const r = atob(s), b = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return i => b[i >> 3] >> (i & 7) & 1; };
