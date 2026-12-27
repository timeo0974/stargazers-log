// Interface : compteur, plan, outils, améliorations, écrans.
import { G, save, store, num, court, on, emit, clamp, damp, later } from './state.js';
import { g } from './grid.js';
import { view, toScreen, eye } from './gfx.js';
import { me } from './player.js';
import { cd, cdOf, P, stopTool, inReach, ready, press } from './tools.js';
import { TOOLS, tool, own, lv, upCost, evoCost, FX, niveau, seuil, points, NIV, ALB } from './progres.js';
import { target } from './loose.js';
import { M } from './monde.js';
import { DESSINS, TOTAL, PAL, PW, PD, NPX, NPZ, wrap, dessinOf } from './worlds.js';
import { DRAW, paint } from './drawings.js';
import { SND, vib, toc } from './audio.js';
import { thumbs } from './models.js';
import * as MENU from './menu.js';
const $ = id => document.getElementById(id), el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h !== undefined) e.innerHTML = h; return e; }, show = (e, v) => { e.hidden = !v; };
let img = {}, shown = 0, pulse = 0, tch = true, acts = {}, mctx, mdata, mT = 0, hintT = 0; const STUD = '<i class="stud"></i>', MW = 108, MD = 72;

/* ---------- barre d'outils ---------- */
export const say = t => t.replace('%', tch ? 'le gros bouton' : 'le clic'); const btn = {}; export function initUI(a) {
  acts = a; img = thumbs(); const dock = $('dock');
  TOOLS.forEach((t, i) => { const b = el('button', 'tool', `<i class="fill"></i><img alt="" data-t="${t.id}" src="${img[t.id]}"><span class="cost"></span><i class="cd"></i>`); b.onclick = () => pickTool(t.id); toc(b); dock.append(b); btn[t.id] = b; });
  $('bmenu').onclick = () => openSheet('atelier'); $('niv').onclick = () => openSheet('arbre'); $('play').onclick = () => acts.start(); $('next').onclick = () => { SND.click(); acts.next(); }; $('find').onclick = () => { SND.click(); acts.find(); }; for (const k of ['bmenu', 'niv', 'play', 'next', 'find']) toc($(k)); MENU.initMenu(a, img, () => refresh());
  const m = $('mini'); m.width = MW; m.height = MD; mctx = m.getContext('2d'); mdata = mctx.createImageData(MW, MD); m.onpointerdown = e => { e.preventDefault(); SND.init(); if (G.mode !== 'play') return; const r = m.getBoundingClientRect(); save.seen.map = 1; vib('tap'); acts.hop(me.x + ((e.clientX - r.left) / r.width - .5) * MW, me.z + ((e.clientY - r.top) / r.height - .5) * MD); };
  tch = matchMedia('(pointer:coarse)').matches; document.body.classList.toggle('pc', !tch); if (!tch) $('title').firstElementChild.textContent = 'Arrache la paille avec ta souris';
  refresh(); 
}
export function pickTool(id) {
  SND.init(); const tenu = P.down; const t = tool(id); if (own(id)) { if (save.cur !== id) { stopTool(); save.cur = id; SND.click(); refresh(); hint(); if (tenu && ready(id)) press(P.sx, P.sy); } return; } const nx = TOOLS.find(q => !own(q.id)); if (nx !== t) { SND.nope(); vib('non'); banner('', `Débloque d’abord ${nx.name.toLowerCase()}`, 1.4); return; }
  if (save.coins < t.cost) { SND.nope(); vib('non'); banner('', `Encore ${court(Math.ceil(t.cost - save.coins))} grains pour ${t.name.toLowerCase()}`, 1.4); return; } save.coins -= t.cost; save.tools[id] = [0, 0]; stopTool(); save.cur = id; SND.tool(); vib('outil'); banner(t.name, say(t.hint), 2.6); refresh(); store(); emit('bought', id);
}
function chip(n, l, c, f, cls = '') { const ok = c !== null && save.coins >= c, b = el('button', 'chip ' + cls + (c === null ? ' max' : ok ? ' ok' : ''), `<b>${n}</b><span class="cost">${c === null ? (cls ? 'Acquise' : 'Au maximum') : STUD + court(c)}</span><span class="lv">${c === null ? '' : l}</span>`); b.setAttribute('aria-label', `${n}, ${l}, ${c === null ? 'au maximum' : num(c) + ' grains'}`); b.onclick = () => { if (c === null || save.coins < c) { SND.nope(); vib('non'); return; } save.coins -= c; f(); SND.buy(); vib('achat'); refresh(); store(); }; return toc(b); }
let cT = 0, sig = ''; export function refresh() {
  const t = tool(save.cur), nx = TOOLS.find(q => !own(q.id)); for (const q of TOOLS) { const b = btn[q.id], o = own(q.id), n = q === nx, can = n && save.coins >= q.cost; b.className = 'tool' + (o ? ' own' : '') + (save.cur === q.id ? ' sel' : '') + (n ? ' next' : '') + (can ? ' buy' : ''); b.querySelector('.cost').textContent = n ? court(q.cost) : ''; b.setAttribute('aria-label', o ? q.name : n ? `Acheter ${q.name.toLowerCase()}, ${num(q.cost)} grains` : 'Outil à débloquer'); b.setAttribute('aria-pressed', save.cur === q.id); }
  $('chips').replaceChildren(...t.up.map((u, k) => chip(u.n, 'niv. ' + (lv(t.id, k) + 1), upCost(t, k), () => { save.tools[t.id][k]++; })), chip(t.evo.n, 'évolution', evoCost(t), () => { save.evo[t.id] = 1; SND.tool(); banner(t.evo.n, t.evo.d, 2.8); }, 'evo'));
  const p = points(); $('pts').textContent = p || ''; $('niv').classList.toggle('pt', p > 0); $('niv').setAttribute('aria-label', `Niveau ${niveau()}, ${p} points à placer : ouvrir l’arbre de compétences`); $('bmenu').classList.toggle('pt', MENU.affaires()); sig = key(); $('useimg').src = img['s_' + t.id]; $('useimg').dataset.t = t.id; $('use').setAttribute('aria-label', 'Utiliser ' + t.name.toLowerCase());
}
const key = () => { const t = tool(save.cur), nx = TOOLS.find(q => !own(q.id)), k = c => c !== null && save.coins >= c; return [save.cur, nx && k(nx.cost), k(upCost(t, 0)), k(upCost(t, 1)), k(evoCost(t)), niveau(), points(), MENU.affaires()].join(); };

