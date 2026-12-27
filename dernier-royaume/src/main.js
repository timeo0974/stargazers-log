// Le Dernier Royaume, V1. Point d'entrée : assemble les systèmes et fait tourner la boucle.
import * as THREE from 'three';
import { Rendu, QUALITES } from './moteur/rendu.js';
import { Modeles } from './moteur/modeles.js';
import { Collisions } from './moteur/collisions.js';
import { Camera } from './moteur/camera.js';
import { Entrees } from './moteur/entrees.js';
import { Audio } from './moteur/audio.js';
import { borne, vers } from './moteur/maths.js';
import { creerTerrain, creerRiviere, uEau, hauteur, lireMasque } from './monde/terrain.js';
import { creerVillage } from './monde/village.js';
import { bougerPorte } from './monde/batiments.js';
import { Vegetation } from './monde/vegetation.js';
import { Ciel } from './monde/ciel.js';
import { Horloge } from './monde/horloge.js';
import { Feux } from './monde/feux.js';
import { Meteo } from './monde/meteo.js';
import { Effets } from './monde/effets.js';
import { Particules } from './moteur/particules.js';
import { Physique } from './moteur/physique.js';
import { U, chargerMatieres } from './moteur/matieres.js';
import { Personnage } from './acteurs/personnage.js';
import { Marcheur, ALLURES } from './acteurs/marcheur.js';
import { Habitants } from './acteurs/habitants.js';
import { Etat, Reglages, neuf } from './jeu/etat.js';
import { Interactions } from './jeu/interactions.js';
import { UI } from './ui/ui.js';
import { DEPART, RIVIERE } from './donnees/village.js';
import { OBJETS, POSES, COFFRES, OBJECTIFS } from './donnees/objets.js';
import { DIALOGUES, INTRO, AVIS, LENDEMAIN } from './donnees/dialogues.js';
const Q = new URLSearchParams(location.search), $ = i => document.getElementById(i), V = (x, y, z) => new THREE.Vector3(x, y, z);
const J = globalThis.DR = { mode: 'charge', temps: U.temps, U, pret: false, erreurs: [] }; addEventListener('error', e => J.erreurs.push(e.message)); addEventListener('unhandledrejection', e => J.erreurs.push(String(e.reason?.stack || e.reason)));
const ui = J.ui = new UI(), etat = J.etat = new Etat(), R = Reglages.lire(); if (!reglagesChoisis() && matchMedia('(pointer: coarse)').matches) R.qualite = 'basse'; if (Q.get('qualite')) R.qualite = Q.get('qualite');

function reglagesChoisis() { try { return localStorage.getItem('dernier-royaume.reglages'); } catch { return null; } } // réglages déjà choisis ?

async function charger() {
  const toile = $('toile'), rendu = J.rendu = new Rendu(toile); rendu.regler(R.qualite); const scene = rendu.scene, souffle = () => new Promise(r => setTimeout(r));
  await Modeles.charger(PAQUET, k => ui.charge(k * .44)); ui.charge(.46, 'Taille de la pierre'); await souffle(); await chargerMatieres(PAQUET.matieres); ui.charge(.54, 'Tracé des chemins'); await souffle();
  const col = J.col = new Collisions(); creerTerrain(scene); const eau = creerRiviere(scene); ui.charge(.62, 'Construction de Valombre'); await souffle();
  J.feux = new Feux(scene, J.temps); J.village = creerVillage(scene, col, J.feux); ui.charge(.76, 'Plantation des bois'); await souffle();
  J.nature = new Vegetation(scene, col, rendu); ui.charge(.88, 'Réveil des habitants'); await souffle();
  J.horloge = new Horloge(); J.ciel = new Ciel(scene, rendu); J.meteo = new Meteo(J.ciel, J.horloge); J.particules = new Particules(scene); J.effets = new Effets(J.particules, J.village, J.feux, J.nature); J.physique = new Physique(scene, col, J.village.mobiles); col.mobiles = J.physique; rendu.temps = J.temps; rendu.lampes = [...J.feux.lampes.map(L => L.l), J.feux.main];
  rendu.eau = { niveau: RIVIERE.niveau, x: RIVIERE.x, u: uEau, dedans: false, cacher: () => [eau, J.particules.m, J.particules.pluie, J.particules.flocons, ...J.nature.herbes, ...J.nature.semis] }; J.monde = { get nuit() { return J.horloge.nuit; } }; J.corps = new Personnage(scene, { modele: 'ranger', texture: 'ranger', cacher: ['Quiver'] }); J.marcheur = new Marcheur(col); J.camera = new Camera(rendu.camera, col); J.habitants = new Habitants(scene, col, J.village, etat, J.monde); J.inter = new Interactions(); J.audio = new Audio(PAQUET.sons);
  J.entrees = new Entrees(toile, { manche: $('manche'), bouton: $('bouton') }); brancher(); poserObjets(); brancherPhysique(); appliquer('qualite'); appliquer('son'); appliquer('sens'); addEventListener('resize', () => rendu.taille());
  J.horloge.quand('nuit', () => J.habitants.placerTous()); etat.quand(surChangement); J.horloge.quand('jour', () => J.nature.saison(J.horloge.saison)); placerDepart(); rendu.r.compile(scene, rendu.camera); J.pret = true; ui.charge(1); titre(); requestAnimationFrame(boucle);
}
function appliquer(k) { const q = QUALITES[R.qualite] || QUALITES[R.qualite = 'moyenne']; if (k === 'qualite') { J.rendu.regler(R.qualite); J.nature.regler(q); J.ciel.regler(q); J.particules.regler(q.particules); } J.audio.regler(R.son, R.musique); J.camera.sens = R.sens; J.camera.inverse = R.inverse; }

