/**
 * Un passage de rail dans le vrai jeu, avec de vraies touches, image par image.
 * node tools/passage.mjs dossier rail touche [images] [paysage|portrait|4x3] [&query]
 * En 4x3 et 12 images : mêmes instants et même cadrage que la planche de référence.
 * rail = facile1 difficile1 facile2 difficile2 … (numéro de rampe), touche = KeyA | KeyD | rien | pop | 270…
 */
import fs from 'node:fs';
import { open, park, serve, state } from './pilot.mjs';
import { SNOWPARK } from '../src/course/snowpark.ts';
const [out, name = 'facile2', key = 'KeyD', n = '12', shape = 'paysage', extra = ''] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const easy = name.startsWith('facile'), rail = SNOWPARK.rails.filter((r) => r.easy === easy)[Number(name.at(-1)) - 1];
const srv = await serve();
const { browser, page, errors } = await open(srv.url, { ...({ portrait: { width: 450, height: 800 }, '4x3': { width: 720, height: 540 } }[shape] ?? { width: 960, height: 540 }), query: 'manual&piste=snowpark&debug' + (extra.includes('ombres') ? '' : '&ombres=2048') + extra });
await page.addStyleTag({ content: '#debug{display:none!important}' });
await page.keyboard.press('Enter');
const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t), pilot = park(page, easy);
let st = await state(page);
while (st.s < rail.s0 - 15) { await pilot.steer(st); await go(1 / 30); st = await state(page); }
const from = rail.s0 - 15, to = rail.s1 + 11, count = Number(n), L = rail.length;
const marks = shape === '4x3' && count === 12 ? [-15, -10, -6.5, -4.4, -2.8, -1.3, 0.5, 2.4, L * 0.55, L - 0.4, L + 1.3, L + 3].map((d) => rail.s0 + d) : Array.from({ length: count }, (_, k) => from + ((to - from) * k) / (count - 1));
let i = 0, down = false, k = 0;
while (i < count) {
  if (st.s < rail.s0 - 1.6 && !down) await pilot.steer(st);
  else if (!down) { down = true; await pilot.release(); if (/^Key[AD]$/.test(key)) await page.keyboard.down(key); }
  if (st.rail && /^Key[AD]$/.test(key)) await page.keyboard.up(key);
  if (st.s >= marks[i]) {
    await page.evaluate(() => window.offaxis.render()); await page.screenshot({ path: `${out}/${String(i).padStart(2, '0')}.png` });
    console.log(i, 's', st.s.toFixed(1), st.kmh.toFixed(0), 'km/h', st.rail ? `rail ${st.rail.id} skis ${st.rail.turn.toFixed(0)}° balance ${st.rail.sway.toFixed(0)}° enfoncement ${(st.rail.gap[0] * 100).toFixed(1)} / ${(st.rail.gap[1] * 100).toFixed(1)} cm` : st.grounded ? 'sol' : `air ${st.air.toFixed(2)} s, réception ${st.ttl.toFixed(2)}`);
    i++;
  }
  await go(1 / 60); st = await state(page);
  if (++k > 3000 || st.finished) break;
}
console.log(errors.length ? 'ERREURS ' + [...new Set(errors)].slice(0, 5).join('\n').slice(0, 3000) : 'console propre');
await browser.close(); await srv.close();
