/**
 * Calcule la musique et les effets hors ligne, sans haut-parleur, et mesure ce qui sort :
 * niveau moyen, crête, silence, répartition grave / médium / aigu. `node tools/ecoute.mjs [dossier ou -] [musique|effets|descente]` écrit aussi les .wav.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const { chromium } = createRequire('/')('playwright');
const dir = process.argv[2] === '-' ? '' : process.argv[2], only = process.argv[3];
const s = await createServer({ root: new URL('..', import.meta.url).pathname, server: { port: 0, host: '127.0.0.1' }, logLevel: 'silent' });
await s.listen();
const url = `http://127.0.0.1:${s.httpServer.address().port}`, browser = await chromium.launch(), page = await browser.newPage();
await page.route('**/vide', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
await page.goto(`${url}/vide`);
const jobs = [...['menu', 'bigair', 'snowpark'].map((theme) => ({ theme, seconds: 40 })), ...['pop', 'grab', 'réception', 'chute', 'rail', 'sortie', 'choc', 'filet', 'checkpoint', 'bravo', 'raté', 'bouge', 'choisit', 'retour'].map((shot) => ({ shot, seconds: 2 })),
  { run: 'bigair', seconds: 56 }, { run: 'snowpark', seconds: 54 }];
let bad = 0;
for (const job of jobs.filter((j) => !only || (only === 'musique' ? j.theme : only === 'effets' ? j.shot : j.run))) {
  const r = await page.evaluate(async ({ theme, shot, run, seconds }) => {
    const { Mixer } = await import('/src/audio/sound.ts'), { prepare } = await import('/src/audio/music.ts');
    let prep = 0, size = 0; if (theme) { const t = performance.now(), { sheet } = await prepare(theme); prep = (performance.now() - t) / 1000; size = sheet.length * 4 / 1048576; }
    const rate = 44100, ctx = new OfflineAudioContext(2, rate * seconds, rate), m = new Mixer(ctx);
    if (theme) { m.noises.gain.value = 0; await m.music.play(theme, 0.01); m.music.fill(1.5); for (let t = 1; t < seconds - 0.5; t++) ctx.suspend(t).then(() => { m.music.fill(t + 1.5); ctx.resume(); }); }
    if (shot) m.effects.play(shot, 1, 0.05);
    if (run) {
      // une vraie descente sans touche, avec sa musique : le mélange que l'on entend en jouant
      const [{ SkierSim, noControls }, { BIG_AIR }, { SNOWPARK }] = await Promise.all([import('/src/physics/skier.ts'), import('/src/course/big-air.ts'), import('/src/course/snowpark.ts')]);
      const k = new SkierSim(run === 'bigair' ? BIG_AIR : SNOWPARK), c = noControls(); k.start(); m.effects.sync(k);
      await m.music.play(run, 0.01); m.music.fill(seconds);
      const step = 512 / rate * 4;
      for (let t = step; t < seconds - step; t += step) ctx.suspend(t).then(() => { for (let i = 0; i < Math.round(step * 120); i++) k.step(c); m.effects.update(k); m.music.float(!k.grounded && k.airTime > 0.25); ctx.resume(); });
    }
    const t0 = performance.now(), b = await ctx.startRendering(), cost = (performance.now() - t0) / 10 / seconds, L = b.getChannelData(0), R = b.getChannelData(1), n = L.length;
    let peak = 0, sum = 0, low = 0, mid = 0, high = 0, a = 0, d = 0, quiet = 0, clipped = 0; const ka = 1 - Math.exp(-2 * Math.PI * 200 / rate), kd = 1 - Math.exp(-2 * Math.PI * 2500 / rate), blocks = [];
    let block = 0;
    for (let i = 0; i < n; i++) {
      const v = (L[i] + R[i]) / 2; peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); if (Math.abs(L[i]) >= 0.999) clipped++; sum += v * v; block += v * v;
      a += (v - a) * ka; d += (v - d) * kd; low += a * a; mid += (d - a) ** 2; high += (v - d) ** 2;
      if (i % 4410 === 4409) { blocks.push(Math.sqrt(block / 4410)); if (block / 4410 < 1e-7) quiet++; block = 0; }
    }
    const db = (x) => +(20 * Math.log10(Math.max(x, 1e-6))).toFixed(1), all = low + mid + high || 1;
    const pcm = new Int16Array(n * 2); for (let i = 0; i < n; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    let bin = ''; const u8 = new Uint8Array(pcm.buffer); for (let i = 0; i < u8.length; i += 32768) bin += String.fromCharCode(...u8.subarray(i, i + 32768));
    return { prep: +prep.toFixed(2), size: +size.toFixed(1), cost: +cost.toFixed(1), rms: db(Math.sqrt(sum / n)), peak: db(peak), clipped, quiet: +(quiet / blocks.length).toFixed(2), low: +(low / all).toFixed(2), mid: +(mid / all).toFixed(2), high: +(high / all).toFixed(2), loud: db(Math.max(...blocks)), pcm: btoa(bin) };
  }, job);
  const name = job.theme ? `musique ${job.theme}` : job.shot ?? `descente ${job.run}`, ok = !r.clipped && r.peak < -0.5 && r.loud > -45; if (!ok) bad++;
  console.log(`${ok ? 'ok ' : 'NON'} ${name.padEnd(20)} moyen ${r.rms} dB  crête ${r.peak} dB  plus fort 0,1 s ${r.loud} dB  silence ${r.quiet}  grave ${r.low} médium ${r.mid} aigu ${r.high}  calcul ${r.cost} % d’un cœur${r.prep ? `, préparé en ${r.prep} s, ${r.size} Mo` : ''}`);
  if (dir) {
    mkdirSync(dir, { recursive: true }); const data = Buffer.from(r.pcm, 'base64'), h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
    writeFileSync(`${dir}/${name.replaceAll(' ', '-').normalize('NFD').replace(/[̀-ͯ]/g, '')}.wav`, Buffer.concat([h, data]));
  }
}
await browser.close(); await s.close();
process.exitCode = bad ? 1 : 0;
