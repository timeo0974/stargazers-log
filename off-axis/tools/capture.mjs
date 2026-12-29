/** Captures aux moments clés d'un run. node tools/capture.mjs [dossier] [paysage|portrait] [étapes,séparées] */
import fs from 'node:fs';
import { driver, open, serve, state } from './pilot.mjs';

const out = process.argv[2] ?? '.tmp/captures', format = process.argv[3] ?? 'paysage', only = process.argv[4]?.split(',');
fs.mkdirSync(out, { recursive: true });
const size = format === 'portrait' ? { width: 450, height: 800 } : { width: 1280, height: 720 };
const srv = await serve();
const { browser, page, errors } = await open(srv.url, { ...size, scale: Number(process.env.SCALE ?? 1), query: `manual&ombres=${process.env.OMBRES ?? 4096}${process.env.DEBUG ? '&debug' : ''}` });
const shot = async (name) => {
  if (only && !only.includes(name)) return;
  await page.evaluate(() => window.offaxis.render());
  await page.screenshot({ path: `${out}/${format}-${name}.png` });
  const s = await state(page);
  console.log(`${name.padEnd(14)} s=${s.s.toFixed(0).padStart(4)} ${s.kmh.toFixed(0).padStart(4)} km/h ${s.grounded ? 'sol ' : 'air ' + s.air.toFixed(2)} appui ${s.load.toFixed(1)} touches ${s.keys.join('+') || '-'}`);
};
await shot('menu');
const d = driver(page);
await page.keyboard.press('Enter');
const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t);
await go(0.05);
await shot('depart');
let apex = false, landed = 0;
const marks = [['plateau', (s) => s.s > 15], ['foret', (s) => s.s > 95], ['carving', (s) => s.s > 60 && Math.abs(s.lean) > 0.62], ['approche', (s) => s.s > 262], ['face', (s) => s.s > 303], ['lip', (s) => s.s > 318.6]];
const done = new Set();
let st = await state(page);
for (let i = 0; i < 2600; i++) {
  await d.steer(st);
  await go(1 / 30);
  st = await state(page);
  for (const [n, f] of marks) if (!done.has(n) && f(st)) { done.add(n); await shot(n); }
  if (!st.grounded && st.s > 321 && st.s < 500) {
    if (!done.has('envol') && st.air > 0.45) { done.add('envol'); await shot('envol'); }
    if (!apex && st.air > 1.45) { apex = true; await shot('sommet'); }
    if (!done.has('descente') && st.air > 3) { done.add('descente'); await shot('descente'); }
  }
  if (apex && st.grounded && !landed) { landed = i; await go(0.1); await shot('reception'); }
  if (landed && i === landed + 22) await shot('sortie');
  if (st.s > 470 && !done.has('kicker2')) { done.add('kicker2'); await shot('kicker2'); }
  if (st.s > 965 && !done.has('mur')) { done.add('mur'); await shot('mur'); }
  if (st.finished && st.kmh < 3) break;
  if (only && only.every((n) => done.has(n) || (n === 'sommet' && apex) || (n === 'reception' && landed) || ['menu', 'depart'].includes(n))) break;
}
if (!only) { await go(0.5); await shot('arrivee'); }
console.log(`fin : s=${st.s.toFixed(0)} temps ${st.time.toFixed(1)} s, pointe ${st.max.toFixed(0)} km/h, sauts ${st.landings}, appels ${st.calls}, triangles ${(st.tris / 1000).toFixed(0)}k`);
console.log(errors.length ? 'ERREURS CONSOLE\n' + [...new Set(errors)].slice(0, 8).join('\n') : 'console : aucune erreur');
await browser.close();
await srv.close();
