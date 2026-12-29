/** Lance le vrai jeu dans Chromium et le pilote avec de vraies touches de clavier. */
import { createRequire } from 'node:module';
import { preview } from 'vite';
import { KICKERS } from '../src/course/course.ts';
export const LIPS = KICKERS.map((k) => k.lip);
const { chromium } = createRequire('/')('playwright');

export async function serve() {
  const s = await preview({ root: new URL('..', import.meta.url).pathname, preview: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
  return { url: `http://127.0.0.1:${s.httpServer.address().port}/`, close: () => new Promise((r) => s.httpServer.close(r)) };
}

export async function open(url, { width = 1280, height = 720, query = 'manual', scale = 1, mobile = false } = {}) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: mobile, isMobile: mobile });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|GL Driver/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`${url}?${query}`);
  await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 120000 });
  return { browser, page, errors };
}

export const state = (page) => page.evaluate(() => window.offaxis.state());
export const center = (s) => { const t = (s - 28) / 232; if (t <= 0 || t >= 1) return 0; const w = Math.sin(Math.PI * t); return 17 * Math.sin(2 * Math.PI * t) * w * w; };

/** Pilote : garde l'axe de la piste avec A et D, schuss avec W hors des approches de kicker. */
export function driver(page, { tuck = true } = {}) {
  const held = new Set();
  const set = async (code, on) => {
    if (on === held.has(code)) return;
    if (on) { held.add(code); await page.keyboard.down(code); } else { held.delete(code); await page.keyboard.up(code); }
  };
  return {
    held, set,
    async steer(st) {
      const ahead = 6 + (st.kmh / 3.6) * 0.7, want = Math.atan2(center(st.s + ahead) - st.x, ahead), dir = Math.atan2(st.vx, -st.vz);
      const e = want - dir - st.lean * 0.12;
      await set('KeyD', e > 0.035 && st.kmh > 8);
      await set('KeyA', e < -0.035 && st.kmh > 8);
      const near = LIPS.some((l) => st.s > l - 75 && st.s < l + 2);
      await set('KeyW', tuck && !near && st.grounded);
    },
    async release() { for (const c of [...held]) await set(c, false); },
  };
}
