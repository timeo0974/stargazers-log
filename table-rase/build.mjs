// Assemble TABLE RASE en un seul fichier HTML autonome : node build.mjs
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const root = path.dirname(new URL(import.meta.url).pathname), b64 = p => fs.readFileSync(p).toString('base64');
const r = await esbuild.build({ entryPoints: [path.join(root, 'src/main.js')], bundle: true, minify: !process.argv.includes('--dev'), format: 'iife', target: 'es2022', write: false, legalComments: 'none', logLevel: 'warning', charset: 'utf8' });
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const font = (f, fam, w) => `@font-face{font-family:"${fam}";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b64(path.join(root, 'node_modules/@fontsource', f))}) format("woff2")}`;
const fonts = [font('bagel-fat-one/files/bagel-fat-one-latin-400-normal.woff2', 'Bagel Fat One', 400), font('figtree/files/figtree-latin-600-normal.woff2', 'Figtree', 600), font('figtree/files/figtree-latin-800-normal.woff2', 'Figtree', 800)].join('\n');
const sfx = {}; for (const f of fs.readdirSync(path.join(root, 'assets/sfx'))) sfx[f.replace('.mp3', '')] = b64(path.join(root, 'assets/sfx', f));
let html = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8'); const put = (k, v) => { if (!html.includes(k)) throw new Error('Repère absent : ' + k); html = html.replace(k, () => v); };
put('/*FONTS*/', fonts); put('/*CSS*/', fs.readFileSync(path.join(root, 'src/style.css'), 'utf8')); put('/*SFX*/', JSON.stringify(sfx)); put('/*JS*/', js);
fs.writeFileSync(path.join(root, 'TABLE-RASE.html'), html); console.log(`TABLE-RASE.html ${(html.length / 1048576).toFixed(2)} Mo (js ${js.length >> 10} Ko)`);
