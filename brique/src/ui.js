// Interface : HUD, roue d'outils, palette, menus, cinématiques.
import { G, clamp } from './state.js';
import { save, store } from './save.js';
import { TOOLS, ORDER, lvl, stat, upCost, energy, cur, toolAlt, setTool } from './tools.js';
import { IC, isoBox } from './icons.js';
import { PIECES, B, setPiece, cost } from './build.js';
import { MATS } from './mats.js';
import { SKINS } from './pico.js';
import { SOULS } from './story.js';
import { vig } from './vignettes.js';
import { SND } from './audio.js';
import { view, camera } from './render.js';
import { C } from './score.js';
import { pico } from './pico.js';
import { aim } from './cam.js';
import { vib } from './juice.js';
import * as THREE from 'three';
export const $ = id => document.getElementById(id);
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; };
const tap = (e, f) => { let x = 0, y = 0; e.addEventListener('pointerdown', q => { x = q.clientX; y = q.clientY; }); e.addEventListener('click', q => { if (Math.hypot(q.clientX - x, q.clientY - y) > 14 && q.detail) return; SND.click(); vib(8); f(q); }); return e; };
const btn = (t, c, f) => tap(el('button', 'big ' + (c || ''), t), f);
const num = n => Math.round(n).toLocaleString('fr-FR');
const SC = i => ['#57b8c4', '#e8796a', '#f2c14e', '#8c7ac0', '#7fb069'][i % 5];
export const UI = { h: {} };

