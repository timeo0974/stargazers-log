// L'histoire : le monde a été enfoui sous la paille, et ce que l'on défait se réveille. Huit chapitres, un par décor autour du départ.
// Elle ne bloque jamais le jeu : on peut l'ignorer, casser un cœur en avance, partir au bout du monde et revenir.
import { G, save, on, emit, num, later, store } from './state.js';
import { g, K, cx, cz } from './grid.js';
import { MON, TOTAL, coeurs, changees } from './worlds.js';
import * as MO from './monde.js';
import * as T from './tools.js';
import * as UI from './ui.js';
import * as V from './vivant.js';
import { me } from './player.js';
import { ciel, shake } from './gfx.js';
import { SND, buzz, vib } from './audio.js';

/* ---------- le texte. b : Braise, s : le Souffleur, rien : le récit ---------- */
const PROLOGUE = [
  ['souffle', 'L’hiver, le Souffleur soufflait de la paille sur les rosiers, pour que le gel ne les prenne pas. Un soir, il a eu trop de chagrin pour dormir.'],
  ['bulle', 'Alors il a soufflé de la paille sur le monde entier. « Comme ça, plus rien ne bougera, a-t-il dit. Et plus rien ne s’en ira. »'],
  ['gants', 'Au matin, tout était en bottes de paille. Tout, sauf toi : tu avais gardé ses gants rouges aux mains. Et la paille, ça s’arrache.'],
];
export const CH = [
  { n: 'Les gants rouges', ou: 'Le Tapis', but: 'Ouvre la lanterne', don: 300, r: 7, faim: 25,
    avant: [['', 'La paille n’a pas pris sur tes gants. Garde % et arrache.']], bat: [['', 'Tu entends ? Quelque chose bat, là, dans la lanterne.']],
    fin: [['b', 'Ouf ! De l’air ! Une nuit de plus et je m’éteignais.'], ['b', 'Moi, c’est Braise. Oui, une flamme dans un monde de paille. Je fais très attention.'], ['b', 'Regarde bien : ce que tu défais ne meurt pas. Ça se réveille.'], ['b', 'Il reste des cœurs enfermés un peu partout. Arrache, arrache encore : un brin de paille, et je grandis. Quand je brille, je les sens.']], bilan: 'Tu as ouvert la lanterne. Braise en est sortie.' },
  { n: 'Les oiseaux', ou: 'Le Jardin', but: 'Libère les oiseaux', don: 700, r: 6.5, faim: 150, plein: [['b', 'Ça va mieux ! Je sens des ailes, vers le jardin. Suis-moi.']], vie: 'oiseaux',
    vue: [['b', 'Des cages. Il aimait les oiseaux. Il n’aimait pas quand ils partaient.']], pas: [[['b', 'Un ! Il s’étire. Encore deux.']], [['b', 'Deux ! Le dernier s’impatiente, je l’entends taper du bec.']]],
    fin: [['b', 'Écoute ! Ça faisait longtemps que le matin n’avait plus de bruit.'], ['b', 'Tu as vu les dessins, sous la paille ? Quelqu’un a dessiné partout.'], ['b', 'Qui ça ? Oh… je ne sais plus. Allez, en route.']], bilan: 'Les oiseaux sont sortis des cages. Le matin chante.' },
  { n: 'La cloche', ou: 'La Ville', but: 'Fais tomber le clocher', don: 1500, r: 6, faim: 250, plein: [['b', 'Je sens du bronze, haut perché. Par ici.']], vie: 'cloche',
    vue: [['b', 'La cloche est tout en haut. Grimper ? Pas la peine.'], ['b', 'Arrache les quatre pieds de la tour. Et regarde.']],
    fin: [['b', 'ELLE SONNE ! Tu entends ? La musique revient avec !'], ['b', 'Avant, c’est Nine qui la sonnait. Elle sautait pour attraper la corde.'], ['b', 'J’ai dit Nine ? Je n’ai rien dit. Viens, il fait froid par là-bas.']], bilan: 'Le clocher est tombé. La musique est revenue.' },
  { n: 'Le vent', ou: 'La Banquise', but: 'Trouve le cœur caché', don: 3000, r: 6, faim: 400, plein: [['b', 'Je brille ! Et je grelotte. C’est par là, dans le froid.']], vie: 'vent', cache: 1,
    vue: [['b', 'Même la neige est restée en l’air. Le vent se cache dans un bonhomme.'], ['b', 'Lequel ? Tends l’oreille : plus ça bat vite, plus tu brûles.']], rate: [['b', 'Vide ! Écoute mieux.'], ['b', 'Raté. Il avait pourtant une bonne tête.'], ['b', 'Rien là-dedans. Un autre !']], aide: [['b', 'Bon. Je te le montre, mais c’est bien parce que j’ai froid.']],
    fin: [['b', 'Le vent ! Hé, doucement, je suis une flamme, moi !'], ['b', 'Bon. Nine, c’est sa fille. Les dessins, c’est elle.'], ['b', 'Elle disait que le vent venait de la mer. Et qu’un jour, elle irait voir.']], bilan: 'Le vent est sorti du bonhomme de neige. Les nuages avancent.' },
  { n: 'La fête', ou: 'La Confiserie', but: 'Réveille les chevaux', don: 5000, r: 4.4, faim: 550, plein: [['b', 'Ça sent le sucre et le cheval. Drôle de mélange. Viens !']], vie: 'fete',
    vue: [['b', 'Le manège ! Quatre chevaux, quatre cœurs. Vas-y, je bats la mesure.']], pas: [[['b', 'Et un cheval qui trotte !']], [['b', 'Et deux ! Ça commence à ressembler à une fête.']], [['b', 'Plus qu’un ! Il rue déjà.']]],
    fin: [['b', 'Regarde le ciel ! C’est comme ce soir-là.'], ['b', 'Le soir où elle est partie.']], carte: [['depart', 'Un soir de fête, Nine est partie voir la mer. Elle avait une toute petite valise, et elle a promis d’écrire.']], apres: [['b', 'Lui, il a cru qu’il l’avait perdue. Depuis, il ne voulait plus rien perdre.']], bilan: 'Le manège est reparti. Nine était partie voir la mer.' },
  { n: 'Le feu', ou: 'Le Volcan', but: 'Fais sauter le grand four', don: 8000, r: 9, faim: 700, plein: [['b', 'Je sens de la chaleur. Une chaleur que je connais… Allons-y.']], vie: 'feu',
    vue: [['b', 'Le grand four. C’est… chez moi.'], ['b', 'Ses murs sont trop durs pour tes mains. Mais ces bottes qui rougeoient, tout autour ? Touches-en une, et recule vite.']],
    fin: [['b', 'Il faut que je te dise une chose. Je viens d’ici. Et la nuit où tout s’est arrêté, c’est moi qui séchais sa paille.'], ['b', 'Il pleurait. Il m’a dit : « Brûle avec moi, que plus rien ne s’en aille. »'], ['b', 'Alors j’ai brûlé plus fort que jamais. Je croyais l’aider.'], ['b', 'Tu m’en veux ? … Merci. Viens. On va réparer ça. En éparpillant tout.']], bilan: 'Le grand four a sauté. Braise a avoué : c’est elle qui séchait la paille.' },
  { n: 'Les étoiles', ou: 'La Lune', but: 'Décroche les étoiles', don: 10000, r: 5.5, faim: 900, plein: [['b', 'Tu as vu comme je brille ? Il y en a qui brillaient plus que moi. Là-bas, sur la Lune.']], vie: 'etoiles',
    vue: [['b', 'Cinq étoiles, figées en pleine chute. Coupe-leur le pied, elles feront le reste.']], pas: [[['b', 'Une ! Fais un vœu, vite.']], [['b', 'Deux ! Le ciel se rallume.']], [['b', 'Trois. Tiens, quelque chose est coincé dans la dernière…']], [['b', 'Quatre ! Je vois du papier. C’est une enveloppe !']]],
    fin: [['b', 'Une lettre. Elle est à son nom. Il ne l’a jamais ouverte.'], ['b', 'Il avait trop peur de ce qu’il y avait dedans. On la lit ?']], carte: [['lettre', 'Papa, la mer est plus grande que toute ta paille. Ici tout bouge, tout s’envole, tout repousse. Je ne suis pas perdue. Je suis juste loin. Viens voir. Nine']], apres: [['b', 'Elle avait écrit. Elle avait écrit, et il n’a pas osé lire.'], ['b', 'Au château. Vite.']], bilan: 'Les étoiles sont remontées. Dans la dernière, il y avait une lettre de Nine.' },
  { n: 'Le Souffleur', ou: 'Le Château', but: 'Libère le Souffleur', don: 25000, r: 4.4, faim: 1100, plein: [['b', 'Je suis prête. Il est au château. Reste près de moi, d’accord ?']], vie: 'fin',
    vue: [['b', 'C’est lui. Il s’est figé en dernier, en soufflant encore.'], ['b', 'Son souffle est dans la grosse boule. Sa colère dans la paille rouge, son chagrin dans la bleue.']], pas: [[['s', 'Arrête. Si tu défais tout, tout s’en va.'], ['b', 'Il parle ! Continue !']], [['s', 'J’avais tout gardé. Tout. Pour qu’elle retrouve tout comme avant.'], ['b', 'Encore un !']]],
    fin: [['s', 'Il fait clair. Il y a du vent.'], ['b', 'Elle avait écrit, tu sais. La lettre était dans une étoile.'], ['s', '… « Je ne suis pas perdue. Je suis juste loin. »'], ['s', 'Alors rien n’était cassé. Sauf moi.'], ['b', 'Et tu vois, même ça, ça se répare.']], carte: [['mer', 'Le Souffleur a rempli une toute petite valise. Il a laissé la porte ouverte, et il est parti voir la mer.'], ['gants', 'Toi, tu as gardé les gants. Il reste %n bottes à réveiller, et Braise a tout son temps.']], apres: [['b', 'Bon. On éparpille quoi, maintenant ?']], bilan: 'Le Souffleur est parti rejoindre Nine au bord de la mer.' },
];

