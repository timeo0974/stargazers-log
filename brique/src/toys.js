// Jouets et préfabriqués du mode libre.
import { G, rand } from './state.js';
import { house, frame, column, container, COLS, barrel, crates, PILE, carousel, tree } from './kit.js';
import { car } from './chapters.js';
import { rope, spawn, list } from './blocks.js';
import { aim } from './cam.js';
import { SND } from './audio.js';
import { save } from './save.js';
import { FX } from './fx.js';
let k = 0;
const T = (id, name, sub, ch, r, f) => ({ id, name, sub, ch, r, get ok() { return !!save.ch[ch - 1]?.done; }, make(p, yaw) { if (list.size > 1000) { SND.bad(); G.hint?.('full'); return; } G.level.live(L => { L.grp = 'jouet' + ++k; f(L, p, yaw); L.grp = null; }); } });
const snap = p => ({ x: Math.round(p.x), y: p.y, z: Math.round(p.z) });
const up = (L, p, f) => { const n = L.specs.length; f(); for (let i = n; i < L.specs.length; i++) L.specs[i].y += p.y; };
export const TOYS = [
  T('caisses', 'Pile de caisses', '6 blocs', 1, 1.6, (L, p) => up(L, p, () => crates(L, p.x, p.z, PILE))),
  T('dominos', 'Dominos', '14 pièces', 1, 2, (L, p, yaw) => up(L, p, () => { const dx = -Math.sin(yaw), dz = -Math.cos(yaw); for (let i = 0; i < 14; i++) { const b = Math.sin(i * .42) * .9; L.add({ m: 'bois', x: p.x + dx * i * .95 + dz * b, y: 1.1, z: p.z + dz * i * .95 - dx * b, w: 1.1, h: 2.2, d: .34, ry: yaw, c: COLS[i % 5], g: L.grp }); } })),
  T('maison', 'Maison', 'Brique', 1, 4, (L, p) => { p = snap(p); up(L, p, () => house(L, p.x, p.z, 6, 6, 4, { roof: 'pignon', op: [{ s: 's', at: 0, w: 2, r0: 0, r1: 2, f: 'porte' }, { s: 'e', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }, { s: 'w', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }] })); }),
  T('manege', 'Manège', 'Il tourne', 1, 4, (L, p) => { if (Math.abs(p.y) > .6) return; carousel(L, p.x, p.z); }),
  T('voiture', 'Voiture', 'Frappe-la pour rouler', 2, 1.8, (L, p, yaw) => { const c = car(L, p.x, p.z, yaw + Math.PI, COLS[k % 5], p.y); c.st.go(4); }),
  T('conteneurs', 'Conteneurs', '4 étages', 2, 3, (L, p) => { p = snap(p); up(L, p, () => { for (let i = 0; i < 4; i++) container(L, p.x, i * 2.2, p.z, COLS[i % 5], i % 2); }); }),
  T('phare', 'Phare', 'Béton', 2, 2.2, (L, p) => up(L, p, () => { const t = column(L, 'beton', p.x, p.z, 1.9, 7, 1.6, { taper: .1, c: [0xe8553a, 0xfff6e8] }); L.ball('or', p.x, t, p.z, .5); })),
  T('baril', 'Barils', 'Explosifs', 3, 1.4, (L, p) => { for (const [a, b, c] of [[-.5, 0, 0], [.5, 0, 0], [0, 0, .9], [0, 1.15, .3]]) barrel(L, p.x + a, p.z + c, p.y + b); }),
  T('cheminee', 'Cheminée', '14 m', 3, 1.8, (L, p) => up(L, p, () => column(L, 'brique', p.x, p.z, 1.5, 9, 1.5, { taper: .06, c: [0xb24a38, 0xa24232, 0xe8d8c4] }))),
  T('tour', 'Tour', '6 étages', 4, 3, (L, p) => up(L, p, () => frame(L, p.x, p.z, 4.2, 6, { c: [COLS[k % 5], 0xe9ddd0] }))),
  T('gratteciel', 'Gratte-ciel', '12 étages', 4, 3, (L, p) => up(L, p, () => frame(L, p.x, p.z, 4.6, 12, { p: .9, glass: 1, c: [COLS[k % 5], 0xe9ddd0] }))),
  T('ballons', 'Ballons', 'Soulèvent ce que tu vises', 4, 1, (L, p) => { const o = aim.obj, t = o && !o.fixed && o.blk ? o : null, S = [], c = t ? null : L.box('bois', p.x, p.y, p.z, 1, 1, 1); for (let i = 0; i < 3; i++) S.push(L.add({ m: 'caoutchouc', s: 'ball', x: p.x + (i - 1) * .9, y: p.y + 3.6 + (i % 2) * .8, z: p.z + (i % 2) * .6, w: 1.15, h: 1.15, d: 1.15, c: COLS[(k + i) % 5], hp: 6, mk: .12, noScore: true, g: null })); L.after(() => { const b = t || c.ref; if (!b || b.dead) return; for (const s of S) s.ref && rope(b, { x: b.x, y: b.y + b.h / 2, z: b.z }, s.ref, { x: s.ref.x, y: s.ref.y - .57, z: s.ref.z }, 1, { thick: .03, color: 0xffffff }); }); L.tick(dt => { for (const s of S) { const b = s.ref; if (!b || b.dead) continue; const v = b.body.linvel(); b.body.applyImpulse({ x: -v.x * b.mass * dt * 1.5, y: dt * (G.lowGrav ? 12 : 30) * (b.y > 26 ? .2 : 1), z: -v.z * b.mass * dt * 1.5 }, true); } }); }),
  T('trampoline', 'Trampoline', 'Caoutchouc', 5, 2, (L, p) => up(L, p, () => L.box('caoutchouc', p.x, 0, p.z, 4, .6, 4))),
  T('temple', 'Temple', 'Pierre', 5, 4, (L, p) => { p = snap(p); up(L, p, () => { for (const a of [-3, -1, 1, 3]) for (const b of [-2, 2]) L.cyl('pierre', p.x + a, 0, p.z + b, .5, 3.6, { c: 0xe6dfd2 }); L.box('pierre', p.x, 3.6, p.z - 2, 8, .6, 1.6, { c: 0xe6dfd2 }); L.box('pierre', p.x, 3.6, p.z + 2, 8, .6, 1.6, { c: 0xe6dfd2 }); L.box('pierre', p.x, 4.2, p.z, 8.6, .5, 6, { c: 0xd8cfc0 }); for (let i = 0; i < 3; i++) L.box('pierre', p.x, 4.7 + i * .7, p.z, 7 - i * 2.2, .7, 5.4, { c: 0xe6dfd2 }); }); }),
  T('lingots', 'Pyramide d’or', 'Ça rapporte', 6, 3, (L, p) => up(L, p, () => { for (let r = 0; r < 5; r++) for (let i = 0; i < 5 - r; i++) L.box('or', p.x + (i - (4 - r) / 2) * 1.05, r * .6, p.z, 1, .6, 1.8); })),
  T('arbres', 'Bosquet', '3 arbres', 1, 2.4, (L, p) => { tree(L, p.x - 1.6, p.z, 1, { y: p.y }); tree(L, p.x + 1.6, p.z + .6, 1.2, { y: p.y }); tree(L, p.x + .1, p.z - 2.2, .9, { y: p.y }); }),
];