/* ---------- HUD ---------- */
const last = {}; const set = (id, v, f) => { if (last[id] !== v) { last[id] = v; f(v); } };
export function initUI() {
  $('bPause').innerHTML = IC.pause; $('bJump').innerHTML = IC.saut; $('bUndo').innerHTML = IC.undo; document.querySelector('#cEcl i').innerHTML = IC.eclat; document.querySelector('#cStk i').innerHTML = IC.bloc; tap($('bPause'), () => UI.h.pause());
  $('cine').addEventListener('pointerdown', e => { if (e.target.id !== 'cSkip') UI.h.cineTap?.(); }); tap($('cSkip'), () => UI.h.cineSkip?.());
}
export const screen = e => { const u = $('ui'); u.innerHTML = ''; if (e) u.append(e); UI.scr = !!e; return e; };
export const hud = v => { $('hud').hidden = !v; if (!v) { $('mk').style.display = 'none'; } };
export function objective(t, s, n) { const o = $('obj'); o.classList.toggle('no', !t); if (!t) return; $('objT').innerHTML = t + (n ? `<em>${n}</em>` : ''); $('objS').textContent = s || ''; o.classList.add('pop'); setTimeout(() => o.classList.remove('pop'), 260); }
let hT = 0; export function hint(t, d = 4) { const h = $('hint'); h.textContent = t; h.classList.add('on'); clearTimeout(hT); hT = setTimeout(() => h.classList.remove('on'), d * 1000); }
let cT = 0; export function caption(t, d = 4.5) { const h = $('cap'); h.textContent = t; h.classList.add('on'); clearTimeout(cT); cT = setTimeout(() => h.classList.remove('on'), d * 1000); }
export const clearToasts = () => { $('ban').replaceChildren(); $('hint').classList.remove('on'); $('cap').classList.remove('on'); };
export function banner(L) { if (G.mode !== 'jeu') return; const b = $('ban'); L.forEach(([t, v, tags], i) => setTimeout(() => { if (G.mode !== 'jeu') return; const o = [...b.children].find(d => d.dataset.t === t); if (o) o.remove(); while (b.children.length > 1) b.firstChild.remove(); const n = o ? +o.dataset.n + 1 : 1, d = el('div', '', t + (n > 1 ? ` ×${n}` : '') + (v && !G.free ? `<span>+${num(v)}</span>` : '') + (tags ? `<em>${tags}</em>` : '')); d.dataset.t = t; d.dataset.n = n; b.append(d); setTimeout(() => d.remove(), 2400); }, i * 190)); }
export const pulse = (id, on = true) => { for (const e of document.querySelectorAll('.pulse')) e.classList.remove('pulse'); if (id && on) $(id).classList.add('pulse'); };
export const bump = id => { const e = $(id); e.classList.remove('hit'); void e.offsetWidth; e.classList.add('hit'); };
export const badStock = () => { const e = $('cStk'); e.classList.add('bad'); setTimeout(() => e.classList.remove('bad'), 700); };
const V = new THREE.Vector3(); let ce = 0;
export function updateHUD(rdt, marker) {
  ce += (save.ecl - ce) * Math.min(1, rdt * 9); if (Math.abs(save.ecl - ce) < 1) ce = save.ecl; set('ecl', Math.round(ce), v => { document.querySelector('#cEcl b').textContent = num(v); }); set('stk', B.free ? '∞' : G.stock, v => { document.querySelector('#cStk b').textContent = v; });
  set('mode', B.on, v => { $('bAct').classList.toggle('bld', v); $('bMode').classList.toggle('bld', v); $('bMode').innerHTML = v ? IC.marteau : IC.brique; });
  set('tool', B.on ? 'b' : cur, v => { $('bAct').innerHTML = v === 'b' ? IC.brique : IC[v]; $('bTool').innerHTML = v === 'b' ? IC.palette : IC[v]; });
  set('en', B.on ? 1 : Math.round(clamp((energy[cur] ?? 1) / stat(cur, 'dura'), 0, 1) * 60) / 60, v => { $('bAct').style.setProperty('--e', v); $('bAct').classList.toggle('low', v < .16); });
  const alt = B.on ? (PIECES[B.piece].o.length > 1 && !B.toy ? { n: IC.tourner } : null) : toolAlt(); set('alt', alt ? alt.n + (alt.hot || '') : '', () => { const b = $('bAlt'); b.classList.toggle('off', !alt); b.classList.toggle('hot', !!alt?.hot); if (alt) b.innerHTML = alt.n; }); set('undo', B.on && !B.toy, v => $('bUndo').classList.toggle('off', !v));
  set('chg', Math.round((pico.charge || 0) * 30), v => { $('chg').style.strokeDasharray = `${v / 30 * 151} 151`; }); set('far', !aim.hit, v => $('cross').classList.toggle('far', v));
  const co = $('combo'); set('con', C.n >= 3, v => co.classList.toggle('on', v)); if (C.n >= 3) { set('cn', C.n, v => { co.children[0].textContent = v; co.children[0].animate?.([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 170, easing: 'ease-out' }); }); set('cm', C.mult, v => { co.children[1].textContent = v > 1 ? `Éclats ×${v.toLocaleString('fr-FR')}` : 'enchaînement'; }); co.querySelector('u').style.transform = `scaleX(${clamp(C.t / C.win, 0, 1)})`; }
  const m = $('mk'); if (!marker) { set('mk', 0, () => { m.style.display = 'none'; }); return; } set('mk', 1, () => { m.style.display = 'block'; });
  V.set(marker.x, marker.y + 1, marker.z).project(camera); const bh = V.z > 1; let x = V.x, y = V.y; if (bh) { x = -x; y = -y; } const mx = .84, my = .7; let ed = bh || Math.abs(x) > mx || Math.abs(y) > my; if (ed) { const k = Math.max(Math.abs(x) / mx, Math.abs(y) / my, .001); x /= k; y /= k; } const d = Math.hypot(marker.x - pico.x, marker.y - pico.y, marker.z - pico.z); m.style.transform = `translate(${((x + 1) / 2 * view.w).toFixed(1)}px,${((1 - y) / 2 * view.h).toFixed(1)}px)`; m.style.opacity = d < 3 ? .25 : 1; m.classList.toggle('edge', ed); set('md', Math.round(d), v => { m.lastElementChild.textContent = v + ' m'; });
}