// ---------- Partie ----------
function placerDepart() { const j = etat.d.joueur, m = J.marcheur; if (j) m.placer(j[0], j[2], j[3], j[1]); else m.placer(DEPART.x, DEPART.z, DEPART.cap); J.horloge.heure = etat.d.heure; J.horloge.jour = etat.d.jour; J.camera.caler(m); J.habitants.placerTous(true); rafraichirObjets(); J.nature.saison(J.horloge.saison); J.physique.remettre(); if (etat.d.meteo) J.meteo.reprendre(etat.d.meteo); else J.meteo.changer('clair', true, 6); }
function titre() { J.mode = 'titre'; ui.jeu(false); J.entrees.actif = false; J.entrees.liberer(); ui.montrer('titre', true); const l = []; if (Etat.existe()) l.push(['Continuer', () => lancer(false), 1]); l.push([Etat.existe() ? 'Nouvelle partie' : 'Commencer', () => lancer(true), !Etat.existe()], ['Commandes', () => ui.commandes(() => ui.fermer())], ['Réglages', () => ui.reglages(() => ui.fermer(), appliquer)]); ui.titre(l); if (Q.has('passer')) lancer(!Q.has('garder'), true); }
async function lancer(neuve, vite = false) {
  if (J.lance) return; J.lance = true; J.audio.demarrer(); if (neuve) { etat.effacer(); fermerPortes(); } else etat.charger();
  if (!vite) { await ui.fondu(true); } ui.montrer('titre', false); placerDepart(); if (neuve && !vite) { J.mode = 'recit'; await ui.recit(INTRO); } if (Q.get('h')) J.horloge.heure = +Q.get('h'); if (Q.get('x')) { J.marcheur.placer(+Q.get('x'), +Q.get('z'), +(Q.get('cap') || 0)); J.camera.caler(J.marcheur); } if (Q.get('meteo')) { J.meteo.changer(Q.get('meteo'), true); J.meteo.auto = false; } if (Q.get('jour')) { J.horloge.jour = +Q.get('jour'); J.nature.saison(J.horloge.saison); }
  jouer(); ui.objectif(etat.d.objectif); ui.fondu(false); J.lance = false; sauver();
}
function jouer() { J.mode = 'jeu'; objT = 0; ui.fermer(); ui.jeu(true); J.entrees.vider(); J.entrees.actif = true; J.horloge.pause = false; }
function pause() { if (J.mode !== 'jeu') return; J.mode = 'pause'; J.entrees.actif = false; J.entrees.liberer(); J.horloge.pause = true; sauver(); ui.cible(null); menuPause(); }
function menuPause() { ui.feuille('Halte', c => ui.boutons(c, [['Reprendre', reprendre, 1], ['Sacoche', () => ui.sac(etat, menuPause)], ['Commandes', () => ui.commandes(menuPause)], ['Réglages', () => ui.reglages(menuPause, appliquer)], ['Retour au titre', () => { ui.fermer(); titre(); }]])); }
function reprendre() { jouer(); if (!J.entrees.tactile) J.entrees.capturer(); }
function sacoche() { if (J.mode !== 'jeu') return; J.mode = 'pause'; J.entrees.actif = false; J.entrees.liberer(); J.horloge.pause = true; ui.cible(null); J.audio.jouer('handleSmallLeather', { v: .6 }); ui.sac(etat, reprendre); }
function sauver() { if (J.mode === 'titre' || J.mode === 'charge') return; const p = J.marcheur.pos; etat.d.joueur = [p.x, p.y, p.z, J.marcheur.cap].map(n => +n.toFixed(3)); etat.d.heure = J.horloge.heure; etat.d.jour = J.horloge.jour; etat.d.meteo = J.meteo.etat; etat.sauver(); }
function surChangement(g, x) { if (g === 'gain') { ui.gain('Reçu :', OBJETS[x].nom); J.audio.jouer(x.startsWith('clef') ? 'metalLatch' : 'cloth1', { v: .5 }); } else if (g === 'perte') ui.gain('Remis :', OBJETS[x].nom); else if (g === 'deniers') { ui.gain(x > 0 ? 'Reçu :' : 'Remis :', Math.abs(x) + ' deniers'); J.audio.jouer('handleCoins', { v: .6 }); } else if (g === 'objectif') { ui.objectif(x); J.audio.jouer('bookFlip1', { v: .4 }); } else if (g === 'drapeau') { rafraichirObjets(); if (J.mode !== 'dialogue') J.habitants.placerTous(); } }

