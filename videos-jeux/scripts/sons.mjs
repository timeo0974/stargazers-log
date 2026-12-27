// Tous les bruitages sont synthétisés ici : aucun fichier externe, aucun droit à payer.
import {mkdirSync, writeFileSync} from 'node:fs';
const SR = 44100;
const dossier = new URL('../public/sons/', import.meta.url);
mkdirSync(dossier, {recursive: true});
let graine = 1;
const hasard = () => ((graine = (graine * 16807) % 2147483647) / 2147483647) * 2 - 1;
const TAU = Math.PI * 2;

const cree = (duree, fn) => {
  graine = 12345;
  const n = Math.floor(duree * SR);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) b[i] = fn(i / SR, i, n);
  return b;
};
const passeBas = (b, fc) => { let y = 0; return b.map((x, i) => { const k = typeof fc === 'function' ? fc(i / SR) : fc; const a = 1 - Math.exp((-TAU * k) / SR); return (y += a * (x - y)); }); };
const passeHaut = (b, fc) => { const l = passeBas(b, fc); return b.map((x, i) => x - l[i]); };
const melange = (...p) => { const n = Math.max(...p.map(([b, d = 0]) => b.length + Math.floor(d * SR))); const r = new Float32Array(n); for (const [b, d = 0, g = 1] of p) { const o = Math.floor(d * SR); for (let i = 0; i < b.length; i++) r[i + o] += b[i] * g; } return r; };
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const glisse = (duree, f0, f1, d, forme = Math.sin, courbe = 1) => { let ph = 0; return cree(duree, (t) => { const u = Math.min(1, t / duree) ** courbe; ph += (TAU * (f0 * (f1 / f0) ** u)) / SR; return forme(ph) * env(t, 0.004, d); }); };
const bruit = (duree, a, d) => cree(duree, (t) => hasard() * env(t, a, d));
const cloche = (f, duree, d) => cree(duree, (t) => (Math.sin(TAU * f * t) + 0.45 * Math.sin(TAU * f * 2.76 * t) * Math.exp(-t * 9) + 0.25 * Math.sin(TAU * f * 5.4 * t) * Math.exp(-t * 18)) * env(t, 0.002, d));
const tri = (p) => (2 / Math.PI) * Math.asin(Math.sin(p));
const scie = (p) => 2 * ((p / TAU) % 1) - 1;
const note = (f, duree, d, forme = tri) => cree(duree, (t) => forme(TAU * f * t) * env(t, 0.006, d));

