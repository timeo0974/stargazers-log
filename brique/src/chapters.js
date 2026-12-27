// Les six quartiers et les cartes du mode libre.
import * as THREE from 'three';
import { G, rand } from './state.js';
import { hinge, rope, glue, spawn, remove, list, structs, damage } from './blocks.js';
import { house, deck, gable, frame, column, tree, lamp, stall, crates, PILE, barrel, container, COLS, carousel, boat, ring, workbench, trim } from './kit.js';
import { gearGeo } from './level.js';
import { pico, part, meshOf } from './pico.js';
import { SND } from './audio.js';
import { FX } from './fx.js';

const QX = { x: .70710678, y: 0, z: 0, w: .70710678 }, QZ = { x: 0, y: 0, z: .70710678, w: .70710678 };
const near = (x, y, z, r, ry = 1.6) => Math.hypot(pico.x - x, pico.z - z) < r && Math.abs(pico.y - .95 - y) < ry;
const coreStep = (L, i, t, s) => ({ t, s, at: () => L.cores[i], ok: () => L.cores[i].got });
const DAY = 0xfff1d6;

/* ---------- 1. Place du Marché ---------- */
const marche = {
  id: 'marche', name: 'La Place du Marché', short: 'Marché', mood: 'marche', seed: 3, spawn: [0, 0, 17], yaw: 0, stock: 6, board: [-23, 23, -25, 21],
  theme: { sky: ['#5f9fb0', '#ffdca6', '#a3683f'], fog: '#efc995', fogN: 46, fogF: 150, sun: '#ffe3b3', sunI: 3.1, hemi: ['#fff3da', '#a7764e'], hemiI: 1.15, dir: [.55, .85, .5], bokeh: 0xffc77a },
  shots: [[[26, 15, 28], [10, 9, 25], [0, 3, 2]], [[-6, 5.5, 19], [-3, 7, 14.5], [-13, 3.2, 8]], [[12, 12, 0], [5, 9, -4], [0, 9, -18]]],
  start: ['marteau'], mats: ['bois', 'brique'],
  make(L) {
    workbench(L); trim(L, -23, 23, -25, 21); L.ground(-23, 23, -10, 21, 0, 'pave'); L.ground(-23, 23, -25, -10, 4, 'pave', { th: 7, c: 0xd9cbb0 });
    L.ground(-22, -9.5, 4.5, 16, .12, 'herbe', { th: .3 }); L.ground(9.5, 22, 4.5, 15, .12, 'herbe', { th: .3 });
    L.group('k1', null, () => { crates(L, -1.8, 11, PILE); crates(L, 2.4, 10.4, PILE.slice(0, 5), { soul: [3, 3] }); });
    L.group('kiosque', 'Kiosque', () => { house(L, 0, 1, 5, 5, 3, { c: [0xe26a4b, 0xf0c27a], lm: 'bois', op: [{ s: 's', at: 0, w: 2, r0: 1, r1: 2, f: 'verre' }, { s: 'n', at: 0, w: 2, r0: 1, r1: 2, f: 'verre' }, { s: 'e', at: 0, w: 1.5, r0: 1, r1: 2, f: 'verre' }, { s: 'w', at: 0, w: 1.5, r0: 1, r1: 2, f: 'verre' }], dc: 0x2f7f86 }); for (let i = 0; i < 3; i++) L.box('bois', 0, 3.3 + i * .5, 1, 4.4 - i * 1.4, .5, 4.4 - i * 1.4, { c: i % 2 ? 0xfff0cf : 0x2f7f86 }); L.ball('or', 0, 4.8, 1, .35); }); L.core(0, 0, 1);
    stall(L, -7, 5.6, 0xe8553a, 1); stall(L, 7, 5.6, 0x35b8c9, 1); stall(L, -7, -.6, 0xf2b63c, 1); stall(L, 7, -.6, 0x7fb84a, 1);
    L.group('maisonA', 'Maison bleue', () => house(L, -16.5, -4.5, 6, 6, 4, { c: [0x5f93b0, 0x6ea3bd], roof: 'pignon', rc: 0x8d3f34, op: [{ s: 's', at: 0, w: 2, r0: 0, r1: 2, f: 'porte' }, { s: 'e', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }, { s: 'w', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }] }));
    L.group('maisonB', 'Boulangerie', () => { house(L, 16.5, -4.5, 6, 6, 4, { c: [0xf0c987, 0xe8bb74], roof: 'pignon', rc: 0x3f6f8a, door: 0xb8452f, op: [{ s: 's', at: 0, w: 2, r0: 0, r1: 2, f: 'porte' }, { s: 'w', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }] }); for (let i = 0; i < 3; i++) L.box('tissu', 14.9 + i * 1.6, .005, -.6, .8, .5, .6, { c: 0xc98743 }); });
    carousel(L, -15.5, 10.5);
    L.group('serre', 'Serre', () => { const X = 16, Z = 10; for (const a of [-2.8, 0, 2.8]) for (const b of [-1.8, 1.8]) L.box('bois', X + a, .12, Z + b, .3, 2.4, .3, { c: 0xffffff }); for (const a of [-1.4, 1.4]) for (const b of [-1.8, 1.8]) L.box('verre', X + a, .125, Z + b, 2.4, 2.3, .14); for (const a of [-2.8, 2.8]) L.box('verre', X + a, .125, Z, .14, 2.3, 3.2); for (const a of [-1.45, 1.45]) L.box('verre', X + a, 2.525, Z, 2.86, .14, 4.2); for (let i = 0; i < 4; i++) { L.box('terre', X - 1.8 + i * 1.2, .125, Z, .7, .5, .7); L.box('feuille', X - 1.8 + i * 1.2, .63, Z, .8, .8, .8, { c: [0xf08aa5, 0x86c159, 0xf2c14e, 0x6fae4a][i] }); } });
    // fontaine
    L.cyl('pave', 8, 0, 14, 2, .7, { fixed: true, g: null, c: 0xb9ad98 }); L.cyl('pave', 8, .7, 14, .35, 1.3, { fixed: true, g: null, c: 0xb9ad98 }); L.cyl('pave', 8, 1.9, 14, .95, .25, { fixed: true, g: null, c: 0xb9ad98 }); L.floor(6.3, 9.7, 12.3, 15.7, .7); const wa = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, .06, 24), new THREE.MeshStandardMaterial({ color: 0x5fd0d8, roughness: .08, transparent: true, opacity: .85 })); wa.position.set(8, .72, 14); L.mesh(wa); let ft = 0; L.tick(dt => { if ((ft -= dt) < 0) { ft = .16; FX.dust({ x: 8, y: 2.3, z: 14 }, 1, { col: 0xdff6fa, a: .5, w: .3, h: .1, d: .3, rise: -5 }, .35); } });
    tree(L, -20.5, 18); tree(L, 20.5, 18, 1.1); tree(L, 12, 18, .9); tree(L, -11, 18, 1); lamp(L, -4.2, 14); lamp(L, 4.4, 14); lamp(L, -10, -7); lamp(L, 10, -7);
    // beffroi
    L.group('beffroi', 'Beffroi', () => { const t = house(L, 0, -18, 5, 5, 8, { y: 4, c: [0xd9553c, 0xcf4c36, 0xe26a4b], op: [{ s: 's', at: 0, w: 1.5, r0: 0, r1: 2, f: 'porte' }], dm: 'bois', dc: 0x8a5a34 }) + .3; for (const [a, b] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) L.box('bois', a, t, -18 + b, .6, 2.4, .6, { c: 0xfff0cf }); L.box('bois', 0, t + 2.4, -18, 5, .4, 5, { c: 0x2f7f86 }); for (let i = 0; i < 3; i++) L.box('brique', 0, t + 2.8 + i, -18, 3.8 - i * 1.3, 1, 3.8 - i * 1.3, { c: 0x2f7f86 });
      const f = L.add({ m: 'bois', s: 'cyl', x: 0, y: 9.5, z: -15.32, w: 3, h: .3, d: 3, q: QX, c: 0xfff6e0, g: 'beffroi' }), h1 = L.box('metal', 0, 9.4, -15.08, .16, 1.2, .1, { c: 0x22282d }), h2 = L.box('metal', .45, 9.42, -14.97, .9, .16, .1, { c: 0x22282d }); L.after(() => { const w = L.specs.filter(s => s.g === 'beffroi' && s.ref && !s.ref.dead && s.m === 'brique' && Math.abs(s.z + 16) < .1 && Math.abs(s.y - 9.5) < 1.1).slice(0, 3); for (const s of w) f.ref && glue(f.ref, s.ref, 90); for (const h of [h1, h2]) h.ref && f.ref && glue(f.ref, h.ref, 30); }); L.core(0, t, -18); });
    tree(L, -16, -18, 1.2, { y: 4 }); tree(L, 15, -20, 1.1, { y: 4 }); L.group('banc', null, () => { for (const x of [-7, 7]) { L.box('bois', x - 1, 4, -13, .3, .6, .8); L.box('bois', x + 1, 4, -13, .3, .6, .8); L.box('bois', x, 4.6, -13, 2.8, .2, .9, { c: 0x2f7f86 }); } }); L.group('k2', null, () => crates(L, -9, -16.5, PILE, { y: 4 }));
    L.soul(0, 8, 3.1, 14); L.soul(1, -15.5, 1.1, 10.5); L.soul(2, -16.5, 1, -4.5); L.soul(4, 21, 5, -23.3);
  },
  steps: L => [
    { t: 'Avance jusqu’aux caisses', s: 'Pouce gauche pour marcher, pouce droit pour regarder.', at: () => ({ x: .3, y: .5, z: 11 }), ok: () => near(.3, 0, 11, 4.2) },
    { t: 'Casse 5 caisses', s: 'Bouton Action. Maintiens-le pour charger un gros coup.', at: () => ({ x: .3, y: 1, z: 11 }), n: 5, c: () => L.data.caisse || 0, ok: () => (L.data.caisse || 0) >= 5 },
    coreStep(L, 0, 'Récupère le Noyau du kiosque', 'Il est enfermé dedans. Casse les murs ou les vitres.'),
    { t: 'Range 5 blocs avec la pelle-pioche', s: 'Elle retire un bloc sans faire trembler le reste.', init: () => { G.unlock('pelle'); L.data.ex0 = L.data.extract || 0; }, n: 5, c: () => (L.data.extract || 0) - L.data.ex0, ok: () => (L.data.extract || 0) - L.data.ex0 >= 5 },
    { t: 'Construis un escalier et monte sur la terrasse', s: 'Bouton Construire : deux blocs contre le mur, un seul devant.', at: () => ({ x: 0, y: 4, z: -11 }), init: () => { G.stock = Math.max(G.stock, 14); G.hint('build'); }, ok: () => pico.y > 4.4 && pico.z < -9.8 && pico.ground },
    coreStep(L, 1, 'Fais tomber le beffroi', 'Le Noyau est tout en haut. Vise la base.'),
  ],
  defis: [{ t: 'Termine en moins de 5 minutes', e: 90, f: s => s.t < 300 }, { t: 'Laisse la serre intacte', e: 90, skin: 'maraicher', f: s => !s.hurt.has('serre') }, { t: 'Réussis un enchaînement de 25', e: 120, f: s => s.best >= 25 }],
};

