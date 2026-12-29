/**
 * Un run complet du Snowpark avec de vraies touches : slides sur les rails, rotations sur les kickers.
 * node tools/run-parc.mjs dossier [facile|difficile] [images] [LxH] [premier-dernier] (la fenêtre d'images permet de couper le run en deux)
 */
import fs from 'node:fs';
import { open, park, serve, state } from './pilot.mjs';
import { SNOWPARK } from '../src/course/snowpark.ts';
const [out, line = 'facile', n = '40', size = '640x480', part = `0-${Number(n) - 1}`] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const [width, height] = size.split('x').map(Number), [first, last] = part.split('-').map(Number), easy = line === 'facile', S0 = 40, S1 = 690;
const rails = SNOWPARK.rails.filter((r) => r.easy === easy), kicks = [{ lip: 188, key: 'KeyD', hold: 0.5 }, { lip: 256, key: 'KeyA', hold: 0.5 }, { lip: 602, key: 'KeyD', hold: 1.05 }];
const srv = await serve();
const { browser, page, errors } = await open(srv.url, { width, height, query: 'manual&piste=snowpark&ombres=2048' });
await page.keyboard.press('Enter');
const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t), pilot = park(page, easy);
let st = await state(page), i = 0, slides = 0;
const shots = async () => {
  while (i < Number(n) && st.s >= S0 + ((S1 - S0) * i) / (Number(n) - 1)) {
    if (i >= first && i <= last) { await page.evaluate(() => window.offaxis.render()); await page.screenshot({ path: `${out}/${String(i).padStart(2, '0')}.png` }); }
    i++;
  }
};
const step = async (t = 1 / 60) => { await go(t); st = await state(page); await shots(); };
while (!st.finished && i <= last) {
  const r = rails.find((q) => st.s > q.s0 - 2.4 && st.s < q.s0 - 1.2), k = kicks.find((q) => st.s > q.lip - 0.5 && st.s < q.lip + 1.5 && !st.grounded);
  if (r) {
    const key = slides++ % 2 ? 'KeyD' : 'KeyA';
    await pilot.release(); await page.keyboard.down(key);
    for (let j = 0; j < 40 && !st.rail; j++) await step();
    await page.keyboard.up(key);
    while (st.rail) await step();
    while (!st.grounded) await step();
  } else if (k) {
    await pilot.release(); await page.keyboard.down(k.key);
    for (let t = 0; t < k.hold && !st.grounded; t += 1 / 60) await step();
    await page.keyboard.up(k.key);
    while (!st.grounded) await step();
    console.log('kicker', k.lip, st.landing.degrees.toFixed(0) + '°', st.landing.result, st.landing.switched ? 'switch' : '');
  } else { await pilot.steer(st); await step(rails.some((q) => Math.abs(st.s - q.s0) < 8) || kicks.some((q) => Math.abs(st.s - q.lip) < 6) ? 1 / 60 : 1 / 30); }
}
console.log('rails', st.rails, 'chutes', st.falls, 'temps', st.time.toFixed(1), errors.length ? errors.slice(0, 3).join('\n').slice(0, 2000) : 'console propre');
await browser.close(); await srv.close();
