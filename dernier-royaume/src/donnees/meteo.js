// États du temps. Chaque valeur se fond d'un état à l'autre.
// brume : épaisseur au loin ; volume : brume éclairée par le soleil ; couverture : nuages ; sombre : ciel de plomb ; pluie, neige : intensité.
export const METEO = {
  clair: { nom: 'Ciel clair', brume: 1, volume: 1, soleil: 1, ambiance: 1, couverture: .34, vent: .6, voile: 0, sombre: 0, pluie: 0, neige: 0, orage: 0 },
  couvert: { nom: 'Ciel couvert', brume: 1.6, volume: 1.3, soleil: .34, ambiance: 1.12, couverture: .84, vent: 1.1, voile: .7, sombre: .12, pluie: 0, neige: 0, orage: 0 },
  brume: { nom: 'Brume', brume: 4.2, volume: 3.8, soleil: .6, ambiance: 1.05, couverture: .5, vent: .25, voile: .5, sombre: 0, pluie: 0, neige: 0, orage: 0 },
  pluie: { nom: 'Pluie', brume: 2.6, volume: 2, soleil: .14, ambiance: 1.0, couverture: 1, vent: 1.35, voile: .9, sombre: .34, pluie: .65, neige: 0, orage: 0 },
  orage: { nom: 'Orage', brume: 3.2, volume: 2.2, soleil: .05, ambiance: .82, couverture: 1, vent: 2.4, voile: .95, sombre: .58, pluie: 1, neige: 0, orage: 1 },
  neige: { nom: 'Neige', brume: 3.6, volume: 1.6, soleil: .22, ambiance: 1.12, couverture: 1, vent: .7, voile: .9, sombre: .08, pluie: 0, neige: 1, orage: 0 },
};
// Chances de passer d'un état au suivant, par saison ; durée en heures du jeu
const S = (clair, couvert, brume, pluie, orage, neige) => ({ clair, couvert, brume, pluie, orage, neige });
export const SUITES = {
  printemps: { clair: S(2, 5, 1, 1, 0, 0), couvert: S(4, 1, 0, 5, 1, 0), brume: S(6, 2, 0, 1, 0, 0), pluie: S(3, 5, 1, 0, 1, 0), orage: S(1, 3, 0, 5, 0, 0), neige: S(1, 2, 0, 1, 0, 0) },
  été: { clair: S(6, 4, 0, 0, 1, 0), couvert: S(5, 1, 0, 2, 3, 0), brume: S(6, 1, 0, 0, 0, 0), pluie: S(4, 3, 0, 0, 2, 0), orage: S(3, 3, 0, 3, 0, 0), neige: S(1, 0, 0, 0, 0, 0) },
  automne: { clair: S(2, 5, 2, 0, 0, 0), couvert: S(3, 1, 1, 6, 1, 0), brume: S(4, 3, 0, 1, 0, 0), pluie: S(2, 4, 2, 0, 1, 0), orage: S(0, 3, 0, 5, 0, 0), neige: S(1, 2, 0, 1, 0, 0) },
  hiver: { clair: S(2, 5, 2, 0, 0, 1), couvert: S(2, 1, 1, 1, 0, 6), brume: S(3, 3, 0, 0, 0, 1), pluie: S(0, 4, 1, 0, 0, 2), orage: S(0, 2, 0, 2, 0, 1), neige: S(2, 4, 1, 0, 0, 1) },
};
export const DUREES = { clair: [4, 9], couvert: [1.5, 4], brume: [1.5, 3], pluie: [1.5, 5], orage: [.8, 2], neige: [2, 6] };
// Lumière selon l'heure : ciel haut, horizon, soleil ou lune, ambiance du ciel et du sol, intensités, brume
export const HEURES = [
  [0, '#0b1430', '#1d2c50', '#a9bfee', '#5b74b4', '#2b3040', 1.15, 1.25, .0042],
  [4.8, '#0f1c3e', '#33406a', '#a9bfee', '#5f77b0', '#2d3140', .8, 1.2, .0046],
  [6, '#3b5282', '#d99a78', '#ff9e62', '#7487ad', '#4a3d38', .9, 1.0, .0055],
  [7.5, '#5c8fc4', '#f0d0a4', '#ffcf94', '#a9bdd6', '#6b5d48', 2.3, 1.15, .0042],
  [12, '#4b8fd0', '#bcd9e6', '#fff0d4', '#bfd3e6', '#7f7455', 3.1, 1.3, .0026],
  [16.5, '#4f88c2', '#e6d6b4', '#ffdca4', '#b4c6dc', '#7a6a4c', 2.8, 1.2, .003],
  [18.7, '#4d6fa6', '#eeb487', '#ffb274', '#929bbd', '#5f4c40', 2.0, 1.1, .0036],
  [20, '#2d3f70', '#c26d62', '#ff7a48', '#7383b4', '#463a40', .7, 1.12, .005],
  [21.3, '#111c40', '#33406c', '#a9bfee', '#5f77b4', '#2d3140', .85, 1.2, .0044],
  [24, '#0b1430', '#1d2c50', '#a9bfee', '#5b74b4', '#2b3040', 1.15, 1.25, .0042],
];
// Étalonnage selon l'heure : exposition, teinte des ombres, teinte des clairs, saturation, contraste
export const ETALONNAGE = [
  [0, 1.15, [.84, .94, 1.2], [.96, 1, 1.06], .78, 1.04], [5, 1.12, [.86, .95, 1.18], [1, .99, 1], .82, 1.04], [6.6, 1.02, [.9, .95, 1.14], [1.07, .99, .9], .98, 1.05], [9, 1, [.95, .98, 1.07], [1.03, 1, .95], 1, 1.06], [13, .98, [.96, .99, 1.05], [1.015, 1, .97], .98, 1.07],
  [17, 1, [.93, .97, 1.09], [1.04, 1, .95], .98, 1.07], [19, 1.04, [.89, .94, 1.14], [1.05, .99, .93], .94, 1.07], [20.6, 1.1, [.84, .92, 1.2], [1.04, .98, .98], .92, 1.05], [22, 1.15, [.84, .94, 1.2], [.96, 1, 1.06], .78, 1.04], [24, 1.15, [.84, .94, 1.2], [.96, 1, 1.06], .78, 1.04],
];
export const SAISONS = ['printemps', 'été', 'automne', 'hiver'];
export const JOURS_PAR_SAISON = 12;