/* ---------- 2. Port ---------- */
const port = {
  id: 'port', name: 'Le Port', short: 'Port', mood: 'port', seed: 5, spawn: [-2, 0, 18], yaw: 0, stock: 16, board: [-24, 24, -27, 21],
  theme: { sky: ['#3e94ad', '#c9efe6', '#1f5c6c'], fog: '#b4e2dc', fogN: 44, fogF: 145, sun: '#fff6de', sunI: 3, hemi: ['#e9fbff', '#5b8a8c'], hemiI: 1.2, dir: [-.5, .85, .45], bokeh: 0xd8fff2 },
  shots: [[[-28, 14, 26], [-14, 9, 22], [2, 2, 0]], [[-2, 5, 9], [6, 6, 4], [3, 6, -14]], [[24, 6, -6], [20, 12, -8], [16, 7, -19]]],
  start: ['canon'], mats: ['bois', 'brique', 'metal'],
  make(L) {
    workbench(L, { b1: 0x1f5c6c, pencils: [0x35b8c9, 0xffc52e] }); trim(L, -24, 24, -27, 21); const D = { c: 0xb9b2a4 }; L.ground(-24, 24, 5, 21, 0, 'pave', { th: 5, ...D }); L.ground(-24, 24, -27, -5, 0, 'pave', { th: 5, ...D }); L.ground(-24, 24, -5, 5, -3, 'pave', { th: 2, c: 0x5c8c8a }); L.water(-24, 24, -5, 5, -.75);
    for (const z of [5.1, -5.1]) L.box('socle', 0, -.12, z, 48, .2, .5, { fixed: true, g: null, terrain: true, c: 0x8a5a34 });
    L.group('pile', 'Pile de conteneurs', () => { container(L, 9, 0, 9.6, COLS[0]); container(L, 9, 0, 12.4, COLS[1]); container(L, 7.8, 2.2, 11, COLS[2], 1); container(L, 10.5, 2.2, 11, COLS[3], 1); container(L, 9, 4.4, 11, COLS[4]); L.box('bois', 7.4, 6.6, 11, 1, 1, 1, { tag: 'caisse' }); L.box('bois', 10.6, 6.6, 11, 1, 1, 1, { tag: 'caisse' }); }); L.core(9, 6.6, 11);
    L.group('pile2', 'Conteneurs', () => { container(L, -16, 0, 11, COLS[3], 1); container(L, -13.3, 0, 11, COLS[0], 1); container(L, -14.6, 2.2, 10, COLS[1]); container(L, -14.6, 4.4, 10, COLS[2]); container(L, -19.6, 0, 11, COLS[4], 1); });
    L.group('k1', 'Caisses', () => { crates(L, -6, 9.5, PILE, { soul: [5, 7] }); crates(L, 1.6, 7.6, PILE.slice(0, 5)); crates(L, 18.6, 9, PILE); crates(L, 19, 13, PILE.slice(0, 3)); }); barrel(L, -9.4, 8, 0, { tag: 'baril' }); barrel(L, -9.4, 9, 0, { tag: 'baril' }); barrel(L, 14.6, 8.4, 0, { tag: 'baril' });
    boat(L, -13, .2, -.75, 0xe8553a, 1); boat(L, 15, -.3, -.75, 0x2f8fa3, 1); lamp(L, -3, 6.4); lamp(L, 5, 6.4); lamp(L, -10, -6.6); lamp(L, 9.6, -6.6);
    for (const x of [-20, -8, 4, 20]) for (const z of [5.9, -5.9]) L.cyl('laiton', x, 0, z, .3, .7, { fixed: true, g: null, c: 0x3a444c });
    // grue
    L.group('grue', 'Grue', () => { const cx = -7, cz = -14, m = L.box('metal', cx, 0, cz, 1.6, 11, 1.6, { fixed: true, c: 0xf2b63c }); L.box('metal', cx, 0, cz, 3.4, .8, 3.4, { fixed: true, c: 0x3a444c }); const j = L.box('metal', cx + 4, 11.1, cz, 15, .7, 1, { c: 0xf2b63c, mk: .3, noBreak: true, noScore: true }), w = L.box('beton', cx - 3, 9.55, cz, 1.6, 1.5, 1.6, { noScore: true, mk: .8 }), cab = L.box('verre', cx, 11.85, cz, 1.5, 1.3, 1.5, { noScore: true }); const px = cx + 9, pal = L.box('bois', px, 5, cz, 3.4, .3, 3.4, { c: 0xc98743, hpk: 1.2 }); for (const s of [-1, 1]) L.box('bois', px + s * 1.1, 5.3, cz - .9, 1, 1, 1, { tag: 'caisse' });
      L.after(() => { if (!j.ref) return; glue(j.ref, w.ref, 500); cab.ref && glue(j.ref, cab.ref, 60); hinge(m.ref, j.ref, { x: cx, y: 11.2, z: cz }, { x: 0, y: 1, z: 0 }, { spring: 0, k: 900, c: 500, free: true }); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) rope(j.ref, { x: px + a * .9, y: 11.1, z: cz + b * .4 }, pal.ref, { x: px + a * 1.55, y: 5.3, z: cz + b * 1.55 }, 1, { thick: .06, color: 0x3a444c }); }); L.core(px, 5.3, cz + .5); });
    L.group('phare', 'Phare', () => { const x = 16, z = -19; L.cyl('beton', x, 0, z, 2.5, .8, { c: 0x8f979c }); const t = column(L, 'beton', x, z, 1.95, 7, 1.6, { y: .8, taper: .09, c: [0xe8553a, 0xfff6e8] }); const pl = L.cyl('metal', x, t, z, 2, .3, { c: 0x3a444c, mk: .3 }), pn = []; for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.box('metal', x + a, t + .3, z + b, .25, 2, .25, { c: 0x3a444c, hpk: .2 }); for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) pn.push(L.box('verre', x + a * 1.05, t + .305, z + b * 1.05, a ? .12 : 1.6, 1.88, a ? 1.6 : .12, { c: 0xfff0b0 })); L.after(() => { for (const q of pn) q.ref && pl.ref && glue(q.ref, pl.ref, 90); }); L.cyl('brique', x, t + 2.3, z, 1.7, .7, { c: 0xe8553a }); L.ball('or', x, t + 3, z, .3); L.core(x, t + .3, z); }); ring(L, 16, 9, -9);
    L.group('entrepot', 'Entrepôt', () => { house(L, -18, -20.5, 8, 8, 4, { c: [0xb8574a, 0xa94c40], op: [{ s: 's', at: 0, w: 3, r0: 0, r1: 3, f: 'porte' }, { s: 'e', at: 0, w: 2, r0: 2, r1: 3, f: 'verre' }], door: 0x35606e, dc: 0x5a6a70 }); }); L.group('k3', 'Caisses', () => { crates(L, 5, -22, PILE); crates(L, 8.4, -21.5, PILE.slice(0, 4)); crates(L, -1, -23, PILE); }); tree(L, 21.5, -9.5, .9);
    L.soul(5, -13, 2.1, .2); L.soul(6, 22.6, .9, 19.4); L.soul(8, -18, 1, -20.5); L.soul(9, -7, 14, -14);
  },
  steps: L => [
    coreStep(L, 0, 'Décroche le Noyau de la pile de conteneurs', 'Nouvel outil : le canon à boulets.'),
    { t: 'Traverse le bassin', s: 'Planches collées bout à bout, piliers posés au fond… à toi de voir.', at: () => ({ x: 0, y: 1, z: -6.5 }), init: () => { G.stock = Math.max(G.stock, 24); G.hint('glue'); }, ok: () => pico.z < -5.6 && pico.ground && pico.y > .5 },
    { ...coreStep(L, 1, 'Fais tomber le chargement de la grue', 'Accroche la palette au grappin et maintiens pour tirer.'), init: () => G.unlock('grappin') },
    coreStep(L, 2, 'Abats le phare', 'Un bon coup à la base suffit.'),
  ],
  defis: [{ t: 'Termine en moins de 6 minutes', e: 110, f: s => s.t < 360 }, { t: 'Ne tombe jamais à l’eau', e: 110, skin: 'marin', f: s => s.resp === 0 }, { t: 'Réussis un enchaînement de 35', e: 140, f: s => s.best >= 35 }],
};