/* ---------- état : c chapitre, k 0 on nourrit Braise / 1 on cherche le cœur, f cœurs libérés, v lieu vu, n0 bottes défaites au début ---------- */
const H = () => save.hist ||= { c: 0, k: save.n >= 25 ? 1 : 0, f: [], v: 0, n0: save.n, vu: 0 }; export const etat = H, fini = () => H().c >= CH.length;
const libre = id => H().f.includes(id), duCh = c => coeurs()[c] || [], tous = () => coeurs().flat(); let cible = null, chT = 0, faux = null, seekT = 0, dist = 0, actif = false;
/** Une partie commencée avant l'histoire : les parcelles où elle a posé ses monuments reviennent à neuf. */
export function migre() { if (!save.hist && save.n) MO.neuves(changees()); H(); }
const vit = () => { const c = H().c; for (const k of ['oiseaux', 'cloche', 'vent', 'fete', 'feu', 'etoiles', 'fin']) SND.vie[k] = false; CH.forEach((q, i) => { if (q.vie && i < c) SND.vie[q.vie] = true; }); ciel.vent = SND.vie.vent; ciel.etoiles = SND.vie.etoiles; V.B.on = c > 0; };
/** À l'entrée dans le monde. */
export function ouvre() { const h = H(); vit(); FILE.length = 0; cour = null; box.hidden = true; V.retire(); cible = null; chT = 0; faux = null; seekT = 0; actif = true; ctT = 1; manque = ''; attente = 0; if (h.c < CH.length && h.vu) later(1.2, () => titre(h.c)); if (h.c === 0 && !h.k && !h.vu) dis(CH[0].avant); V.B.plein = 1; h.vu = 1; }
const titre = c => { if (c < CH.length && G.mode !== 'title') UI.banner(CH[c].n, 'Chapitre ' + (c + 1) + (c ? ', vers ' + CH[c].ou.replace(/^Le /, 'le ').replace(/^La /, 'la ') : ''), 2.6); };
/** Rattrapage, une fois par seconde : un cœur parti sans avoir été compté (page fermée au mauvais moment), un chapitre fini mais pas conclu. */
let ctT = 1, manque = '', attente = 0; function controle(r) {
  if ((ctT -= r) > 0) return; ctT = 1; if (complet()) { if (++attente > 5 && muet()) { attente = 0; avance(false); } return; } attente = 0; let v = '';
  for (const q of duCh(H().c)) { if (libre(q.id)) continue; const x = MO.relX(q.x), z = MO.relZ(q.z); if (Math.hypot(x - me.x, z - me.z) > 22 || !MO.slotAt(x, z)?.p) continue; let la = false; for (const s of g.S) if (s.p && !la) for (let i = s.s * g.CAP, e = i + s.n; i < e; i++) if (g.kind[i] === K.COEUR && g.st[i] !== 2 && Math.hypot(cx(i) - x, cz(i) - z) < 3) { la = true; break; } if (!la) v = q.id; }
  if (v && v === manque) { H().f.push(v); manque = ''; store(); } else manque = v;
}
const complet = () => duCh(H().c).every(h => libre(h.id));