/* ---------- messages ---------- */
const insec = t => t.replace(/ ([:;!?%])/g, '\u00a0$1'); // pas de deux-points seuls en début de ligne
let banT = null; export function banner(a, b, s = 2) { a = insec(a || ''); b = insec(b || ''); const n = $('ban'); clearTimeout(banT); document.body.classList.add('bann'); n.replaceChildren(el('div', '', (a ? `<b>${a}</b>` : '') + (b ? `<span>${b}</span>` : ''))); banT = setTimeout(() => { n.firstChild?.classList.add('out'); banT = setTimeout(() => { n.replaceChildren(); document.body.classList.remove('bann'); }, 320); }, s * 1000); }
export function hint(txt) { const h = $('hint'); if (txt === undefined) { const t = tool(save.cur); txt = P.down && G.vide > .9 && G.mode === 'play' ? 'Plus rien à portée : avance' : (save.seen[t.id] || 0) < 2.2 ? say(t.hint) : !save.seen.walk ? (tch ? 'Pouce gauche pour marcher' : 'Z Q S D pour marcher, Espace pour sauter') : (save.seen.look || 0) < 25 ? (tch ? 'Glisse à droite pour regarder autour' : 'Bouge la souris pour regarder') : !save.seen.map && save.t > 60 && G.t % 30 < 6 ? 'Touche le plan pour bondir là-bas' : points() > 0 && !Object.keys(save.sk).length && G.t % 30 > 24 ? 'Touche ton niveau pour placer ton point' : ''; } txt = insec(txt); if ($('ban').childElementCount || !$('dit').hidden) txt = ''; document.body.classList.toggle('dica', !!txt); if (h.dataset.t !== txt) { h.dataset.t = txt; if (txt) h.textContent = txt; h.classList.toggle('on', !!txt); } }
const FL = []; function float(x, y, z, t, c = '') { let f = FL.find(f => f.t >= 1); if (!f) { if (FL.length > 11) return; f = { e: el('div', 'fl'), t: 1 }; $('floats').append(f.e); FL.push(f); } const s = toScreen(x, y, z); if (!s.in) { f.t = 1; f.e.style.opacity = 0; return; } Object.assign(f, { x: s.x, y: s.y, t: 0 }); f.e.textContent = t; f.e.className = 'fl ' + c; }
on('gold', e => float(e.x, e.y + 2, e.z, '+' + num(e.v), 'au')); on('zone', e => float(e.x, 1, e.z, '+' + num(e.v)));
let seenHard = 0; on('hard', () => { if (G.t - seenHard > 6) { seenHard = G.t; banner('', own('marteau') ? 'Trop dur : prends le marteau' : 'Trop dur pour cet outil', 1.5); } });
on('wait', () => banner('', 'Encore un instant, ça recharge', .9)); on('mot', m => { if ($('dit').hidden) banner(m, '', 1); }); on('fievre', v => document.body.classList.toggle('fev', v));
on('niveau', n => { SND.tool(); vib('niveau'); banner('Niveau ' + n, `Un point pour l’arbre et +${NIV} % de grains`, 1.8); $('niv').classList.remove('up'); void $('niv').offsetWidth; $('niv').classList.add('up'); refresh(); }); on('combo', n => { if (n > 80) { const b = $('combo'); b.querySelector('b').textContent = num(n); b.querySelector('span').textContent = 'bottes d’affilée'; later(.9, () => b.classList.remove('on')); } else $('combo').classList.remove('on'); });

