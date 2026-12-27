// Tout ce qui fait progresser : prix, niveaux, arbre de compétences, évolutions, équipement, robots, album.
import { G, save, num } from './state.js';
import { DESSINS } from './worlds.js';

/* ---------- outils : deux améliorations chacun (par petits pas) et une évolution qui change le geste ---------- */
export const TOOLS = [
  { id: 'main', name: 'La main', cost: 0, hint: 'Garde % pour arracher les briques', up: [{ n: 'Doigts', d: 'Prend plus large', c: 80, m: 12 }, { n: 'Vivacité', d: 'Arrache plus vite', c: 120, m: 10 }], evo: { n: 'Six mains', d: 'Chaque geste arrache aussi à gauche et à droite', c: 30000 } },
  { id: 'pelle', name: 'La pelle', cost: 12000, hint: 'Garde % et avance : la pelle creuse une tranchée', up: [{ n: 'Largeur', d: 'Tranchée plus large', c: 1500, m: 12 }, { n: 'Profondeur', d: 'Une couche de plus', c: 9000, m: 4, k: 4 }], evo: { n: 'Pelle mécanique', d: 'Chaque pelletée continue toute seule sur trois longueurs', c: 200000 } },
  { id: 'marteau', name: 'Le marteau', cost: 90000, hint: 'Garde % pour marteler sans arrêt', up: [{ n: 'Rayon', d: 'Cratère plus large', c: 10000, m: 12 }, { n: 'Répliques', d: 'Une onde de plus par coup', c: 50000, m: 4, k: 4 }], evo: { n: 'Marteau-piqueur', d: 'Frappe plus de deux fois plus vite', c: 700000 } },
  { id: 'aspirateur', name: 'L’aspirateur', cost: 200000, hint: 'Garde % : tout vole vers toi, même de loin', up: [{ n: 'Buse', d: 'Aspire plus large', c: 24000, m: 12 }, { n: 'Débit', d: 'Avale plus de briques', c: 27000, m: 12 }], evo: { n: 'Canon à briques', d: 'Au relâchement, recrache tout en trois explosions droit devant', c: 1.4e6 } },
  { id: 'bille', name: 'La bille géante', cost: 600000, cd: 8, hint: 'Lance la bille, garde % pour la guider du regard', up: [{ n: 'Taille', d: 'Bille plus grosse', c: 75000, m: 12 }, { n: 'Élan', d: 'Roule plus longtemps', c: 75000, m: 12 }], evo: { n: 'Triplette', d: 'Trois billes partent ensemble', c: 3e6 } },
  { id: 'dynamite', name: 'La dynamite', cost: 1.2e6, cd: 11, hint: 'Lance tes bâtons, ils sautent à la suite', up: [{ n: 'Souffle', d: 'Explosion plus large', c: 170000, m: 12 }, { n: 'Bâtons', d: 'Un bâton de plus', c: 600000, m: 5, k: 3 }], evo: { n: 'Grappe', d: 'Chaque bâton en projette quatre petits', c: 6.5e6 } },
  { id: 'tornade', name: 'La tornade', cost: 2.2e6, cd: 18, hint: 'Lance-la, garde % pour la guider du regard', up: [{ n: 'Rayon', d: 'Tornade plus large', c: 280000, m: 12 }, { n: 'Durée', d: 'Souffle plus longtemps', c: 280000, m: 12 }], evo: { n: 'Jumelles', d: 'Deux tornades au lieu d’une', c: 11e6 } },
  { id: 'trou', name: 'Le trou noir', cost: 4e6, cd: 36, hint: 'Vise loin, lance, et regarde', up: [{ n: 'Appétit', d: 'Avale plus large', c: 600000, m: 12 }, { n: 'Recharge', d: 'Revient plus vite', c: 600000, m: 12 }], evo: { n: 'Supernova', d: 'Finit en une explosion énorme', c: 24e6 } },
];
export const tool = id => TOOLS.find(t => t.id === id), own = id => !!save.tools[id], lv = (id, k) => save.tools[id]?.[k] || 0, evo = id => !!save.evo[id];
const rond = v => { const p = 10 ** Math.max(0, Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; };
export const upCost = (t, k) => { const u = t.up[k], l = lv(t.id, k); return l >= u.m ? null : rond(u.c * (u.k || 1.75) ** l); }, evoCost = t => evo(t.id) ? null : t.evo.c;

/* ---------- équipement et robots ---------- */
export const EQ = [
  { id: 'baskets', n: 'Baskets', d: 'Cours plus vite', e: l => `+${l * 6} %`, c: 16000, k: 2.7, m: 5 }, { id: 'ressorts', n: 'Ressorts', d: 'Saute plus haut', e: l => `+${l * 8} %`, c: 14000, k: 2.7, m: 5 }, { id: 'gants', n: 'Gants longs', d: 'Attrape de plus loin', e: l => `+${l * 6} %`, c: 30000, k: 2.8, m: 5 },
  { id: 'sac', n: 'Sac à tenons', d: 'Chaque brique rapporte plus', e: l => `+${l * 10} %`, c: 25000, k: 2.3, m: 10 }, { id: 'chrono', n: 'Chrono', d: 'La série attend plus longtemps', e: l => `+${(l * .12).toFixed(2).replace('.', ',')} s`, c: 50000, k: 2.7, m: 5 }, { id: 'radar', n: 'Détecteur d’or', d: 'Les briques dorées brillent de loin', e: l => l ? `${15 + l * 15} tenons` : 'rien', c: 70000, k: 5, m: 3 },
];
export const ROB = [{ n: 'Robots', d: 'Cassent des briques tout seuls', e: l => `${l} sur 5`, c: 130000, k: 4.6, m: 5 }, { n: 'Moteurs', d: 'Robots plus rapides', e: l => `+${l * 30} %`, c: 180000, k: 2.9, m: 6 }, { n: 'Pinces', d: 'Une brique de plus à chaque prise', e: l => `${l + 1} à la fois`, c: 600000, k: 3.8, m: 4 }];
export const eq = id => save.eq[id] || 0, eqCost = e => eq(e.id) >= e.m ? null : rond(e.c * e.k ** eq(e.id)), robCost = i => save.rob[i] >= ROB[i].m ? null : rond(ROB[i].c * ROB[i].k ** save.rob[i]);

/* ---------- niveaux et arbre ---------- */
/** Briques à avoir cassées pour atteindre le niveau L. */
export const seuil = L => L < 2 ? 0 : Math.round(100 * (L - 1) ** 3 / 10) * 10; let LV = 1;
export const niveau = () => { if (save.n < seuil(LV)) LV = 1; while (save.n >= seuil(LV + 1)) LV++; return LV; };
const pc = (r, k, t) => `+${r * k} % ${t}`;
/** Chaque branche : tronc, deux rameaux de deux compétences, une cime. r : rangs, k : prix d'un rang, p : compétence à prendre avant. */
export const SK = [
  { id: 'force', n: 'Force', c: '#e3262e', d: '#a3131a', L: [
    { id: 'poigne', n: 'Poigne', r: 3, d: 'Tous les outils mordent plus large', e: r => pc(r, 7, 'de rayon') }, { id: 'cadence', n: 'Cadence', r: 3, p: ['poigne'], d: 'Main, pelle et marteau frappent plus vite', e: r => pc(r, 9, 'de vitesse') }, { id: 'dur', n: 'Casse-dur', r: 1, p: ['poigne'], d: 'N’importe quel outil casse l’acier et la roche' },
    { id: 'critique', n: 'Coup critique', r: 3, p: ['cadence'], d: 'Certains coups frappent presque deux fois plus large', e: r => `${r * 5} % des coups` }, { id: 'recharge', n: 'Recharge', r: 3, p: ['dur'], d: 'Bille, dynamite, tornade et trou noir reviennent plus vite', e: r => `−${r * 10} % d’attente` }, { id: 'seisme', n: 'Séisme', r: 1, k: 3, p: ['critique', 'recharge'], d: 'Toutes les 20 secondes de casse, le sol tremble et tout saute autour de toi' }] },
  { id: 'butin', n: 'Butin', c: '#ffcb05', d: '#c98f00', L: [
    { id: 'valeur', n: 'Valeur', r: 3, d: 'Chaque brique rapporte plus', e: r => pc(r, 10, 'de tenons') }, { id: 'tenace', n: 'Série tenace', r: 3, p: ['valeur'], d: 'La série attend plus longtemps avant de s’arrêter', e: r => `+${(r * .3).toFixed(1).replace('.', ',')} s` }, { id: 'filon', n: 'Filon', r: 3, p: ['valeur'], d: 'Des briques ordinaires se révèlent en or', e: r => r ? `1 sur ${Math.round(400 / r)}` : 'aucune' },
    { id: 'serie', n: 'Grande série', r: 3, p: ['tenace'], d: 'La série multiplie davantage les gains', e: r => `jusqu’à ×${(2 + r * .5).toString().replace('.', ',')}` }, { id: 'carreleur', n: 'Carreleur', r: 3, p: ['filon'], d: 'Carreaux et parcelles propres rapportent plus', e: r => pc(r, 35, '') }, { id: 'pluie', n: 'Pluie d’or', r: 1, k: 3, p: ['serie', 'carreleur'], d: 'Toutes les 45 secondes de casse, une pluie de tenons' }] },
  { id: 'corps', n: 'Corps', c: '#1268d6', d: '#0c4da0', L: [
    { id: 'foulee', n: 'Foulée', r: 3, d: 'Cours plus vite', e: r => pc(r, 9, 'de vitesse') }, { id: 'double', n: 'Double saut', r: 1, p: ['foulee'], d: 'Saute une deuxième fois en l’air' }, { id: 'allonge', n: 'Allonge', r: 3, p: ['foulee'], d: 'Main, pelle, marteau et aspirateur portent plus loin', e: r => pc(r, 10, 'de portée') },
    { id: 'plane', n: 'Planer', r: 1, p: ['double'], d: 'Garde le saut appuyé pour planer' }, { id: 'impact', n: 'Atterrissage', r: 2, p: ['allonge'], d: 'Retomber de haut casse les briques sous tes pieds', e: r => r ? `rayon ${r === 1 ? 3 : '4,5'}` : 'rien' }, { id: 'bulldozer', n: 'Bulldozer', r: 1, k: 3, p: ['plane', 'impact'], d: 'Courir casse les briques devant toi' }] },
  { id: 'chaos', n: 'Chaos', c: '#8a4fd6', d: '#5a2ba0', L: [
    { id: 'ricochet', n: 'Ricochet', r: 3, d: 'Une brique cassée peut en faire sauter d’autres, de proche en proche', e: r => `${r * 3} % de chances` }, { id: 'explosif', n: 'Explosif', r: 3, p: ['ricochet'], d: 'Certaines briques explosent', e: r => r ? `1 sur ${Math.round(700 / r)}` : 'aucune' }, { id: 'foudre', n: 'Foudre', r: 3, p: ['ricochet'], d: 'Pendant une série, la foudre tombe près de toi', e: r => r ? `toutes les ${(8 - r * 2)} s` : 'jamais' },
    { id: 'couleur', n: 'Couleur', r: 2, p: ['explosif'], d: 'Une brique peut emporter toutes celles de sa couleur', e: r => r ? `1 sur ${num(3000 / r)}` : 'aucune' }, { id: 'chef', n: 'Chef d’équipe', r: 3, p: ['foudre'], d: 'Tes robots travaillent plus vite', e: r => pc(r, 25, '') }, { id: 'fievre', n: 'Fièvre', r: 1, k: 3, p: ['couleur', 'chef'], d: 'Après 1 500 briques d’affilée : 8 secondes de tenons doublés et d’outils agrandis' }] },
];
export const NODES = new Map(SK.flatMap(b => b.L.map(s => [s.id, s]))), sk = id => save.sk[id] || 0;
export const points = () => { let p = niveau() - 1; for (const id in save.sk) p -= save.sk[id] * (NODES.get(id)?.k || 1); return p; };
export const ouvert = s => !s.p || s.p.every(q => sk(q) > 0), peut = s => sk(s.id) < s.r && ouvert(s) && points() >= (s.k || 1);
export function apprend(id) { const s = NODES.get(id); if (!s || !peut(s)) return false; save.sk[id] = sk(id) + 1; return true; }

/* ---------- album : chaque dessin découvert rapporte pour toujours ---------- */
export const NIV = 2, ALB = 4, vus = () => DESSINS.reduce((n, _, i) => n + (save.album[i] ? 1 : 0), 0);

/* ---------- ce que tout cela change ---------- */
export const FX = {
  or: () => (1 + (niveau() - 1) * NIV / 100) * (1 + eq('sac') * .1) * (1 + sk('valeur') * .1) * (1 + vus() * ALB / 100) * (G.fev > 0 ? 2 : 1), serie: () => .95 + sk('tenace') * .3 + eq('chrono') * .12, mult: () => Math.min(1 + .28 * Math.log2(1 + G.combo / 120), 2 + sk('serie') * .5), taille: () => (1 + sk('poigne') * .07) * (G.fev > 0 ? 1.3 : 1), cadence: () => 1 / (1 + sk('cadence') * .09), attente: () => 1 - sk('recharge') * .1, portee: () => (1 + sk('allonge') * .1) * (1 + eq('gants') * .06), vitesse: () => (1 + sk('foulee') * .09) * (1 + eq('baskets') * .06), saut: () => 1 + eq('ressorts') * .08, propre: () => 1 + sk('carreleur') * .35, robot: () => (1 + save.rob[1] * .3) * (1 + sk('chef') * .25),
};