/* ---------- 3. Usine ---------- */
const usine = {
  id: 'usine', name: 'L’Usine', short: 'Usine', mood: 'usine', seed: 8, spawn: [0, 0, 19], yaw: 0, stock: 16, board: [-24, 24, -28, 22],
  theme: { sky: ['#4a3242', '#f0955a', '#33201c'], fog: '#cf8152', fogN: 38, fogF: 130, sun: '#ffbd80', sunI: 3.2, hemi: ['#ffd9b8', '#6b4638'], hemiI: 1.15, dir: [-.75, .62, .35], bokeh: 0xff9a50 },
  shots: [[[24, 14, 26], [12, 8, 22], [0, 3, 2]], [[-18, 5, 3], [-10, 4, 2], [-10, 1.5, -4]], [[-2, 8, -8], [-6, 12, -10], [-14, 9, -20]]],
  start: ['bombe'], mats: ['bois', 'brique', 'metal', 'beton', 'tnt'],
  make(L) {
    workbench(L, { c: 0x5d3a28, b1: 0x5a3a4a, b2: 0x8a4f2c, pencils: [0x3a3f47, 0xffc52e] }); trim(L, -24, 24, -28, 22); L.ground(-24, 24, -28, 22, 0, 'pave', { c: 0x9d958c });
    const W = { fixed: true, g: null, c: 0x8c7f78 }; L.box('beton', -13.5, 0, 6, 21, 5.5, 1.2, W); L.box('beton', 13.5, 0, 6, 21, 5.5, 1.2, W); L.box('laiton', -3.2, 0, 6, .5, 6, 1.6, { fixed: true, g: null, c: 0xffc52e }); L.box('laiton', 3.2, 0, 6, .5, 6, 1.6, { fixed: true, g: null, c: 0xffc52e });
    L.group('mur', 'Mur condamné', () => { for (let r = 0; r < 5; r++) { if (r % 2) { L.box('beton', -2.45, r, 6, .97, 1, 1); L.box('beton', -.95, r, 6, 1.98, 1, 1); L.box('beton', 1.05, r, 6, 1.98, 1, 1); L.box('beton', 2.48, r, 6, .87, 1, 1); } else { L.box('beton', -1.95, r, 6, 1.97, 1, 1); L.box('beton', .04, r, 6, 1.98, 1, 1); L.box('beton', 2, r, 6, 1.85, 1, 1); } } });
    const bb = (x, z, y = 0) => barrel(L, x, z, y, { tag: 'baril' }); L.group('b1', null, () => { bb(-6, 12); bb(-7, 12.2); bb(-6.5, 11.2); bb(-6.5, 12, 1.15); bb(8, 10); bb(9, 10.3); crates(L, 6, 14, PILE); crates(L, -11, 15, PILE, { soul: [2, 11] }); });
    L.group('remorque', 'Remorque', () => { container(L, 14.6, .8, 14, COLS[0], 1); for (const z of [12.6, 15.4]) L.box('metal', 14.6, 0, z, 2, .8, 1, { c: 0x3a3f47, mk: .5 }); container(L, 18.4, 0, 13, COLS[3], 1); container(L, 18.4, 2.2, 13, COLS[2], 1); });
    // convoyeur + presse
    const bz = -3.2; L.box('laiton', -13, 0, bz, 12, .9, 2, { fixed: true, g: null, c: 0x3a3f47, belt: { x: 2.2, z: 0 }, noSafe: true, fric: .1 }); for (const s of [-1, 1]) L.box('laiton', -13, .9, bz + s * .95, 12, .12, .12, { fixed: true, g: null, c: 0xffc52e }); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.box('laiton', -8.4 + a * 1.3, 0, bz + b * 1.3, .4, 5, .4, { fixed: true, g: null, c: 0xf2b63c }); L.box('laiton', -8.4, 5, bz, 3.4, .8, 3.4, { fixed: true, g: null, c: 0xf2b63c });
    const pr = L.add({ m: 'metal', x: -8.4, y: 3.6, z: bz, w: 2, h: 1.1, d: 1.7, kin: true, c: 0xb9c4cc }); let pt = 0, dn = false; const live = []; let sp = 1; L.tick(dt => { const b = pr.ref; if (!b) return; pt += dt; const p = pt % 2.2, y = p < .5 ? 3.6 : p < .62 ? 3.6 - (p - .5) / .12 * 2.05 : p < .9 ? 1.55 : 1.55 + Math.min(1, (p - .9) / .8) * 2.05; b.body.setNextKinematicTranslation({ x: -8.4, y, z: bz }); if (p > .62 && !dn) { dn = true; for (const k of [...live]) if (!k.dead && Math.abs(k.x + 8.4) < 1.6) damage(k, 1e6, { src: 'presse', v: 7 }); const d = Math.hypot(pico.x + 8.4, pico.z - bz); if (d < 26) SND.hammer(.3, 2.8, { x: -8.4, y: 1, z: bz }); FX.dust({ x: -8.4, y: 1, z: bz }, 3, { w: 2, h: .2, d: 2, col: 0xcbb8a4, a: .3 }, .7); if (d < 1.6 && pico.y < 3) pico.stun = .8; } if (p < .5) dn = false;
      if ((sp -= dt) < 0) { sp = 2.2; for (let i = live.length - 1; i >= 0; i--) if (live[i].dead) live.splice(i, 1); if (live.length < 7) { const c = spawn({ m: ['bois', 'bois', 'verre', 'brique'][Math.floor(rand(4))], x: -18.2, y: 2, z: bz, w: .9, h: .9, d: .9, fric: .6 }); if (c) { c.noPay = c.noScore = true; live.push(c); } } } for (const k of live) if (!k.dead && k.y > .9 && k.y < 2.6 && Math.abs(k.z - bz) < 1 && k.x > -19 && k.x < -7) { const v = k.body.linvel(); k.body.setLinvel({ x: v.x + (2.2 - v.x) * .2, y: v.y, z: v.z * .9 }, true); } });
    // chaudière en tôle
    L.group('chaudiere', 'Chaudière', () => { const x = 10, z = -5, P = [L.box('metal', x, .3, z - 1.9, 4.2, 3.4, .3, { c: 0xa2543c }), L.box('metal', x, .3, z + 1.9, 4.2, 3.4, .3, { c: 0xa2543c }), L.box('metal', x - 1.95, .3, z, .3, 3.4, 3.48, { c: 0xb0603f }), L.box('metal', x + 1.95, .3, z, .3, 3.4, 3.48, { c: 0xb0603f }), L.box('metal', x, 3.7, z, 4.6, .3, 4.6, { c: 0x6a3a2c, mk: .4 }), L.box('metal', x, 0, z, 4.6, .3, 4.6, { c: 0x6a3a2c, fixed: true, g: null })]; L.cyl('metal', x + 1, 4, z - 1, .4, 2.6, { c: 0x6a3a2c }); L.after(() => { for (let i = 0; i < 4; i++) { if (!P[i].ref) return; glue(P[i].ref, P[4].ref, 5000); glue(P[i].ref, P[5].ref, 5000); } }); L.core(x, .3, z); });
    // tuyauterie
    L.group('tuyaux', 'Tuyauterie', () => { for (const x of [-4, 1, 6]) L.box('metal', x, 0, -11.5, .5, 4, .5, { c: 0x55606a, hpk: .3 }); L.add({ m: 'metal', s: 'cyl', x: 1, y: 4.35, z: -11.5, w: .7, h: 12, d: .7, q: QZ, c: 0x35808f, g: 'tuyaux', mk: .4 }); L.add({ m: 'metal', s: 'cyl', x: 1, y: 5.05, z: -11.5, w: .7, h: 9, d: .7, q: QZ, c: 0xe8553a, g: 'tuyaux', mk: .4 }); }); L.group('b2', null, () => { bb(-3.4, -8.6); bb(-2.4, -8.4); bb(4.4, -8.5); bb(16.5, -8); bb(17.4, -8.4); bb(17, -7.3); });
    L.group('cheminee', 'Grande cheminée', () => { const x = -14, z = -20; L.box('brique', x, 0, z, 4, 1, 4, { c: 0x7a3a30 }); const t = column(L, 'brique', x, z, 1.55, 9, 1.5, { y: 1, taper: .06, c: [0xb24a38, 0xa24232, 0xb24a38, 0xe8d8c4] }); L.core(x, t, z); }); let sm = 0; L.tick(dt => { if ((sm -= dt) < 0) { sm = .22; if (!structs.get('cheminee')?.done) FX.dust({ x: -14, y: 15, z: -20 }, 1, { col: 0x8f8078, a: .4, rise: 2.4, w: .8, h: .2, d: .8 }, 1.8); } });
    L.group('atelier', 'Atelier', () => house(L, -4, -21.5, 8, 7, 4, { c: [0xb5715a, 0xa8664f], op: [{ s: 's', at: 0, w: 2, r0: 0, r1: 2, f: 'porte' }, { s: 'e', at: 0, w: 2, r0: 2, r1: 3, f: 'verre' }], roof: 'pignon', rc: 0x4c5560 }));
    // poste de contrôle
    L.ground(10, 19, -26, -17, 6, 'pave', { th: 9, c: 0x9d8d80 }); L.group('poste', 'Poste de contrôle', () => { for (const [a, b] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]]) L.box('metal', 14.5 + a, 6, -21.5 + b, .4, 3, .4, { c: 0x3a3f47, hpk: .3 }); for (const [a, b] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) L.box('verre', 14.5 + a * 2.6, 6.005, -21.5 + b * 2.6, a ? .16 : 4.6, 2.9, a ? 4.6 : .16); L.box('metal', 14.5, 9, -21.5, 6, .35, 6, { c: 0x3a3f47, mk: .3 }); L.box('beton', 14.5, 6, -23, 2.6, 1, .8, { c: 0x5a6a70 }); }); L.core(14.5, 6, -21); lamp(L, 5, -15); lamp(L, -10, 9); L.group('b3', null, () => { bb(9, -14.6); bb(8.2, -15.2); });
    L.soul(10, 14.6, 4.1, 14); L.soul(12, -4, 1, -21.5); L.soul(13, -21.8, .9, -26); L.soul(14, 1, 6.6, -11.5);
  },
  steps: L => [
    { t: 'Fais sauter le mur condamné', s: 'Colle des bombes dessus. Recule. Savoure.', at: () => ({ x: 0, y: 2.5, z: 6 }), ok: () => (structs.get('mur')?.down || 0) >= 6 || pico.z < 5 },
    { ...coreStep(L, 0, 'Découpe la chaudière', 'Laser : maintiens sur la tôle jusqu’à ce qu’elle cède.'), init: () => G.unlock('laser') },
    coreStep(L, 1, 'Abats la grande cheminée', 'Choisis bien le côté où elle va tomber.'),
    { ...coreStep(L, 2, 'Monte au poste de contrôle', 'Six mètres de haut. Il va falloir construire.'), init: () => { G.stock = Math.max(G.stock, 26); } },
  ],
  defis: [{ t: 'Termine en moins de 7 minutes', e: 130, f: s => s.t < 420 }, { t: 'Fais exploser 12 barils', e: 130, skin: 'cuivre', f: () => (G.level.data.baril || 0) >= 12 }, { t: 'Réussis un enchaînement de 45', e: 160, skin: 'goudron', f: s => s.best >= 45 }],
};

