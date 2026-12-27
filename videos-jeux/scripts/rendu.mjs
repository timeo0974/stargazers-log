// Usage : node scripts/rendu.mjs [apercus] [id...]
import {bundle} from '@remotion/bundler';
import {getCompositions, renderMedia, renderStill} from '@remotion/renderer';
import {existsSync, mkdirSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const racine = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const apercus = args[0] === 'apercus';
const ids = args.filter((a) => a !== 'apercus' && !a.startsWith('--'));
const perso = args.find((a) => a.startsWith('--images='))?.slice(9).split(',').map(Number);
const serie = args.find((a) => a.startsWith('--serie='))?.slice(8) ?? '1';
const candidats = ['/opt/pw-browsers/chromium_headless_shell/chrome-headless-shell-linux64/chrome-headless-shell'];
const base = '/opt/pw-browsers';
if (existsSync(base)) for (const d of readdirSync(base).filter((x) => x.startsWith('chromium_headless_shell-'))) candidats.push(`${base}/${d}/chrome-headless-shell-linux64/chrome-headless-shell`, `${base}/${d}/chrome-linux/headless_shell`);
const browserExecutable = process.env.CHROME ?? candidats.find((x) => existsSync(x)) ?? null;
const serveUrl = await bundle({entryPoint: racine + 'src/index.tsx', publicDir: racine + 'public'});
const comps = (await getCompositions(serveUrl, {browserExecutable})).filter((c) => !ids.length || ids.includes(c.id));
await Promise.all(comps.map(async (composition) => {
  console.log(composition.id, composition.durationInFrames, 'images', (composition.durationInFrames / composition.fps).toFixed(1) + ' s', JSON.stringify(composition.defaultProps.reperes));
  if (apercus) {
    mkdirSync(`${racine}apercus/${serie}`, {recursive: true});
    const liste = perso ? perso.filter((n) => n < composition.durationInFrames).map((n) => [String(n), n]) : Object.entries(composition.defaultProps.reperes);
    for (const [nom, frame] of liste) await renderStill({composition, serveUrl, frame, scale: 0.5, browserExecutable, output: `${racine}apercus/${serie}/${composition.id}_${String(frame).padStart(3, '0')}_${nom}.png`});
  } else {
    mkdirSync(racine + 'videos', {recursive: true});
    await renderMedia({composition, serveUrl, codec: 'h264', crf: 27, concurrency: comps.length > 1 ? 2 : 4, logLevel: 'error', pixelFormat: 'yuv420p', browserExecutable, outputLocation: `${racine}videos/${composition.id}.mp4`});
  }
}));
