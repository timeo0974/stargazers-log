/**
 * Ce que coûte une image, toutes passes comprises (ombres, reflets, effets) : appels de dessin et triangles.
 * node tools/budget.mjs [bigair|snowpark] [--html fichier.html] [--tel] [--niveaux 0,2,4] [--plein] [--detail] [--json sortie.json]
 * Cinq endroits par piste. Le jeu tourne vraiment, et on garde la pire de 12 images de suite : les ombres et les reflets
 * ne sont pas refaits à chaque image, la moyenne serait flatteuse. `--plein` : toutes les ombres et les six reflets refaits à chaque image,
 * comme juste après un saut de caméra.
 */
import fs from 'node:fs';
import { open, serve, serveFile } from './pilot.mjs';

export const SPOTS = {
  bigair: [['départ', 0, 0, 0, 0.1], ['forêt', 150, 0, 24, 0.5], ['élan du kicker 1', 285, 0, 29, 0.4], ['en l’air, kicker 2', 500, 0, 31, 2.2], ['arrivée', 1040, 0, 24, 0.5]],
  snowpark: [['départ', 0, 0, 0, 0.1], ['rail d’entrée', 40, -4.5, 9, 0.4], ['kicker moyen', 225, -4.5, 13, 0.5], ['tube et box', 400, -4.5, 12, 0.5], ['kicker final, en l’air', 575, -4.5, 16, 2.4]],
};
/** appels, puis milliers de triangles. Léger et élevé : à mi-chemin des niveaux voisins. */
export const BUDGET = [[100, 200], [140, 325], [180, 450], [215, 625], [250, 800]];
const NAMES = ['minimal', 'léger', 'équilibré', 'élevé', 'ultra'];

const args = process.argv.slice(2), has = (k) => args.includes(k), opt = (k) => (has(k) ? args[args.indexOf(k) + 1] : null);

/** Compte les dessins, un par un, avec leur passe et leur objet. */
export const spy = () => {
  const o = window.offaxis, r = o.renderer, direct = r.renderBufferDirect, log = (window.cost = { on: false, by: new Map() });
  const GROUPS = ['neige de la piste', 'montagnes', 'forêt', 'filets et mobilier', 'cabane de départ', 'arrivée', 'rails', 'braseros et fumigènes', 'mare'];
  const what = (m) => {
    if (m.userData.cost) return m.userData.cost;
    let p = m, up = null;
    while (p) { if (p === o.skier.root) return 'skieur'; if (p.parent === o.scene) { const i = p.children.indexOf(up); if (up && p.isGroup) return p.userData.names?.[i] ?? GROUPS[i] ?? 'autre'; } if (!p.parent) break; up = p; p = p.parent; }
    const g = m.geometry.attributes;
    if (g.aCut) return 'traces de skis'; if (g.aSeed) return 'flocons'; if (g.aInfo) return 'poudreuse';
    if (p === o.scene) return 'ciel';
    return p.children.length > 1 ? 'fumée' : 'effets plein écran';
  };
  const pass = (cam, m, mat) => {
    const t = r.getRenderTarget();
    if (t?.isWebGLCubeRenderTarget) return 'reflets';
    if (cam.isOrthographicCamera && cam.right > 1.5) return `ombre ${cam.right < 8 ? 1 : cam.right < 40 ? 2 : 3}`;
    if (cam === o.chase.cam) return mat.uniforms?.uWas ? 'flou du skieur' : 'écran';
    return 'effets';
  };
  r.renderBufferDirect = (cam, sc, g, mat, m, grp) => {
    const i = r.info.render, c = i.calls, t = i.triangles;
    direct.call(r, cam, sc, g, mat, m, grp);
    if (!log.on) return;
    const k = `${what(m)}|${pass(cam, m, mat)}`, e = log.by.get(k) ?? [0, 0];
    e[0] += i.calls - c; e[1] += i.triangles - t; log.by.set(k, e);
  };
};

