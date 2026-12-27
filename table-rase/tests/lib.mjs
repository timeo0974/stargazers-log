// Outils de test : ouvre le jeu dans Chromium, avance image par image, prend des captures.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const { chromium } = createRequire('/opt/pw-browsers/')('playwright'); export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), tmp = path.join(root, '.tmp'); fs.mkdirSync(tmp, { recursive: true });
/** Se présenter comme un iPhone : le jeu pose alors ses calques à vibrations. Sans cela, on ne teste que la taille. */
export const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Claude/1.0';
export async function open(q = 'test', { save, w = 390, h = 844, dpr = 1, touch = true, ua } = {}) {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] }), c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch, ...(ua ? { userAgent: ua } : {}) }), p = await c.newPage(), log = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|GL Driver/.test(m.text())) log.push(m.type() + ' ' + m.text().slice(0, 900)); }); p.on('pageerror', e => log.push('EXC ' + e.stack.slice(0, 700))); p.on('request', r => { if (/^https?:/.test(r.url())) log.push('RÉSEAU ' + r.url()); });
  // Sauvegarde de départ : posée depuis une page vide. (L'écrire avant le document fait parfois perdre tout le stockage à Chromium en file://.)
  if (save) { fs.writeFileSync(tmp + '/vide.html', '<!DOCTYPE html><title>vide</title>'); await p.goto('file://' + tmp + '/vide.html'); await p.evaluate(s => localStorage.setItem('tablerase.v2', s), JSON.stringify({ v: 2, ...save })); }
  await p.goto('file://' + (process.env.PAGE || root + '/TABLE-RASE.html') + (q ? '?' + q : '')); await p.waitForFunction(() => window.TR?.G.mode !== 'boot'); const step = (n, r) => p.evaluate(([n, r]) => { const t = performance.now(); TR.step(n, r); return performance.now() - t; }, [n, r]); const shot = async n => { await p.evaluate(() => TR.draw()); await p.screenshot({ path: `${tmp}/${n}.png` }); };
  return { b, p, log, step, shot, ev: (f, a) => p.evaluate(f, a), end: async () => { console.log(log.length ? 'JOURNAL\n' + [...new Set(log)].join('\n') : 'console propre'); await b.close(); } };
}
export const ALL = { coins: 5e5, n: 9e5, tools: Object.fromEntries(['main', 'pelle', 'marteau', 'aspirateur', 'bille', 'dynamite', 'tornade', 'trou'].map(k => [k, [2, 1]])) };
/** À injecter dans la page : pose un monde neuf avec cette progression, au même endroit et au même hasard à chaque fois. */
export const POSER = () => {
  window.graine = s => { Math.random = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  window.poser = (o = {}, B = 'tapis', s = 7) => { graine(s); TR.parts.clear(); TR.MO.forget(); const S = TR.save; Object.assign(S, { coins: 0, total: 0, n: 0, parc: 0, tools: { main: [0, 0] }, evo: {}, eq: {}, rob: [0, 0, 0], sk: {}, album: {}, cur: 'main', best: 0, t: 0, seen: { walk: 1, look: 99, map: 1, main: 9 } }, o); S.pos = TR.endroit(B); TR.go(); for (let i = 0; TR.G.mode === 'intro' && i < 900; i++) TR.step(1); TR.G.combo = 0; document.getElementById('ban').replaceChildren(); };
  window.mid = () => [TR.view.w / 2, TR.view.h / 2];
};
