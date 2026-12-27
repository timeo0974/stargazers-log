// Interface : compteur, plan, outils, améliorations, écrans.
import { G, save, store, wipe, num, on, emit, clamp, damp, later } from './state.js';
import { g } from './grid.js';
import { cam, view, toScreen, eye } from './gfx.js';
import { me } from './player.js';
import { TOOLS, tool, own, lv, upCost, botCost, botVCost, cd, cdOf, mult, P, stats, stopTool, inReach, ready } from './tools.js';
import { target } from './loose.js';
import { WORLDS, endless, DRAW } from './worlds.js';
import { paint } from './drawings.js';
import { SND, buzz } from './audio.js';
import { thumbs } from './models.js';
const $ = id => document.getElementById(id), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; }, show = (e, v) => { e.hidden = !v; };
let img = {}, shown = 0, pulse = 0, tch = true, acts = {}, pic = null, mctx, mdata, mT = 0, hintT = 0; const STUD = '<i class="stud"></i>';

/* ---------- barre d'outils ---------- */
const say = t => t.replace('%', tch ? 'le gros bouton' : 'le clic'); const btn = {}; export function initUI(a) {
  acts = a; img = thumbs(); const dock = $('dock');
  TOOLS.forEach((t, i) => { const b = el('button', 'tool', `<i class="fill"></i><img alt="" data-t="${t.id}" src="${img[t.id]}"><span class="cost"></span><i class="cd"></i>`); b.onclick = () => pickTool(t.id); dock.append(b); btn[t.id] = b; });
  $('bmenu').onclick = () => openSheet(); $('close').onclick = closeSheet; $('play').onclick = () => acts.start(); $('next').onclick = () => { SND.click(); acts.next(); }; $('find').onclick = () => { SND.click(); acts.find(); }; $('sheet').addEventListener('pointerdown', () => SND.init());
  const m = $('mini'); m.onpointerdown = e => { e.preventDefault(); SND.init(); if (G.mode !== 'play') return; const r = m.getBoundingClientRect(); save.seen.map = 1; acts.hop(((e.clientX - r.left) / r.width - .5) * g.W, ((e.clientY - r.top) / r.height - .5) * g.D); };
  tch = matchMedia('(pointer:coarse)').matches; document.body.classList.toggle('pc', !tch);
  refresh(); 
}
export function pickTool(id) {
  SND.init(); const t = tool(id); if (own(id)) { if (save.cur !== id) { stopTool(); save.cur = id; SND.click(); refresh(); hint(); } return; } const nx = TOOLS.find(q => !own(q.id)); if (nx !== t) { SND.nope(); banner('', `Débloque d’abord ${nx.name.toLowerCase()}`, 1.4); return; }
  if (save.coins < t.cost) { SND.nope(); banner('', `Encore ${num(t.cost - save.coins)} tenons pour ${t.name.toLowerCase()}`, 1.4); return; } save.coins -= t.cost; save.tools[id] = [0, 0]; stopTool(); save.cur = id; SND.tool(); buzz(40, 0); banner(t.name, say(t.hint), 2.6); refresh(); store(); emit('bought', id);
}
function chip(n, l, c, f) { const ok = c !== null && save.coins >= c, b = el('button', 'chip' + (c === null ? ' max' : ok ? ' ok' : ''), `<b>${n}</b><span class="cost">${c === null ? 'Au maximum' : STUD + court(c)}</span><span class="lv">${c === null ? '' : l}</span>`); b.setAttribute('aria-label', `${n}, ${l}, ${c === null ? 'au maximum' : num(c) + ' tenons'}`); b.onclick = () => { if (c === null || save.coins < c) { SND.nope(); return; } save.coins -= c; f(); SND.buy(); buzz(20, 0); refresh(); store(); }; return b; }
const court = v => v < 10000 ? num(v) : (Math.round(v / 100) / 10).toLocaleString('fr-FR') + ' k';
let cT = 0, sig = ''; export function refresh() {
  const t = tool(save.cur), nx = TOOLS.find(q => !own(q.id)); for (const q of TOOLS) { const b = btn[q.id], o = own(q.id), n = q === nx, can = n && save.coins >= q.cost; b.className = 'tool' + (o ? ' own' : '') + (save.cur === q.id ? ' sel' : '') + (n ? ' next' : '') + (can ? ' buy' : ''); b.querySelector('.cost').textContent = n ? court(q.cost) : ''; b.setAttribute('aria-label', o ? q.name : n ? `Acheter ${q.name.toLowerCase()}, ${num(q.cost)} tenons` : 'Outil à débloquer'); b.setAttribute('aria-pressed', save.cur === q.id); }
  const c = $('chips'); c.replaceChildren(...t.up.map((u, k) => chip(u.n, 'niv. ' + (lv(t.id, k) + 1), upCost(t, k), () => { save.tools[t.id][k]++; }))); if (own('marteau')) { const full = save.robots >= 5, vit = save.robots && (full || (botVCost() ?? 1e9) < botCost()); c.append(vit ? chip('Vitesse robots', 'niv. ' + (save.robotV + 1), botVCost(), () => { save.robotV++; }) : chip('Robot', save.robots + ' sur 5', botCost(), () => { save.robots++; if (save.robots === 1) banner('Un robot !', 'Il ramasse des briques tout seul', 2.4); })); } sig = key(); $('useimg').src = img[t.id]; $('useimg').dataset.t = t.id; $('use').setAttribute('aria-label', 'Utiliser ' + t.name.toLowerCase());
}
const key = () => { const t = tool(save.cur), nx = TOOLS.find(q => !own(q.id)); return [save.cur, nx && save.coins >= nx.cost, upCost(t, 0) !== null && save.coins >= upCost(t, 0), upCost(t, 1) !== null && save.coins >= upCost(t, 1), save.robots, save.robotV, botCost() && save.coins >= botCost(), botVCost() && save.coins >= botVCost()].join(); };