/* ---------- roue d'outils ---------- */
export function wheel(close) {
  const w = $('wheel'); if (!w.hidden) { w.hidden = true; G.wheelOpen = false; return; } w.innerHTML = ''; w.hidden = false; G.wheelOpen = true; SND.open(); const c = el('div', 'c'); w.append(c); const show = t => { const has = save.tools.includes(t); c.innerHTML = `<b>${TOOLS[t].name}</b><span>${has ? TOOLS[t].tip : 'À débloquer plus loin dans l’histoire.'}</span>`; }; show(cur);
  const R = 8.9; ORDER.forEach((t, i) => { const a = -Math.PI / 2 + i / ORDER.length * Math.PI * 2, has = save.tools.includes(t), b = el('button', `wt${t === cur ? ' sel' : ''}${has ? '' : ' no'}`, has ? IC[t] : IC.cadenas); b.setAttribute('aria-label', TOOLS[t].name); b.style.left = `calc(50% + ${Math.cos(a) * R * 1.28}rem)`; b.style.top = `calc(50% + ${Math.sin(a) * R}rem)`; b.addEventListener('pointerdown', e => { e.stopPropagation(); if (!has) { show(t); SND.bad(); return; } setTool(t); SND.click(); vib(12); w.hidden = true; G.wheelOpen = false; }); w.append(b); });
  w.onpointerdown = () => { w.hidden = true; G.wheelOpen = false; };
}
export const closeOverlays = () => { $('wheel').hidden = true; $('pal').hidden = true; G.wheelOpen = false; };
/* ---------- palette de construction ---------- */
let tab = 0;
export function palette(toys) {
  const p = $('pal'); if (!p.hidden) { p.hidden = true; G.wheelOpen = false; return; } p.hidden = false; G.wheelOpen = true; SND.open(); if (!toys) tab = 0;
  const draw = () => {
    p.innerHTML = ''; const n = el('div', 'pn'), t = el('div', 'tabs'); if (toys) ['Pièces', 'Jouets'].forEach((x, i) => { t.append(tap(el('button', tab === i ? 'sel' : '', x), () => { tab = i; draw(); })); }); else t.append(el('b', '', 'Choisis une pièce')); t.append(el('span', 'sp')); const gl = tap(el('button', B.glue ? 'sel' : '', B.glue ? 'Colle : oui' : 'Colle : non'), () => { B.glue = !B.glue; draw(); }); if (!tab) t.append(gl); t.append(tap(el('button', '', 'Fermer'), () => close())); n.append(t); const g = el('div', 'gr'); n.append(g);
    if (tab === 0) {
      const col = '#' + MATS[B.mat].cols[0].toString(16).padStart(6, '0'); for (const k in PIECES) { const P = PIECES[k], o = P.o[0], r = B.piece, q = B.toy; B.piece = k; B.toy = null; const c = cost(); B.piece = r; B.toy = q; g.append(tap(el('button', 'it' + (B.piece === k && !B.toy ? ' sel' : ''), `<div class="pv">${P.rope ? '<svg viewBox="0 0 40 20" fill="none" stroke="#d9b36a" stroke-width="3"><path d="M2 4c10 16 26 16 36 0"/></svg>' : isoBox(...o.slice(0, 3), col, P.s === 'wedge')}</div>${P.name}${B.free ? '' : `<small>${c} bloc${c > 1 ? 's' : ''}</small>`}`), () => { setPiece(k); close(); })); }
      const m = el('div', 'mt'); for (const k of B.mats) m.append(tap(el('button', B.mat === k ? 'sel' : '', `<i style="background:#${MATS[k].cols[0].toString(16).padStart(6, '0')}"></i>${MATS[k].name}`), () => { B.mat = k; B.toy = null; draw(); })); n.append(m);
    } else for (const y of toys) g.append(tap(el('button', 'it' + (B.toy === y ? ' sel' : '') + (y.ok ? '' : ' no'), `${y.name}<small>${y.ok ? y.sub : 'Chapitre ' + y.ch}</small>`), () => { if (!y.ok) { SND.bad(); return; } B.toy = y; close(); }));
    p.append(n);
  }; const close = () => { p.hidden = true; G.wheelOpen = false; }; p.onpointerdown = e => { if (e.target === p) close(); }; draw();
}