// ---------- Portes, objets, coffres ----------
const fermerPortes = () => { for (const d of J.village.portes) { d.cible = 0; d.debloquee = false; bougerPorte(d, 0); } };
function actionnerPorte(d) {
  if (d.cible === 0) { if (d.clef && !d.debloquee && !etat.drapeau('ouvert_' + d.id)) { if (!etat.a(d.clef)) { J.audio.en('doorClose_000', d.centre, J.rendu.camera, { v: .5 }); d.secousse = .35; ui.gain('Fermée à clé :', d.nom); return; } etat.lever('ouvert_' + d.id); J.audio.en('unlock-1', d.centre, J.rendu.camera, { v: .9 }); if (d.id === 'grange' && etat.d.objectif === 'clef') etat.objectif('grange'); }
    const p = J.marcheur.pos; d.sens = (p.x - d.centre.x) * d.dehors.x + (p.z - d.centre.z) * d.dehors.z > 0 ? 1 : -1; d.cible = 1; J.audio.en(d.double ? 'creak1' : 'doorOpen_1', d.centre, J.rendu.camera, { v: .75 }); }
  else { d.cible = 0; J.audio.en('doorClose_1', d.centre, J.rendu.camera, { v: .7 }); }
}
function posObjet(o) { if (o.bat) { const B = J.village.batiments[o.bat]; return { p: B.monde(o.x, o.y ?? .02, o.z), r: B.b.rot }; } return { p: V(o.x, hauteur(o.x, o.z) + (o.y || 0), o.z), r: 0 }; }
function poserObjets() {
  const s = J.rendu.scene; J.objets = {}; J.coffres = {};
  for (const o of POSES) { const { p, r } = posObjet(o), m = Modeles.objet(OBJETS[o.objet].modele), g = new THREE.Group(); m.scale.multiplyScalar(o.e || 1); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0); g.add(m); g.position.copy(p); g.rotation.y = r; s.add(g); J.objets[o.id] = { o, g, p }; const vis = p.clone(); vis.y += .15; J.inter.ajouter({ pos: () => g.visible ? vis : null, rayon: 1.5, haut: .1, priorite: .25, texte: () => (o.verbe || 'Ramasser') + ' : ' + OBJETS[o.objet].nom.toLowerCase(), faire: () => prendre(o) }); }
  for (const c of COFFRES) { const { p, r } = posObjet(c), m = Modeles.objet('dungeon/chest'), g = new THREE.Group(); g.add(m); g.position.copy(p); g.rotation.y = r + c.ry; s.add(g); let cv; m.traverse(q => { if (/lid/.test(q.name)) cv = q; }); J.col.boite({ x: p.x, y: p.y + .45, z: p.z, dx: .56, dy: .45, dz: .42, rot: r + c.ry, camera: false }); const K = J.coffres[c.id] = { c, g, cv, k: 0, ouvert: false }; const vis = p.clone(); vis.y += .8; J.inter.ajouter({ pos: vis, rayon: 1.9, texte: () => !K.ouvert ? 'Ouvrir ' + c.nom : etat.d.coffres.includes(c.id) || vide(c) ? null : 'Prendre : ' + OBJETS[c.contenu[0]].nom.toLowerCase(), faire: () => { if (!K.ouvert) { K.ouvert = true; J.audio.en('creak2', p, J.rendu.camera, { v: .8 }); if (vide(c) || etat.d.coffres.includes(c.id)) ui.gain('Le coffre est', 'vide'); } else { etat.d.coffres.push(c.id); geste('PickUp'); for (const o of c.contenu) etat.donner(o); if (c.contenu.includes('bourse')) etat.lever('bourse_trouvee'); sauver(); } } }); }
  for (const d of J.village.portes) J.inter.ajouter({ pos: d.centre, rayon: d.double ? 2.3 : 1.75, texte: () => d.k > .05 && d.k < .95 ? null : d.cible ? 'Fermer la porte' : 'Ouvrir la porte', faire: () => { geste('Interact', 1.6); actionnerPorte(d); } });
  for (const h of Object.values(J.habitants.l)) { const p = V(0, 0, 0); J.inter.ajouter({ pos: () => h.absent ? null : p.copy(h.m.pos).setY(h.m.pos.y + (h.place.anim.startsWith('Sit') ? .9 : 1.25)), rayon: h.id === 'maud' ? 2.3 : 2, priorite: .5, texte: () => 'Parler à ' + h.d.nom, faire: () => parler(h.id) }); }
  for (const c of J.village.chevaux) J.inter.ajouter({ pos: V(c.x, c.g.position.y + 1.4, c.z), rayon: 1.8, texte: () => etat.a('pomme') ? 'Donner une pomme à ' + c.nom : 'Caresser ' + c.nom, faire: () => { geste('Interact'); if (etat.a('pomme')) { etat.retirer('pomme'); etat.lever('ami_' + c.id); J.audio.en('eat-1', c.g.position, J.rendu.camera, { v: .8 }); } else ui.gain(c.nom, etat.drapeau('ami_' + c.id) ? 'vous reconnaît' : 'vous laisse approcher'); J.audio.en('horse-1', c.g.position, J.rendu.camera, { v: .55, h: 1 + (c.x % 3) * .05 }); } });
  J.inter.ajouter({ pos: J.village.panneau, rayon: 2, texte: () => 'Lire l’avis', faire: async () => { etat.lever('avis_lu'); await converser('Avis placardé', '', AVIS); } });
  { const B = J.village.batiments.maison, p = B.monde(-2.35, .7, -1.1); J.inter.ajouter({ pos: p, rayon: 2.1, priorite: -.2, texte: () => !etat.drapeau('farine_rendue') ? null : 'Dormir', faire: dormir }); }
}
const vide = c => c.saufSi && etat.drapeau(c.saufSi);
function rafraichirObjets() { for (const { o, g } of Object.values(J.objets)) g.visible = !etat.d.pris.includes(o.id) && etat.ok(o.si, J.monde); }
const geste = (n, v = 1.35) => { J.corps.faire(n, { vitesse: v }); J.fige = .28; };
function prendre(o) { etat.d.pris.push(o.id); geste(o.y > .6 ? 'Interact' : 'PickUp'); etat.donner(o.objet); rafraichirObjets(); if (o.objet === 'clef_grange' && etat.d.objectif === 'clef') etat.objectif('grange'); if (o.objet === 'farine') etat.objectif('farine'); sauver(); }