const ecris = (nom, b, crete = 0.85) => {
  const fondu = Math.min(b.length, 600);
  for (let i = 0; i < fondu; i++) b[b.length - 1 - i] *= i / fondu;
  const m = b.reduce((s, x) => Math.max(s, Math.abs(x)), 1e-9);
  const o = Buffer.alloc(44 + b.length * 2);
  o.write('RIFF', 0); o.writeUInt32LE(36 + b.length * 2, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(1, 22); o.writeUInt32LE(SR, 24); o.writeUInt32LE(SR * 2, 28); o.writeUInt16LE(2, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(b.length * 2, 40);
  b.forEach((x, i) => o.writeInt16LE(Math.round((x / m) * crete * 32767), 44 + i * 2));
  writeFileSync(new URL(nom + '.wav', dossier), o);
};

// communs
ecris('appui', melange([glisse(0.12, 420, 760, 0.04)], [passeHaut(bruit(0.03, 0.001, 0.008), 2500), 0, 0.5]));
ecris('souffle', passeBas(passeHaut(cree(0.42, (t) => hasard() * Math.sin((Math.PI * t) / 0.42) ** 2), 300), (t) => 700 + 3800 * Math.sin((Math.PI * t) / 0.42)));
ecris('piece', melange([cloche(1319, 0.5, 0.12)], [cloche(1976, 0.6, 0.18), 0.06]));
ecris('porte', melange([glisse(0.5, 130, 42, 0.14)], [passeBas(bruit(0.35, 0.001, 0.06), 1400), 0, 0.8], [cloche(233, 0.7, 0.12), 0.005, 0.18]));
ecris('pop', melange([glisse(0.14, 320, 980, 0.05)], [passeHaut(bruit(0.02, 0.001, 0.005), 1800), 0, 0.4]));

// Dernier Étage
ecris('pas', melange([passeBas(bruit(0.09, 0.002, 0.018), 900)], [glisse(0.08, 150, 80, 0.02), 0, 0.6]));
ecris('barreau', melange([cloche(520, 0.16, 0.03)], [passeBas(bruit(0.05, 0.001, 0.012), 2200), 0, 0.6]));
ecris('lampe', melange([passeHaut(bruit(0.03, 0.001, 0.006), 2000)], [note(196, 0.7, 0.3), 0.02, 0.35], [note(207.6, 0.7, 0.3), 0.02, 0.35]));
{
  // battement de coeur pendant l'hésitation
  const c = () => melange([glisse(0.2, 95, 45, 0.07)], [glisse(0.2, 80, 40, 0.06), 0.16, 0.75]);
  ecris('tension', melange([c()], [c(), 0.46], [c(), 0.88], [c(), 1.24, 1.1]));
}
ecris('alarme', passeBas(cree(1.35, (t) => { const h = Math.floor(t / 0.17) % 2 ? 660 : 880; return Math.sign(Math.sin(TAU * h * t)) * 0.6 * (t > 1.05 ? 1 - (t - 1.05) / 0.3 : 1); }), 2600), 0.6);
ecris('pieces-tombent', melange(...Array.from({length: 22}, (_, i) => [cloche(1500 + ((i * 377) % 1500), 0.22, 0.045), i * 0.034 + (i % 3) * 0.011 + (i > 12 ? (i - 12) * 0.03 : 0), 1 - i * 0.03])));
ecris('toile', melange([passeBas(bruit(0.5, 0.01, 0.09), 1100)], [glisse(0.3, 170, 60, 0.08), 0, 0.9], [passeHaut(bruit(0.5, 0.12, 0.12), 1500), 0.05, 0.12]));
{
  const v = passeBas(passeBas(cree(20, (t) => hasard() * (0.7 + 0.3 * Math.sin(t * 0.9))), 420), 420);
  const m = v.reduce((s, x) => Math.max(s, Math.abs(x)), 0);
  const nappe = cree(20, (t) => (Math.sin(TAU * 73.4 * t) + 0.6 * Math.sin(TAU * 110 * t) + 0.35 * Math.sin(TAU * 87.3 * t)) * (0.6 + 0.4 * Math.sin(t * 1.3)));
  ecris('ambiance-nuit', melange([v.map((x) => x / m), 0, 0.5], [nappe, 0, 0.3]), 0.5);
}
ecris('fin-etage', melange(...[[293.7, 0], [349.2, 0.09], [440, 0.18], [659.3, 0.3]].map(([f, d]) => [note(f, 1.5, 0.45), d]), [cloche(1318.5, 1.4, 0.4), 0.3, 0.35], [note(73.4, 1.6, 0.6, Math.sin), 0, 1.2]));

// Un Seul Essai
{
  const v = passeHaut(passeBas(cree(20, (t) => hasard() * (0.55 + 0.45 * Math.sin(t * 1.1) * Math.sin(t * 0.37 + 1))), 900), 160);
  const oiseau = (f) => melange([glisse(0.09, f, f * 1.25, 0.05)], [glisse(0.09, f * 1.1, f * 1.4, 0.05), 0.13], [glisse(0.12, f * 1.3, f, 0.06), 0.27]);
  const m = v.reduce((s, x) => Math.max(s, Math.abs(x)), 0);
  ecris('ambiance-vent', melange([v.map((x) => x / m), 0, 0.8], ...[1.1, 4.7, 8.9, 10.1, 13.9, 15.2, 17.6].map((d, i) => [oiseau(2300 + (i % 3) * 420), d, 0.13])), 0.5);
}
ecris('tampon', melange([glisse(0.25, 190, 60, 0.06)], [passeBas(bruit(0.12, 0.001, 0.02), 1800), 0, 0.9]));
ecris('bond', glisse(0.22, 260, 640, 0.09, tri));
ecris('reception', melange([glisse(0.12, 170, 70, 0.03)], [passeBas(bruit(0.06, 0.001, 0.012), 1200), 0, 0.6]));
{ let ph = 0; ecris('vacille', cree(0.8, (t) => { ph += (TAU * (520 + 130 * Math.sin(TAU * 7 * t) - 60 * t)) / SR; return tri(ph) * 0.6 * Math.min(1, t * 20) * (1 - t / 0.85); })); }
ecris('chute', glisse(0.55, 1150, 190, 0.6, Math.sin, 1.2));
ecris('choc', melange([glisse(0.6, 150, 34, 0.16)], [passeBas(bruit(0.4, 0.001, 0.07), 900), 0, 0.9]));
ecris('dechire', passeHaut(cree(0.34, (t) => hasard() * (0.35 + 0.65 * Math.abs(Math.sin(t * 160))) * Math.sin((Math.PI * t) / 0.34) ** 0.6), 1500));
ecris('fin-essai', melange(...[[392, 0], [523.3, 0.1], [659.3, 0.2], [784, 0.3]].map(([f, d]) => [note(f, 0.9, 0.28), d]), [note(1046.5, 1.2, 0.4), 0.42, 0.9], [note(130.8, 1.2, 0.4), 0.42, 1]));

// Tri infernal
ecris('prend', melange([glisse(0.13, 300, 540, 0.04, tri)], [passeHaut(bruit(0.1, 0.02, 0.02), 1200), 0, 0.25]));
ecris('carton', melange([passeBas(bruit(0.16, 0.001, 0.028), 700)], [glisse(0.14, 210, 85, 0.035), 0, 0.8]));
ecris('complet', melange([note(523.3, 0.4, 0.12)], [note(784, 0.5, 0.18), 0.07]));
{ let ph = 0; ecris('gloups', melange([cree(0.34, (t) => { ph += (TAU * (190 - 110 * Math.min(1, t / 0.12) + (t > 0.14 ? (t - 0.14) * 620 : 0))) / SR; return Math.sin(ph) * (t < 0.14 ? 1 : 0.8) * Math.exp(-Math.max(0, t - 0.2) * 14); })], [passeBas(bruit(0.4, 0.05, 0.1), 600), 0, 0.5], [glisse(0.4, 90, 38, 0.14), 0.02, 0.9])); }
ecris('compteur', melange(...Array.from({length: 11}, (_, i) => [note(880 * 2 ** (i / 12), 0.07, 0.02), i * 0.034, 0.5 + i * 0.05])));
ecris('carte', melange([passeHaut(cree(0.12, (t) => hasard() * Math.sin((Math.PI * t) / 0.12)), 1800)], [passeBas(bruit(0.05, 0.001, 0.01), 2400), 0.09, 0.9]));
ecris('feu', passeBas(cree(0.95, (t) => hasard() * Math.min(1, t * 14) * Math.exp(-t * 3.4) * (0.75 + 0.25 * Math.sin(t * 90))), (t) => 2600 - 1900 * Math.min(1, t)));
{
  const r = passeBas(passeBas(cree(20, () => hasard()), 190), 190); const m = r.reduce((s, x) => Math.max(s, Math.abs(x)), 0);
  const crep = passeHaut(cree(20, () => (Math.abs(hasard()) > 0.9993 ? hasard() * 3 : 0)), 700);
  const machine = cree(20, (t) => Math.sin(TAU * 55 * t) * (0.5 + 0.5 * Math.sin(TAU * 2.3 * t)));
  ecris('ambiance-four', melange([r.map((x) => x / m), 0, 0.7], [crep, 0, 0.35], [machine, 0, 0.3]), 0.55);
}
ecris('gloire', melange(...[[220, 0], [277.2, 0], [329.6, 0], [440, 0.1], [554.4, 0.1], [659.3, 0.1]].map(([f, d]) => [passeBas(note(f, 1.2, 0.4, scie), 2600), d, 0.6]), [note(110, 1.3, 0.5), 0, 1]));
ecris('fin-tri', melange(...[[440, 0], [415.3, 0.12], [440, 0.24], [329.6, 0.36]].map(([f, d]) => [passeBas(note(f / 2, 1, 0.26, scie), 1900), d]), [note(55, 1.3, 0.5), 0.36, 1.4]));
console.log('Bruitages prêts');