/* ---------- cinématiques ---------- */
let tw = 0; export function cineLine(w, t) { const p = $('cT'); clearInterval(tw); p.innerHTML = (w === 'A' ? '<b>Anselme</b>' : '') + '<span></span>'; const s = p.lastChild; let i = 0, t0 = performance.now(), nt = 0; const go = () => { i = Math.floor((performance.now() - t0) / 17); s.textContent = t.slice(0, i); if (i > nt) { nt = i + 6; SND.tick(.35); } if (i >= t.length) { clearInterval(tw); tw = 0; } }; s.textContent = ''; tw = setInterval(go, 34); return { full() { if (tw) { clearInterval(tw); tw = 0; s.textContent = t; return true; } return false; } }; }
export const cineOn = v => { $('cine').hidden = !v; if (!v) { clearInterval(tw); tw = 0; } };
export const fade = v => new Promise(r => { $('fade').classList.toggle('on', v); setTimeout(r, 420); });

/* ---------- écrans ---------- */
const head = (t, back) => { const h = el('div', 'hd'); const b = tap(el('button', 'sq', IC.retour), back); b.setAttribute('aria-label', 'Retour'); h.append(b, el('h2', '', t), el('div', 'cnt', `<i>${IC.eclat}</i><b>${num(save.ecl)}</b>`)); return h; };
export function menu(h) { const m = el('div'); m.id = 'menu'; const free = !!save.ch[0]?.done; m.append(btn(Object.keys(save.ch).length ? 'Continuer' : 'Jouer', 'y', h.play)); const f = btn('Mode libre', '', () => h.free()); if (!free) { f.disabled = true; f.append(el('small', '', 'après le chapitre 1')); } m.append(f, btn('Atelier', '', h.shop), btn('Souvenirs', '', h.souls), btn('Réglages', 'd', h.settings)); screen(m); }
const ART = {
  vague: '<path d="M14 60V46h26v14zM30 46V32h26v14zM44 60V46h26v14z"/><path d="M96 60V40h12v20zM96 38l20-9 3 8-20 9zM152 60V24h5v36zM128 24h54v5h-54zM134 29v14h-2v6h8v-6h-2V29z"/>', dominos: Array.from({ length: 9 }, (_, i) => `<rect x="${12 + i * 19}" y="24" width="8" height="36" transform="rotate(${Math.max(0, 52 - i * 11)} ${20 + i * 19} 60)"/>`).join(''), skyline: Array.from({ length: 13 }, (_, i) => `<path d="M${5 + i * 14.4} 60V${[30, 12, 38, 4, 22, 0, 34, 10, 26, 2, 40, 16, 32][i]}h11.500V60z"/>`).join(''),
  marche: '<path d="M20 60V34h34v26zM16 34l21-14 21 14z"/><path d="M96 60V14h22v46zM92 14l15-12 15 12z"/><path d="M66 60V44h22v16zM62 44h30l-3-7H65z"/><path d="M134 60V40h30v20zM130 40l19-12 19 12z"/>', port: '<path d="M10 60V46h30v14zM42 60V46h30v14zM26 45V31h30v14z"/><path d="M96 60V8h6v52zM84 14h64v5H84zM140 19v14h-8v8h20v-8h-8V19z"/><path d="M164 60l4-46h10l4 46zM165 13h16V6h-16z"/>', usine: '<path d="M8 60V32l18 10V32l18 10V32l18 10v18z"/><path d="M76 60 80 4h12l4 56zM110 60V36h26v24zM106 36l17-10 17 10zM150 60V44h34v16zM156 44V30h7v14z"/>', tours: '<path d="M10 60V28h20v32zM40 60V12h22v48zM74 60V0h26v60zM112 60V20h20v40zM142 60V32h18v28zM168 60V8h18v52z"/>', manoir: '<path d="M40 60V32h112v28zM34 32l62-28 62 28z"/><path d="M52 32V14h14v12zM8 60V44h20v16zM164 60V44h20v16z"/>', coeur: '<path d="M70 60V34h52v26zM64 34 96 10l32 24z"/><path d="M20 40a16 16 0 1 0 32 0 16 16 0 1 0-32 0zm9 0a7 7 0 1 1 14 0 7 7 0 1 1-14 0zM140 40a16 16 0 1 0 32 0 16 16 0 1 0-32 0zm9 0a7 7 0 1 1 14 0 7 7 0 1 1-14 0z" fill-rule="evenodd"/>',
};
const art = d => `<svg class="art" viewBox="0 0 194 60" preserveAspectRatio="xMidYMax meet" fill="#1b2c37" opacity=".82">${ART[d.id] || ART.marche}</svg>`;
const card = (d, no, sub, li, f) => { const b = tap(el('button', 'map' + (no ? ' no' : ''), `<small>${sub}</small><h3>${d.name}</h3>${art(d)}${li ? `<ul>${li}</ul>` : ''}`), f); b.style.setProperty('--a', d.theme.sky[0]); b.style.setProperty('--b', d.theme.sky[1]); return b; };
export function chapters(L, go, back) { const s = el('div', 'scr'); s.append(head('Choisis un quartier', back)); const m = el('div', 'maps'); let nx = null; L.forEach((d, i) => { const c = save.ch[i], open = i === 0 || save.ch[i - 1]?.done, n = [0, 1, 2, 3, 4].filter(k => save.souls.includes(i * 5 + k)).length; const b = card(d, !open, `Chapitre ${i + 1}`, d.defis.map((x, k) => `<li class="${c?.defis?.[k] ? 'ok' : ''}">${x.t}</li>`).join('') + `<li class="${n === 5 ? 'ok' : ''}">Souvenirs : ${n} sur 5</li>`, () => open ? go(i) : SND.bad()); if (open && !c?.done && !nx) nx = b; m.append(b); }); s.append(m); screen(s); nx?.scrollIntoView({ inline: 'center', block: 'nearest' }); }
export function freeMaps(L, go, back) { const s = el('div', 'scr'); s.append(head('Mode libre', back)); const m = el('div', 'maps'); for (const [d, ok, why] of L) m.append(card(d, !ok, ok ? 'Tout est permis' : why, '', () => ok ? go(d) : SND.bad())); s.append(m); screen(s); }

