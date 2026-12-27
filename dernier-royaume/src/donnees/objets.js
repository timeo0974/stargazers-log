// Objets du jeu. « valeur » (en deniers) servira au commerce.
export const OBJETS = {
  clef_grange: { nom: 'Clé de la grange', texte: 'Une grosse clé de fer. Aldric la gardait à la forge.', modele: 'dungeon/key', important: true },
  clef_maison: { nom: 'Clé de la maison bleue', texte: 'La maison du frère de Maud, au sud de la place.', modele: 'dungeon/key', important: true },
  farine: { nom: 'Sac de farine', texte: 'Pour Maud, à l’auberge.', modele: 'resources/food-flour', important: true },
  bourse: { nom: 'Bourse du collecteur', texte: 'Huit deniers, cachetés au sceau du roi. Quelqu’un les cherche.', modele: 'resources/gems-sack', important: true },
  pomme: { nom: 'Pomme', texte: 'Un peu acide. Les chevaux en raffolent.', modele: 'resources/food-apple-red', valeur: 1 },
  pain: { nom: 'Miche de pain', texte: 'Encore tiède.', modele: 'resources/food-cheese', valeur: 2 },
  fromage: { nom: 'Fromage', texte: 'Affiné dans la cave de l’auberge.', modele: 'resources/food-cheese', valeur: 3 },
};
// Objets posés dans le monde : bat = coordonnées locales au bâtiment. si : condition d'apparition.
export const POSES = [
  { id: 'clef_grange', objet: 'clef_grange', bat: 'forge', x: .45, y: 1.45, z: 2.78, ry: 0, rz: -1.57, e: .8, verbe: 'Prendre' },
  { id: 'farine', objet: 'farine', bat: 'grange', x: -3.75, y: .02, z: .15, ry: 1.3, e: 1.35, verbe: 'Prendre', si: ['service_accepte'] },
  { id: 'pomme1', objet: 'pomme', bat: 'auberge', x: -3.9, y: .72, z: 2.7, e: .55 }, { id: 'pomme2', objet: 'pomme', x: 14.2, z: 20.9, y: .02, e: .6 }, { id: 'pomme3', objet: 'pomme', x: -8.3, z: -7.2, y: .02, e: .6 }, { id: 'pomme4', objet: 'pomme', bat: 'perrin', x: 1.8, y: .72, z: -1.75, e: .5 },
  { id: 'panier', objet: 'fromage', bat: 'maison', x: .75, y: -.1, z: 3.75, ry: .4, e: .9, si: ['matin', 'bourse_perrin'] },
];
export const COFFRES = [
  { id: 'coffre_grange', nom: 'le coffre', bat: 'grange', x: 3.4, z: -3.75, ry: 0, contenu: ['bourse'], saufSi: 'bourse_envolee' },
  { id: 'coffre_maison', nom: 'le coffre', bat: 'maison', x: 2.9, z: 2.35, ry: Math.PI, contenu: ['pomme'] },
];
export const OBJECTIFS = {
  pont: { t: 'Traverser le pont et trouver un toit pour la nuit', lieu: [29.6, 3] },
  auberge: { t: 'Demander un lit à Maud, à l’auberge de la place', lieu: [-13, -4] },
  clef: { t: 'Trouver la clé de la grange à la forge d’Aldric', lieu: [13, -10] },
  grange: { t: 'Prendre un sac de farine dans la grange, au nord', lieu: [2, -37] },
  farine: { t: 'Rapporter la farine à Maud', lieu: [-13, -4] },
  dormir: { t: 'Dormir dans la maison bleue, au sud de la place', lieu: [9, 14.6] },
  libre: { t: 'Voir ce que la nuit a changé à Valombre', lieu: null },
};