/* ---------- un cœur se libère ---------- */
on('coeur', e => {
  if (!actif || G.mode === 'title') return; const X = MO.absX(e.x), Z = MO.absZ(e.z); let b = null, m = 4; for (const h of tous()) { const d = Math.hypot(MO.relX(h.x) - e.x, MO.relZ(h.z) - e.z); if (d < m) { m = d; b = h; } } if (!b || libre(b.id)) return; const h = H(); h.f.push(b.id); if (b.c === h.c) h.k = 1; SND.coeur(); T.eclot(e.x, e.y, e.z, CH[b.c].r); faux = null;
  if (b.c !== h.c) { UI.banner('Un cœur libéré', b.c > h.c ? 'En avance : je le garde au chaud' : '', 2.2); store(); return; } if (complet()) { const l = [e.x, e.z]; b.c === 7 ? apotheose(l) : later(.5, () => avance(false)); } else { const n = duCh(b.c).filter(q => libre(q.id)).length; dis(CH[b.c].pas?.[n - 1] || [], true); } store();
});
/** Dernier cœur du dernier chapitre : la statue entière s'en va en une vague, et l'homme reste. */
function apotheose() { const m = MON[7].o[0], a = tous().find(h => h.id === '7.1'), x = MO.relX(a.x) - 5, z = MO.relZ(a.z) + 4, y = a.y - 2; G.slow = .45; later(.5, () => { G.slow = 1; }); later(.25, () => { T.vague(x - 9, x + 31, z - 9, z + 9, y); SND.crumble(300); vib('fin'); shake(.6); }); for (let k = 0; k < 7; k++) later(1 + k * .45, (x, z) => V.feu(x + (Math.random() - .5) * 50, z + (Math.random() - .5) * 50), x, z); later(2.6, (x, z) => { V.pose(x, z); avance(false); }, x, z); }
function avance(muet) {
  const h = H(), c = h.c, C = CH[c]; if (!C) return; attente = 0; h.c++; h.v = 0; h.k = 0; h.n0 = save.n; h.aide = 0; cible = null; seekT = 0; faux = null; save.coins += C.don; save.total += C.don; vit(); if (c === 0) V.B.on = true; SND.win(); vib('propre'); UI.banner(c === 7 ? 'Le monde est réveillé' : { oiseaux: 'Les oiseaux chantent', cloche: 'La cloche sonne', vent: 'Le vent se lève', fete: 'La fête reprend', feu: 'Le feu repart', etoiles: 'Les étoiles brillent' }[C.vie] || 'Un cœur libéré', `+${num(C.don)} grains`, 2.6); emit('chapitre', c); store();
  if (C.vie === 'cloche') for (const t of [.2, 1.5, 2.8]) later(t, () => SND.cloche(.8, 1)); if (C.vie === 'fete') for (let k = 0; k < 9; k++) later(.4 + k * .5, () => V.feu(me.x + (Math.random() - .5) * 60, me.z + (Math.random() - .5) * 60)); if (muet) { suite(c); return; }
  dis(C.fin, false, () => C.carte ? carte(C.carte, () => { if (c === 7) V.retire(); dis(C.apres || [], false, () => suite(c)); }) : suite(c));
}
function suite(c) { if (H().c === c + 1 && c + 1 < CH.length) titre(c + 1); if (c + 1 < CH.length && H().c === c + 1 && complet()) avance(false); }