/* ---------- messages ---------- */
let banT = null; export function banner(a, b, s = 2) { const n = $('ban'); clearTimeout(banT); n.replaceChildren(el('div', '', (a ? `<b>${a}</b>` : '') + (b ? `<span>${b}</span>` : ''))); banT = setTimeout(() => { n.firstChild?.classList.add('out'); banT = setTimeout(() => n.replaceChildren(), 320); }, s * 1000); }
export function hint(txt) { const h = $('hint'); if (txt === undefined) { const t = tool(save.cur); txt = (save.seen[t.id] || 0) < 2.2 ? say(t.hint) : !save.seen.walk ? (tch ? 'Pouce gauche pour marcher' : 'Z Q S D pour marcher, Espace pour sauter') : (save.seen.look || 0) < 25 ? (tch ? 'Glisse à droite pour regarder autour' : 'Bouge la souris pour regarder') : !save.seen.map && G.t > 45 ? 'Touche le plan pour bondir là-bas' : ''; } if ($('ban').childElementCount) txt = ''; if (h.dataset.t !== txt) { h.dataset.t = txt; if (txt) h.textContent = txt; h.classList.toggle('on', !!txt); } }
const FL = []; function float(x, y, z, t, c = '') { let f = FL.find(f => f.t >= 1); if (!f) { if (FL.length > 11) return; f = { e: el('div', 'fl'), t: 1 }; $('floats').append(f.e); FL.push(f); } const s = toScreen(x, y, z); if (!s.in) { f.t = 1; f.e.style.opacity = 0; return; } Object.assign(f, { x: s.x, y: s.y, t: 0 }); f.e.textContent = t; f.e.className = 'fl ' + c; }
on('gold', e => float(e.x, e.y + 2, e.z, '+' + num(e.v), 'au')); on('zone', e => float(e.x, 1, e.z, '+' + num(e.v)));
let seenHard = 0; on('hard', () => { if (G.t - seenHard > 6) { seenHard = G.t; banner('', own('marteau') ? 'Trop dur : prends le marteau' : 'Trop dur pour cet outil', 1.5); } });
on('wait', () => banner('', 'Encore un instant, ça recharge', .9)); on('combo', n => { if (n > 80) { const b = $('combo'); b.querySelector('b').textContent = num(n); b.querySelector('span').textContent = 'briques d’affilée'; later(.9, () => b.classList.remove('on')); } else $('combo').classList.remove('on'); });

