// Le menu : atelier (achats), arbre de compétences, album des dessins, réglages.
import { view, fond } from './gfx.js';
import { G, save, store, wipe, num, court } from './state.js';
import { TOOLS, own, lv, evo, upCost, evoCost, EQ, ROB, eq, eqCost, robCost, SK, NODES, sk, points, ouvert, peut, apprend, niveau, seuil, NIV, ALB, vus } from './progres.js';
import { DESSINS, TOTAL } from './worlds.js';
import { DRAW, paint } from './drawings.js';
import { SND, vib, toc, vibre } from './audio.js';
import { N } from './nuage.js';
import { resume } from './histoire.js';
const $ = id => document.getElementById(id), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; }, STUD = '<i class="stud"></i>';
const IC = { poigne: 'M12 4v16M4 12h16M9 7l3-3 3 3M9 17l3 3 3-3M7 9l-3 3 3 3M17 9l3 3-3 3', cadence: 'M5 5l7 7-7 7M12 5l7 7-7 7', dur: 'M3 7h18v11H3zM12 7l-3 4 5 2-3 5', critique: 'M12 2.500l2.500 6 6.500.5-5 4.300 1.600 6.400L12 16.300 6.400 19.700 8 13.300 3 9l6.500-.5z', recharge: 'M19 12.500a7 7 0 1 1-2.200-5.600M19 3v5h-5', seisme: 'M2 13h4l3-8 4 15 3-9 2 2h4', valeur: 'M12 3a9 9 0 1 0 .01 0M12 8a4 4 0 1 0 .01 0', tenace: 'M12 3a9 9 0 1 0 .01 0M12 7v5l3.500 2.500', filon: 'M7 4h10l4 6-9 10L3 10zM3 10h18M12 20L8 10l4-6 4 6z', serie: 'M3 20h5v-5h5v-5h5V4h3', carreleur: 'M4 4h16v16H4zM12 4v16M4 12h16', pluie: 'M7 13a4 4 0 0 1 .5-8A5 5 0 0 1 17 6a3.500 3.500 0 0 1 0 7zM8 17v3M12 16v5M16 17v3', foulee: 'M3 17h15.500a2.600 2.600 0 0 0 0-4L12 11 9 5H5l1 6-3 1zM3 21h17', double: 'M6 11l6-6 6 6M6 19l6-6 6 6', allonge: 'M3 12h17M14 6l6 6-6 6M3 7v10', plane: 'M2 11c5-8 15-8 20 0l-10 10zM12 5v16', impact: 'M12 3v10M7 9l5 5 5-5M3 16c3 5 15 5 18 0', bulldozer: 'M3 16h11v-5H8V6H4v10M18 7v10l3 2M3 20h11', ricochet: 'M2 5l5 13 5-10 4 8 3-6M20 6a1.500 1.500 0 1 0 .01 0', explosif: 'M9.500 9a6 6 0 1 0 .01 0M14 10l3-3c0-3 2-4 4-4', foudre: 'M13 2L5 14h6l-1 8 9-13h-6z', couleur: 'M12 3a4 4 0 1 0 .01 0M7 12a4 4 0 1 0 .01 0M17 12a4 4 0 1 0 .01 0', chef: 'M5 9h14v10H5zM12 9V4M9 13v2M15 13v2M2 13v3M22 13v3', fievre: 'M12 2c1 5 6 7 6 12a6 6 0 0 1-12 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 2-5 1-9z' };
const icon = id => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[id]}"/></svg>`;
let acts = {}, img = {}, tab = 'atelier', choisi = null, apres = () => { };
export function initMenu(a, i, f) { acts = a; img = i; apres = f; $('close').onclick = fermer; toc($('close')); for (const b of $('tabs').children) { b.onclick = () => { tab = b.dataset.t; SND.click(); vib('tap'); dessine(); $('sheet').scrollTop = 0; }; toc(b); } $('sheet').addEventListener('pointerdown', () => SND.init()); glisse($('sheet')); }
/** Un doigt parti d'un interrupteur (iPhone) peut empêcher le défilement du navigateur : si rien ne bouge, on fait défiler nous-mêmes, avec un peu d'élan. */
function glisse(s) {
  let d = null, elan = 0; const fin = () => { d = null; };
  s.addEventListener('pointerdown', e => { cancelAnimationFrame(elan); d = e.pointerType === 'touch' && !d ? { id: e.pointerId, y: e.clientY, top: s.scrollTop, on: false, v: 0, t: e.timeStamp } : d; });
  s.addEventListener('pointermove', e => { if (!d || e.pointerId !== d.id) return; const m = e.clientY - d.y; if (!d.on) { if (Math.abs(m) < 24) return; if (s.scrollTop !== d.top) { fin(); return; } d.on = true; d.y = e.clientY; return; } s.scrollTop -= m; d.v = d.v * .4 + m / Math.max(4, e.timeStamp - d.t) * .6; d.y = e.clientY; d.t = e.timeStamp; });
  s.addEventListener('pointerup', e => { if (!d || e.pointerId !== d.id) return; let v = d.on && e.timeStamp - d.t < 60 ? d.v * 16 : 0; fin(); const f = () => { if (Math.abs(v) < .4) return; s.scrollTop -= v; v *= .95; elan = requestAnimationFrame(f); }; f(); }); s.addEventListener('pointercancel', fin);
}
export const ouverte = () => !$('sheet').hidden;
export function ouvrir(t) { SND.init(); SND.click(); acts.letGo(); acts.unlock(); acts.saveNow(); if (t) tab = t; choisi = null; $('sheet').hidden = false; G.pause = true; SND.calme(true); fond(true); dessine(); $('sheet').scrollTop = 0; }
export function fermer() { $('sheet').hidden = true; G.pause = false; SND.calme(false); fond(false); apres(); }
/** Y a-t-il quelque chose à acheter dans l'atelier qui n'est pas déjà proposé en bas de l'écran ? */
export const affaires = () => own('pelle') && (EQ.some(e => { const c = eqCost(e); return c !== null && c <= save.coins; }) || ROB.some((r, i) => { const c = robOk(i) ? robCost(i) : null; return c !== null && c <= save.coins; }));
const robOk = i => own('marteau') && (i === 0 || save.rob[0] > 0);
function dessine() { $('scn').textContent = court(save.coins); for (const b of $('tabs').children) { b.setAttribute('aria-selected', b.dataset.t === tab); b.classList.toggle('pt', b.dataset.t === 'arbre' && points() > 0); } const y = $('sheet').scrollTop, c = $('page'); c.className = tab; c.replaceChildren(...PAGES[tab]()); $('sheet').scrollTop = y; }

