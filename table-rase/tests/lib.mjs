// Outils de test : ouvre le jeu dans Chromium, avance image par image, prend des captures.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/pw-browsers/')('playwright'); export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), tmp = path.join(root, '.tmp'); fs.mkdirSync(tmp, { recursive: true });
export async function open(q = 'test', { save, w = 390, h = 844, dpr = 1, touch = true } = {}) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }), c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch }), p = await c.newPage(), log = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) log.push(m.type() + ' ' + m.text().slice(0, 900)); }); p.on('pageerror', e => log.push('EXC ' + e.stack.slice(0, 700))); p.on('request', r => { if (/^https?:/.test(r.url())) log.push('RÉSEAU ' + r.url()); });
  // Sauvegarde de départ : posée depuis une page vide. (L'écrire avant le document fait parfois perdre tout le stockage à Chromium en file://.)
  if (save) { fs.writeFileSync(tmp + '/vide.html', '<!DOCTYPE html><title>vide</title>'); await p.goto('file://' + tmp + '/vide.html'); await p.evaluate(s => localStorage.setItem('tablerase.v1', s), JSON.stringify({ v: 1, ...save })); }
  await p.goto('file://' + root + '/TABLE-RASE.html' + (q ? '?' + q : '')); await p.waitForFunction(() => window.TR?.G.mode !== 'boot'); const step = (n, r) => p.evaluate(([n, r]) => { const t = performance.now(); TR.step(n, r); return performance.now() - t; }, [n, r]); const shot = async n => { await p.evaluate(() => TR.draw()); await p.screenshot({ path: `${tmp}/${n}.png` }); };
  return { b, p, log, step, shot, ev: (f, a) => p.evaluate(f, a), end: async () => { console.log(log.length ? 'JOURNAL\n' + [...new Set(log)].join('\n') : 'console propre'); await b.close(); } };
}
export const ALL = { coins: 5e5, tools: Object.fromEntries(['main', 'pelle', 'marteau', 'aspirateur', 'bille', 'dynamite', 'tornade', 'trou'].map(k => [k, [2, 1]])) };
