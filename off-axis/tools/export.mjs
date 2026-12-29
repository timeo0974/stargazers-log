/** Range le résultat de Vite dans un seul fichier HTML autonome : OFF-AXIS.html */
import fs from 'node:fs';
import path from 'node:path';
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..'), dist = path.join(root, 'dist');
let html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), scripts = '';
const file = (p) => fs.readFileSync(path.join(dist, p.replace(/^\.\//, '')), 'utf8');
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, p) => `<style>${file(p)}</style>`);
html = html.replace(/\s*<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, p) => { scripts += `<script type="module">${file(p).replace(/<\/script/gi, '<\\/script')}</script>\n`; return ''; });
html = html.replace('</body>', () => `${scripts}</body>`);
if (/(?:src|href)="\.?\//.test(html.replace(/<script[\s\S]*?<\/script>/g, ''))) throw new Error('Il reste un fichier externe dans la page');
fs.writeFileSync(path.join(root, 'OFF-AXIS.html'), html);
console.log(`OFF-AXIS.html : ${(html.length / 1024).toFixed(0)} Ko`);
