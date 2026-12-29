/** Chute et réception en switch, en images : node tools/receptions.mjs dossier */
import fs from 'node:fs';
import { LIPS, open, serve, state } from './pilot.mjs';

const out = process.argv[2] ?? '.tmp/recep'; fs.mkdirSync(out, { recursive: true });
const srv = await serve();
const { browser, page, errors } = await open(srv.url, { width: 960, height: 540, scale: 1, query: 'aide=assiste&manual&ombres=1024' });
const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t), F = 1 / 60;
await page.keyboard.press('Enter');
/** vrille tenue `hold` s après l'envol, puis images aux instants donnés après le contact */
const CASES = {
  chute: { hold: 1.2, at: [0, 0.15, 0.35, 0.6, 0.9, 1.2, 1.5, 1.9] },
  switch: { hold: 0.4, at: [0.05, 0.4, 0.8, 1.2, 1.5, 1.9, 2.3, 2.7], keys: [[0.6, 'KeyD', 1], [1.3, 'KeyD', 0], [1.35, 'KeyA', 1], [2.1, 'KeyA', 0], [2.2, 'KeyS', 1], [2.8, 'KeyS', 0]] },
};
for (const [name, c] of Object.entries(CASES)) {
  await page.keyboard.press('KeyR'); await page.keyboard.down('KeyW');
  let st = await state(page), n = 0;
  while (st.grounded || st.s < LIPS[0] - 1) { await go(st.s < LIPS[0] - 40 ? 0.25 : F); st = await state(page); }
  await page.keyboard.up('KeyW'); await go(0.05); await page.keyboard.down('KeyD'); await go(c.hold); await page.keyboard.up('KeyD');
  st = await state(page); while (!st.grounded) { await go(F); st = await state(page); }
  let t = 0;
  for (const [at, key, on] of [...(c.keys ?? []), ...c.at.map((x) => [x])].sort((a, b) => a[0] - b[0])) {
    if (at > t) { await go(at - t); t = at; }
    if (key) { await page.keyboard[on ? 'down' : 'up'](key); continue; }
    await page.evaluate(() => window.offaxis.render());
    await page.screenshot({ path: `${out}/${name}-${n}.png` });
    st = await state(page);
    console.log(name, n++, `t+${at}`, `${st.kmh.toFixed(0)} km/h`, `switch ${st.switch} à terre ${st.fallen} air ${(+st.air).toFixed(2)} résultat ${st.landing?.result} skis ${st.landing?.skis.toFixed(0)}°`);
  }
}
console.log(errors.length ? 'ERREURS CONSOLE\n' + [...new Set(errors)].slice(0, 8).join('\n') : 'console : aucune erreur');
await browser.close(); await srv.close();
