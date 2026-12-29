/** Gros plans du skieur sous plusieurs angles, à des instants choisis. node tools/closeup.mjs [dossier] */
import fs from 'node:fs';
import { driver, open, serve, state } from './pilot.mjs';
const out = process.argv[2] ?? '.tmp/closeup';
fs.mkdirSync(out, { recursive: true });
const srv = await serve();
const { browser, page, errors } = await open(srv.url, { width: 640, height: 480, query: 'manual&ombres=2048' });
const go = (t) => page.evaluate((x) => window.offaxis.advance(x), t);
const shot = async (name, views) => {
  for (const [v, o] of Object.entries(views)) {
    await page.evaluate((a) => window.offaxis.peek(...a), o);
    await page.locator('#vue').screenshot({ path: `${out}/${name}-${v}.png` });
  }
  const s = await state(page);
  console.log(name, 's', s.s.toFixed(1), 'incl', (s.lean * 57.3).toFixed(0), 'dérapage', (s.slip * 57.3).toFixed(0), 'flexion', s.crouch.toFixed(2), 'appui', s.load.toFixed(1));
};
const SIDE = { cote: [6.5, 1.3, -0.6, 24], dos: [0.4, 1.5, 6.5, 24] };
await page.addStyleTag({ content: '#hud,#menu,#pause{display:none!important}' });
await page.keyboard.press('Enter');
const d = driver(page);
const until = async (f, steer = true) => { let s = await state(page); for (let i = 0; i < 2500 && !f(s); i++) { if (steer) await d.steer(s); await go(1 / 60); s = await state(page); } return s; };
await until((s) => s.s > 45); await shot('schuss', SIDE);
await d.release(); await page.keyboard.down('KeyD');
await until((s) => s.lean > 0.85, false); await shot('carving', { ...SIDE, avant: [-1.5, 1.4, -6.5, 24] });
await page.keyboard.up('KeyD'); await page.keyboard.down('KeyS');
await go(0.55); await shot('frein', SIDE); await page.keyboard.up('KeyS');
await until((s) => s.s > 306); await shot('kicker', SIDE);
await until((s) => s.air > 1.5); await shot('air', SIDE);
await until((s) => s.landings > 0); await go(0.12); await shot('reception', SIDE);
console.log(errors.length ? errors : 'console : aucune erreur');
await browser.close(); await srv.close();