/* ---------- plan ---------- */
export function setWorldUI(d) { $('wn').textContent = d.name; pic = null; const c = paint(d, d.W * 2), s = document.createElement('canvas'); s.width = d.W; s.height = d.D; const x = s.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, d.W, d.D); pic = x.getImageData(0, 0, d.W, d.D).data; const m = $('mini'); m.width = d.W; m.height = d.D; mctx = m.getContext('2d'); mdata = mctx.createImageData(d.W, d.D); mT = 0; last.pc = null; shown = save.coins; pal = g.pal.map(p => [1, 3, 5].map(i => parseInt(p.c.slice(i, i + 2), 16))); }
let pal = []; function mini() { const a = mdata.data, { W, D, top, occ, col } = g; for (let i = 0; i < W * D; i++) { const t = top[i], k = i * 4; let c; if (t) { c = pal[col[occ[i + W * D * (t - 1)] - 1]]; const s = .62 + Math.min(.38, t * .03); a[k] = c[0] * s; a[k + 1] = c[1] * s; a[k + 2] = c[2] * s; } else { a[k] = pic[k] * .5 + 127; a[k + 1] = pic[k + 1] * .5 + 127; a[k + 2] = pic[k + 2] * .5 + 127; } a[k + 3] = 255; } mctx.putImageData(mdata, 0, 0); const k = W / 60; mctx.save(); mctx.translate(me.x + W / 2, me.z + D / 2); mctx.rotate(-me.yaw); mctx.scale(k, k); mctx.fillStyle = '#ffffff70'; mctx.beginPath(); mctx.moveTo(0, 0); mctx.lineTo(-9, -17); mctx.lineTo(9, -17); mctx.fill(); mctx.beginPath(); mctx.moveTo(0, -4.6); mctx.lineTo(3.6, 3.6); mctx.lineTo(0, 1.8); mctx.lineTo(-3.6, 3.6); mctx.closePath(); mctx.lineWidth = 2.2; mctx.strokeStyle = '#1c1733'; mctx.stroke(); mctx.fillStyle = '#fff'; mctx.fill(); mctx.restore(); }

