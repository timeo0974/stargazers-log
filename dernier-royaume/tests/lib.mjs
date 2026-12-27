// Outils communs aux tests : ouvre le jeu dans Chromium et lit son état.
import { createRequire } from 'node:module';
import fs from 'node:fs'; import path from 'node:path';
let pw; try { pw = createRequire('/opt/pw-browsers/')('playwright'); } catch { pw = createRequire(import.meta.url)('playwright'); }
export const RACINE = path.dirname(path.dirname(new URL(import.meta.url).pathname));
export async function ouvrir(q = '?passer', o = {}) {
  const b = await pw.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const ctx = await b.newContext({ viewport: { width: o.w || 1280, height: o.h || 720 }, deviceScaleFactor: o.dpr || 1, hasTouch: !!o.tactile, isMobile: !!o.tactile }), p = await ctx.newPage(), log = []; p.setDefaultTimeout(60000);
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels|GPU stall/.test(m.text())) log.push(m.type() + ' ' + m.text().slice(0, 600)); }); p.on('pageerror', e => log.push('PAGEERROR ' + (e.stack || e.message).slice(0, 700)));
  await p.goto('file://' + RACINE + '/DERNIER-ROYAUME.html' + q); await p.waitForFunction(() => globalThis.DR?.pret || globalThis.DR?.erreurs.length, null, { timeout: 90000 }).catch(() => log.push('NON PRÊT'));
  const err = await p.evaluate(() => DR.erreurs); if (err.length) log.push(...err); fs.mkdirSync(RACINE + '/.tmp', { recursive: true });
  return { b, p, ctx, log, photo: async n => { await p.evaluate(() => { DR.manuel = true; DR.image(); }); await p.screenshot({ path: `${RACINE}/.tmp/${n}.png` }); }, ev: (f, a) => p.evaluate(f, a), fin: () => b.close() };
}
// Petites aides injectées dans la page : marcher, viser, agir, tenir une conversation, comme le ferait un joueur.
export async function aides(p) {
  await p.evaluate(() => {
    const D = DR, m = () => D.marcheur, T = globalThis.T = {};
    T.attendre = ms => new Promise(r => setTimeout(r, ms));
    T.porte = id => D.village.portes.find(d => d.id === id);
    // Marche au clavier vers un point, en ligne droite. Renvoie la distance restante.
    T.marcher = (x, z, max = 40, arret = .45) => { const E = D.entrees; let d = 1e9; for (let i = 0; i < max * 60; i += 3) { const p = m().pos, dx = x - p.x, dz = z - p.z; d = Math.hypot(dx, dz); if (d < arret) break; D.camera.lacet = Math.atan2(-dx, -dz); E.k.add('KeyW'); if (d > 3) E.k.add('ShiftLeft'); else E.k.delete('ShiftLeft'); D.avancer(3); } E.k.clear(); D.avancer(12); return +d.toFixed(2); };
    T.regarder = (x, z) => { const p = m().pos, dx = x - p.x, dz = z - p.z; D.camera.lacet = Math.atan2(-dx, -dz); m().cap = Math.atan2(dx, dz); D.avancer(6); return D.inter.cible?.t || null; };
    T.agir = motif => { const t = D.inter.cible?.t || null; if (!t || !new RegExp(motif, 'i').test(t)) throw new Error('Attendu « ' + motif + ' », invite : ' + t + ' en ' + m().pos.toArray().map(n => n.toFixed(1))); D.entrees.appuis.add('KeyE'); D.avancer(30); return t; };
    T.ouvrir = id => { const d = T.porte(id); T.regarder(d.centre.x, d.centre.z); const t = T.agir('Ouvrir la porte'); D.avancer(50); return d.k; };
    // Conversation : liste de morceaux de texte à choisir, dans l'ordre ; ensuite, la dernière réponse
    T.parler = async (nom, choix = []) => { const h = Object.values(D.habitants.l).find(q => q.d.nom === nom); T.regarder(h.m.pos.x, h.m.pos.z); T.agir('Parler à ' + nom); const vus = []; await T.attendre(20); for (let i = 0; i < 80 && D.mode === 'dialogue'; i++) { const b = [...document.querySelectorAll('#dChoix button span')].map(q => q.textContent); if (b.length) { vus.push(D.noeud); let k = choix.length ? b.findIndex(t => t.includes(choix[0])) : -1; if (k >= 0) choix.shift(); else k = b.length - 1; D.ui.choisir(k); } else D.ui.avancerTexte?.(); D.avancer(2); await T.attendre(8); } if (D.mode !== 'jeu') throw new Error('Conversation bloquée avec ' + nom + ' : ' + D.noeud); if (choix.length) throw new Error(nom + ' n’a jamais proposé « ' + choix[0] + ' » ; vus : ' + vus); D.manuel = true; return vus; };
    T.etat = () => ({ mode: D.mode, d: Object.keys(D.etat.d.drapeaux), sac: D.etat.d.sac, deniers: D.etat.d.deniers, obj: D.etat.d.objectif, maison: D.maison, pos: m().pos.toArray().map(n => +n.toFixed(2)) });
  });
}
export function juge(titre) { let ko = 0; return { ok(c, t, x = '') { if (!c) ko++; console.log((c ? '  ok  ' : '  KO  ') + t + (c ? '' : '  → ' + JSON.stringify(x))); }, fin(log = []) { if (log.length) { ko++; console.log('  KO  console propre  → ' + log.slice(0, 5).join('\n')); } else console.log('  ok  console propre'); console.log(`${titre} : ${ko ? ko + ' échec(s)' : 'tout passe'}`); process.exitCode = ko ? 1 : 0; } }; }
