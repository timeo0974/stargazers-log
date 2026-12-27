// node tests/tools.mjs <outil...> : utilise chaque outil sur une maison et mesure le résultat.
import { open } from './lib.mjs';
const T = process.argv.slice(2), g = await open('', { save: { tools: ['marteau', 'pelle', 'canon', 'grappin', 'bombe', 'laser', 'boule', 'gravite', 'dynamite'], ch: { 0: { done: true, defis: [] } }, seen: { free: 1 } } });
await g.p.evaluate(() => { globalThis.H = { look(x, y, z) { const B = BRIQUE, c = B.cam; for (let i = 0; i < 6; i++) { B.step(1); const p = __cam(); const dx = x - p.x, dy = y - p.y, dz = z - p.z; c.yaw = Math.atan2(-dx, -dz); c.pitch = -Math.atan2(dy, Math.hypot(dx, dz)); } }, tp(x, y, z) { BRIQUE.pico.body.setTranslation({ x, y, z }, true); BRIQUE.step(20); }, press(n = 1) { const I = BRIQUE.I; I.act = I.actP = true; BRIQUE.step(n); I.act = false; I.actR = true; BRIQUE.step(1); }, info() { const B = BRIQUE; let brk = 0, down = 0; for (const s of B.structs.values()) { down += s.down; } return { down, debris: B.stats().nDebris, combo: B.C.n, ecl: B.save().ecl, trauma: +B.cam.trauma.toFixed(2), slow: +(B.G.slow ?? 1).toFixed(2), en: Object.fromEntries(Object.entries(B.energy).map(([k, v]) => [k, +(+v).toFixed(1)]))[BRIQUE.pico.tool], stun: +B.pico.stun.toFixed(1) }; } }; });
for (const t of T) {
  await g.p.evaluate(async t => { BRIQUE.G.manual = false; await BRIQUE.startFree('marche'); BRIQUE.G.manual = true; }, t); 
  const r = await g.p.evaluate(t => { const B = BRIQUE; B.setTool(t); const h = B.structs.get('maisonA'); let cx = 0, cz = 0, n = 0; for (const b of B.list) if (b.grp === 'maisonA') { cx += b.x; cz += b.z; n++; } cx /= n; cz /= n; globalThis.C0 = { cx, cz }; const near = ['marteau', 'pelle'].includes(t) ? 5.1 : 9; H.tp(cx, 1, cz + near); H.look(cx + .8, 1.4, cz + 3); return { cx, cz, n, aim: B.aim.obj?.m, dist: +B.aim.dist.toFixed(1), i: H.info() }; }, t);
  const hold = { marteau: 1, canon: 1, bombe: 1, boule: 60, gravite: 50, laser: 90, dynamite: 1, grappin: 1, pelle: 1 }[t], out = [r];
  out.push(await g.p.evaluate(([t, hold]) => { H.press(hold); BRIQUE.step({ marteau: 12, canon: 10, boule: 22 }[t] ?? 14); BRIQUE.render(); return H.info(); }, [t, hold])); await g.shot('t_' + t + '1');
  if (t === 'dynamite') await g.p.evaluate(() => { for (const dx of [-2, 0, 2]) { H.look(C0.cx + dx, 1.4, C0.cz + 3); H.press(1); BRIQUE.step(12); } BRIQUE.I.altP = true; BRIQUE.step(2); });
  if (t === 'grappin') await g.p.evaluate(() => { H.press(40); });
  out.push(await g.p.evaluate(t => { if (t === 'marteau') for (let i = 0; i < 5; i++) { H.press(1); BRIQUE.step(26); } BRIQUE.step({ bombe: 130, dynamite: 40 }[t] ?? 30); BRIQUE.render(); return H.info(); }, t)); await g.shot('t_' + t + '2');
  out.push(await g.p.evaluate(() => { BRIQUE.step(70); BRIQUE.render(); return H.info(); })); await g.shot('t_' + t + '3');
  console.log(t, out.map(o => JSON.stringify(o)).join('\n   '));
}
console.log(g.log.slice(0, 6).join('\n')); await g.done();