/* ---------- plan : le morceau de monde autour du joueur ---------- */
let pics = null; const pal = PAL.map(p => [1, 3, 5].map(i => parseInt(p.c.slice(i, i + 2), 16)));
export function enter() { shown = save.coins; mT = 0; last.co = null; lieu(M.ciel); if (!pics) pics = DESSINS.map(d => { const s = document.createElement('canvas'); s.width = PW; s.height = PD; const x = s.getContext('2d', { willReadFrequently: true }); x.drawImage(paint({ ...d, W: PW, D: PD }, PW * 3), 0, 0, PW, PD); return x.getImageData(0, 0, PW, PD).data; }); if (save.seen.v1) { delete save.seen.v1; later(5, () => banner('', 'Nouveau monde, nouvelle économie : tout repart de zéro', 4)); } }
export const lieu = B => { $('wn').textContent = B.nom; };
function mini() {
  const a = mdata.data, { W, D, top, occ, col } = g, X0 = Math.round(me.x + W / 2 - MW / 2), Z0 = Math.round(me.z + D / 2 - MD / 2), DS = []; for (const s of g.S) DS[s.ix + g.nx * s.iz] = pics[dessinOf(s.px, s.pz)];
  for (let z = 0; z < MD; z++) for (let x = 0; x < MW; x++) { const X = X0 + x, Z = Z0 + z, k = (x + MW * z) * 4; a[k + 3] = 255; if (X < 0 || Z < 0 || X >= W || Z >= D) { a[k] = a[k + 1] = a[k + 2] = 40; continue; } const i = X + W * Z, t = top[i]; if (t) { const c = pal[col[occ[i + W * D * (t - 1)] - 1]], s = .6 + Math.min(.4, t * .026); a[k] = c[0] * s; a[k + 1] = c[1] * s; a[k + 2] = c[2] * s; } else { const p = DS[(X / PW | 0) + g.nx * (Z / PD | 0)], q = (X % PW + PW * (Z % PD)) * 4; a[k] = p[q] * .5 + 127; a[k + 1] = p[q + 1] * .5 + 127; a[k + 2] = p[q + 2] * .5 + 127; } }
  mctx.putImageData(mdata, 0, 0); mctx.save(); if (G.S && !G.S.fini) { mctx.strokeStyle = '#ffffffb0'; mctx.lineWidth = 1; mctx.strokeRect(G.S.ix * PW - X0 + .5, G.S.iz * PD - Z0 + .5, PW - 1, PD - 1); } mctx.translate(MW / 2, MD / 2); mctx.rotate(-me.yaw); mctx.scale(1.7, 1.7); mctx.fillStyle = '#ffffff70'; mctx.beginPath(); mctx.moveTo(0, 0); mctx.lineTo(-9, -17); mctx.lineTo(9, -17); mctx.fill(); mctx.beginPath(); mctx.moveTo(0, -4.6); mctx.lineTo(3.6, 3.6); mctx.lineTo(0, 1.8); mctx.lineTo(-3.6, 3.6); mctx.closePath(); mctx.lineWidth = 2.2; mctx.strokeStyle = '#1c1733'; mctx.stroke(); mctx.fillStyle = '#fff'; mctx.fill(); mctx.restore();
}