// ---------- Objets libres ----------
function brancherPhysique() {
  const F = J.physique; F.choc = (x, v) => { const k = x.d.matiere === 'bois' && x.d.masse > 30 ? 'lourd' : x.d.matiere, n = k === 'paille' ? 'cloth1' : k === 'verre' ? 'impactGlass_medium_000' : k === 'lourd' ? 'impactWood_heavy_00' + (Math.random() < .5 ? 0 : 2) : 'impactWood_medium_00' + (Math.random() * 2 | 0); J.audio.en(n, x.g.position, J.rendu.camera, { v: borne(v * .13, .06, .8), var_: .12 }); if (v > 3 && !J.maison) J.particules.emettre('poussiere', x.g.position, 3, { ecart: x.r * .6 }); };
  F.bris = (x) => { const v = x.d.matiere === 'verre'; J.audio.en(v ? 'glass_00' + (Math.random() < .5 ? 1 : 4) : 'impactPlank_medium_00' + (Math.random() < .5 ? 0 : 2), x.g.position, J.rendu.camera, { v: .9 }); if (v) { J.audio.en('splash-3', x.g.position, J.rendu.camera, { v: .25, h: 1.6 }); J.particules.emettre('goutte', x.g.position, 14, { v: [0, 1.4, 0], jet: 1.2, c: '#5a2a20' }); } else J.particules.emettre('poussiere', x.g.position, 10, { ecart: x.r * .7, jet: .8, e: 1.5 }); };
  for (const x of F.l) if (x.d.porte) { const p = V(0, 0, 0); J.inter.ajouter({ pos: () => x.vivant && x !== F.porte ? p.copy(x.g.position) : null, rayon: 1.25 + x.r * .5, haut: 0, secondaire: true, texte: () => 'Soulever : ' + x.d.nom, faire: () => { F.soulever(x, J.marcheur); J.audio.en(x.d.matiere === 'verre' ? 'glass_001' : 'cloth3', x.g.position, J.rendu.camera, { v: .3 }); } }); }
}
function lacher(lance) { const x = J.physique.lacher(lance ? 7.2 : 0, borne(1.4 - J.camera.tangage * 5, -1, 5)); if (x && lance) { J.corps.faire('Interact', { vitesse: 2.4 }); J.audio.jouer('cloth1', { v: .4, h: 1.3 }); } }

