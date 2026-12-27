// Assemble le jeu en un seul fichier HTML autonome : node build.mjs [--dev]
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
const R = path.dirname(new URL(import.meta.url).pathname), b64 = p => fs.readFileSync(p).toString('base64'), dev = process.argv.includes('--dev');
const js = (await esbuild.build({ entryPoints: [path.join(R, 'src/main.js')], bundle: true, minify: !dev, format: 'iife', target: 'es2022', write: false, legalComments: 'none', logLevel: 'warning', charset: 'utf8' })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const police = (paq, f, fam, w) => `@font-face{font-family:"${fam}";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${b64(path.join(R, 'node_modules/@fontsource', paq, 'files', f))}) format("woff2")}`;
const polices = [police('grenze-gotisch', 'grenze-gotisch-latin-600-normal.woff2', 'Grenze Gotisch', 600), police('alegreya', 'alegreya-latin-500-normal.woff2', 'Alegreya', 500), ...[500, 700, 800].map(w => police('alegreya-sans', `alegreya-sans-latin-${w}-normal.woff2`, 'Alegreya Sans', w))].join('\n');
const M = path.join(R, 'ressources/modeles'), index = [], morceaux = []; let o = 0;
for (const d of fs.readdirSync(M).sort()) for (const f of fs.readdirSync(path.join(M, d)).sort()) { const b = fs.readFileSync(path.join(M, d, f)); index.push([d + '/' + f.replace('.glb', ''), o, b.length]); morceaux.push(b); o += b.length; }
const lot = (d, ext) => Object.fromEntries(fs.readdirSync(path.join(R, 'ressources', d)).sort().map(f => [f.replace(ext, ''), b64(path.join(R, 'ressources', d, f))]));
const paquet = { index, modeles: zlib.gzipSync(Buffer.concat(morceaux), { level: 9 }).toString('base64'), textures: lot('textures', '.webp'), matieres: lot('matieres', '.webp'), sons: lot('sons', '.mp3') };
const notice = `<!--
Modèles KayKit par Kay Lousberg (kaylousberg.com), CC0 1.0. Bruitages CC0 1.0 (Kenney, OpenGameArt, Freesound).
${fs.readdirSync(path.join(R, 'licences')).map(f => '\n== ' + f + ' ==\n' + fs.readFileSync(path.join(R, 'licences', f), 'utf8')).join('\n').replace(/--+/g, '==')}
-->
`;
let html = fs.readFileSync(path.join(R, 'src/index.html'), 'utf8').replace('<head>', () => '<head>\n' + notice); const mettre = (k, v) => { if (!html.includes(k)) throw new Error('Repère absent : ' + k); html = html.replace(k, () => v); };
mettre('/*FONTS*/', polices); mettre('/*CSS*/', fs.readFileSync(path.join(R, 'src/style.css'), 'utf8')); mettre('/*PAQUET*/null', JSON.stringify(paquet)); mettre('/*JS*/', js);
fs.writeFileSync(path.join(R, 'DERNIER-ROYAUME.html'), html); console.log(`DERNIER-ROYAUME.html ${(html.length / 1048576).toFixed(2)} Mo (code ${js.length >> 10} Ko, modèles ${paquet.modeles.length >> 10} Ko, matières ${JSON.stringify(paquet.matieres).length >> 10} Ko, sons ${JSON.stringify(paquet.sons).length >> 10} Ko)`);
