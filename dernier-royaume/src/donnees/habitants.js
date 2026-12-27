// Habitants : apparence, place et activité. La première place dont les conditions sont remplies est retenue.
export const HABITANTS = {
  maud: { nom: 'Maud', role: 'aubergiste', modele: 'rogue', texture: 'rogue_alt_A', cacher: ['Cape'], taille: 1, voix: 1.25, places: [{ bat: 'auberge', x: -3.2, z: -2.45, cap: 0, anim: 'Idle_A' }] },
  aldric: { nom: 'Aldric', role: 'forgeron', modele: 'engineer', texture: 'engineer_alt_A', cacher: ['Goggles', 'Backpack'], taille: 1.04, voix: .78, tient: { modele: 'weapons/hammer-a', e: .75 }, places: [{ si: ['nuit'], bat: 'forge', x: .6, z: 5.4, cap: 0, anim: 'Idle_B' }, { bat: 'forge', x: -.95, z: 3.72, cap: 0, anim: 'Hammering' }] },
  renaud: { nom: 'Renaud', role: 'garde du pont', modele: 'knight', texture: 'knight', cacher: ['Visor'], taille: 1.03, voix: .9, tient: { modele: 'weapons/spear-a', e: .95 }, places: [{ x: 29.4, z: 2.9, cap: 1.45, anim: 'Idle_A' }] },
  perrin: { nom: 'Perrin', role: 'garçon meunier', modele: 'rogue-hooded', texture: 'rogue_alt_B', cacher: ['Mask', 'Cape'], taille: .97, voix: 1.05, places: [
    { si: ['matin', 'perrin_parti'], absent: true },
    { si: ['matin', 'perrin_au_poste'], x: 27.1, z: 4.9, cap: 1.2, anim: 'Sit_Floor_Idle' },
    { trajet: [[-4.5, -31], [-2.5, -24], [-12, -19], [-22.5, -10.5], [-12, -19], [-2, -25]], anim: 'Idle_B' }] },
};