// ---------- Dialogues ----------
async function converser(nom, role, lignes, choix = [], bruit) { const av = J.mode; if (av === 'jeu') { J.mode = 'dialogue'; J.entrees.actif = false; J.entrees.liberer(); J.horloge.pause = true; ui.cible(null); ui.jeu(false); } const r = await ui.dire(nom, role, lignes, choix, bruit); if (av === 'jeu') { ui.finDialogue(); reprendre(); } return r; }
async function parler(id) {
  if (J.physique.porte) lacher(false); const h = J.habitants.parler(id), d = DIALOGUES[id], m = J.marcheur; J.mode = 'dialogue'; J.entrees.actif = false; J.entrees.liberer(); J.horloge.pause = true; ui.cible(null); ui.jeu(false); J.interlocuteur = h; J.camera.dialogue(m.pos, h.m.pos, h.place.anim.startsWith('Sit') ? 1.0 : 1.5);
  const bruit = () => J.audio.jouer('impactWood_light_001', { v: .05, h: 2.1 * h.d.voix, var_: .16 }); let n = d.entree.find(([si]) => etat.ok(si, J.monde))[1];
  while (n) { const N = d.noeuds[n]; const ch = (N.choix || []).filter(c => etat.ok(c.si, J.monde)); J.noeud = id + '.' + n; const r = await ui.dire(h.d.nom, h.d.role, N.t, ch.map(c => c.t), bruit); if (N.e) etat.effets(N.e); const c = ch[r]; if (c?.e) etat.effets(c.e); n = c ? c.va : N.va; }
  ui.finDialogue(); J.habitants.finir(id); J.camera.fin(); J.interlocuteur = null; J.habitants.placerTous(); reprendre(); sauver();
}

// ---------- Nuit ----------
async function dormir() {
  const nuit1 = !etat.drapeau('matin'); if (nuit1 && etat.a('bourse')) { const r = await converser('Le lit', '', ['Vous avez encore la bourse du collecteur. Dormir, c’est décider de la garder.'], ['Dormir et garder l’argent', 'Pas encore']); if (r !== 0) return; }
  J.mode = 'nuit'; J.entrees.actif = false; J.entrees.liberer(); ui.cible(null); ui.jeu(false); J.audio.jouer('cloth3', { v: .6 }); await ui.fondu(true); $('gains').replaceChildren();
  let phrase = 'Vous dormez sans rêver.'; if (nuit1) { let issue = ['bourse_garde', 'bourse_mensonge', 'bourse_perrin'].find(f => etat.drapeau(f)); if (!issue) { if (etat.a('bourse')) { issue = 'bourse_gardee'; etat.retirer('bourse'); etat.payer(8); etat.lever('perrin_au_poste'); } else { issue = 'bourse_ignoree'; etat.lever('perrin_parti'); etat.lever('bourse_envolee'); } etat.lever(issue); } etat.lever('matin'); phrase = LENDEMAIN[issue]; etat.objectif('libre'); }
  J.horloge.allerA(7.2); J.nature.saison(J.horloge.saison); if (nuit1) J.meteo.changer('brume', true, 1.6); else J.meteo.changer(J.meteo.suivant(), true); if (J.physique.porte) J.physique.lacher(); for (const d of J.village.portes) if (d.id !== 'maison') { d.cible = 0; bougerPorte(d, 0); } const B = J.village.batiments.maison, p = B.monde(-.6, .05, .5); J.marcheur.placer(p.x, p.z, B.b.rot, p.y); J.camera.caler(J.marcheur); J.habitants.placerTous(true); rafraichirObjets();
  await ui.recit([phrase], 3200); jouer(); J.audio.jouer('bell-1', { v: .25 }); ui.fondu(false); sauver();
}

