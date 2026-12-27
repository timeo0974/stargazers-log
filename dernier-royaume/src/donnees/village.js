// Plan de Valombre. Uniquement des données (mètres, x vers l'est, z vers le sud) : réutilisables dans un autre moteur.
const PI = Math.PI;
export const RIVIERE = { niveau: -.95, x: z => 37 + 5 * Math.sin(z * .05 + .6) + 3 * Math.sin(z * .021), largeur: 4.6 };
export const CHEMINS = [
  { l: 3.4, pts: [[84, 9], [66, 8], [50, 6], [38, 5], [26, 3.6], [9, 1]] },
  { l: 3, pts: [[-9, 2], [-22, 6.5], [-34, 8.5], [-52, 6], [-84, 4]] },
  { l: 2.6, pts: [[1, -7], [3.5, -18], [1.5, -28], [2, -36]] },
  { l: 2, pts: [[6, -5], [11, -8.5], [13, -10]] }, { l: 1.8, pts: [[4, 7], [7.5, 11], [9, 14.5]] }, { l: 1.6, pts: [[-4, 7], [-8, 11], [-9.6, 14.8]] },
  { l: 1.8, pts: [[-28, 8], [-33, 13], [-36, 17]] }, { l: 1.8, pts: [[47, 6], [51, -6], [50, -18], [50, -27]] }, { l: 1.6, pts: [[-22, 6], [-27, -2], [-31, -9]] },
];
export const PLACE = { x: -.5, z: .5, r: 9.5 };
export const CHAMP = { x: 20, z: 34, l: 15, p: 14 };
export const PRE = { x: -36, z: -17, l: 19, p: 13 };
// mur : S = façade (+z local), N = arrière, E/O = pignons. x : position le long du mur.
export const BATIMENTS = [
  { id: 'auberge', nom: 'Auberge du Cerf', x: -17.5, z: -4, rot: PI / 2, l: 11.4, p: 8.4, h: 3, toit: 'tuile', tCoul: '#a34f3a', pente: 1.02, cheminee: { x: 5.7, z: -.4 },
    portes: [{ id: 'auberge', mur: 'S', x: 0, l: 1.35, h: 2.25 }], fenetres: [['S', -3.7], ['S', 3.5], ['N', -3.6], ['O', -2.1], ['O', 1.8], ['E', 2.7]],
    meubles: [['dungeon/bar-straight-a', -4.6, 0, -1.5, 0], ['dungeon/bar-straight-b', -3.2, 0, -1.5, 0], ['dungeon/bar-straight-a', -1.8, 0, -1.5, 0], ['dungeon/keg', -4.6, 0, -3.35, 0], ['dungeon/bartop-b-medium', -2.7, 0, -3.95, 0], ['dungeon/barrel-large', -.9, 0, -3.4, .4], ['dungeon/bottle-a-green', -3.0, .7, -1.45, 0], ['dungeon/plate-stack', -4.4, .7, -1.4, .4], ['dungeon/bottle-c-brown', -2.1, .7, -1.5, 1], ['dungeon/candle-triple', -1.35, .7, -1.45, 0],
      ['dungeon/table-round-medium', 2.7, 0, 2.2, .3], ['dungeon/stool-round', 1.7, 0, 2.5, 0], ['dungeon/stool-round', 3.6, 0, 2.7, 0], ['dungeon/stool-round', 2.7, 0, 1.2, 0], ['dungeon/plate-food-a', 2.5, .7, 2.1, 0], ['dungeon/bottle-a-brown', 3.05, .7, 2.45, 0], ['dungeon/candle-lit', 2.75, .7, 2.6, 0],
      ['dungeon/table-long', 2.3, 0, -2.3, PI / 2], ['dungeon/bench', 1.6, 0, -1.3, 0], ['dungeon/bench', 3, 0, -1.3, 0], ['dungeon/bench', 1.6, 0, -3.3, 0], ['dungeon/bench', 3, 0, -3.3, 0], ['dungeon/plate-food-b', 1.5, .7, -2.2, 0], ['dungeon/candle-lit', 2.4, .7, -2.35, 0], ['dungeon/plate', 3.1, .7, -2.5, 0], ['dungeon/bottle-b-green', 3.3, .7, -2.0, 0],
      ['dungeon/table-small', -3.6, 0, 2.5, 0], ['dungeon/chair', -4.35, 0, 2.5, PI / 2], ['dungeon/chair', -2.85, 0, 2.5, -PI / 2], ['dungeon/candle-lit', -3.6, .7, 2.5, 0], ['dungeon/sword-shield', 1.4, 1.55, -4.02, 0], ['dungeon/crates-stacked', 4.7, 0, -3.4, -.6]],
    feux: [{ x: 5.0, y: .75, z: -.4, atre: true }, { x: -1.3, y: 1.5, z: -1.4, bougie: true }, { x: 2.6, y: 1.6, z: 2.3, bougie: true }] },
  { id: 'forge', nom: 'Forge', x: 13.5, z: -15, rot: 0, l: 7.4, p: 6.2, h: 2.8, mur: 'pierre', toit: 'tuile', tCoul: '#5d6470', pente: .95, cheminee: { x: -3.7, z: .2 }, auvent: 3.4,
    portes: [{ id: 'forge', mur: 'S', x: 1.7, l: 1.25, h: 2.2 }], fenetres: [['S', -1.4], ['N', -1.2], ['E', 0]],
    meubles: [['hexagon/weaponrack', 2.9, 0, -2.4, 0, 4.2], ['resources/iron-bars-stack-medium', .9, 0, -2.4, 0], ['dungeon/table-medium', -1.9, 0, -2.0, 0], ['dungeon/shelves', -1.9, 0, -3.02, 0], ['dungeon/bed-a-single', -2.7, 0, 1.6, 0], ['dungeon/crate-large', 2.9, 0, .4, PI / 2], ['dungeon/candle-lit', -2.3, .7, -1.9, 0], ['dungeon/bottle-a-labeled-brown', -1.5, .7, -2.2, 0], ['dungeon/box-large', 2.7, 0, -1.0, .2],
      ['resources/iron-bars', -3, 0, 5.4, .5], ['dungeon/barrel-small', 3.1, 0, 5.6, 0], ['resources/wood-log-stack', 3.0, 0, 3.9, PI / 2], ['hexagon/bucket-water', -.55, 0, 5.75, 0, 4]],
    feux: [{ x: -2.5, y: 1.35, z: 4.5, forge: true }, { x: -2.2, y: 1.5, z: -1.9, bougie: true }] },
  { id: 'maison', nom: 'Maison bleue', x: 9.5, z: 18, rot: PI, l: 7.6, p: 6.2, h: 2.75, toit: 'chaume', pente: 1.1, volets: '#4d7396', cheminee: { x: 3.8, z: -.2 },
    portes: [{ id: 'maison', mur: 'S', x: -.6, l: 1.2, h: 2.15, clef: 'clef_maison' }], fenetres: [['S', 2.1], ['N', 2.3], ['O', -.9]],
    meubles: [['dungeon/bed-b-double', -2.35, 0, -1.8, 0], ['dungeon/table-small', 1.3, 0, 1.7, 0], ['dungeon/chair', .55, 0, 1.7, PI / 2], ['dungeon/candle-lit', 1.3, .7, 1.7, 0], ['dungeon/bookcase-single', .9, 0, -2.75, 0], ['dungeon/shelf-small-books', 2.6, 1.5, -2.95, 0], ['dungeon/barrel-small', 3.2, 0, -2.4, 0], ['dungeon/trunk-medium-b', -.7, 0, -2.5, 0]],
    feux: [{ x: 3.15, y: .7, z: -.2, atre: true }, { x: 1.3, y: 1.6, z: 1.7, bougie: true }] },
  { id: 'perrin', nom: 'Maison de Perrin', x: -10.5, z: 18.5, rot: PI * .93, l: 6.4, p: 5.4, h: 2.55, toit: 'chaume', pente: 1.1, volets: '#7a6a3e',
    portes: [{ id: 'perrin', mur: 'S', x: .7, l: 1.15, h: 2.1 }], fenetres: [['S', -1.5], ['E', .2]],
    meubles: [['dungeon/bed-floor', -2.2, 0, -1.4, 0], ['dungeon/bed-floor', -.7, 0, -1.6, .15], ['dungeon/table-small', 2.0, 0, -1.6, .2], ['dungeon/stool', 1.3, 0, -1.2, 0], ['dungeon/crate-small', 2.4, 0, .9, PI / 2], ['dungeon/bucket', -2.5, 0, 1.3, 0], ['dungeon/plate', 2.0, .7, -1.6, 0]],
    feux: [{ x: 1.9, y: 1.4, z: -1.6, bougie: true }] },
  { id: 'grange', nom: 'Grange', x: 2, z: -42, rot: 0, l: 11, p: 9, h: 3.5, mur: 'bois', toit: 'chaume', pente: .95,
    portes: [{ id: 'grange', mur: 'S', x: 0, l: 2.5, h: 2.75, double: true, clef: 'clef_grange' }], fenetres: [['E', 0], ['O', 0]],
    meubles: [['hexagon/haybale', -4.2, 0, 2.6, .2, 4], ['hexagon/haybale', -4.3, 0, 1.4, -.1, 4], ['hexagon/haybale', -4.2, .72, 2.0, .15, 4], ['hexagon/haybale', 4.2, 0, 3.0, 1.4, 4], ['hexagon/haybale', 4.3, 0, -3.2, .3, 4], ['hexagon/cart', 2.8, 0, -.3, .5, 2.7], ['hexagon/ladder', -5.2, 0, -1.6, PI / 2, 3.6], ['dungeon/crates-stacked', -2.2, 0, -3.5, .3], ['dungeon/crate-large', -1.0, 0, -2.6, .1], ['dungeon/barrel-large', .8, 0, -3.6, 0], ['resources/food-flour', -4.6, 0, -.2, 1.2, 1.5], ['resources/food-flour', -4.55, 0, .45, 1.7, 1.5], ['resources/food-flour', -4.6, .6, .1, 1.5, 1.5], ['hexagon/shovel', 5.1, .1, 1.2, 0, 3.4]],
    feux: [] },
];
// Décors extérieurs : modèle, x, z, rotation, échelle, options (sans : pas d'obstacle ; r : obstacle rond ; y : décalage)
export const DEHORS = [
  ['hexagon/building-well', 0, 0, .4, 3.1, { r: 1.05 }], ['hexagon/building-church', -39, 23, 2.35, 8.4, {}], ['hexagon/cart-merchant', -6.4, -9.8, .5, 2.7, {}], ['hexagon/crate-long-a', -4.4, -8.4, .3, 3.2, {}], ['hexagon/crate-long-c', -3.2, -8.7, .12, 3.2, {}], ['resources/food-crate-small-berries', -8.6, -8.2, .2, 1, {}],
  ['dungeon/barrel-large', -12.4, -8.3, 0, 1, {}], ['dungeon/barrel-small', -12.4, -7.2, 0, 1, {}], ['dungeon/bench', -12.6, 1.4, PI / 2, 1, {}], ['resources/wood-log-stack', -12.3, 4.6, PI / 2, 1, {}], ['hexagon/trough-long', -12.6, 6.6, 1.3, 4.4, {}],
  ['hexagon/wheelbarrow', 7, -34, 2.2, 3.6, {}], ['hexagon/haybale', -5.4, -36.4, .3, 4, {}], ['hexagon/haybale', -5.6, -37.6, .2, 4, {}], ['resources/wood-planks-stack-medium', 9.2, -38, .1, 1, {}], ['hexagon/resource-stone', 19, -9.5, .5, 3.2, {}], ['dungeon/box-large', 18.4, -12.6, .3, 1, {}],
  ['resources/food-basket-a-berries', 14.4, 22, .4, 1, {}], ['dungeon/barrel-small', 5.1, 15.9, 0, 1, {}], ['hexagon/trough-long', -33, -13, 0, 4.8, {}], ['hexagon/boat', 33.6, 17, .5, 6.5, {}], ['hexagon/target', -17, -17, 2.4, 5, {}], ['hexagon/target', -14.6, -18.4, 2.6, 5, {}],
  ['hexagon/cart', 74, 9.5, 2.0, 3, {}], ['resources/wood-log-stack', 72, 6, .4, 1.2, {}], ['resources/wood-log-stack', 71.5, 11.8, 1.2, 1.2, {}], ['dungeon/barrel-large', 70.8, 8.4, 0, 1, {}], ['dungeon/crates-stacked', 71.2, 9.8, 1, 1, {}],
  ['hexagon/wall-straight-gate', -67, 5, PI / 2, 4.2, {}], ['hexagon/wall-straight', -67, -3.4, PI / 2, 4.2, {}], ['hexagon/wall-straight', -67, 13.4, PI / 2, 4.2, {}], ['hexagon/wall-straight', -68, -11.4, 1.75, 4.2, {}], ['hexagon/wall-straight', -68, 21.4, 1.4, 4.2, {}],
  ['dungeon/crates-stacked', 27.6, .2, .4, 1, {}], ['hexagon/bucket-arrows', 28.6, .6, 0, 4, {}], ['hexagon/tent', 27, -2.6, .2, 5.6, {}], ['dungeon/bench', 26, 1.1, 0, 1, {}],
];
export const MOULIN = { x: 50, z: -35, rot: .5, e: 8 };
export const CHATEAU = { x: -215, z: -150, y: 27, e: 25 };
export const CHEVAUX = [{ id: 'noisette', nom: 'Noisette', modele: 'hexagon/horse-c', x: -33.6, z: -15.2, rot: 2.6 }, { id: 'brume', nom: 'Brume', modele: 'hexagon/horse-a', x: -39.5, z: -19, rot: .7 }, { id: 'corbeau', nom: 'Corbeau', modele: 'hexagon/horse-e', x: -41, z: -14.5, rot: -1.9 }];
export const LANTERNES = [[7.4, 4.6], [-8.6, -4.6], [-6.8, 8.2], [23.5, 1.2], [30.2, 6.7], [44.5, 3], [4.6, -20], [-1.6, -35.6], [-24.5, 8.7], [-34, 14.5], [4.2, 13], [18.6, -8]];
export const PONT = { x0: 32.4, x1: 45.2, z: 5.3, l: 3.6 };
export const PANNEAU = { x: 5.6, z: -4.2, rot: -.9 };
export const DEPART = { x: 64, z: 7.9, cap: -PI / 2 };
