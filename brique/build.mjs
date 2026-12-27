// Assemble BRIQUE en un seul fichier HTML autonome : node build.mjs
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const root = path.dirname(new URL(import.meta.url).pathname);
const nm = p => path.join(root, 'node_modules', p);
const b64 = p => fs.readFileSync(p).toString('base64');

// Le paquet "compat" de Rapier embarque le WASM en base64 non compressé : on l'extrait pour l'embarquer gzippé.
const rapier = {
  name: 'rapier-wasm',
  setup(b) {
    b.onLoad({ filter: /rapier3d-simd-compat.*rapier\.mjs$/ }, a => {
      const src = fs.readFileSync(a.path, 'utf8');
      const out = src.replace(/\w+\.toByteArray\("AGFzbQ[^"]*"\)/, 'globalThis.__BRIQUE_WASM');
      if (out === src) throw new Error('WASM Rapier introuvable dans rapier.mjs');
      return { contents: out, loader: 'js' };
    });
  },
};
const r = await esbuild.build({
  entryPoints: [path.join(root, 'src/main.js')], bundle: true, minify: !process.argv.includes('--dev'),
  format: 'iife', target: 'es2022', write: false, plugins: [rapier], legalComments: 'none', logLevel: 'warning', charset: 'utf8',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const font = (f, fam, w, st = 'normal') => `@font-face{font-family:"${fam}";font-weight:${w};font-style:${st};font-display:block;src:url(data:font/woff2;base64,${b64(nm('@fontsource/' + f))}) format("woff2")}`;
const fonts = [
  font('bungee/files/bungee-latin-400-normal.woff2', 'Bungee', 400),
  font('rubik/files/rubik-latin-500-normal.woff2', 'Rubik', 500),
  font('rubik/files/rubik-latin-700-normal.woff2', 'Rubik', 700),
  font('vollkorn/files/vollkorn-latin-500-italic.woff2', 'Vollkorn', 500, 'italic'),
].join('\n');
const sfx = {};
for (const f of fs.readdirSync(path.join(root, 'assets/sfx'))) sfx[f.replace('.mp3', '')] = b64(path.join(root, 'assets/sfx', f));
const wasm = zlib.gzipSync(fs.readFileSync(nm('@dimforge/rapier3d-simd-compat/dist/rapier_wasm3d_bg.wasm')), { level: 9 }).toString('base64');
const css = fs.readFileSync(path.join(root, 'src/style.css'), 'utf8');
let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
const put = (k, v) => { html = html.replace(k, () => v); };
put('/*FONTS*/', fonts); put('/*CSS*/', css); put('/*WASM*/', wasm); put('/*SFX*/', JSON.stringify(sfx)); put('/*JS*/', js);
fs.writeFileSync(path.join(root, 'BRIQUE.html'), html);
console.log(`BRIQUE.html ${(html.length / 1048576).toFixed(2)} Mo  (js ${(js.length / 1024) | 0} Ko, wasm ${(wasm.length / 1024) | 0} Ko)`);
