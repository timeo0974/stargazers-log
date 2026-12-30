/** Refait les deux images du choix de piste, prises dans le vrai jeu. `node tools/apercus.mjs`, puis `npm run build`. */
import { writeFileSync } from 'node:fs';
import { open, serve } from './pilot.mjs';
const srv = await serve();
for (const [id, point, wait, keys] of [['bigair', 0, 5.1, ['KeyD']], ['snowpark', 3, 1.55, []]]) {
  const { browser, page } = await open(srv.url, { width: 1280, height: 720, query: `manual&piste=${id}&aide=assiste&ombres=2048` });
  await page.evaluate((i) => window.offaxis.revive(i), point);
  await page.evaluate((t) => window.offaxis.advance(t - 0.5), wait);
  for (const k of keys) await page.keyboard.down(k);
  const url = await page.evaluate(() => {
    const o = window.offaxis; o.advance(0.5); o.render(); o.render();
    const c = document.createElement('canvas'); c.width = 640; c.height = 360; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(document.getElementById('vue'), 0, 0, 640, 360);
    return c.toDataURL('image/webp', 0.72);
  });
  const data = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(new URL(`../src/ui/apercu-${id}.webp`, import.meta.url), data);
  console.log(id, `${(data.length / 1024).toFixed(0)} Ko`); await browser.close();
}
await srv.close();