/* ---------- 4. Tours ---------- */
const tours = {
  id: 'tours', name: 'Le Quartier des Tours', short: 'Tours', mood: 'tours', seed: 13, spawn: [0, 0, 21], yaw: 0, stock: 20, board: [-27, 27, -30, 24],
  theme: { sky: ['#3b3a74', '#ff9d84', '#4a3154'], fog: '#c98592', fogN: 48, fogF: 160, sun: '#ffc3a0', sunI: 3.1, hemi: ['#ffdcd8', '#5a4668'], hemiI: 1.15, dir: [.8, .55, .25], bokeh: 0xffb8a0 },
  shots: [[[30, 26, 30], [16, 18, 26], [0, 10, -8]], [[-6, 3, 14], [-3, 4, 6], [0, 18, -12]], [[24, 10, 0], [22, 16, -6], [0, 16, -12]]],
  start: ['boule'], mats: ['bois', 'brique', 'verre', 'metal', 'beton', 'tnt'],
  make(L) {
    workbench(L, { r: 40, b1: 0x3b3a74, b2: 0xc2566a, pencils: [0xff7a8a, 0x35b8c9] }); trim(L, -27, 27, -30, 24); L.ground(-27, 27, -30, 24, 0, 'pave', { c: 0xbcaeb2 }); L.ground(-26, -17, 14, 23, .12, 'herbe', { th: .3 }); L.ground(17, 26, 14, 23, .12, 'herbe', { th: .3 });
    const T = (n, l, x, z, f, o) => L.group(n, l, () => frame(L, x, z, 4, f, { need: .6, ...o }));
    T('tA', 'Tour A', -10.5, 7.5, 5, { c: [0xe8796a, 0xf0a08c] }); T('tB', 'Tour B', 10.5, 7.5, 6, { c: [0x6fa8bd, 0x8fc0cf] }); T('tD', 'Tour D', -12, -4, 7, { c: [0xf0c987, 0xe3b46a] }); T('tE', 'Tour E', 11.5, -3.5, 7, { c: [0xb7a3c9, 0xcbbad8] }); T('tF', 'Tour F', -13, -17, 7, { c: [0x7fb39a, 0x9cc7b0] });
    L.group('tC', 'Tour C', () => { frame(L, 0, -12, 4.6, 10, { c: [0xe9ddd0, 0xd8c9b8], glass: 2, p: .9 }); L.box('verre', 0, 15.02, -9.6, 1.6, 2.3, .16, { c: 0xffd23a, seed: .5 }); L.core(0, 30, -12); });
    L.group('verre', 'Tour de verre', () => frame(L, 14.5, -18.5, 4.4, 6, { m: 'metal', pm: 'metal', p: .4, c: 0x48606e, pc: 0x48606e, glass: 4, gc: 0x8fe0f0 }));
    L.core(-13, 9.05, -17);
    L.ground(-26.5, -21.5, -3, 3, 6, 'pave', { th: 9, c: 0xa99aa4 }); L.group('serreT', 'Jardin suspendu', () => { L.box('terre', -24, 6, -1.6, 3.6, .5, 1); L.box('feuille', -24, 6.5, -1.6, 3.2, 1, 1); }); L.core(-24, 6, 1); ring(L, 0, 12, 0);
    for (let i = 0; i < 9; i++) L.group('dominos', 'Dominos', () => L.box('beton', -4 + i * 1.05, 0, 13.6 - Math.sin(i * .35) * 1.4, .35, 2.1, 1.1, { c: COLS[i % 5] })); car(L, 5, 1, 0, 0xe8553a); car(L, -5, 3, .4, 0x35b8c9); car(L, 20, 9, 1.57, 0xf2c14e); car(L, -20, 8, 0, 0xfff6e3);
    tree(L, -23, 17, 1.1); tree(L, -19.6, 20.6, .9); tree(L, 21, 17, 1.2); tree(L, 24, 21, .9); for (const [x, z] of [[-5, 16.5], [5, 16.5], [-6, -1], [6, -2]]) lamp(L, x, z); L.group('kiosk', 'Arrêt de bus', () => { for (const a of [-1.4, 1.4]) L.box('metal', a + 6.5, 0, 12, .2, 2.4, .2, { hpk: .2 }); L.box('verre', 6.5, .005, 12.1, 2.5, 2.3, .12); L.box('metal', 6.5, 2.4, 12, 3.4, .18, 1.6, { c: 0xe8553a, mk: .3, hpk: .3 }); });
    L.soul(15, 0, 15.9, -12); L.soul(16, 14.5, 1, -18.5); L.soul(17, -10.5, 6.9, 7.5); L.soul(18, 24.6, 1, 21.8); L.soul(19, -13, 21.9, -17);
  },
  steps: L => [
    { t: 'Fais tomber 2 tours', s: 'Boule de démolition : maintiens pour armer, relâche pour frapper.', at: () => { const o = ['tA', 'tB', 'tD', 'tE'].find(n => structs.get(n) && !structs.get(n).done); const p = { tA: [-10.5, 7.5], tB: [10.5, 7.5], tD: [-12, -4], tE: [11.5, -3.5] }[o || 'tA']; return { x: p[0], y: 3, z: p[1] }; }, n: 2, c: () => L.data.towers || 0, ok: () => (L.data.towers || 0) >= 2 },
    coreStep(L, 0, 'Abats la tour C', 'Dix étages. Le Noyau est sur le toit.'),
    { ...coreStep(L, 2, 'Monte au jardin suspendu', 'Construis de quoi grimper à six mètres.'), init: () => { G.stock = Math.max(G.stock, 26); } },
    coreStep(L, 1, 'Ouvre la tour F', 'Le Noyau est au troisième étage.'),
  ],
  defis: [{ t: 'Ne touche pas la tour de verre', e: 170, skin: 'verre', f: s => !s.hurt.has('verre') }, { t: 'Fais tomber une tour avec une autre', e: 150, skin: 'neon', f: s => s.chains >= 1 }, { t: 'N’utilise qu’un seul outil', e: 170, f: s => s.tools.size <= 1 }],
};

