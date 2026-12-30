/** Le jeu en temps réel, sans aucun crochet : vraie boucle, vraies touches, puis vrai doigt sur l'écran. */
import { driver, LIPS, open, serve, state } from './pilot.mjs';
const srv = await serve(), only = process.argv[2];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (label, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'ÉCHEC '} ${label} ${info}`); if (!ok) bad++; };
if (only !== 'doigt') {
  const { browser, page, errors } = await open(srv.url, { width: 320, height: 180, query: 'debug&ombres=1024&qualite=0' });
  check('écran titre affiché', (await state(page)).screen === 'titre');
  await page.click('#entrer');
  check('menu affiché', (await state(page)).screen === 'accueil');
  await page.click('#go');
  // temps que la boucle doit avoir simulé : la durée de chaque image, plafonnée à 0,1 s (en dessous de 10 i/s, le jeu ralentit)
  await page.evaluate(() => {
    const w = window; w.du = 0; w.t0jeu = null; let last = 0;
    const f = (now) => { requestAnimationFrame(f); if (last) w.du += Math.min(0.1, (now - last) / 1000); last = now; w.t0jeu ??= w.offaxis.state().time; };
    requestAnimationFrame(f);
  });
  const d = driver(page), t0 = Date.now();
  let st = await state(page), peak = 0;
  while (Date.now() - t0 < 16000) { st = await state(page); await d.steer(st); peak = Math.max(peak, st.kmh); await wait(15); }
  const m = await page.evaluate(() => ({ joue: window.offaxis.state().time - window.t0jeu, du: window.du }));
  check('le temps de jeu suit les images', Math.abs(m.joue - m.du) < 0.25, `${m.joue.toFixed(2)} s joués pour ${m.du.toFixed(2)} s attendus`);
  check('le skieur descend', st.s > 20 && peak > 40, `s=${st.s.toFixed(0)} m, ${peak.toFixed(0)} km/h, ${st.fps.toFixed(0)} i/s sans carte graphique`);
  console.log(await page.locator('#debug').textContent());
  await d.release();
  await page.keyboard.press('Escape');
  const a = await state(page); await wait(500); const b = await state(page);
  check('Échap met en pause', a.mode === 'pause' && a.s === b.s);
  await page.keyboard.press('Escape'); await wait(300);
  check('Échap reprend', (await state(page)).mode === 'run');
  await page.keyboard.press('KeyR'); await wait(120);
  const r = await state(page);
  check('R recommence tout de suite', r.s < 3 && r.mode === 'run', `s=${r.s.toFixed(1)}`);
  await page.keyboard.down('KeyD'); await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  check('perdre la fenêtre relâche les touches', (await state(page)).keys.length === 0);
  check('console propre', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
if (only !== 'clavier') {
  const { browser, page, errors } = await open(srv.url, { width: 390, height: 844, query: 'aide=assiste&manual&ombres=1024', mobile: true });
  const cdp = await page.context().newCDPSession(page);
  // Chromium livre les mouvements du doigt à l'image suivante : on attend qu'ils soient arrivés à la page
  await page.evaluate(() => { window.vus = 0; addEventListener('pointermove', () => window.vus++); addEventListener('pointercancel', () => (window.annule = true)); });
  const touch = async (type, x, y) => {
    const before = await page.evaluate(() => window.vus);
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    if (type === 'touchMove') await page.waitForFunction((n) => window.vus > n, before, { timeout: 5000 });
  };
  const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t);
  await page.tap('#go');
  await go(6);
  await touch('touchStart', 110, 640); await touch('touchMove', 165, 640); await go(0.8);
  const right = await state(page);
  await touch('touchMove', 55, 640); await go(1);
  const left = await state(page);
  await touch('touchMove', 110, 585); await go(0.6);
  const tuck = await state(page);
  await touch('touchMove', 110, 696); await go(0.6);
  const brake = await state(page);
  await touch('touchEnd'); await go(0.5);
  check('joystick à droite : penche à droite', right.lean > 0.5, `${(right.lean * 57.3).toFixed(0)}°`);
  check('joystick à gauche : penche à gauche', left.lean < -0.5, `${(left.lean * 57.3).toFixed(0)}°`);
  check('joystick en haut : schuss', tuck.tuck > 0.8);
  check('joystick en bas : dérapage', Math.abs(brake.slip) > 0.6, `${(brake.slip * 57.3).toFixed(0)}°`);
  // cas courant : le pouce tient le joystick, l'autre main touche un bouton
  const box = async (id) => { const r = await page.locator(id).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const second = async (id) => {
    const [x, y] = await box(id), thumb = { x: 110, y: 640, id: 1 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [thumb, { x, y, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [thumb] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait(150);
  };
  await second('#pause');
  check('pause au second doigt', (await state(page)).mode === 'pause');
  await page.tap('#re'); await go(0.1);
  const again = await state(page);
  check('Recommencer', again.mode === 'run' && again.s < 3, `s=${again.s.toFixed(1)}`);
  await second('#pause'); await page.tap('#reprendre'); await wait(100);
  check('Reprendre', (await state(page)).mode === 'run');
  // en l'air : POP au pouce droit, figures au joystick ; [décalage du pouce gauche, durée, axe attendu]
  const [px, py] = await box('#pop'), tricks = { spin: [55, 0, 0.8], backflip: [0, 55, 1.15], frontflip: [0, -55, 1.1], cork: [40, 40, 1.25], bio: [40, -40, 1.25] };
  const points = (type, list) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: list.map(([x, y, id]) => ({ x, y, id })) });
  for (const [axis, [dx, dy, hold]] of Object.entries(tricks)) {
    await second('#pause'); await page.tap('#re'); await go(0.1);
    let st = await state(page);
    while (st.s < LIPS[0] - 36) { await go(st.s < LIPS[0] - 70 ? 0.25 : 1 / 60); st = await state(page); }
    await points('touchStart', [[px, py, 2]]);
    while ((LIPS[0] - st.s) / Math.max(-st.vz, 1) > 0.08) { await go(1 / 60); st = await state(page); }
    const charge = st.charge;
    await points('touchEnd', []);
    while (st.grounded) { await go(1 / 60); st = await state(page); }
    const pop = st.pop.kind;
    await go(0.1);
    await touch('touchStart', 110, 640); await touch('touchMove', 110 + dx, 640 + dy); await go(hold);
    await touch('touchEnd');
    st = await state(page); while (!st.grounded) { await go(0.05); st = await state(page); }
    const l = st.landing;
    check(`doigt : POP puis ${axis}`, charge > 0.95 && pop === 'parfait' && l.axis === axis && l.inverted === (axis === 'spin' ? 0 : 1), `charge ${charge.toFixed(2)}, pop ${pop}, ${l.axis} ${l.degrees.toFixed(0)}°, tête en bas ${l.inverted}, ${l.result}`);
  }
  // joystick resté vers le haut pour le schuss, puis glissé sur le côté : un spin, jamais un bio
  for (const [name, up, dx, dy] of [['à fond', -56, 56, -8], ['à moitié', -26, 52, -24], ['en arc de cercle', -56, 50, -22]]) {
    await second('#pause'); await page.tap('#re'); await go(0.1);
    await touch('touchStart', 110, 640); await touch('touchMove', 110, 640 + up);
    let st = await state(page); while (st.grounded || st.s < LIPS[0] - 1) { await go(st.s < LIPS[0] - 70 ? 0.25 : 1 / 60); st = await state(page); }
    await go(0.15);
    for (let k = 1; k <= 8; k++) { const a = (k / 8) * Math.PI / 2; await touch('touchMove', 110 + dx * Math.sin(a), 640 + dy + (up - dy) * Math.cos(a)); await go(1 / 60); }
    await go(0.65); await touch('touchEnd');
    st = await state(page); while (!st.grounded) { await go(0.05); st = await state(page); }
    check(`doigt : schuss ${name}, puis glissé sur le côté`, st.landing.axis === 'spin' && st.landing.inverted === 0, `${st.landing.axis} ${st.landing.degrees.toFixed(0)}°, ${st.landing.result}`);
  }
  // Normal, réglé au doigt dans le menu : la rotation s'arme sur la neige, POP tenu, et se libère avec lui
  await second('#pause');
  await page.tap('[data-ecran="pause"] [data-vers="options"]'); await page.tap('#aides [data-id="normal"]'); await page.tap('[data-ecran="options"] .retour');
  await page.tap('#re'); await go(0.1);
  for (const [axis, dx, dy, hold, turn] of [['spin', 55, 0, 0.05, 900], ['backflip', 0, 55, 0.05, 360], ['aucun', 55, 0, 0, 0]]) {
    let st = await state(page); if (st.s > 5) { await second('#pause'); await page.tap('#re'); await go(0.1); st = await state(page); }
    const eta = () => (LIPS[0] - st.s) / Math.max(-st.vz, 1), arm = axis !== 'aucun';
    while (eta() > 1.1) { await go(eta() > 3 ? 0.25 : 1 / 60); st = await state(page); }
    await points('touchStart', [[px, py, 2]]);
    if (arm) { while (eta() > 0.75) { await go(1 / 60); st = await state(page); } await points('touchStart', [[px, py, 2], [110, 640, 1]]); await points('touchMove', [[px, py, 2], [110 + dx, 640 + dy, 1]]); }
    while (eta() > 0.08) { await go(1 / 60); st = await state(page); }
    const armed = Math.hypot(...Object.values(st.arm));
    await points('touchEnd', arm ? [[px, py, 2]] : []); // « touchEnd » nomme le doigt qui se lève
    while (st.grounded) { await go(1 / 60); st = await state(page); }
    // sans élan armé, tenir le côté en l'air ne lance rien
    if (!arm) { await go(0.1); await touch('touchStart', 110, 640); await touch('touchMove', 110 + dx, 640 + dy); await go(0.8); } else await go(hold);
    await points('touchEnd', [[110 + dx, 640 + dy, 1]]);
    st = await state(page); while (!st.grounded) { await go(0.05); st = await state(page); }
    const l = st.landing;
    check(`doigt, Normal : ${arm ? `${axis} armé sur la neige` : 'rien d’armé, rien ne tourne'}`, l.axis === axis && Math.abs(l.degrees - turn) < (arm ? 45 : 1) && (!arm || armed > 0.95) && l.result !== 'chute', `élan ${armed.toFixed(2)}, ${l.axis} ${l.degrees.toFixed(0)}°, ${l.result}`);
  }
  check('doigt jamais confisqué par le navigateur', !(await page.evaluate(() => window.annule)));
  check('page non défilée', await page.evaluate(() => scrollX === 0 && scrollY === 0 && document.documentElement.scrollWidth <= innerWidth));
  check('console propre (mobile)', errors.length === 0, errors.slice(0, 3).join(' | '));
  await browser.close();
}
await srv.close();
process.exit(bad ? 1 : 0);
