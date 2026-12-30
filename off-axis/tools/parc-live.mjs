/** Snowpark au doigt, puis changement de piste depuis le menu. node tools/parc-live.mjs [doigt|pistes] */
import { open, serve, state } from './pilot.mjs';
import { centerX, EASY, SNOWPARK } from '../src/course/snowpark.ts';
const srv = await serve(), only = process.argv[2];
let bad = 0;
const check = (label, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'ÉCHEC '} ${label} ${info}`); if (!ok) bad++; };
if (only !== 'pistes') {
  const { browser, page, errors } = await open(srv.url, { width: 390, height: 844, query: 'manual&ombres=512&piste=snowpark', mobile: true });
  const cdp = await page.context().newCDPSession(page), go = (t) => page.evaluate((x) => window.offaxis.advance(x), t);
  await page.evaluate(() => { window.vus = 0; addEventListener('pointermove', () => window.vus++); });
  let last = [110, 640];
  const stick = async (dx, dy = 0) => {
    const x = Math.round(110 + dx * 56), y = Math.round(640 + dy * 56);
    if (x === last[0] && y === last[1]) return;
    const n = await page.evaluate(() => window.vus); last = [x, y];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y, id: 1 }] });
    await page.waitForFunction((k) => window.vus > k, n, { timeout: 5000 });
  };
  await page.tap('#go');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 110, y: 640, id: 1 }] });
  const tube = SNOWPARK.rails[0];
  let st = await state(page);
  while (st.s < tube.s0 - 2.4) {
    const v = Math.hypot(st.vx, st.vz), ahead = 3 + v * 0.55, e = Math.atan2(centerX(st.s + ahead) + EASY - st.x, ahead) - (v > 1 ? Math.atan2(st.vx, -st.vz) : 0) - st.lean * 0.12;
    await stick(Math.abs(e) > 0.02 ? Math.max(-0.7, Math.min(0.7, e * 8)) : 0); await go(1 / 20); st = await state(page);
  }
  await stick(1);
  for (let i = 0; i < 40 && !st.rail; i++) { await go(1 / 60); st = await state(page); }
  await stick(0); await go(0.18); st = await state(page);
  check('doigt : montée sur le rail d’entrée', st.rail?.id === tube.id, st.rail ? '' : `s ${st.s.toFixed(1)}`);
  check('doigt : skis en travers', Math.abs((st.rail?.turn ?? 0) - 90) < 12, `${st.rail?.turn.toFixed(0)}°`);
  check('doigt : skis posés, à moins de 3 cm', !!st.rail && st.rail.gap.every((g) => Math.abs(g) < 0.03), st.rail?.gap.map((g) => `${(g * 100).toFixed(1)} cm`).join(' / '));
  while (st.rail) { await go(1 / 60); st = await state(page); }
  const n = st.landings; while (st.landings === n) { await go(1 / 60); st = await state(page); }
  check('doigt : sortie et réception', st.landing.result === 'parfaite' && st.falls === 0, st.landing.result);
  await page.evaluate(() => window.offaxis.render()); await page.screenshot({ path: '.tmp/doigt-parc.png' });
  check('console propre', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 800));
  await browser.close();
}
if (only !== 'doigt') {
  const { browser, page, errors } = await open(srv.url, { width: 480, height: 270, query: 'manual&ombres=512' });
  const memory = () => page.evaluate(() => { window.offaxis.render(); const m = window.offaxis.renderer.info.memory; return [m.geometries, m.textures]; });
  const pick = async (id) => { await page.click(`#piste-${id}`); await page.waitForFunction((x) => window.offaxis.state().piste === x && !document.getElementById('go').disabled, id, { timeout: 60000 }); };
  await page.click('[data-ecran="accueil"] [data-vers="pistes"]');
  check('Big Air par défaut', (await state(page)).piste === 'bigair');
  const seen = [];
  for (let i = 0; i < 3; i++) { await pick('snowpark'); seen.push(await memory()); await pick('bigair'); seen.push(await memory()); }
  check('changer de piste ne remplit pas la mémoire', seen[4][0] <= seen[2][0] && seen[5][0] <= seen[3][0] && seen[4][1] <= seen[2][1] && seen[5][1] <= seen[3][1], seen.map((m) => m.join('/')).join('  '));
  await pick('snowpark'); await page.click('#descendre'); await page.evaluate(() => window.offaxis.advance(4));
  check('Snowpark démarre', (await state(page)).s > 10 && (await state(page)).piste === 'snowpark', `s ${(await state(page)).s.toFixed(0)}`);
  await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.ready === '1');
  check('la piste choisie est gardée', (await state(page)).piste === 'snowpark');
  check('console propre', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 800));
  await browser.close();
}
await srv.close();
if (bad) process.exitCode = 1;