/* ---------- 5. Manoir ---------- */
const manoir = {
  id: 'manoir', name: 'Le Manoir', short: 'Manoir', mood: 'manoir', seed: 17, spawn: [0, 0, 18], yaw: 0, stock: 20, board: [-23, 23, -27, 21],
  theme: { sky: ['#0d1338', '#4a5a9c', '#0b0e24'], fog: '#323f78', fogN: 36, fogF: 125, sun: '#b9c9ff', sunI: 2.5, hemi: ['#a4b6f0', '#6a6390'], hemiI: 1.7, dir: [-.45, .8, .5], bokeh: 0x8fa6ff, env: .4, exp: 1.2 },
  shots: [[[-22, 12, 24], [-10, 8, 20], [0, 4, -6]], [[10, 3, 3], [4, 3, 1], [0, 4, -8]], [[-8, 6, -26], [-14, 5, -26], [-17, 4, -20]]],
  start: ['gravite'], mats: ['bois', 'brique', 'verre', 'metal', 'beton', 'pierre', 'tnt'],
  make(L) {
    workbench(L, { c: 0x46301f, b1: 0x2a2f5c, b2: 0x5c2a3c, pencils: [0x7c86a8, 0xffc52e] }); trim(L, -23, 23, -27, 21); const g = { c: 0x5a7a5a }; L.ground(-23, 23, -4.5, 21, 0, 'herbe', g); L.ground(-23, -2, -8.5, -4.5, 0, 'herbe', g); L.ground(2, 23, -8.5, -4.5, 0, 'herbe', g); L.ground(-23, 23, -27, -8.5, 0, 'herbe', g); L.ground(-2, 2, -8.5, -4.5, -1.7, 'pave', { th: 1.3, c: 0x55506a }); L.ground(-2, 2, 2, 20, .1, 'pave', { th: .3, c: 0x9a95a8 });
    const W = { fixed: true, g: null, c: 0x5f5a72 }; L.box('pierre', -12.7, 0, 9, 20.6, 5, 1.2, W); L.box('pierre', 12.7, 0, 9, 20.6, 5, 1.2, W); for (const s of [-1, 1]) { L.box('pierre', s * 2.75, 0, 9, 1.1, 6, 1.6, { ...W, c: 0x77718c }); L.box('laiton', s * 2.75, 6, 9, .8, .8, .8, { fixed: true, g: null }); }
    const gate = L.add({ m: 'metal', x: 0, y: 2.4, z: 9, w: 4.3, h: 4.8, d: .35, kin: true, c: 0x2c3040, g: null, noGrab: true }); const p1 = L.plate(-7.5, 14.5, 0, 2.6, 9, { fn: on => { if (on && !p1.lock) { p1.lock = true; L.move(gate, { y: 7.6 }, 1.6); } } });
    L.group('pierres', null, () => { for (const [x, z, w] of [[6, 14, 2], [8.6, 15.2, 2], [7.4, 12.2, 2], [11, 13, 2], [5, 17, 1], [10.4, 16.6, 1], [12.6, 15.6, 1], [-12, 13, 1], [-3.4, 13, 1]]) L.box('pierre', x, 0, z, w, 1, 1); L.box('pierre', 8.6, 1, 15.2, 1, 1, 1, { soul: 23 }); });
    // manoir
    L.group('manoir', 'Manoir', () => { house(L, 0, -6, 14, 11, 5, { m: 'pierre', lm: 'bois', lc: 0x4a3550, c: undefined, dc: 0x4a3550, door: 0x5c2a3c, roof: 'pignon', rc: 0x3a3f6a, op: [{ s: 's', at: 0, w: 2, r0: 0, r1: 3, f: 'porte' }, { s: 's', at: -4, w: 2, r0: 1, r1: 3, f: 'verre' }, { s: 's', at: 4, w: 2, r0: 1, r1: 3, f: 'verre' }, { s: 'e', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }, { s: 'w', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }] }); });
    L.group('dalle', 'Dalle du hall', () => { L.box('pierre', 0, 0, -6.5, 5, .4, 5, { c: 0x8c4a5e, hpk: .8 }); }); L.core(0, -1.7, -6.5); L.group('lustre', 'Lustre', () => { const c = L.cyl('or', 0, 3.1, -6.5, .9, .4, { mk: 1.4, noScore: true }); for (let i = 0; i < 4; i++) L.box('verre', Math.cos(i * 1.57) * .6, 3.5, -6.5 + Math.sin(i * 1.57) * .6, .2, .5, .2, { c: 0xffe3a0 }); L.after(() => { const d = L.specs.find(s => s.g === 'manoir' && s.ref && !s.ref.dead && s.h === .3 && Math.abs(s.z + 6.5) < 1.2 && s.w > 10); if (d && c.ref) rope(d.ref, { x: 0, y: 5, z: -6.5 }, c.ref, { x: 0, y: 3.5, z: -6.5 }, 1, { thick: .06, color: 0xd6a545 }); }); });
    L.group('table', 'Table', () => { L.box('bois', 4, 0, -7, 2.4, .9, 1.4, { c: 0x6b3f2a }); for (let i = 0; i < 3; i++) L.cyl('beton', 3.2 + i * .8, .9, -7, .28, .08, { c: 0xffffff, hpk: .2 }); L.box('bois', 4, 0, -5.4, .8, .8, .8, { c: 0x8a5a34 }); });
    // aile et mausolée
    const p2 = L.plate(-15.5, -5, 0, 2.4, 7), p3 = L.plate(15.5, -5, 0, 2.4, 7); L.data.p = [p1, p2, p3]; const mz = -22; for (const [x, z, w, d] of [[-2.6, mz, 1, 6], [2.6, mz, 1, 6], [0, mz - 2.6, 4.2, .8]]) L.box('pierre', x, 0, z, w, 4.2, d, { ...W, c: 0x6b667e }); L.box('pierre', 0, 4.2, mz, 6.8, .8, 6.8, { ...W, c: 0x77718c }); const g2 = L.add({ m: 'metal', x: 0, y: 2, z: mz + 2.6, w: 4.1, h: 4, d: .35, kin: true, c: 0x2c3040, noGrab: true }); L.core(0, 0, mz); const both = () => { if (p2.on && p3.on && !p2.lock) { p2.lock = p3.lock = true; L.move(g2, { y: -2.6 }, 1.4); } }; p2.fn = p3.fn = both; L.group('pierres2', null, () => { for (const [x, z] of [[-12, -13], [-13.6, -14], [12, -13.4], [13.8, -14.2], [17, -11]]) L.box('pierre', x, 0, z, 2, 1, 1); });
    // bascule
    const pv = L.box('laiton', 12, 0, 3.6, .6, .9, 1.6, { fixed: true, g: null }), bl = L.box('bois', 12, .95, 3.6, 7, .25, 1.5, { c: 0x8a5a34, press: true, noScore: true, noBreak: true }); L.after(() => { bl.ref && hinge(pv.ref, bl.ref, { x: 12, y: 1.05, z: 3.6 }, { x: 0, y: 0, z: 1 }, { limits: [-.27, .27], free: true }); }); L.box('beton', 14.8, 1.2, 3.6, 1.2, 1, 1.2, {});
    // lanterne
    const lx = -17, lz = -20, ringM = new THREE.Mesh(new THREE.TorusGeometry(1.9, .07, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffd77a })), post = meshOf(part(new THREE.CylinderGeometry(.08, .1, 8.4, 8), 0x2c3040, 0, 4.2), part(new THREE.BoxGeometry(2.4, .1, .1), 0x2c3040, 1.2, 8.2), part(new THREE.BoxGeometry(.6, .8, .6), 0xffd77a, 2.4, 7.7)); ringM.rotation.x = Math.PI / 2; ringM.position.set(lx, .1, lz); post.position.set(lx - 2.4, 0, lz); L.mesh(ringM); L.mesh(post); const line = new THREE.Mesh(new THREE.TorusGeometry(1.5, .035, 6, 30), new THREE.MeshBasicMaterial({ color: 0xffd77a, transparent: true, opacity: .8 })); line.rotation.x = Math.PI / 2; line.position.set(lx, 6.5, lz); L.mesh(line); L.data.lan = { x: lx, z: lz, y: 6.5, t: 0, h: 0 }; const cL = L.core(lx + 2.6, 0, lz + 2.4, { hidden: true });
    L.tick(dt => { const q = L.data.lan; if (q.ok) return; let h = 0; for (const b of list) if (b.built && Math.hypot(b.x - lx, b.z - lz) < 2 && Math.abs(b.vy) < .3) h = Math.max(h, b.y + b.h / 2); q.h = h; line.material.opacity = .5 + .4 * Math.sin(G.time * 4); if (h >= q.y - .05) { q.t += dt; if (q.t > 1.2) { q.ok = true; L.showCore(cL); FX.flash({ x: lx, y: 7.7, z: lz }, 7, 0xffd77a, .6); FX.confetti({ x: lx, y: 7, z: lz }, 40); SND.fanfare(true); line.visible = false; } } else q.t = 0; });
    for (const [x, z, k] of [[-19, 16, 1.2], [19, 17, 1.3], [-20, 2, 1.4], [20, -18, 1.2], [9, -20, 1]]) tree(L, x, z, k, { c: 0x3f6a5c }); lamp(L, -4, 12.4, 0, 0x22263a); lamp(L, 4, 12.4, 0, 0x22263a); lamp(L, -5, 4, 0, 0x22263a); lamp(L, 5, 4, 0, 0x22263a); L.group('tombes', null, () => { for (let i = 0; i < 4; i++) { L.box('pierre', 7 + i * 2.2, 0, -25, 1, 1.4, .4); } });
    L.soul(20, 0, 6.6, -6); L.soul(21, 5.6, 1, -3); L.soul(22, 12, 3.2, 3.6); L.soul(24, 21.6, .9, -25.6);
  },
  steps: L => [
    { t: 'Ouvre la grille', s: 'Aspire des pierres, vise la plaque rouge de près, relâche : Pico les pose.', at: () => ({ x: -7.5, y: .6, z: 14.5 }), ok: () => L.data.p[0].lock },
    coreStep(L, 0, 'Brise la dalle du hall', 'Le lustre est juste au-dessus. Il ne tient qu’à une corde.'),
    { ...coreStep(L, 1, 'Ouvre le mausolée', 'Les deux plaques, à gauche et à droite du manoir, en même temps.'), at: () => { const [, a, b] = L.data.p; return a.lock ? L.cores[1] : !a.on ? { x: a.x, y: .6, z: a.z } : { x: b.x, y: .6, z: b.z }; } },
    { t: 'Élève une tour jusqu’à la lanterne', s: 'Six mètres et demi, dans le cercle, et qui tient toute seule.', at: () => L.data.lan.ok ? L.cores[2] : ({ x: -17, y: 3, z: -20 }), init: () => { G.stock = Math.max(G.stock, 24); }, n: 6.5, c: () => Math.min(6.5, Math.round(L.data.lan.h * 2) / 2), u: ' m', ok: () => L.cores[2].got },
  ],
  defis: [{ t: 'Termine en moins de 9 minutes', e: 170, f: s => s.t < 540 }, { t: 'Laisse les trois assiettes en place', e: 170, skin: 'majordome', f: s => !s.hurt.has('table') }, { t: 'Pose 30 blocs au maximum', e: 170, skin: 'fantome', f: s => s.built <= 30 }],
};

