/**
 * Planches de figures jouées avec de vraies touches : node tools/figures.mjs dossier paysage|portrait [figures,séparées]
 * Huit images par figure, de l'envol à la réception, depuis la caméra de jeu. PROFIL=1 ajoute une vue de côté.
 */
import fs from 'node:fs';
import { LIPS, open, serve, state } from './pilot.mjs';

const out = process.argv[2] ?? '.tmp/figures', format = process.argv[3] ?? 'paysage', only = process.argv[4]?.split(',');
fs.mkdirSync(out, { recursive: true });
/** [touche, début, fin] en secondes après l'envol, puis les huit instants */
export const TRICKS = {
  spin720: { keys: [['KeyD', 0.05, 2.08]], at: [0.12, 0.45, 0.8, 1.15, 1.5, 1.95, 3.3] },
  cork720: { keys: [['KeyD', 0.05, 1.5], ['KeyS', 0.05, 0.4]], at: [0.12, 0.45, 0.7, 0.95, 1.2, 1.5, 3.0] },
  bio720: { keys: [['KeyD', 0.05, 1.5], ['KeyW', 0.05, 0.4]], at: [0.12, 0.45, 0.7, 0.95, 1.2, 1.5, 3.0] },
  backflip: { keys: [['KeyS', 0.05, 1.25]], at: [0.12, 0.4, 0.65, 0.9, 1.15, 1.45, 3.0] },
};
const size = format === 'portrait' ? { width: 450, height: 800 } : { width: 960, height: 540 };
const srv = await serve();
const { browser, page, errors } = await open(srv.url, { ...size, scale: Number(process.env.SCALE ?? 1), query: `aide=assiste&manual&ombres=${process.env.OMBRES ?? 2048}${process.env.DEBUG ? '&debug' : ''}` });
const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t), F = 1 / 60;
await page.keyboard.press('Enter');
for (const [name, trick] of Object.entries(TRICKS)) {
  if (only && !only.includes(name)) continue;
  await page.keyboard.press('KeyR');
  await page.keyboard.down('KeyW');
  let st = await state(page);
  while (st.s < LIPS[0] - 45) { await go(st.s < LIPS[0] - 70 ? 0.25 : F); st = await state(page); }
  await page.keyboard.down('Space');
  while ((LIPS[0] - st.s) / Math.max(-st.vz, 1) > 0.1) { await go(F); st = await state(page); }
  await page.keyboard.up('Space');
  while (st.grounded || st.s < LIPS[0] - 1) { await go(F); st = await state(page); }
  await page.keyboard.up('KeyW');
  let n = 0;
  const shot = async () => {
    await page.evaluate(() => window.offaxis.render());
    await page.screenshot({ path: `${out}/${format}-${name}-${n}.png` });
    if (process.env.PROFIL) { await page.evaluate(() => window.offaxis.peek(7.5, 0.6, 0, 26)); await page.locator('#vue').screenshot({ path: `${out}/profil-${name}-${n}.png` }); }
    n++;
  };
  const events = [...trick.keys.flatMap(([k, a, b]) => [[a, k, 1], [b, k, 0]]), ...trick.at.map((t) => [t])].sort((a, b) => a[0] - b[0]);
  for (const [t, key, on] of events) {
    st = await state(page);
    if (t > st.air) await go(t - st.air);
    if (key) await page.keyboard[on ? 'down' : 'up'](key); else await shot();
  }
  while (!st.grounded) { await go(F); st = await state(page); }
  await go(0.08); await shot();
  const l = (await state(page)).landing;
  console.log(`${format} ${name.padEnd(9)} ${l.axis}, phi ${l.phi.toFixed(0)}° + psi ${l.psi.toFixed(0)}° = ${l.degrees.toFixed(0)}°, tête en bas ${l.inverted}, ${l.result}${l.switched ? ' en switch' : ''}, skis ${l.skis.toFixed(0)}°, corps ${l.body.toFixed(0)}°, pop ${l.pop.kind}`);
}
console.log(errors.length ? 'ERREURS CONSOLE\n' + [...new Set(errors)].slice(0, 8).join('\n') : 'console : aucune erreur');
await browser.close();
await srv.close();