export function shop(back, h) {
  let sel = cur, skins = false; const s = el('div', 'scr'); const draw = () => {
    s.innerHTML = ''; s.append(head('Atelier', back)); const t = el('div', 'tabs'); ['Outils', 'Tenues de Pico'].forEach((x, i) => t.append(tap(el('button', skins === !!i ? 'sel' : '', x), () => { skins = !!i; draw(); }))); s.append(t);
    if (skins) { const g = el('div', 'sk'); for (const k in SKINS) { const K = SKINS[k], has = save.skins.includes(k), x = n => '#' + n.toString(16).padStart(6, '0'); g.append(tap(el('button', (save.skin === k ? 'sel' : '') + (has ? '' : ' no'), `<svg viewBox="0 0 40 40"><rect x="9" y="25" width="22" height="13" rx="4" fill="${x(K.a)}"/><rect x="8" y="9" width="24" height="17" rx="5" fill="${x(K.b)}"/><rect x="11" y="12" width="18" height="11" rx="3" fill="#10202a"/><rect x="15" y="14.500" width="3.500" height="6" rx="1.700" fill="${K.eye || '#7fe9ff'}"/><rect x="21.500" y="14.500" width="3.500" height="6" rx="1.700" fill="${K.eye || '#7fe9ff'}"/><path d="M10 9a10 7 0 0 1 20 0z" fill="${x(K.hc)}"/></svg>${K.name}${has ? '' : `<small>${h.skinHow(k)}</small>`}`), () => { if (!has) { SND.bad(); return; } save.skin = k; store(); h.skin(k); draw(); })); } s.append(g); return; }
    const a = el('div', 'at'), l = el('div', 'tl'), r = el('div', 'st'); for (const k of ORDER) { const has = save.tools.includes(k), b = tap(el('button', (k === sel ? 'sel' : '') + (has ? '' : ' no'), has ? IC[k] : IC.cadenas), () => { if (!has) { SND.bad(); return; } sel = k; draw(); }); b.setAttribute('aria-label', TOOLS[k].name); l.append(b); } const T = TOOLS[sel]; r.append(el('h3', '', T.name), el('p', '', T.tip));
    for (const k of ['power', 'radius', 'rate', 'dura']) { const v = lvl(sel, k), c = upCost(sel, k), o = el('div', 'ro', `<b>${T.st[k].n}</b><div class="pip">${[0, 1, 2, 3].map(i => `<i class="${i < v ? 'on' : ''}"></i>`).join('')}</div>`), b = tap(el('button', '', c ? `<i>${IC.eclat}</i>${num(c)}` : 'Au maximum'), () => { if (!c || save.ecl < c) { SND.bad(); return; } save.ecl -= c; (save.upg[sel] ||= {})[k] = v + 1; store(); SND.buy(); vib([20, 30, 40]); draw(); }); if (!c || save.ecl < c) b.disabled = true; o.append(b); r.append(o); } a.append(l, r); s.append(a);
  }; draw(); screen(s);
}
export function souls(names, back) { const s = el('div', 'scr'); s.append(head(`Souvenirs : ${save.souls.length} sur 30`, back)); const g = el('div', 'so'); SOULS.forEach((x, i) => { if (i % 5 === 0) g.append(el('h3', '', names[i / 5])); const has = save.souls.includes(i), b = tap(el('button', has ? '' : 'no', `<i>${has ? vig(i) : ''}</i>${has ? x[0] : 'Pas encore trouvé'}`), () => has ? soulCard(i, () => souls(names, back)) : SND.bad()); b.style.setProperty('--c', SC(i)); g.append(b); }); s.append(g); screen(s); }
export function soulCard(i, done) { const d = el('div', 'dlg'), b = el('div', 'bx pl', `<i>${vig(i)}</i><h2>${SOULS[i][0]}</h2><p>${SOULS[i][1]}</p>`); b.style.setProperty('--c', SC(i)); b.append(btn('Garder', 'y', done)); d.append(b); screen(d); }
export function settings(h, back) {
  const s = el('div', 'scr'), S = save.set; s.append(head('Réglages', back)); const g = el('div', 'se'); const rg = (t, k, a, b, st) => { const l = el('label', '', t), i = el('input'); i.type = 'range'; i.min = a; i.max = b; i.step = st; i.value = S[k]; i.oninput = () => { S[k] = +i.value; h.apply(); }; i.onchange = () => { store(); SND.click(); }; l.append(i); g.append(l); }, ck = (t, k) => { const l = el('label', '', t), i = el('input'); i.type = 'checkbox'; i.checked = !!S[k]; i.onchange = () => { S[k] = i.checked ? 1 : 0; store(); h.apply(); SND.click(); vib(20); }; l.append(i); g.append(l); };
  rg('Bruitages', 'sfx', 0, 1, .05); rg('Musique', 'mus', 0, 1, .05); rg('Vitesse de caméra', 'sens', .4, 2, .1); rg('Secousses', 'shake', 0, 1, .1); const l = el('label', '', 'Graphismes'), q = el('select'); [['auto', 'Automatique'], [3, 'Hauts'], [2, 'Moyens'], [1, 'Bas'], [0, 'Éco']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; if (String(S.q) === String(v)) o.selected = true; q.append(o); }); q.onchange = () => { S.q = q.value === 'auto' ? 'auto' : +q.value; store(); h.apply(true); }; l.append(q); g.append(l); ck('Vibrations', 'vib'); ck('Inverser haut et bas', 'inv');
  if (document.documentElement.requestFullscreen) { const k = el('div', 'l', 'Plein écran'); k.append(btn('Activer', '', h.full)); g.append(k); } if (h.wipe) { let sure = false; const k = el('div', 'l', 'Progression'); const b = btn('Tout effacer', 'r', () => { if (!sure) { sure = true; b.textContent = 'Appuie encore pour confirmer'; return; } h.wipe(); }); k.append(b); g.append(k); } s.append(g, el('p', 'cr', 'Sons : Kenney et OpenGameArt (CC0). Moteurs : Three.js (MIT) et Rapier (Apache 2.0). Polices : Bungee, Rubik, Vollkorn (OFL). Le téléphone doit être en mode sonore : sur iPhone, le bouton silencieux coupe aussi le jeu. Les vibrations ne sont pas disponibles dans Safari.')); screen(s);
}
const defiList = (d, R) => `<ul class="df">${d.map((x, i) => `<li class="${R[i] ? 'ok' : ''}"><i>${R[i] ? IC.ok : ''}</i><span>${x.t}${x.skin ? `<br><small>Tenue : ${SKINS[x.skin].name}</small>` : ''}</span><em>${x.e}</em></li>`).join('')}</ul>`;
export function pauseMenu(h, def, R, free) { const d = el('div', 'dlg'), b = el('div', 'bx', `<h2>Pause</h2>`); if (def.defis && !free) { const w = el('div', '', defiList(def.defis, R)); w.style.margin = '.8rem 0'; b.append(w); } else b.append(el('p', '', def.name)); const t = el('div', 'bt'); t.append(btn('Reprendre', 'y', h.resume), btn('Débloquer Pico', '', h.unstick), btn('Atelier', '', h.shop), btn('Réglages', '', h.settings), btn('Recommencer', 'd', h.restart), btn('Quitter', 'd', h.quit)); b.append(t); d.append(b); screen(d); }
export function newTool(t, done) { const d = el('div', 'dlg'), b = el('div', 'bx nt', `<div class="ic">${IC[t]}</div>`), r = el('div', '', `<p style="margin:0 0 .2rem">Nouvel outil</p><h2>${TOOLS[t].name}</h2><p>${TOOLS[t].tip}</p>`); r.append(btn('Essayer', 'y', done)); b.append(r); d.append(b); screen(d); }
export function results(o, h) { const d = el('div', 'dlg'), b = el('div', 'bx', `<h2>${o.title}</h2>`), m = Math.floor(o.s.t / 60), sc = Math.floor(o.s.t % 60), r = el('div', 'rs', [['Temps', `${m} min ${String(sc).padStart(2, '0')}`], ['Blocs cassés', num(o.s.broken)], ['Blocs posés', num(o.s.built)], ['Meilleur enchaînement', o.s.best], ['Éclats gagnés', num(o.s.ecl)]].map(x => `<div>${x[0]}<b>${x[1]}</b></div>`).join('') + defiList(o.def.defis, o.R)); b.append(r); if (o.extra) b.append(el('p', '', o.extra)); const t = el('div', 'bt'); if (h.next) t.append(btn('Quartier suivant', 'y', h.next)); t.append(btn('Atelier', '', h.shop), btn('Rejouer', 'd', h.again), btn('Menu', 'd', h.menu)); b.append(t); d.append(b); screen(d); }
export function choice(a, b) { const d = el('div', 'dlg'), x = el('div', 'bx', '<h2>Et maintenant, Pico ?</h2><p>Les deux réponses sont bonnes. Tu pourras revenir voir l’autre.</p>'), g = el('div', 'ch2'); g.append(tap(el('button', '', '<b>Tout reconstruire</b><span>La ville tient encore. Elles y restent.</span>'), a), tap(el('button', '', '<b>Tout détruire</b><span>Rendre les blocs. Les laisser partir.</span>'), b)); x.append(g); d.append(x); screen(d); }
export function message(t, p, bt, f) { const d = el('div', 'dlg'), b = el('div', 'bx', `<h2>${t}</h2><p>${p}</p>`); b.append(btn(bt, 'y', f)); d.append(b); screen(d); }
export function freeBar(h) { const f = $('free'); f.hidden = !h; if (!h) return; f.innerHTML = ''; const add = (t, c, fn) => { const b = tap(el('button', c, t), () => { const v = fn(); if (v !== undefined) b.classList.toggle('sel', v); }); f.append(b); return b; }; add('Reset', '', h.reset); add('Ralenti', G.userSlow ? 'sel' : '', h.slow); add('Gravité faible', G.lowGrav ? 'sel' : '', h.grav); add('Tout exploser', 'r', h.boom); }