/* ---------- 6. Cœur ---------- */
const coeur = {
  id: 'coeur', name: 'Le Cœur', short: 'Cœur', mood: 'coeur', seed: 23, spawn: [0, 0, 21], yaw: 0, stock: 24, board: [-25, 25, -25, 25],
  theme: { sky: ['#3a2012', '#f0b050', '#22120a'], fog: '#a8702c', fogN: 40, fogF: 135, sun: '#ffdf9c', sunI: 3.1, hemi: ['#ffe9c0', '#6b4a28'], hemiI: 1.2, dir: [.35, .85, .55], bokeh: 0xffd070 },
  shots: [[[0, 26, 34], [0, 15, 26], [0, 1, 0]], [[-14, 5, 14], [-8, 4, 12], [0, 2, 0]], [[7, 4, 9], [3, 3, 8], [0, 2, 0]]],
  start: ['dynamite'], mats: ['bois', 'brique', 'verre', 'metal', 'beton', 'pierre', 'tnt', 'or'],
  make(L) {
    workbench(L, { c: 0x5a3820, pencils: [0xffc52e, 0xe8553a] }); trim(L, -25, 25, -25, 25); L.ground(-25, 25, -25, 25, 0, 'pave', { c: 0xc9a56a }); L.cyl('laiton', 0, -.28, 0, 15, .4, { fixed: true, g: null, c: 0xfff0d0 }); L.floor(-11, 11, -11, 11, .12);
    const face = new THREE.Mesh(new THREE.RingGeometry(13.6, 14.4, 72).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb8842f, metalness: .8, roughness: .3 })); face.position.y = .14; face.receiveShadow = true; L.mesh(face); const hand = (l, w, y) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, .06, l).translate(0, 0, -l / 2), new THREE.MeshStandardMaterial({ color: 0x3a2a20, roughness: .5 })); m.position.y = y; m.receiveShadow = true; L.mesh(m); return m; }; const hM = hand(12.6, .5, .16), hH = hand(8, .8, .17); L.data.min = 12; hM.rotation.y = -12 / 60 * 6.283; hH.rotation.y = -(19.2 / 12) * 6.283; L.tick(dt => { const k = L.data.min; hM.rotation.y += (-k / 60 * 6.283 - hM.rotation.y) * Math.min(1, dt * 3) + Math.sin(G.time * 6.283) * .0006; });
    L.group('heures', 'Heures', () => { for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; L.add({ m: 'or', x: Math.sin(a) * 12.4, y: .12 + .35, z: -Math.cos(a) * 12.4, w: .7, h: .7, d: i % 3 ? 1.2 : 2, ry: -a, g: 'heures' }); } });
    L.grp = 'maison'; L.data.h0 = L.specs.length; house(L, 0, 0, 6, 6, 4, { y: .12, c: [0xe26a4b, 0xd9553c], roof: 'pignon', rc: 0x2f7f86, op: [{ s: 's', at: 0, w: 2, r0: 0, r1: 3, f: null }, { s: 'e', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }, { s: 'w', at: 0, w: 2, r0: 1, r1: 3, f: 'verre' }] }); L.box('bois', 0, .12, -1, 2.2, .8, 1.1, { c: 0x8a5a34 }); for (let i = 0; i < 3; i++) L.cyl('beton', -.7 + i * .7, .92, -1, .25, .08, { c: 0xffffff }); L.data.h1 = L.specs.length; for (let i = L.data.h0; i < L.data.h1; i++) L.specs[i].fixed = L.data.sacred !== false; L.grp = null; labelsMaison();
    // rappels des autres quartiers
    L.group('kiosque', 'Kiosque', () => { house(L, -17.5, 12, 5, 5, 3, { c: [0xe26a4b, 0xf0c27a], dc: 0x2f7f86, op: [{ s: 's', at: 0, w: 2, r0: 1, r1: 2, f: 'verre' }] }); for (let i = 0; i < 3; i++) L.box('bois', -17.5, 3.3 + i * .5, 12, 4.4 - i * 1.4, .5, 4.4 - i * 1.4, { c: i % 2 ? 0xfff0cf : 0x2f7f86 }); });
    L.group('phare', 'Phare', () => { L.cyl('beton', 18, 0, 12, 2, .7, { c: 0x8f979c }); const t = column(L, 'beton', 18, 12, 1.6, 6, 1.4, { y: .7, taper: .09, c: [0xe8553a, 0xfff6e8] }); L.cyl('brique', 18, t, 12, 1.5, .8, { c: 0xe8553a }); L.ball('or', 18, t + .8, 12, .35); }); L.group('cheminee', 'Cheminée', () => { L.box('brique', -18, 0, -13, 3.4, .8, 3.4, { c: 0x7a3a30 }); column(L, 'brique', -18, -13, 1.35, 7, 1.4, { y: .8, taper: .06, c: [0xb24a38, 0xa24232, 0xe8d8c4] }); }); L.group('b', null, () => { for (const [x, z] of [[-14.6, -14], [-14.2, -13], [-15, -16.4]]) barrel(L, x, z, 0, { tag: 'baril' }); });
    L.group('tC', 'Petite tour C', () => { frame(L, 17.5, -14, 4, 7, { c: [0xe9ddd0, 0xd8c9b8] }); L.box('verre', 17.5, 15.02, -11.9, 1.6, 2.3, .16, { c: 0xffd23a }); }); L.core(17.5, 21, -14); L.group('manoir', 'Petit manoir', () => house(L, 0, -19.5, 8, 5, 4, { m: 'pierre', roof: 'pignon', rc: 0x3a3f6a, dc: 0x4a3550, op: [{ s: 's', at: 0, w: 2, r0: 0, r1: 2, f: 'porte' }] }));
    L.group('coffre', 'Coffre', () => { const x = 9.5, z = 9.5, y = 0, P = [L.box('metal', x, y, z - 1.5, 3.3, 2.6, .3, { c: 0xd6a545 }), L.box('metal', x, y, z + 1.5, 3.3, 2.6, .3, { c: 0xd6a545 }), L.box('metal', x - 1.5, y, z, .3, 2.6, 2.68, { c: 0xc2923a }), L.box('metal', x + 1.5, y, z, .3, 2.6, 2.68, { c: 0xc2923a }), L.box('metal', x, 2.6, z, 3.5, .3, 3.5, { c: 0x8a6424 })]; L.after(() => { for (let i = 0; i < 4; i++) P[i].ref && P[4].ref && glue(P[i].ref, P[4].ref, 6000); }); L.core(x, 0, z); });
    // engrenages-ascenseurs
    const gear = (x, y, z, r, v) => { const s = L.add({ m: 'laiton', s: 'cyl', x, y: y - .25, z, w: r * 1.7, h: .5, d: r * 1.7, kin: true }), m = meshOf(part(gearGeo(r, .45, 14).rotateX(Math.PI / 2), 0xd6a545)); L.mesh(m); L.spinner(s, v); L.tick(() => { m.position.set(x, y - .25, z); m.rotation.y = s.a || 0; }); L.cyl('laiton', x, -.1, z, .5, y - .4, { fixed: true, g: null, c: 0x8a6424 }); }; gear(-8, 1.7, 9, 2.2, .7); gear(-11.4, 3.4, 5.6, 2.2, -.7); gear(-10.6, 5.1, .8, 2.4, .7); L.core(-10.6, 5.1, .8);
    L.data.slots = []; for (let i = 0; i < 5; i++) L.data.slots.push({ x: 3.75, y: .62 + i * 1.005, z: -1, w: 1, h: 1, d: 1, ok: false });
    L.soul(25, 0, 1.5, 1.4); L.soul(26, -17.5, 1, 12); L.soul(27, 0, 1, -19.5); L.soul(28, 23.4, .9, 23.4); L.soul(29, -23.4, .9, -23.4);
  },
  steps: L => [
    { t: 'Reprends les trois derniers Noyaux', s: 'Un sur les engrenages, un dans le coffre, un au sommet de la petite tour.', at: () => L.cores.filter(c => !c.got).sort((a, b) => Math.hypot(a.x - pico.x, a.z - pico.z) - Math.hypot(b.x - pico.x, b.z - pico.z))[0], n: 3, c: () => L.cores.filter(c => c.got).length, ok: () => L.cores.every(c => c.got) },
    { t: 'Entre dans la maison', s: '', at: () => ({ x: 0, y: 1.4, z: 1 }), ok: () => Math.abs(pico.x) < 2.2 && Math.abs(pico.z) < 2.3 && pico.y < 3, done: () => G.reveal() },
  ],
  defis: [{ t: 'Trouve les cinq souvenirs du quartier', e: 200, f: () => [25, 26, 27, 28, 29].every(i => G.hasSoul(i)) }, { t: 'Fais tomber la petite tour C', e: 160, f: () => !!structs.get('tC')?.done || G.level.data.tcDone }, { t: 'Vois les deux fins', e: 400, f: () => G.ends() >= 2 }],
};
import { labels } from './score.js';
const labelsMaison = () => { labels.maison = 'La maison'; };

