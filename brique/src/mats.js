// Matériaux. hp = énergie encaissée par unité de volume avant rupture ; dens = masse volumique.
export const MATS = {
  bois:       { id: 0,  name: 'Bois',        dens: .55, fric: .72, rest: .12, hp: 62,   val: 1,  snd: 'wood',  cols: [0xd99a52, 0xc98743, 0xe3aa66] },
  brique:     { id: 1,  name: 'Brique',      dens: 1.5, fric: .8,  rest: .06, hp: 105,  val: 2,  snd: 'brick', cols: [0xd9553c, 0xc94a35, 0xe26a4b] },
  verre:      { id: 2,  name: 'Verre',       dens: 1.1, fric: .5,  rest: .08, hp: 7,    val: 2,  snd: 'glass', cols: [0x9fe3e6], glass: true },
  metal:      { id: 3,  name: 'Métal',       dens: 2.8, fric: .55, rest: .18, hp: 2100, val: 6,  snd: 'metal', cols: [0x7d93a6] },
  beton:      { id: 4,  name: 'Béton',       dens: 2.1, fric: .85, rest: .04, hp: 250,  val: 4,  snd: 'stone', cols: [0xb9b4aa, 0xc6c1b6] },
  caoutchouc: { id: 5,  name: 'Caoutchouc',  dens: .7,  fric: 1.1, rest: .92, hp: 900,  val: 2,  snd: 'soft',  cols: [0xff5fa2] },
  or:         { id: 6,  name: 'Or',          dens: 4.5, fric: .5,  rest: .1,  hp: 700,  val: 25, snd: 'metal', cols: [0xffc23a] },
  pierre:     { id: 7,  name: 'Pierre',      dens: 1.9, fric: .85, rest: .04, hp: 180,  val: 3,  snd: 'stone', cols: [0x8d8aa0, 0x7f7c94] },
  tnt:        { id: 8,  name: 'TNT',         dens: .9,  fric: .7,  rest: .1,  hp: 22,   val: 5,  snd: 'wood',  cols: [0xe23b2e] },
  feuille:    { id: 9,  name: 'Feuillage',   dens: .22, fric: .9,  rest: .1,  hp: 22,   val: 1,  snd: 'leaf',  cols: [0x6fae4a, 0x5f9c43, 0x86c159] },
  terre:      { id: 10, name: 'Terre',       dens: 1.3, fric: .95, rest: .0,  hp: 42,   val: 1,  snd: 'soft',  cols: [0x8a5a3b, 0x7c4f33] },
  tissu:      { id: 11, name: 'Toile',       dens: .3,  fric: .8,  rest: .1,  hp: 14,   val: 1,  snd: 'leaf',  cols: [0xf2c14e] },
  // décor fixe
  pave:       { id: 12, name: '', dens: 1, fric: .9, rest: .05, hp: 1e9, val: 0, snd: 'stone', cols: [0xcfc6b4] },
  herbe:      { id: 13, name: '', dens: 1, fric: .95, rest: .02, hp: 1e9, val: 0, snd: 'soft', cols: [0x8fb65c] },
  socle:      { id: 14, name: '', dens: 1, fric: .8, rest: .05, hp: 1e9, val: 0, snd: 'wood', cols: [0x6b4630] },
  laiton:     { id: 15, name: '', dens: 3, fric: .6, rest: .1, hp: 1e9, val: 0, snd: 'metal', cols: [0xc99a3f] },
};
for (const k in MATS) MATS[k].key = k;
export const BUILD_MATS = ['bois', 'brique', 'verre', 'metal', 'beton', 'pierre', 'caoutchouc', 'or', 'tnt'];
