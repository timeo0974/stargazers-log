// Entrées : joystick flottant, glisser-caméra, pincement, boutons, clavier/souris (pour jouer sur ordinateur).
import { clamp } from './state.js';
import { toLocal, view } from './render.js';
export const I = { mx: 0, my: 0, lx: 0, ly: 0, act: false, actP: false, actR: false, jump: false, jumpP: false, altP: false, zoom: 0, on: false, locked: false, touch: false };
export const S = { sens: 1, inv: false };
const $ = id => document.getElementById(id), keys = new Set();
let joy = null, looks = new Map(), pinch = 0, base, nub, hooks = {};
export const setHooks = h => { hooks = h; };
export const clearInput = () => { I.mx = I.my = I.lx = I.ly = 0; I.act = I.jump = false; keys.clear(); looks.clear(); if (joy) { joy = null; base.classList.remove('on'); } };
const press = v => { if (v && !I.act) I.actP = true; if (!v && I.act) I.actR = true; I.act = v; };

export function initInput() {
  const pad = $('pad'); base = $('joy'); nub = $('nub');
  const K = 1.0;
  const down = e => {
    if (!I.on) return; e.preventDefault(); const [x, y] = toLocal(e.clientX, e.clientY);
    if (e.pointerType === 'mouse') { mouseDown(e); return; } I.touch = true;
    if (!joy && x < view.w * .42) { joy = { id: e.pointerId, x, y }; base.style.left = x + 'px'; base.style.top = y + 'px'; base.classList.add('on'); nub.style.transform = 'translate(-50%,-50%)'; }
    else { looks.set(e.pointerId, [x, y]); pinch = 0; }
    try { pad.setPointerCapture(e.pointerId); } catch {}
  };
  const move = e => {
    if (!I.on) return; const [x, y] = toLocal(e.clientX, e.clientY);
    if (joy && e.pointerId === joy.id) {
      const R = view.h * .15; let dx = x - joy.x, dy = y - joy.y; const l = Math.hypot(dx, dy); if (l > R * 1.35) { joy.x += dx * (1 - R * 1.35 / l); joy.y += dy * (1 - R * 1.35 / l); base.style.left = joy.x + 'px'; base.style.top = joy.y + 'px'; dx = x - joy.x; dy = y - joy.y; }
      const k = Math.min(l, R) / (l || 1); nub.style.transform = `translate(calc(-50% + ${dx * k}px), calc(-50% + ${dy * k}px))`; const m = clamp((Math.min(l, R) / R - .12) / .7, 0, 1); I.mx = dx / (l || 1) * m; I.my = dy / (l || 1) * m; return;
    }
    const p = looks.get(e.pointerId); if (!p) return;
    if (looks.size >= 2) { const o = [...looks].find(([k]) => k !== e.pointerId)[1], d = Math.hypot(x - o[0], y - o[1]); if (pinch) I.zoom += (pinch - d) * .03; pinch = d; p[0] = x; p[1] = y; return; }
    look(x - p[0], y - p[1]); p[0] = x; p[1] = y;
  };
  const up = e => { if (joy && e.pointerId === joy.id) { joy = null; I.mx = I.my = 0; base.classList.remove('on'); } looks.delete(e.pointerId); pinch = 0; };
  const look = (dx, dy) => { const k = .0062 * 390 / view.h * S.sens * K; I.lx += dx * k; I.ly += dy * k * (S.inv ? -1 : 1); };
  pad.addEventListener('pointerdown', down); pad.addEventListener('pointermove', move); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(k, up);
  // Boutons : l'index peut rester sur Action et continuer à viser.
  const btn = (id, onD, onU, aim) => { const b = $(id); let p = null; b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (!I.on) return; I.touch = e.pointerType !== 'mouse'; p = toLocal(e.clientX, e.clientY); b.classList.add('dn'); try { b.setPointerCapture(e.pointerId); } catch {} onD(); }); b.addEventListener('pointermove', e => { if (!p || !aim) return; const q = toLocal(e.clientX, e.clientY); look(q[0] - p[0], q[1] - p[1]); p = q; }); const end = () => { if (!p) return; p = null; b.classList.remove('dn'); onU?.(); }; for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, end); };
  btn('bAct', () => press(true), () => press(false), true); btn('bJump', () => { I.jump = I.jumpP = true; }, () => { I.jump = false; }, true); btn('bAlt', () => { I.altP = true; }, null, true);
  btn('bTool', () => hooks.wheel?.()); btn('bMode', () => hooks.build?.()); btn('bUndo', () => hooks.undo?.());

  /* ordinateur */
  let drag = null; const cv = pad;
  const mouseDown = e => { I.touch = false; if (document.pointerLockElement) { if (e.button === 0) press(true); if (e.button === 2) I.altP = true; return; } drag = [e.clientX, e.clientY]; try { const r = cv.requestPointerLock?.(); r?.catch?.(() => {}); } catch {} };
  addEventListener('mousemove', e => { if (!I.on) return; if (document.pointerLockElement) look(e.movementX * .55, e.movementY * .55); else if (drag) { look(e.clientX - drag[0], e.clientY - drag[1]); drag = [e.clientX, e.clientY]; } });
  addEventListener('mouseup', e => { drag = null; if (e.button === 0 && document.pointerLockElement) press(false); });
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) press(false); });
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('wheel', e => { if (I.on) I.zoom += Math.sign(e.deltaY) * .8; }, { passive: true });
  const mv = () => { const h = (a, b, c) => keys.has(a) || keys.has(b) || keys.has(c) ? 1 : 0; let x = h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft'), y = h('KeyS', 'ArrowDown') - h('KeyW', 'ArrowUp'); const l = Math.hypot(x, y) || 1; I.mx = x / l; I.my = y / l; };
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) { keys.clear(); mv(); return; } if (e.repeat) return; if (e.code === 'Escape' || e.code === 'KeyP') { hooks.pause?.(); return; } if (!I.on) return; keys.add(e.code); mv();
    if (e.code === 'Space') { I.jump = I.jumpP = true; e.preventDefault(); } if (e.code === 'KeyF') press(true); if (e.code === 'KeyE') I.altP = true; if (e.code === 'KeyR') I.altP = true; if (e.code === 'Tab' || e.code === 'KeyQ') { e.preventDefault(); hooks.wheel?.(); } if (e.code === 'KeyB') hooks.build?.(); if (e.code === 'KeyZ') hooks.undo?.(); if (/^Digit[1-9]$/.test(e.code)) hooks.digit?.(+e.code[5] - 1);
  });
  addEventListener('keyup', e => { keys.delete(e.code); if (e.metaKey || e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') keys.clear(); if (!I.on) return; if (!joy) mv(); if (e.code === 'Space') I.jump = false; if (e.code === 'KeyF') press(false); });
  addEventListener('blur', () => { clearInput(); });
  for (const k of ['gesturestart', 'dblclick', 'selectstart']) document.addEventListener(k, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (!e.target.closest?.('.scr')) e.preventDefault(); }, { passive: false });
}
export const endFrame = () => { I.lx = I.ly = 0; I.actP = I.actR = I.jumpP = I.altP = false; I.zoom = 0; };
export const releaseLock = () => { try { document.exitPointerLock?.(); } catch {} };