/* ---------- à chaque image de jeu ---------- */
/** Renvoie le point à viser (repère de la fenêtre), ou null. */
export function maj(r) {
  parle(r); SND.lieu = Object.keys(LIEUX).find(k => LIEUX[k] === MO.M.ciel?.nom) || ''; const h = H(), C = CH[h.c]; if (!C) { V.B.but = null; V.lueurs([], r); if ((chT -= r) < 0) { chT = .3; pilule(null); } return null; }
  controle(r); if (CH[h.c] !== C) return null; const L = duCh(h.c).filter(q => !libre(q.id)).map(q => ({ x: MO.relX(q.x), y: q.y * 1.2 + .6, z: MO.relZ(q.z), id: q.id, cache: C.cache })); let m = 1e9, P = null; for (const q of L) { const d = Math.hypot(q.x - me.x, q.z - me.z); if (d < m) { m = d; P = q; } } dist = m; if (!P) return null; const b = V.lueurs(L, r); if (b && b.p >= 0) { UI.bat(); if (m < 26) buzz(b.p > .7 ? 9 : 5, 120); }
  if (!h.k) { const n = Math.min(C.faim, save.n - h.n0); V.B.plein = .62 + .5 * n / C.faim; V.B.but = null; if ((chT -= r) < 0) { chT = .15; pilule(h.c ? 'Nourris Braise' : 'Arrache la paille', `${num(n)} sur ${num(C.faim)}`); } if (n < C.faim) return null; h.k = 1; chT = 0; SND.bat(1, 0); SND.tool(); vib('niveau'); UI.bat(); dis(C.plein || C.bat, true); if (h.c) V.B.fete = 1; store(); }
  if (C.cache && !h.aide) { const M = MON[h.c].o.map(([, x, z]) => [x - (MON[h.c].h[0][0] - P.x), z - (MON[h.c].h[0][1] - P.z)]); let mx = 0, mz = 0; for (const [x, z] of M) { mx += x / M.length; mz += z / M.length; } if (Math.hypot(mx - me.x, mz - me.z) > 30) P = { x: mx, y: P.y, z: mz }; else { seekT += r; P.cherche = 1; if (seekT > 55) { h.aide = 1; dis(C.aide, true); } devine(M, C); } }
  if ((chT -= r) < 0) { chT = .25; const n = duCh(h.c).length, d = n - L.length; pilule(C.but, n > 1 ? `${d} sur ${n}` : '', P.cherche ? '' : m > 14 ? num(m) + ' pas' : ''); if (!h.v && m < 46 && G.mode === 'play') { h.v = 1; if (C.vue) dis(C.vue); } }
  cible = P.cherche ? null : P; V.B.but = cible; return cible;
}
/** Bonshommes sans cœur : quand on en a bien entamé un, Braise le dit. */
function devine(M, C) { let q = -1, m = 6.5; M.forEach(([x, z], i) => { const d = Math.hypot(x - me.x, z - me.z); if (d < m) { m = d; q = i; } }); if (!faux) faux = { q: -1, n: save.n, vu: new Set() }; if (q !== faux.q) { faux.q = q; faux.n = save.n; } if (q >= 0 && !MON[3].o[q][6] && !faux.vu.has(q) && save.n - faux.n > 14) { faux.vu.add(q); dis([C.rate[(faux.vu.size - 1) % 3]], true); } }
/** Loin de tout : revenir d'un bond près du prochain cœur. */
export function rejoint() { const L = duCh(H().c).filter(q => !libre(q.id)), q = L[0]; if (!q) return false; save.pos = [q.x, q.z + 24, 0]; return true; }
export const loin = () => actif && !fini() && H().k === 1 && dist > 420 && dist < 1e9;