/** Une image du vrai jeu : physique, animation, puis dessin. Renvoie la pire des `n` images, et le détail de la plus lourde. */
export const worst = (n) => {
  const o = window.offaxis, log = window.cost;
  let calls = 0, tris = 0, top = null, sum = [0, 0];
  for (let i = 0; i < n; i++) {
    log.by.clear(); log.on = true; o.advance(1 / 60); o.render(); log.on = false;
    let c = 0, t = 0; for (const [a, b] of log.by.values()) { c += a; t += b; }
    if (t > tris) top = [...log.by].map(([k, v]) => [k, ...v]);
    calls = Math.max(calls, c); tris = Math.max(tris, t); sum[0] += c / n; sum[1] += t / n;
  }
  return { calls, tris, mean: sum, top };
};

async function main() {
  const html = opt('--html'), tel = has('--tel'), levels = (opt('--niveaux') ?? '0,1,2,3,4').split(',').map(Number), courses = args.filter((a) => a in SPOTS);
  const srv = html ? await serveFile(html) : await serve();
  const out = []; let bad = 0;
  for (const piste of courses.length ? courses : Object.keys(SPOTS)) {
    // téléphone tenu en long puis en large : le champ change, donc ce qui est dessiné aussi
    const { browser, page, errors } = await open(srv.url, { ...(tel ? { width: 390, height: 844, mobile: true } : { width: 1280, height: 720 }), query: `manual${has('--plein') ? '' : '&vrai'}&ratio=0.12&ombres=1024&piste=${piste}` });
    await page.evaluate(() => document.getElementById('go').click());
    await page.evaluate(spy);
    for (const shape of tel ? [[390, 844], [844, 390]] : [[1280, 720]]) {
      await page.setViewportSize({ width: shape[0], height: shape[1] });
      for (const level of levels) for (const [name, s, u, v, wait] of SPOTS[piste]) {
        await page.evaluate(([level, s, u, v, wait]) => { const o = window.offaxis; o.quality(level); if (s) o.sim.place(s, u, v); else o.sim.reset(), o.sim.start(); o.advance(wait); for (let i = 0; i < 8; i++) o.render(); }, [level, s, u, v, wait]);
        const w = await page.evaluate(worst, 12), [bc, bt] = BUDGET[level], ok = w.calls <= bc && w.tris <= bt * 1000;
        if (!ok) bad++;
        out.push({ piste, tel, shape, level, name, ...w });
        console.log(`${piste.padEnd(9)}${tel ? (shape[0] < shape[1] ? 'long ' : 'large') : 'PC   '} ${NAMES[level].padEnd(10)}${name.padEnd(24)}${String(w.calls).padStart(4)} appels (max ${bc})  ${String(Math.round(w.tris / 1000)).padStart(5)}k triangles (max ${bt}k)  ${ok ? 'ok' : 'TROP'}`);
        if (has('--detail')) {
          const by = new Map(); for (const [k, c, t] of w.top) { const n = k.split('|')[0], e = by.get(n) ?? [0, 0, []]; e[0] += c; e[1] += t; e[2].push(`${k.split('|')[1]} ${c}/${Math.round(t / 1000)}k`); by.set(n, e); }
          for (const [k, [c, t, l]] of [...by].sort((a, b) => b[1][1] - a[1][1])) console.log(`      ${k.padEnd(24)}${String(c).padStart(4)} appels ${String(Math.round(t / 1000)).padStart(5)}k   ${l.join('  ')}`);
        }
      }
    }
    if (errors.length) { console.log('console :', errors.slice(0, 5)); bad++; }
    await browser.close();
  }
  await srv.close();
  if (opt('--json')) fs.writeFileSync(opt('--json'), JSON.stringify(out));
  console.log(bad ? `${bad} mesures au-dessus du budget` : 'budget respecté partout');
  process.exitCode = bad ? 1 : 0;
}
if (process.argv[1] === new URL(import.meta.url).pathname) await main();
