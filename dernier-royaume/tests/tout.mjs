// Lance toute la vérification, trois navigateurs à la fois : npm test
import { spawn } from 'node:child_process'; import path from 'node:path';
const D = path.dirname(new URL(import.meta.url).pathname), L = [['socle.mjs'], ['ecrans.mjs'], ['quete.mjs', 'perrin'], ['quete.mjs', 'garde'], ['quete.mjs', 'mensonge'], ['quete.mjs', 'gardee'], ['quete.mjs', 'ignoree'], ['tactile.mjs'], ['cadre.mjs']]; let ko = 0; const t0 = Date.now();
const un = ([f, ...a]) => new Promise(r => { let s = ''; const p = spawn('node', [path.join(D, f), ...a]); p.stdout.on('data', d => s += d); p.stderr.on('data', d => s += d); p.on('close', c => { if (c) ko++; console.log(c ? s : s.trim().split('\n').pop() + ' (' + (s.match(/ ok /g) || []).length + ' contrôles)'); r(); }); });
await Promise.all([0, 1, 2].map(async () => { while (L.length) await un(L.shift()); })); console.log(`${ko ? ko + ' suite(s) en échec' : 'Tout passe'} en ${Math.round((Date.now() - t0) / 1000)} s`); process.exitCode = ko ? 1 : 0;
