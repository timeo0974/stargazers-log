// Le singe : joue n'importe comment, avec tout débloqué, et vérifie les comptes du monde après chaque série de gestes.
// node tests/singe.mjs [graines séparées par des virgules] [tours]
import { IPHONE } from './lib.mjs'; import { createRequire } from 'node:module'; import { fileURLToPath } from 'node:url'; import { dirname } from 'node:path';
const { chromium } = createRequire('/opt/pw-browsers/')('playwright'), root = dirname(dirname(fileURLToPath(import.meta.url))), G = (process.argv[2] || '1,2,3,4').split(',').map(Number), N = +process.argv[3] || 60;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); let rate = 0;
await Promise.all(G.map(async seed => {
  const c = await b.newContext({ viewport: { width: 852, height: 393 }, hasTouch: true, isMobile: true, userAgent: IPHONE }), p = await c.newPage(), log = []; p.on('pageerror', e => log.push('EXC ' + (e.stack || e).split('\n').slice(0, 3).join(' | '))); p.on('console', m => m.type() === 'error' && log.push(m.text()));
  await p.goto('file://' + root + '/TABLE-RASE.html?test&w=' + ['jardin', 'ville', 'volcan', 'chateau', 'lune', 'bonbon', 'neige', 'tapis'][seed % 8]); await p.waitForFunction(() => window.TR?.G.mode === 'intro' || window.TR?.G.mode === 'play');
  const r = await p.evaluate(([seed, N]) => {
    let s = seed * 7919; const R = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, { G, g, T, PR, me, UI, P1, MO, M, X, save } = TR, bad = {}, dit = (k, v) => { (bad[k] ||= []).push(v); };
    TR.step(400); for (const t of PR.TOOLS) { save.tools[t.id] = t.up.map(u => R() * (u.m + 1) | 0); if (R() < .6) save.evo[t.id] = 1; } for (const e of PR.EQ) save.eq[e.id] = R() * (e.m + 1) | 0; save.rob = [R() * 6 | 0, R() * 7 | 0, R() * 5 | 0]; for (const q of PR.NODES.values()) if (R() < .8) save.sk[q.id] = 1 + (R() * q.r | 0); save.coins = 1e7; save.n = 5e6;
    const compte = () => { let n = 0; for (const s of g.S) { let l = 0; for (let i = s.s * g.CAP, e = i + s.n; i < e; i++) if (g.st[i] !== 2) l++; if (l !== s.left) dit('reste d’une parcelle faux', [s.k, l, s.left]); n += l; } return n; };
    const monde = () => { const { W, D, H, occ, top } = g, A = W * D; let t = 0; for (let c = 0; c < A; c++) { let y = H; while (y > 0 && !occ[c + A * (y - 1)]) y--; if (y !== top[c]) t++; } if (t) dit('relief faux', t); let o = 0; for (let i = 0; i < occ.length; i++) if (occ[i] && g.st[occ[i] - 1] === 2) o++; if (o) dit('brique fantôme', o); const Z = X.zones, L = new Int32Array(Z.n); for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) if (top[x + W * z]) L[(x / 8 | 0) + Z.nx * (z / 8 | 0)]++; let zf = 0; for (let k = 0; k < Z.n; k++) if (L[k] !== Z.left[k]) zf++; if (zf) dit('carreaux mal comptés', zf); let v = 0; const { occ: O } = g; for (const s of g.S) for (let i = s.s * g.CAP, e = i + s.n; i < e; i++) if (g.st[i] === 0) { const y = g.y[i], b = g.x[i] + W * g.z[i] + A * y; if (y + 1 < H && !O[b + A]) v++; } if (v) dit('brique découverte mais cachée', v); };
    const fini = () => { for (const [k, v] of [['me', me], ['cam', TR.cam], ['save', save]]) for (const q in v) if (typeof v[q] === 'number' && !Number.isFinite(v[q])) dit('nombre cassé', k + '.' + q); if (document.body.classList.contains('fev') !== G.fev > 0) dit('cadre de fièvre', G.fev); if (Math.abs(me.x) > g.W / 2 || Math.abs(me.z) > g.D / 2) dit('joueur hors du monde', [me.x, me.z]); for (const s of g.S) if (!s.left && !s.fini && G.mode === 'play') dit('parcelle vide non fêtée', s.k); };
    let pris = 0, sortie = 0; const parti = new Map(); for (let k = 0; k < N; k++) {
      const n0 = save.n, av = compte(), px = M.px, pz = M.pz, q = R();
      if (q < .5) { UI.pickTool(PR.TOOLS[R() * 8 | 0].id); me.yaw = R() * 6.28; me.pitch = -R() * 1.2; T.press(TR.view.w / 2, TR.view.h / 2); for (let i = 0; i < 6; i++) { TR.step(12, R() < .1 ? .05 : 1 / 60); me.yaw += (R() - .5) * .6; } if (R() < .8) T.release(); }
      else if (q < .7) { me.ix = R() * 2 - 1; me.iz = -1; me.hold = R() < .5; for (let i = 0; i < 8; i++) { if (R() < .5) P1.jump(); TR.step(20); } me.ix = me.iz = 0; }
      else if (q < .8) { P1.hopTo(me.x + (R() - .5) * 110, me.z + (R() - .5) * 90); TR.step(100); }
      else if (q < .88) { UI.openSheet(['atelier', 'arbre', 'album', 'reglages'][R() * 4 | 0]); TR.step(20); UI.closeSheet(); }
      else if (q < .93) { const S = g.S[12 + (R() * 3 | 0) - 1] || g.S[0]; let c = 0; for (let i = S.s * g.CAP, e = i + S.n; i < e; i++) if (g.st[i] !== 2 && c++ < S.left * .9) T.smash(i, 0, 9, 0, { force: 1, fall: 1, mute: 1 }); TR.step(60); }
      else TR.step(60);
      if (G.mode === 'win') { TR.step(260); TR.next(); TR.step(80); }
      if (M.px === px && M.pz === pz) { const ap = compte(), d = av - ap, e = save.n - n0; if (d !== e) dit('briques non comptées', [d, e, G.mode]); } fini(); if (k % 6 === 5) monde(); TR.saveNow();
    }
    T.release(); TR.step(900); monde(); return { bad: Object.fromEntries(Object.entries(bad).map(([k, v]) => [k, [v.length, ...v.slice(0, 3)]])), n: save.n - 5e6, parc: save.parc, pos: [M.px, M.pz], mode: G.mode, L: TR.L.n };
  }, [seed, N]); const ko = log.length || Object.keys(r.bad).length; if (ko) rate++; console.log(ko ? 'ÉCHEC' : 'ok   ', 'graine', seed, JSON.stringify(r)); for (const l of new Set(log)) console.log('   ', l.slice(0, 600)); await c.close();
}));
await b.close(); process.exitCode = rate ? 1 : 0;