/* ---------- jouets articulés ---------- */
export function car(L, x, z, ry = 0, c = 0xe8553a, y = 0) {
  const s = Math.sin(ry), k = Math.cos(ry), P = (a, b) => [x + a * k + b * s, z - a * s + b * k], q = { x: 0, y: Math.sin(ry / 2), z: 0, w: Math.cos(ry / 2) }; const o = L.grp; L.grp = 'voiture' + x + z; labels[L.grp] = 'Voiture';
  const b = L.add({ m: 'metal', x, y: y + .75, z, w: 1.5, h: .55, d: 3, q, c, g: L.grp, mk: .28, hpk: .12 }), cb = P(0, -.15), cab = L.add({ m: 'verre', x: cb[0], y: y + 1.33, z: cb[1], w: 1.3, h: .6, d: 1.5, q, g: L.grp, hpk: 3 }), rf = L.add({ m: 'metal', x: cb[0], y: y + 1.7, z: cb[1], w: 1.35, h: .1, d: 1.55, q, c, g: L.grp, mk: .1, hpk: .3 });
  const qw = new THREE.Quaternion(q.x, q.y, q.z, q.w).multiply(new THREE.Quaternion(0, 0, .70710678, .70710678)), W = [[-.85, 1], [.85, 1], [-.85, -1], [.85, -1]].map(([a, e]) => { const p = P(a, e); return L.add({ m: 'caoutchouc', s: 'cyl', x: p[0], y: y + .42, z: p[1], w: .82, h: .28, d: .82, q: { x: qw.x, y: qw.y, z: qw.z, w: qw.w }, c: 0x23272c, rest: .1, noScore: true, g: L.grp }); }); L.grp = o;
  const st = { t: 0 }; L.after(() => { if (!b.ref || b.ref.dead) return; cab.ref && glue(b.ref, cab.ref, 40); rf.ref && cab.ref && glue(cab.ref, rf.ref, 40); st.j = W.map(w => { const at = { x: w.x, y: w.y, z: w.z }; const lw = { x: 0, y: 1, z: 0 }, lb = { x: -1, y: 0, z: 0 }; return hingeAxes(b.ref, w.ref, at, lb, lw); }); b.ref.onHurt = () => { st.t = 3; }; }); st.go = t => { st.t = t; }; L.tick(dt => { if (st.t > 0) { st.t -= dt; if (b.ref?.dead) { st.t = 0; return; } for (const j of st.j || []) if (!j.gone) j.j.configureMotorVelocity(st.t > 0 ? -15 : 0, st.t > 0 ? 3 : .2); } }); return { body: b, st };
}
import { hingeAxes } from './blocks.js';

