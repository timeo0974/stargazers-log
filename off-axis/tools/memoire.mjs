/**
 * Mémoire créée pendant la course : octets par image et par fonction, ramassés ou non.
 * node tools/memoire.mjs [bigair|snowpark] [--niveau 4] [--images 240] [--html fichier.html]
 * Noms de fonctions lisibles : npx vite build --minify false --outDir .tmp/clair, puis --dossier .tmp/clair
 */
import { open, serve, serveFile } from './pilot.mjs';
const args = process.argv.slice(2), opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const piste = args.find((a) => a === 'bigair' || a === 'snowpark') ?? 'bigair', n = Number(opt('--images', 240)), level = Number(opt('--niveau', 4)), html = opt('--html', null);
const srv = html ? await serveFile(html) : await serve(opt('--dossier', 'dist'));
const { browser, page, errors } = await open(srv.url, { width: 640, height: 360, query: `manual&vrai&ratio=0.12&ombres=1024&piste=${piste}` });
await page.evaluate(() => document.getElementById('go').click());
const cdp = await page.context().newCDPSession(page);
const run = (n) => page.evaluate((n) => { const o = window.offaxis; for (let i = 0; i < n; i++) if (o.frame) o.frame(1 / 60); else { o.advance(1 / 60); o.render(); } }, n);
await page.evaluate((l) => { const o = window.offaxis; o.quality(l); o.sim.reset(); o.sim.start(); }, level);
// les premières images remplissent les réserves : elles ne comptent pas
await run(150);
await cdp.send('HeapProfiler.enable');
await cdp.send('HeapProfiler.startSampling', { samplingInterval: 256, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
await run(n);
const { profile } = await cdp.send('HeapProfiler.stopSampling'), by = new Map();
let all = 0;
const walk = (q, path) => {
  const f = q.callFrame, name = `${f.functionName || '(anonyme)'} ${f.url.split('/').pop().split('?')[0]}:${f.lineNumber + 1}`;
  if (q.selfSize) { all += q.selfSize; const e = by.get(name) ?? { size: 0, from: new Map() }; e.size += q.selfSize; e.from.set(path, (e.from.get(path) ?? 0) + q.selfSize); by.set(name, e); }
  for (const c of q.children) walk(c, name);
};
walk(profile.head, '');
console.log(`${piste}, niveau ${level} : ${(all / n / 1024).toFixed(2)} Ko par image, ${((all / n / 1024) * 60).toFixed(0)} Ko par seconde à 60 images`);
for (const [k, e] of [...by].sort((a, b) => b[1].size - a[1].size).slice(0, 28)) console.log(`${String(Math.round(e.size / n)).padStart(7)} o  ${k.padEnd(52)} < ${[...e.from].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([p]) => p).join(' , ')}`);
if (errors.length) console.log(errors.slice(0, 3));
await browser.close(); await srv.close();