/* ---------- à chaque image ---------- */
const last = {}; const set = (e, k, v) => { if (last[k] !== v) { last[k] = v; e.style.transform = v; } };
target.hit = (n, x, y, z, q) => { pulse = Math.min(1, pulse + .25); if (!q) SND.coin(G.combo / 6); };
export function update(dt) {
  target.x = eye.x + eye.fx * .4; target.y = eye.y - 1.7; target.z = eye.z + eye.fz * .4; if (G.mode === 'title') return;
  shown = Math.abs(shown - save.coins) < 1 ? save.coins : damp(shown, save.coins, 9, dt); const t = num(Math.round(shown)); if (last.cn !== t) { last.cn = t; $('cn').textContent = t; } pulse = damp(pulse, 0, 10, dt); set($('coins'), 'co', `scale(${(1 + pulse * .13).toFixed(3)})`);
  const use = $('use'), V = tool(save.cur), W = cd[save.cur] || 0; set(use.lastElementChild, 'uc', `scaleY(${!V.cd ? 0 : W > 1e8 ? 1 : clamp(W / cdOf(save.cur), 0, 1).toFixed(3)})`);
  const ch = $('cross'), aimed = P.down && (P.sx !== view.w / 2 || P.sy !== view.h / 2); set(ch, 'cx', aimed ? `translate(${(P.sx - view.w / 2).toFixed(1)}px,${(P.sy - view.h / 2).toFixed(1)}px)` : 'translate(0,0)'); if ((cT -= dt) < 0) { cT = .07; const q = G.mode !== 'play' ? 'off' : P.down ? 'hit' : !ready(save.cur) ? 'wait' : inReach(view.w / 2, view.h / 2) ? 'in' : ''; if (last.cl !== q) { last.cl = q; ch.className = q; } }
  const p = g.n ? 1 - g.left / g.n : 0, fin = g.left > 0 && p > .985, s = fin ? num(g.left) : Math.floor(p * 100) + ' %'; if (last.pc !== s) { last.pc = s; $('pc').textContent = s; $('wn').textContent = fin ? 'Encore' : G.def.name; } set($('bar').firstChild, 'ba', `scaleX(${p.toFixed(4)})`); $('bar').firstChild.style.width = '100%';
  const c = $('combo'); if (G.combo >= 15) { const m = '×' + mult().toFixed(1).replace('.', ','); if (last.mu !== m) { last.mu = m; } c.classList.add('on'); c.querySelector('b').textContent = m; c.querySelector('span').textContent = num(G.combo) + ' briques'; set(c, 'cb', `scale(${(1 + pulse * .14).toFixed(3)})`); }
  if (sig !== key()) refresh(); const nx = TOOLS.find(q => !own(q.id)); if (nx) set(btn[nx.id].firstChild, 'f' + nx.id, `scaleY(${clamp(save.coins / nx.cost, 0, 1).toFixed(3)})`); for (const q of TOOLS) if (q.cd) { const v = cd[q.id] || 0; set(btn[q.id].lastChild, 'c' + q.id, `scaleY(${v > 1e8 ? 1 : clamp(v / cdOf(q.id), 0, 1).toFixed(3)})`); }
  for (const f of FL) if (f.t < 1) { f.t += dt * 1.1; const e = 1 - (1 - f.t) ** 3; f.e.style.transform = `translate(${f.x}px,${f.y - e * 52}px) translate(-50%,-50%) scale(${f.t < .12 ? .6 + f.t * 5 : 1.2 - f.t * .2})`; f.e.style.opacity = f.t > .7 ? (1 - f.t) / .3 : 1; }
  if (P.down) { save.seen[save.cur] = (save.seen[save.cur] || 0) + dt; } if ((hintT -= dt) < 0) { hintT = .3; hint(); } if ((mT -= dt) < 0 && pic) { mT = .1; mini(); }
}
export function mode(m) { show($('hud'), m === 'play' || m === 'intro'); show($('title'), m === 'title'); show($('win'), m === 'winui'); if (m !== 'play') $('combo').classList.remove('on'); if (m === 'winui' || m === 'win') $('ban').replaceChildren(); }
export const showFind = v => show($('find'), v);
/** Flèche autour du viseur, vers une brique hors champ. */
export function arrow(x, y, z) { const a = $('arrow'); let on = false; if (x !== null && G.mode === 'play') { const s = toScreen(x, y, z); if (!s.in || Math.abs(s.nx) > .9 || Math.abs(s.ny) > .75) { on = true; const dx = x - eye.x, dz = z - eye.z, r = dx * eye.rx + dz * eye.rz, l = Math.hypot(eye.rx, eye.rz), f = dx * eye.rz - dz * eye.rx, w = Math.atan2(r / l, f / l); set(a, 'ar', `rotate(${(w * 57.3).toFixed(0)}deg)`); } } if (last.ao !== on) { last.ao = on; a.classList.toggle('on', on); } }
export function winUI(d, r) { $('wd').textContent = (DRAW[d.dessin].name || '') + (r.bonus ? ', +' + num(r.bonus) + ' tenons' : ''); const m = Math.floor(r.t / 60), s = Math.floor(r.t % 60); $('ws').innerHTML = [['Briques', num(r.n)], ['Temps de jeu', m ? `${m} min ${String(s).padStart(2, '0')}` : s + ' s'], ['Meilleure série', num(r.combo)]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); $('next').textContent = r.next; mode('winui'); }