export const CHAPTERS = [marche, port, usine, tours, manoir, coeur];

/* ---------- cartes du mode libre ---------- */
const LT = marche.theme;
const vague = { id: 'vague', name: 'Terrain vague', short: 'Terrain vague', mood: 'titre', seed: 31, spawn: [0, 0, 16], yaw: 0, board: [-32, 32, -32, 32], theme: { ...LT, sky: ['#6fb3b8', '#ffe6b8', '#a3683f'], fog: '#f2d9ac', fogN: 60, fogF: 170 }, make(L) { workbench(L, { r: 44 }); trim(L, -32, 32, -32, 32); L.ground(-32, 32, -32, 32, 0, 'pave', { c: 0xd9cdb8 }); L.ground(-30, -14, -30, -14, .12, 'herbe', { th: .3 }); L.ground(14, 30, -30, -14, .12, 'herbe', { th: .3 }); tree(L, -22, -22, 1.4); tree(L, 22, -22, 1.4); L.group('mur', 'Mur', () => { for (let r = 0; r < 6; r++) for (let i = 0; i < 6; i++) L.box('brique', -5 + i * 2 + (r % 2 ? .5 : -.5), r, -6, 1.98, 1, 1); }); crates(L, 8, 4, PILE); crates(L, -8, 4, PILE); } };
const dominos = { id: 'dominos', name: 'Les Dominos', short: 'Dominos', mood: 'marche', seed: 33, need: 2, spawn: [0, 0, 24], yaw: 0, board: [-30, 30, -30, 30], theme: port.theme, make(L) { workbench(L, { r: 42 }); trim(L, -30, 30, -30, 30); L.ground(-30, 30, -30, 30, 0, 'pave', { c: 0xe6dfd2 }); let i = 0; for (let a = 0; a < 6.283 * 2.6; ) { const r = 24 - a * 1.32, h = 2.4 + a * .16, x = Math.cos(a + 1.57) * r, z = Math.sin(a + 1.57) * r; L.add({ m: 'bois', x, y: h / 2, z, w: 1.3, h, d: .38, ry: -(a + 1.57) , c: COLS[i++ % 5], g: 'dom' + Math.floor(i / 16) }); labels['dom' + Math.floor(i / 16)] = 'Dominos'; a += (1.15 + a * .035) / r; } L.group('coeur', 'Château de cartes', () => frame(L, 0, 0, 5, 4, { m: 'bois', glass: 4 })); } };
const skyline = { id: 'skyline', name: 'La Forêt de tours', short: 'Forêt de tours', mood: 'tours', seed: 37, need: 4, spawn: [0, 0, 26], yaw: 0, board: [-30, 30, -30, 30], theme: { ...tours.theme, sky: ['#28506e', '#ffd0a0', '#4a3154'], fog: '#d8a890' }, make(L) { workbench(L, { r: 42 }); trim(L, -30, 30, -30, 30); L.ground(-30, 30, -30, 30, 0, 'pave', { c: 0xc4bcc0 }); const P = [0xe8796a, 0x6fa8bd, 0xf0c987, 0xb7a3c9, 0x7fb39a]; let k = 0; for (const x of [-15, -5, 5, 15]) for (const z of [-20, -10, 0, 10]) { const n = 'ft' + k; L.group(n, 'Tour', () => frame(L, x + (z / 10 % 2) * 1, z, 3.8, 3 + (k * 7) % 5, { glass: 1, c: P[k % 5] })); k++; } } };
export const FREE = [vague, dominos, skyline];
