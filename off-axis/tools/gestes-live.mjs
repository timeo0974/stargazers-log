/**
 * Les gestes du point 1 dans le vrai jeu, avec de vraies touches ou de vrais doigts.
 * usage : node tools/gestes-live.mjs clavier|doigt|filet [fichier.html] [dossier de captures]
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { center, LIPS, open, state } from './pilot.mjs';
const [, , what = 'clavier', file = 'OFF-AXIS.html', out] = process.argv, html = readFileSync(file);
const srv = createServer((_q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(html)); await new Promise((f) => srv.listen(0, f));
const touch = what === 'doigt', { browser, page, errors } = await open(`http://localhost:${srv.address().port}/`, { width: touch ? 390 : 960, height: touch ? 844 : 540, scale: out ? 2 : 1, query: `manual&qualite=${out ? 1 : 0}&ombres=1024`, mobile: touch });
let bad = 0; const check = (label, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'ÉCHEC '} ${label} ${info}`); if (!ok) bad++; };
const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t); if (out) mkdirSync(out, { recursive: true });
const shot = async (n) => { if (!out) return; await page.evaluate(() => { window.offaxis.render(); window.offaxis.render(); }); await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${n}.png` }); };
await page.evaluate(() => document.getElementById('go').click());
if (what !== 'filet') {
  const cdp = await page.context().newCDPSession(page), pts = new Map(), b = touch && await page.locator('#pop').boundingBox();
  const at = { Space: touch && [b.x + b.width / 2, b.y + b.height / 2] }, thumb = { KeyS: [0, 55], KeyW: [0, -55], 'KeyD+KeyS': [40, 40], 'KeyA+KeyS': [-40, 40] };
  const down = async (keys) => {
    if (!touch) { for (const k of keys.split('+')) await page.keyboard.down(k); return; }
    const id = keys === 'Space' ? 2 : 1, [x, y] = keys === 'Space' ? at.Space : [110, 640]; pts.set(id, { x, y, id }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [...pts.values()] });
    if (id === 1) { const [dx, dy] = thumb[keys]; pts.set(1, { x: x + dx, y: y + dy, id }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [...pts.values()] }); await page.waitForTimeout(60); }
  };
  const up = async (keys) => {
    if (!touch) { for (const k of keys.split('+')) await page.keyboard.up(k); return; }
    const id = keys === 'Space' ? 2 : 1, p = pts.get(id); pts.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [p] }); await page.waitForTimeout(30);
  };
  // [figure, touches, Espace à … s du bord, touche … s après, Espace lâché à … s du bord]
  const plan = [['backflip', 'KeyS', 1.8, 0.2, 0.9], ['backflip', 'KeyS', 1.3, 0.2, 0.05], ['backflip', 'KeyS', 2.2, 0.1, 0.3], ['frontflip', 'KeyW', 1.6, 0.3, 0.9], ['frontflip', 'KeyW', 1.3, 0.2, 0.05], ['cork', 'KeyD+KeyS', 1.6, 0.3, 0.9], ['cork', 'KeyD+KeyS', 1.3, 0.2, 0.05]].slice(0, out ? 1 : 9);
  for (const [axis, keys, space, gap, letGo] of plan) {
    await page.evaluate(() => window.offaxis.revive(0)); await go(0.05); let st = await state(page), n = st.landings, armed = 0, speed = 0, flown = 0, a = 0, b2 = false, c = false, cue = 0, rel = false, photo = 0;
    const eta = () => (st.grounded && st.s < LIPS[0] ? (LIPS[0] - st.s) / Math.max(-st.vz, 1) : -1);
    for (let i = 0; i < 1200; i++) {
      const e = eta(); if (st.grounded && st.s < LIPS[0]) { speed = st.kmh; armed = Math.max(armed, Math.abs(st.arm.flip)); }
      if (!a && e < space) { a = i; await down('Space'); } if (a && !b2 && i - a >= gap * 60) { b2 = true; await down(keys); }
      if (out && photo === 0 && b2 && armed > 0.95) { photo = 1; await shot('1-elan'); }
      if (a && !c && e < letGo) { c = true; await up('Space'); }
      if (out && photo === 1 && !st.grounded && st.s > LIPS[0] - 2) photo = 2; if (photo >= 2 && !st.grounded) flown += 1 / 60; if (out && photo >= 2 && photo < 5 && flown > [0.4, 0.95, 1.45][photo - 2]) { await shot(`${photo}-air`); photo++; }
      if (st.act === 'lache' && !cue) cue = i; if (b2 && !rel && ((cue && i - cue >= 12) || (!st.grounded && st.s > LIPS[0] + 60))) { rel = true; await up(keys); }
      if ((st.landings > n && st.landing && st.s > LIPS[0]) || st.fallen) break; await go(1 / 60); st = await state(page);
    }
    if (b2 && !rel) await up(keys); const l = st.landing, j = st.jump; if (out) { await go(0.35); await shot('5-reception'); }
    check(`${what} : Espace à ${space} s, ${keys} ${gap} s après, Espace lâché à ${letGo} s`, l?.axis === axis && !st.fallen && speed > 88, `élan ${(armed * 100).toFixed(0)} %, ${speed.toFixed(0)} km/h au bord, ${j ? j.airTime.toFixed(1) : '-'} s en l'air, ${l ? `${l.axis} ${l.degrees.toFixed(0)}°` : 'aucun saut'}, ${st.fallen ? 'chute' : 'debout'}`);
  }
} else for (const kmh of [8, 12, 14.5, 29, 80]) for (const deg of [90, 45, 20]) {
  await page.evaluate(() => window.offaxis.revive(0)); await go(0.05);
  await page.evaluate(([v, d]) => { const k = window.offaxis.sim, s = 200, c = k.course, a = (d * Math.PI) / 180; k.place(s, c.netOffset(s) - 1.45, v); k.vel.set(Math.sin(a), 0, -Math.cos(a)).multiplyScalar(v); k.yaw = a; }, [kmh / 3.6, deg]);
  let hit = 0, st = await state(page); for (let i = 0; i < 150 && !st.fallen; i++) { await go(1 / 60); const w = await page.evaluate(() => ({ h: window.offaxis.sim.netHits, v: window.offaxis.sim.speed * 3.6 })); if (!w.h && !hit) hit = -w.v; else if (hit < 0 && w.h) hit = -hit; st = await state(page); }
  if (kmh === 14.5 || kmh === 80) await shot(`filet-${kmh}-${deg}`);
  const want = kmh < 15 ? false : kmh === 80 ? true : null; check(`filet à ${kmh} km/h, ${deg}°`, want === null || st.fallen === want, st.fallen ? 'chute' : 'simple choc');
}
check('console propre', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
