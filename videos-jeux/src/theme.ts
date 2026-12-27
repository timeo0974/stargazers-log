import {Easing} from 'remotion';

export const FPS = 30;
export const L = 1080;
export const H = 1920;

export const courbes = {
  sortie: Easing.bezier(0.16, 1, 0.3, 1),
  entree: Easing.bezier(0.55, 0, 0.9, 0.45),
  double: Easing.bezier(0.65, 0, 0.35, 1),
  course: Easing.bezier(0.35, 0.15, 0.65, 0.85),
  chute: Easing.bezier(0.4, 0, 1, 0.7),
};

export const ressorts = {
  vif: {damping: 13, stiffness: 210, mass: 0.7},
  mou: {damping: 9, stiffness: 120, mass: 0.8},
  sec: {damping: 20, stiffness: 260, mass: 0.6},
};

export const etage = {
  titre: "'Limelight'",
  texte: "'Barlow Condensed'",
  cielHaut: '#12304A',
  cielBas: '#3B6F80',
  ville: '#0D2436',
  villeLoin: '#1B4359',
  mur: '#0A1C2B',
  ocre: '#F4B845',
  ocreFonce: '#D8952A',
  menthe: '#8CCBAE',
  mentheFonce: '#5FA688',
  brique: '#BF4530',
  briqueFonce: '#8C2D1F',
  ivoire: '#FBEFD5',
  laiton: '#D9A35B',
  sombre: '#1C435A',
  sombreFonce: '#15344A',
  peau: '#F2C29B',
  encre: '#12202C',
};

export const essai = {
  titre: "'Bowlby One'",
  texte: "'Rubik'",
  fond: '#FFD02B',
  fondChiffre: '#F6BA0C',
  chiffre: '#EBA900',
  encre: '#251C55',
  rouge: '#F2452D',
  blanc: '#FFFFFF',
  violet: '#8A4DE8',
  cyan: '#18A8C4',
  vert: '#1E9E63',
};

export const tri = {
  titre: "'Rammetto One'",
  texte: "'Fredoka'",
  fond: '#4B0F22',
  fondClair: '#7A1A2E',
  fondNoir: '#2A0713',
  braise: '#FF6A1F',
  feu: '#FFB52E',
  creme: '#FFE9C9',
  casier: '#8E2A3C',
  casierFonce: '#651A2B',
  encre: '#2A0713',
  colis: ['#FF6E9F', '#2CC0B0', '#FFC93C', '#9A73F5'],
  colisFonce: ['#D9447A', '#16907F', '#DB9E12', '#7048CF'],
};
