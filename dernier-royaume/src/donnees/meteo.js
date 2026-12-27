// États du temps. Chaque valeur se fond d'un état à l'autre ; « pluie » reste à ajouter avec ses gouttes et ses sons.
export const METEO = {
  clair: { nom: 'Ciel clair', brume: 1, soleil: 1, ambiance: 1, nuages: .35, vent: .6, voile: 0 },
  couvert: { nom: 'Ciel couvert', brume: 1.7, soleil: .38, ambiance: 1.12, nuages: 1, vent: 1.2, voile: .75 },
  brume: { nom: 'Brume du matin', brume: 5.5, soleil: .55, ambiance: 1.05, nuages: .5, vent: .25, voile: .5 },
};
// Lumière selon l'heure : ciel haut, horizon, soleil ou lune, ambiance du ciel et du sol, intensités, brume
export const HEURES = [
  [0, '#0b1430', '#1d2c50', '#a9bfee', '#5b74b4', '#2b3040', 1.15, 1.25, .0042],
  [4.8, '#0f1c3e', '#33406a', '#a9bfee', '#5f77b0', '#2d3140', .8, 1.2, .0046],
  [6, '#3b5282', '#d99a78', '#ff9e62', '#7487ad', '#4a3d38', .9, 1.0, .0055],
  [7.5, '#5c8fc4', '#f0d0a4', '#ffcf94', '#a9bdd6', '#6b5d48', 2.3, 1.15, .0042],
  [12, '#4b8fd0', '#bcd9e6', '#fff0d4', '#bfd3e6', '#7f7455', 3.1, 1.3, .0026],
  [16.5, '#4f88c2', '#e6d6b4', '#ffdca4', '#b4c6dc', '#7a6a4c', 2.8, 1.2, .003],
  [18.7, '#486aa0', '#f2ab6a', '#ff9c50', '#8c93b4', '#5d4738', 2.1, 1.0, .0042],
  [20, '#2d3f70', '#c26d62', '#ff7a48', '#7383b4', '#463a40', .7, 1.12, .005],
  [21.3, '#111c40', '#33406c', '#a9bfee', '#5f77b4', '#2d3140', .85, 1.2, .0044],
  [24, '#0b1430', '#1d2c50', '#a9bfee', '#5b74b4', '#2b3040', 1.15, 1.25, .0042],
];
export const SAISONS = ['printemps', 'été', 'automne', 'hiver'];
export const JOURS_PAR_SAISON = 12;
