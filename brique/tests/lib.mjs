// Outils communs aux tests : ouvre le jeu dans Chromium au format téléphone.
import { createRequire } from 'module';
const require = createRequire('/opt/pw-browsers/');
let pw; try { pw = require('playwright'); } catch { pw = createRequire(import.meta.url)('playwright'); }
export async function open(q = '', o = {}) {
  const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: o.w || 844, height: o.h || 390 }, deviceScaleFactor: o.dpr || 1, hasTouch: true, isMobile: true });
  const p = await ctx.newPage(), log = []; p.setDefaultTimeout(9000); process.on('uncaughtException', async e => { console.log('ÉCHEC', e.message.slice(0, 300), '\n', log.slice(0, 4).join('\n')); process.exit(1); }); p.on('console', m => { if (!/ReadPixels/.test(m.text()) && ['error', 'warning'].includes(m.type())) log.push(m.type() + ' ' + m.text() + ' @' + (m.location().lineNumber || '')); }); p.on('pageerror', e => log.push('PAGEERROR ' + (e.stack || e.message).slice(0, 900)));
  if (o.save) await p.addInitScript(s => { if (!localStorage.getItem('brique.v1')) localStorage.setItem('brique.v1', s); }, JSON.stringify(o.save));
  await p.goto('file:///home/user/stargazers-log/brique/BRIQUE.html' + q);
  try { await p.waitForFunction(() => globalThis.BRIQUE?.G?.ready || /pas pu|ancien|désactivée/.test(document.getElementById('lt')?.textContent), null, { timeout: 25000 }); } catch { } if (!await p.evaluate(() => globalThis.BRIQUE?.G?.ready)) { log.push('NON PRÊT : ' + await p.evaluate(() => document.getElementById('lt')?.textContent)); }
  return { b, p, ctx, log, shot: n => p.screenshot({ path: `/home/user/stargazers-log/brique/.tmp/${n}.png` }), done: async () => { await b.close(); } };
}