// ---------- Commandes ----------
function brancher() {
  const E = J.entrees; E.perdu = () => { if (J.mode === 'jeu') pause(); }; $('invite').addEventListener('click', () => agir()); $('tSaut').addEventListener('touchstart', e => { e.preventDefault(); E.appuis.add('Space'); }, { passive: false }); $('tLancer').addEventListener('touchstart', e => { e.preventDefault(); E.appuis.add('Clic'); }, { passive: false }); $('tSac').onclick = sacoche; $('tPause').onclick = pause;
  E.touche = e => { if (J.mode === 'dialogue') { if (['Space', 'Enter', 'KeyE'].includes(e.code) && !(e.code !== 'KeyE' && document.activeElement?.closest?.('#dChoix'))) { e.preventDefault(); ui.avancerTexte?.(); } const n = /^(Digit|Numpad)([1-9])$/.exec(e.code); if (n) ui.choisir?.(+n[2] - 1); } else if (J.mode === 'recit' && ['Space', 'Enter', 'KeyE'].includes(e.code)) ui.avancerRecit?.(); else if (J.mode === 'pause' && (e.code === 'Escape' || e.code === 'Tab')) { e.preventDefault(); reprendre(); } else if (J.mode === 'jeu' && e.code === 'Escape' && !E.verrou) pause(); if (e.code === 'F3') { e.preventDefault(); const m = $('mesures'); m.hidden = !m.hidden; } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pause(); J.audio.c?.suspend(); } else J.audio.c?.resume(); }); addEventListener('pagehide', sauver); new MutationObserver(() => { if (J.mode === 'jeu') ui.jeu(true); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
}
function agir() { if (J.mode !== 'jeu') return; if (J.physique.porte) return lacher(false); if (!J.inter.cible) return; J.inter.cible.o.faire(); }

// ---------- Boucle ----------
const pv = new THREE.Vector3(); let pasT = 0, sauveT = 20, objT = 0;
function logique(dt) {
  J.temps.value += dt; const E = J.entrees, m = J.marcheur, cam = J.camera, S = J.rendu.camera; J.horloge.avancer(dt); J.meteo.avancer(dt, J.horloge.pause ? 0 : dt * J.horloge.minutesParSeconde / 60, tonner); J.maison = J.village.maisonDe(m.pos);
  if (J.mode === 'jeu') {
    cam.tourner(E.dx, E.dy); if (E.molette) cam.zoomer(1 + E.molette * .1); const d = E.direction(), s = Math.sin(cam.lacet), c = Math.cos(cam.lacet), fige = J.fige > 0; if (fige) J.fige -= dt; const f = fige ? 0 : 1; m.avancer(dt, (d.x * c + d.y * s) * f, (-d.x * s + d.y * c) * f, E.court && !(J.physique.porte?.d.masse > 8), E.presse('Space')); J.habitants.repousser(m); J.physique.repousser(m, dt); if (J.physique.porte && E.presse('Clic', 'KeyF')) lacher(true); if (E.presse('KeyE', 'Enter')) agir(); if (E.presse('Tab', 'KeyI')) sacoche(); pas(dt, m);
    J.inter.viser(m, cam); const porte = J.physique.porte; if (porte && J.mode === 'jeu') J.inter.cible = { o: {}, t: 'Poser' + (E.tactile ? '' : '   (clic ou F : lancer)'), p: porte.g.position }; if (porte !== J.portait) { J.portait = porte; $('tLancer').hidden = !porte; } const x = J.mode === 'jeu' ? J.inter.cible : null; if (x) { pv.copy(x.p).project(S); ui.cible(x.t, pv.z < 1 ? (pv.x * .5 + .5) * innerWidth : null, (-pv.y * .5 + .5) * innerHeight); } else ui.cible(null); if ((sauveT -= dt) < 0) { sauveT = 20; sauver(); }
    if ((objT -= dt) < 0) { objT = .3; const o = OBJECTIFS[etat.d.objectif]; if (o.lieu) { const X = o.lieu[0] - m.pos.x, Z = o.lieu[1] - m.pos.z, L = Math.hypot(X, Z), dir = ['est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest', 'nord', 'nord-est'][Math.round(Math.atan2(Z, X) / Math.PI * 4 + 8) % 8]; ui.distance(L < 6 ? 'Tout près' : Math.round(L / 5) * 5 + ' m, ' + dir); } else ui.distance(''); ui.heure(J.horloge.texte, J.maison ? J.village.batiments[J.maison].b.nom : 'Jour ' + J.horloge.jour + ', ' + J.horloge.saison); }
  } else { m.avancer(dt, 0, 0, false, false); if (J.interlocuteur) { const h = J.interlocuteur.m.pos; m.cap += (((Math.atan2(h.x - m.pos.x, h.z - m.pos.z) - m.cap + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 8); } }
  J.physique.avancer(dt); for (const h of Object.values(J.habitants.l)) if (!h.absent && h.place.trajet) J.physique.repousser(h.m, dt); E.appuis.clear(); E.dx = E.dy = E.molette = 0;
  for (const p of J.village.portes) { if (Math.abs(p.cible - p.k) > .001) bougerPorte(p, p.cible > p.k ? Math.min(1, p.k + dt * 2) : Math.max(0, p.k - dt * 2.2)); if (p.secousse > 0) { p.secousse -= dt; bougerPorte(p, p.secousse > 0 ? .035 * Math.abs(Math.sin(p.secousse * 38)) : 0); } }
  for (const c of Object.values(J.coffres)) { c.k = vers(c.k, c.ouvert ? 1 : 0, 6, dt); c.cv.rotation.x = -c.k * 1.75; }
  if (!J.corps.unique) J.corps.locomotion(m); J.corps.avancer(dt, m); if (J.physique.porte) { const x = J.physique.porte; J.corps.porter(x.g.position, Math.min(x.t[0], x.t[2]) * .85, x.t[1] * .25, J.physique.k); } J.habitants.avancer(dt, m, S.position);
}
function pas(dt, m) { const v = Math.hypot(m.vit.x, m.vit.z); if (m.atterri && m.chute > 2) { bruitPas(m, 1.3); return; } if (!m.auSol || v < .4) { pasT = .1; return; } if ((pasT -= dt * v / (v > 3 ? 1.78 : .54)) < 0) { pasT = 1; bruitPas(m, v > 3 ? 1 : .6); } }
function bruitPas(m, f) { const i = Math.random() * 5 | 0, q = lireMasque(m.pos.x, m.pos.z); J.effets.pas(m, q[0] > .4 && !J.maison && !m.surBois, f >= 1, J.maison ? 0 : J.meteo.mouille, J.maison ? 0 : J.meteo.neige); if (m.eau > .05) return J.audio.jouer('splash-' + (1 + i), { v: .22 * f, h: 1.3 }); const s = J.maison && J.maison !== 'grange' || m.surBois && !J.maison ? 'footstep_wood_00' : J.meteo.neige > .3 && !J.maison ? 'footstep_snow_00' : q[1] > .4 ? 'footstep_concrete_00' : q[0] > .5 ? 'footstep0' : 'footstep_grass_00'; J.audio.jouer(s + i, { v: .3 * f, var_: .1 }); }
const tonner = () => J.audio.jouer('thunder-1', { v: J.maison ? .35 : .7, h: .85 + Math.random() * .3 });
let martT = 0;
function decor(dt) {
  const S = J.rendu.camera, m = J.marcheur; if (J.mode === 'titre' || J.mode === 'charge') { const t = J.temps.value * .012 + 1.02; S.position.set(Math.sin(t) * 45 - 3, 12.5, Math.cos(t) * 45); S.lookAt(-14, 7.6, -9); J.corps.g.visible = false; } else { J.camera.avancer(dt, m, !!J.maison); J.corps.g.visible = !J.camera.proche; }
  S.updateMatrixWorld(); const n = J.ciel.u.nuit.value, vent = J.ciel.meteo.vent, titre_ = J.mode === 'titre', centre = titre_ ? pv.set(-6, 0, 0) : m.pos; J.ciel.avancer(dt, J.horloge.heure, centre, !!J.maison); J.village.avancer(dt, J.temps.value, vent, n); J.nature.avancer(S.position); J.village.alleger(S.position, J.rendu.q.details); J.rendu.eau.dedans = !!J.maison; J.feux.avancer(dt, titre_ ? S.position : m.pos, titre_ ? 0 : n, J.maison, m.cap);
  let feu = 99; for (const f of J.feux.liste) if (f.flamme && f.d < feu) feu = f.d; J.particules.avancer(J.ciel.meteo, J.ciel); J.effets.avancer(dt, { oeil: S.position, joueur: titre_ ? S.position : m.pos, maison: titre_ ? null : J.maison, nuit: n, meteo: J.ciel.meteo, saison: J.horloge.saison });
  J.audio.ambiance(dt, { pluie: J.ciel.meteo.pluie, froid: J.meteo.neige, nuit: n, dedans: !!J.maison, lieu: J.maison, eau: Math.abs(S.position.x - RIVIERE.x(S.position.z)), feu, vent }); J.audio.musique(dt, titre_ || J.mode === 'recit' ? 'titre' : J.maison === 'auberge' ? 'auberge' : n > .5 ? 'nuit' : 'jour');
  const al = J.habitants.l.aldric; if (al.p.nom === 'Hammering' && !al.parle && J.mode !== 'titre') { const a = al.p.courante, k = a.time / a.getClip().duration; if (k > .52 && martT <= .52) { J.audio.en('hammer-' + (1 + Math.random() * 3 | 0), al.m.pos, S, { v: .5, portee: 38 }); J.effets.forger(J.enclume ||= J.village.batiments.forge.monde(-.95, .86, 4.45)); } martT = k; }
}
let avant = 0; function boucle(t) { requestAnimationFrame(boucle); if (J.manuel) return; const ms = t - avant; avant = t; const dt = borne(ms / 1000, 0, .05); if (J.mode !== 'pause') logique(dt); decor(J.mode === 'pause' ? 0 : dt); J.rendu.image(); if (J.mode === 'jeu') J.rendu.adapter(ms); mesurer(ms); }
// F3 : images par seconde et charge de travail, pour juger la fluidité sur la machine du joueur
let mT = 0, mN = 0, mMax = 0; function mesurer(ms) { const e = $('mesures'); if (e.hidden) return; mT += ms; mN++; mMax = Math.max(mMax, ms); if (mT < 500) return; const i = J.rendu.r.info.render, s = J.rendu.r.getDrawingBufferSize(new THREE.Vector2()); e.textContent = `${Math.round(mN * 1000 / mT)} images/s   pire image ${mMax.toFixed(0)} ms\nqualité ${{ basse: 'Rapide', moyenne: 'Équilibrée', haute: 'Belle' }[R.qualite]}   ${s.x} x ${s.y}   finesse ${Math.round(J.rendu.facteur * 100)} %\n${(i.triangles / 1e6).toFixed(2)} M triangles   ${i.calls} appels\n${J.meteo.etat[0]}, ${J.horloge.saison}`; mT = mN = mMax = 0; }
// Crochets de test : avancer à la main, lire l'état, poser le joueur
Object.assign(J, { Modeles, THREE, ALLURES, hauteur, eauX: RIVIERE.x, agir, parler, dormir, sauver, neuf, pause, reprendre, avancer(n, dt = 1 / 60) { J.manuel = true; for (let i = 0; i < n; i++) logique(dt); for (let i = Math.min(40, Math.max(2, n)); i--;) decor(.05); }, image() { decor(0); J.rendu.image(); }, aller(x, z, cap = 0, y = null) { J.marcheur.placer(x, z, cap, y); J.camera.caler(J.marcheur); J.camera.pos.copy(J.marcheur.pos); } });
charger().catch(e => { J.erreurs.push(String(e.stack || e)); console.error(e); $('chargement').textContent = 'Le jeu n’a pas pu démarrer : ' + e.message; });