/* ---------- mondes et réglages ---------- */
export const sheetOpen = () => !$('sheet').hidden;
export function openSheet() {
  SND.init(); SND.click(); acts.letGo(); acts.unlock(); acts.saveNow(); const c = $('cards'); c.replaceChildren(); const list = [...WORLDS]; const fin = save.worlds.lune?.done; if (fin) list.push(endless(save.inf || 0));
  list.forEach((d, i) => { const s = save.worlds[d.id], open = i === 0 || save.worlds[list[i - 1].id]?.done || s || i > 5, cur = G.def?.id === d.id, b = el('button', 'card' + (cur ? ' cur' : '') + (open ? '' : ' lock')), cv = document.createElement('canvas'), p = s ? 1 - s.left / s.n : 0; cv.width = 288; cv.height = 196; const x = cv.getContext('2d'); if (s?.done) x.drawImage(paint(d, 288), 0, 0, 288, 196); else { const cs = Object.values(d.pal).map(q => q.c); for (let r = 0; r < 14; r++) for (let q = 0; q < 6; q++) { const X = q * 56 - (r & 1 ? 28 : 0), k = cs[(r * 7 + q * 3 + (r * q) % 5) % Math.min(6, cs.length)]; x.fillStyle = k; x.fillRect(X, r * 14, 54.5, 12.8); x.fillStyle = '#ffffff40'; x.fillRect(X, r * 14, 54.5, 2); } if (p > .02) { x.save(); x.beginPath(); x.rect(0, 0, 288 * p, 196); x.clip(); x.drawImage(paint(d, 288), 0, 0, 288, 196); x.restore(); } }
    b.append(cv, el('b', '', open ? d.name : 'À découvrir'), el('span', '', !open ? 'Finis le monde d’avant' : s?.done ? (cur && G.mode === 'play' ? 'En train de rejouer' : DRAW[d.dessin].name) : s ? Math.floor(p * 100) + ' % nettoyé' : 'Pas encore touché')); b.disabled = !open; b.onclick = () => { SND.click(); closeSheet(); if (!cur || g.left === 0) acts.go(i); }; c.append(b); });
  const S = $('sets'); S.replaceChildren(); const row = (n, opts, get, put) => { const r = el('div', 'set', `<span>${n}</span>`), sg = el('div', 'seg'); for (const [l, v] of opts) { const b = el('button', '', l); b.setAttribute('aria-pressed', get() === v); b.onclick = () => { put(v); SND.vol(); store(); for (const q of sg.children) q.setAttribute('aria-pressed', q === b); SND.click(); buzz(15, 0); }; sg.append(b); } r.append(sg); S.append(r); };
  row('Vitesse du regard', [['Lente', .65], ['Normale', 1], ['Vive', 1.5]], () => save.set.look, v => { save.set.look = v; }); row('Sons', [['Non', 0], ['Doux', .45], ['Fort', .9]], () => save.set.sfx, v => { save.set.sfx = v; }); row('Musique', [['Non', 0], ['Douce', .5], ['Forte', 1]], () => save.set.mus, v => { save.set.mus = v; }); row('Vibrations', [['Non', false], ['Oui', true]], () => save.set.vib, v => { save.set.vib = v; }); row('Secousses et balancement', [['Non', 0], ['Oui', 1]], () => save.set.shake, v => { save.set.shake = v; });
  const w = el('button', '', 'Tout effacer et recommencer'); w.id = 'wipe'; let arm = false; w.onclick = () => { if (!arm) { arm = true; w.textContent = 'Toucher encore pour tout effacer'; return; } wipe(); closeSheet(); acts.go(0, true); refresh(); }; S.append(w); show($('sheet'), true); G.pause = true; $('sheet').scrollTop = 0;
}
export function closeSheet() { show($('sheet'), false); G.pause = false; }