/* ---------- à chaque image ---------- */
const last = {}; const set = (e, k, v) => { if (last[k] !== v) { last[k] = v; e.style.transform = v; } };
target.hit = (n, x, y, z, q) => { pulse = Math.min(1, pulse + .25); if (!q) SND.coin(G.combo / 6); };
export function update(dt) {
  target.x = eye.x + eye.fx * .4; target.y = eye.y - 1.7; target.z = eye.z + eye.fz * .4; if (G.mode === 'title') return;
  shown = Math.abs(shown - save.coins) < 1 ? save.coins : damp(shown, save.coins, 9, dt); const t = shown < 1e5 ? num(Math.floor(shown)) : court(shown); if (last.cn !== t) { last.cn = t; $('cn').textContent = t; } pulse = damp(pulse, 0, 10, dt); set($('coins'), 'co', `scale(${(1 + pulse * .13).toFixed(3)})`);
  const V = tool(save.cur), W = cd[save.cur] || 0; set($('usecd'), 'uc', `scaleY(${!V.cd ? 0 : W > 1e8 ? 1 : clamp(W / cdOf(save.cur), 0, 1).toFixed(3)})`);
  const ch = $('cross'), aimed = P.down && (P.sx !== view.w / 2 || P.sy !== view.h / 2); set(ch, 'cx', aimed ? `translate(${(P.sx - view.w / 2).toFixed(1)}px,${(P.sy - view.h / 2).toFixed(1)}px)` : 'translate(0,0)'); if ((cT -= dt) < 0) { cT = .07; const q = G.mode !== 'play' ? 'off' : P.down ? 'hit' : !ready(save.cur) ? 'wait' : inReach(view.w / 2, view.h / 2) ? 'in' : ''; if (last.cl !== q) { last.cl = q; ch.className = q; } }
  const S = G.S; if (S?.p) { const p = 1 - S.left / S.n, fin = S.left > 0 && p > .97, t = !S.left ? 'propre' : fin ? 'encore ' + num(S.left) : Math.floor(p * 100) + ' %'; if (last.pc !== t) { last.pc = t; $('pc').textContent = t; } set($('bar').firstChild, 'ba', `scaleX(${p.toFixed(4)})`); }
  const rest = num(TOTAL - save.n); if (last.re !== rest) { last.re = rest; $('reste').textContent = rest; } const N = niveau(), A = seuil(N), B = seuil(N + 1); if (last.nv !== N) { last.nv = N; $('nv').textContent = N; } set($('xp'), 'xp', `scaleX(${((save.n - A) / (B - A)).toFixed(3)})`);
  if (P.down && G.dt > 0) { const k = (pulse + .1) * 3.2 * (save.set.shake || 0); $('useimg').style.transform = `translate(${((Math.random() - .5) * k).toFixed(1)}px,${((Math.random() - .5) * k).toFixed(1)}px)`; }
  const c = $('combo'); if (G.combo >= 15) { const m = '×' + (FX.mult() * (G.fev > 0 ? 2 : 1)).toFixed(1).replace('.', ','); if (last.mu !== m) { last.mu = m; } c.classList.add('on'); c.querySelector('b').textContent = m; c.querySelector('span').textContent = num(G.combo) + ' bottes'; set(c, 'cb', `scale(${(1 + pulse * .14).toFixed(3)})`); }
  if (sig !== key()) refresh(); const nx = TOOLS.find(q => !own(q.id)); if (nx) set(btn[nx.id].firstChild, 'f' + nx.id, `scaleY(${clamp(save.coins / nx.cost, 0, 1).toFixed(3)})`); for (const q of TOOLS) if (q.cd) { const v = cd[q.id] || 0; set(btn[q.id].querySelector('.cd'), 'c' + q.id, `scaleY(${v > 1e8 ? 1 : clamp(v / cdOf(q.id), 0, 1).toFixed(3)})`); }
  for (const f of FL) if (f.t < 1) { f.t += dt * 1.1; const e = 1 - (1 - f.t) ** 3; f.e.style.transform = `translate(${f.x}px,${f.y - e * 52}px) translate(-50%,-50%) scale(${f.t < .12 ? .6 + f.t * 5 : 1.2 - f.t * .2})`; f.e.style.opacity = f.t > .7 ? (1 - f.t) / .3 : 1; }
  if (P.down) { save.seen[save.cur] = (save.seen[save.cur] || 0) + dt; } if ((hintT -= dt) < 0) { hintT = .3; hint(); } if ((mT -= dt) < 0 && pics && M.on) { mT = .1; mini(); }
}
export function mode(m) { show($('hud'), m === 'play' || m === 'intro'); show($('title'), m === 'title'); show($('win'), m === 'winui'); if (m !== 'play') $('combo').classList.remove('on'); if (m === 'winui' || m === 'win') $('ban').replaceChildren(); }
export const showFind = (v, t = 'Aller aux dernières bottes') => { const f = $('find'); show(f, v); if (v && f.firstChild.data !== t) f.firstChild.data = t; };
/** Le cœur le plus proche bat : l'objectif bat avec lui. */
export const bat = () => { const n = $('but'); n.classList.remove('bat'); void n.offsetWidth; n.classList.add('bat'); };
/** Un dessin de l'histoire, en grand. */
export const dessine = d => paint({ dessin: d, W: 48, D: 32 }, Math.min(1400, Math.round(view.h * (view.port ? .9 : 1.5) * Math.min(2, devicePixelRatio || 1)))), vignette = k => img[k];
/** Flèche autour du viseur, vers un bloc hors champ. */
export function arrow(x, y, z) { const a = $('arrow'); let on = false; if (x !== null && G.mode === 'play') { const s = toScreen(x, y, z); if (!s.in || Math.abs(s.nx) > .9 || Math.abs(s.ny) > .75) { on = true; const dx = x - eye.x, dz = z - eye.z, r = dx * eye.rx + dz * eye.rz, l = Math.hypot(eye.rx, eye.rz), f = dx * eye.rz - dz * eye.rx, w = Math.atan2(r / l, f / l); set(a, 'ar', `rotate(${(w * 57.3).toFixed(0)}deg)`); } } if (last.ao !== on) { last.ao = on; a.classList.toggle('on', on); } }
export function winUI({ d, v }) { const D = DESSINS[d]; $('wd').textContent = DRAW[D.dessin].name; $('ws').innerHTML = [['Grains', '+' + num(v)], ['Pour toujours', `+${ALB} % de grains`]].map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); mode('winui'); if (!tch) $('next').focus(); }

export const sheetOpen = MENU.ouverte, openSheet = t => { MENU.ouvrir(t); }, closeSheet = MENU.fermer;