/* ---------- atelier ---------- */
function carte({ n, d, a, b, c, cls = '', f }) {
  const ok = c !== null && c !== undefined && save.coins >= c, e = el('button', 'art ' + cls + (c === null ? ' max' : ok ? ' ok' : ''), `<b>${n}</b><span class="d">${d}</span>${a ? `<span class="e">${a}${b && c !== null ? `<i></i><em>${b}</em>` : ''}</span>` : ''}<span class="cost">${c === null ? (cls === 'evo' ? 'Acquise' : 'Au maximum') : STUD + court(c)}</span>`);
  e.onclick = () => { if (c === null) return; if (save.coins < c) { SND.nope(); vib('non'); return; } save.coins -= c; f(); SND.buy(); vib('achat'); store(); dessine(); }; return toc(e);
}
const niv = l => 'niveau ' + (l + 1), titre = t => el('h2', '', t), PAGES = {
  atelier() {
    const L = []; for (const t of TOOLS) { if (!own(t.id)) continue; const s = el('section', 'outil', `<header><img alt="" data-t="${t.id}" src="${img[t.id]}"><h3>${t.name}</h3></header>`), q = el('div', 'arts'); t.up.forEach((u, k) => q.append(carte({ n: u.n, d: u.d, a: niv(lv(t.id, k)), b: String(lv(t.id, k) + 2), c: upCost(t, k), f() { save.tools[t.id][k]++; } }))); q.append(carte({ n: t.evo.n, d: t.evo.d, c: evoCost(t), cls: 'evo', f() { save.evo[t.id] = 1; } })); s.append(q); L.push(s); }
    L.reverse(); const nx = TOOLS.find(t => !own(t.id)); if (nx) L.unshift(el('p', 'note', `Prochain outil : ${nx.name.toLowerCase()}, ${num(nx.cost)} grains. Il s’achète dans la barre du bas.`));
    const E = el('div', 'arts'), R = el('div', 'arts'); if (own('pelle')) for (const e of EQ) E.append(carte({ n: e.n, d: e.d, a: e.e(eq(e.id)), b: e.e(eq(e.id) + 1), c: eqCost(e), f() { save.eq[e.id] = eq(e.id) + 1; } }));
    if (own('marteau')) ROB.forEach((r, i) => { if (robOk(i)) R.append(carte({ n: r.n, d: r.d, a: r.e(save.rob[i]), b: r.e(save.rob[i] + 1), c: robCost(i), f() { save.rob[i]++; } })); });
    return [titre('Équipement'), own('pelle') ? E : el('p', 'note', 'S’ouvre avec la pelle.'), titre('Robots'), own('marteau') ? R : el('p', 'note', 'S’ouvre avec le marteau.'), titre('Outils'), ...L];
  },
  arbre() {
    const N = niveau(), a = seuil(N), b = seuil(N + 1), p = points(), h = el('div', 'nivo', `<b>Niveau ${N}</b><span>${p ? `${p} point${p > 1 ? 's' : ''} à placer` : `encore ${b - save.n < 1e5 ? num(b - save.n) : court(b - save.n)} bottes`}</span><div><i style="transform:scaleX(${((save.n - a) / (b - a)).toFixed(3)})"></i></div>`), T = el('div', 'foret');
    const g = view.bas ? 26 : 22, XY = [[50, 86], [g, 61.5], [100 - g, 61.5], [g, 37], [100 - g, 37], [50, 12.5]], LI = [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5]];
    for (const B of SK) {
      const f = el('section', 'branche'); f.style.setProperty('--c', B.c); f.style.setProperty('--d', B.d); f.append(el('div', 'fil', `<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${LI.map(([i, j]) => { const [x, y] = XY[i], [X, Y] = XY[j], on = sk(B.L[i].id) > 0, m = j === 5 ? 24.5 : 74; return `<path class="${on ? 'on' : ''}" d="M${x} ${y}V${x === X ? Y : m}${x === X ? '' : `H${X}V${Y}`}"/>`; }).join('')}</svg>`));
      B.L.forEach((s, i) => { const r = sk(s.id), n = el('button', 'nd' + (r ? ' su' : ouvert(s) ? ' ouvert' : ' clos') + (peut(s) ? ' peut' : '') + (i === 5 ? ' cime' : '') + (choisi === s.id ? ' sel' : ''), icon(s.id) + `<span class="rg">${Array.from({ length: s.r }, (_, q) => `<i class="${q < r ? 'on' : ''}"></i>`).join('')}</span>`); n.style.left = XY[i][0] + '%'; n.style.top = XY[i][1] + '%'; n.setAttribute('aria-label', `${s.n}, rang ${r} sur ${s.r}`); n.onclick = () => { choisi = s.id; SND.click(); vib('tap'); dessine(); }; f.append(toc(n)); });
      f.append(el('h3', '', B.n)); T.append(f);
    }
    const D = el('div', 'fiche'), s = choisi && NODES.get(choisi); if (s) {
      const r = sk(s.id), k = s.k || 1, fini = r >= s.r, manque = (s.p || []).filter(q => !sk(q)).map(q => NODES.get(q).n), bt = el('button', 'brick', fini ? 'Apprise' : r ? 'Améliorer' : 'Apprendre'); bt.disabled = !peut(s); bt.onclick = () => { if (!apprend(s.id)) return; SND.tool(); vib('niveau'); store(); dessine(); };
      D.innerHTML = `<div><b>${s.n}</b><p>${s.d}.</p><small>${s.e ? (r ? s.e(r) : '') + (!fini ? (r ? ' puis ' : '') + s.e(r + 1) : '') : ''}</small><small class="pr">${fini ? '' : manque.length ? `Il faut d’abord : ${manque.join(' et ')}` : `${k} point${k > 1 ? 's' : ''}`}</small></div>`; D.append(toc(bt));
    } else D.innerHTML = `<div><p>Touche une compétence pour voir ce qu’elle fait. Chaque niveau donne un point et +${NIV} % de grains${N > 1 ? `, soit +${(N - 1) * NIV} % maintenant` : ''}.</p></div>`;
    return [h, T, D];
  },
  album() {
    const H = resume(), R = el('ol', 'chap'); for (const q of H.faits) R.append(el('li', '', `<b>${q.n}</b><span>${q.t}</span>`)); if (H.suite) R.append(el('li', 'suite', `<b>${H.suite.n}</b><span>${H.suite.t}</span>`)); const Y = el('div', 'cards recit'); for (const [d, t] of H.planches) { const b = el('div', 'card'); b.append(paint({ dessin: d, W: 48, D: 32 }, 384), el('p', '', t)); Y.append(b); }
    return [el('h2', '', 'L’histoire'), R, Y, el('h2', '', 'Dessins cachés'), ...PAGES.dessins()];
  },
  dessins() {
    const v = vus(), ans = save.t > 60 && save.n ? (TOTAL - save.n) / (save.n / save.t) / 31557600 : 0, L = [el('p', 'note', `${v} dessin${v > 1 ? 's' : ''} sur ${DESSINS.length}, ${v ? `+${v * ALB} % de grains` : `chacun rapportera +${ALB} % de grains`}. Vide une parcelle pour voir ce qu’elle cache.`), el('dl', 'faits', [['Bottes défaites', num(save.n)], ['Parcelles vidées', num(save.parc)], ['Meilleure série', num(Math.max(save.best, G.comboMax))], ['Bottes restantes', num(TOTAL - save.n)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''))];
    if (ans > 1) L.push(el('p', 'note', `À ce rythme, le monde sera vide dans ${num(ans)} ans.`)); const C = el('div', 'cards'); DESSINS.forEach((d, i) => { const n = save.album[i] || 0, b = el('div', 'card' + (n ? '' : ' lock')), cv = document.createElement('canvas'); cv.width = 288; cv.height = 192; const x = cv.getContext('2d'); if (n) x.drawImage(paint({ ...d, W: 48, D: 32 }, 288), 0, 0); else { x.fillStyle = '#3a3356'; x.fillRect(0, 0, 288, 192); x.fillStyle = '#ffffff12'; for (const [X, w] of [[-40, 46], [30, 14], [150, 60], [236, 12]]) { x.beginPath(); x.moveTo(X, 192); x.lineTo(X + 110, 0); x.lineTo(X + 110 + w, 0); x.lineTo(X + w, 192); x.fill(); } } b.append(cv, el('b', '', n ? DRAW[d.dessin].name + (d.motif !== undefined ? ' ' + (d.motif + 1) : '') : 'Pas encore trouvé'), el('span', '', n ? `trouvé ${n} fois` : '')); C.append(b); }); L.push(C); return L;
  },
  reglages() {
    const S = el('div', 'sets'), row = (n, opts, get, put, note) => { const r = el('div', 'set', `<span>${n}${note ? `<small>${note}</small>` : ''}</span>`), sg = el('div', 'seg'); for (const [l, v] of opts) { const b = el('button', '', l); b.setAttribute('aria-pressed', get() === v); b.onclick = () => { put(v); SND.vol(); store(); for (const q of sg.children) q.setAttribute('aria-pressed', q === b); SND.click(); if (n === 'Vibrations') vib('propre'); else vib('tap'); }; sg.append(toc(b)); } r.append(sg); S.append(r); };
    row('Vibrations', vibre === 'ios' ? [['Non', 0], ['Oui', 2]] : [['Non', 0], ['Douces', 1], ['Fortes', 2]], () => vibre === 'ios' && save.set.vib ? 2 : save.set.vib, v => { save.set.vib = v; }, vibre === 'ios' ? 'iPhone à jour : seulement aux touchers brefs, Safari bloque le reste.' : vibre === 'non' ? 'Cet appareil ne vibre pas depuis le navigateur.' : '');
    row('Vitesse du regard', [['Lente', .65], ['Normale', 1], ['Vive', 1.5]], () => save.set.look, v => { save.set.look = v; }); row('Sons', [['Non', 0], ['Doux', .45], ['Fort', .9]], () => save.set.sfx, v => { save.set.sfx = v; }); row('Musique', [['Non', 0], ['Douce', .5], ['Forte', 1]], () => save.set.mus, v => { save.set.mus = v; }); row('Secousses et balancement', [['Non', 0], ['Oui', 1]], () => save.set.shake, v => { save.set.shake = v; });
    const w = el('button', 'wipe', 'Tout effacer et recommencer'); let arm = false; w.onclick = () => { if (!arm) { arm = true; w.textContent = 'Toucher encore pour tout effacer'; return; } wipe(); fermer(); acts.zero(); }; S.append(el('p', 'note', { oui: 'Ta partie est gardée sur ton compte Claude et sur cet appareil.', attente: 'Connexion à ton compte Claude pour y garder ta partie.', panne: 'Ton compte Claude ne répond pas : ta partie n’est gardée que sur cet appareil.', non: 'Ta partie n’est gardée que sur cet appareil.' }[N.rate ? 'panne' : N.etat]), w); return [S];
  },
};