/* ---------- interface : objectif, paroles, planches ---------- */
const $ = id => document.getElementById(id), box = $('dit'), FILE = []; let cour = null, seq = 0; const IMG = {}; const LIEUX = { tapis: 'Le Tapis', jardin: 'Le Jardin', ville: 'La Ville', neige: 'La Banquise', bonbon: 'La Confiserie', volcan: 'Le Volcan', lune: 'La Lune', chateau: 'Le Château' };
let pS = ''; function pilule(a, b = '', c = '') { const s = a ? a + '|' + b + '|' + c : ''; if (s === pS) return; pS = s; const n = $('but'); n.classList.toggle('on', !!a); if (!a) return; n.children[0].textContent = a; n.children[1].textContent = b; n.children[2].textContent = c; n.children[1].hidden = !b; n.children[2].hidden = !c; }
/** Met des répliques dans la file. vite : coupe ce qui se dit pour passer à celles-ci. */
export function dis(L, vite = false, fin = null) { if (vite && !cour?.fin && !FILE.some(q => q.fin)) { FILE.length = 0; cour = null; } FILE.push(...L.map(([q, t]) => ({ q, t }))); if (fin) { if (L.length) FILE.at(-1).fin = fin; else fin(); } if (!cour) suivant(); }
function suivant() { const f = cour?.fin; cour = null; if (f) f(); if (cour) return; const q = FILE.shift(); if (!q) { box.classList.remove('on'); box.hidden = true; document.body.classList.remove('parle'); return; } cour = { ...q, s: 0, d: 1.7 + q.t.length * .05 }; box.hidden = false; box.className = 'on ' + (q.q === 's' ? 'souf' : q.q === 'b' ? 'brai' : 'reci'); document.body.classList.add('parle'); const im = box.querySelector('img'); im.hidden = !q.q; if (q.q) im.src = IMG[q.q]; box.querySelector('p').textContent = UI.say(q.t); seq++; if (q.q === 'b') { SND.braise(seq); V.B.parle = Math.min(1.6, q.t.length * .03); } else if (q.q === 's') SND.play && SND.grave(seq); }
function parle(r) { if (!cour || document.body.classList.contains('bann')) return; cour.s += r; if (cour.s > cour.d) suivant(); }
export const passe = () => { if (cour && cour.s > .25) { SND.click(); suivant(); } }, muet = () => !cour && !FILE.length;
let pl = null; /** Planches dessinées, plein écran : le jeu attend. */
export function carte(L, fin, bt = 'Continuer') { pl = { L, i: -1, fin, bt }; G.pause = true; emit('planche'); $('recit').hidden = false; tourne(); }
function tourne() { if (!pl) return; pl.i++; const q = pl.L[pl.i]; if (!q) { const f = pl.fin; pl = null; $('recit').hidden = true; G.pause = false; f?.(); return; } const c = $('planche'), k = UI.dessine(q[0]); c.replaceChildren(k); $('rtxt').textContent = q[1].replace('%n', reste()); $('rsuite').textContent = pl.i < pl.L.length - 1 ? 'Continuer' : pl.bt; $('rpasse').hidden = pl.L.length < 2 || pl.i === pl.L.length - 1; c.classList.remove('va'); void c.offsetWidth; c.classList.add('va'); }
export const planche = () => !!pl, avancePlanche = () => { SND.click(); tourne(); };
const reste = () => num(TOTAL - save.n).replace(/\s/g, '\u00a0');
export const prologue = fin => carte(PROLOGUE, fin, 'Commencer');
/** Images trouvées et chapitres vécus, pour l'album. */
export function resume() { const c = H().c; return { faits: CH.slice(0, c).map((q, i) => ({ n: q.n, t: q.bilan, i })), suite: c < CH.length ? { n: CH[c].n, t: CH[c].but + ', ' + CH[c].ou, i: c } : null, total: CH.length, planches: [...PROLOGUE, ...CH.slice(0, c).flatMap(q => q.carte || [])].filter((p, i, a) => a.findIndex(r => r[0] === p[0]) === i).map(([d, t]) => [d, t.replace('%n', reste())]) }; }
export function init(img, toc) { IMG.b = img.braise; IMG.s = img.souffleur; box.onclick = passe; toc(box); $('rsuite').onclick = avancePlanche; toc($('rsuite')); $('rpasse').onclick = () => { if (!pl) return; pl.i = pl.L.length - 1; SND.click(); tourne(); }; toc($('rpasse')); }
