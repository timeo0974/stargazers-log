import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {Doigt, Finition, Scene, Son, alea, nombre, ressort, va} from './outils';
import {CAPACITE, Casiers, Coup, joue, resous} from './solveur';
import {H, L, courbes, ressorts, tri as c} from './theme';

/* ---------- Géométrie ---------- */
const CX = (i: number) => 140 + i * 200;
const BAS = 1262;
const HC = 134;
const slotY = (k: number) => BAS - 16 - HC / 2 - k * HC;
const GUEULE = {x: 540, y: 1700};

/* ---------- Deux manches, jouées avec les vraies règles ---------- */
type CoupDate = Coup & {t: number};
type Manche = {depart: Casiers; coups: CoupDate[]; debut: number; fin: number; repas: {t: number; casier: number; couleur: number; points: number; mult: number}[]};

const DUREE_COUP = 11;
const DELAI_REPAS = 11;
const DUREE_REPAS = 14;

const D1: Casiers = [[0, 3, 1], [2, 2, 1], [1, 1], [3, 0, 2], [0, 3]];
const D7: Casiers = [[1, 1, 2, 0], [0, 3, 3, 1], [2, 2, 0, 3], [3, 0, 2, 1], []];

const coups1: CoupDate[] = [];
{
  let s = D1;
  [[0, 2], [1, 2]].forEach(([a, b], i) => {
    const r = joue(s, a, b)!;
    s = r.suite;
    coups1.push({...r.coup, t: 16 + i * 17});
  });
}
const repas1 = coups1[1].t + DELAI_REPAS;
const tCartes = repas1 + DUREE_REPAS + 16;
const tChoix = tCartes + 62;
const tVolet = tChoix + 20;
const tM7 = tVolet + 30;
const coups7: CoupDate[] = resous(D7, 0).map((k, i) => ({...k, t: tM7 + 14 + i * 13}));
const COUPS_MAX = coups7.length;

const m1: Manche = {depart: D1, coups: coups1, debut: 0, fin: tVolet, repas: [{t: repas1, casier: 2, couleur: 1, points: 40, mult: 1}]};
let multiplicateur = 64;
const m7: Manche = {
  depart: D7,
  coups: coups7,
  debut: tVolet,
  fin: 9999,
  repas: coups7.filter((k) => k.complet).map((k) => {
    const r = {t: k.t + DELAI_REPAS, casier: k.vers, couleur: k.couleur, points: 40 * multiplicateur * (k.couleur === 0 ? 3 : 1), mult: multiplicateur};
    multiplicateur *= 2;
    return r;
  }),
};
const total7 = m7.repas.reduce((s, r) => s + r.points, 0);
const tDernier = m7.repas[m7.repas.length - 1].t + DUREE_REPAS;
const tGloire = tDernier + 26;
const tFin = tGloire + 44;
export const DUREE_TRI = tFin + 70;
const OBJECTIF7 = 50000;

type Colis = {id: string; couleur: number; pistes: {t: number; de: [number, number]; vers: [number, number]; retard: number}[]; origine: [number, number]; mange?: number};

const suivre = (m: Manche): Colis[] => {
  const colis: Colis[] = [];
  const pile: Colis[][] = m.depart.map((cas, i) =>
    cas.map((couleur, k) => {
      const x: Colis = {id: `${i}-${k}`, couleur, pistes: [], origine: [i, k]};
      colis.push(x);
      return x;
    }),
  );
  for (const k of m.coups) {
    for (let n = 0; n < k.combien; n++) {
      const x = pile[k.de].pop()!;
      x.pistes.push({t: k.t, de: [k.de, pile[k.de].length], vers: [k.vers, pile[k.vers].length], retard: n * 2});
      pile[k.vers].push(x);
    }
    if (k.complet) {
      const r = m.repas.find((q) => q.casier === k.vers && q.t === k.t + DELAI_REPAS);
      if (r) pile[k.vers].forEach((x) => (x.mange = r.t));
    }
  }
  return colis;
};
const colis1 = suivre(m1);
const colis7 = suivre(m7);

const position = (x: Colis, f: number) => {
  let [i, k] = x.origine;
  let px = CX(i);
  let py = slotY(k);
  let rot = 0;
  let vol = false;
  let ecrase = 0;
  for (const p of x.pistes) {
    const d = p.t + p.retard;
    if (f < d) break;
    const u = va(f, d, d + DUREE_COUP - 2, 0, 1, courbes.double);
    const [xa, ya] = [CX(p.de[0]), slotY(p.de[1])];
    const [xb, yb] = [CX(p.vers[0]), slotY(p.vers[1])];
    const monte = va(f, d, d + 3, 0, 1, courbes.sortie);
    const pose = va(f, d + 5, d + DUREE_COUP - 2, 0, 1, courbes.chute);
    const haut = 652 - p.retard * 5;
    px = xa + (xb - xa) * va(f, d + 1, d + 7, 0, 1);
    py = f < d + 5 ? ya + (haut - ya) * monte : haut + (yb - haut) * pose;
    rot = Math.sin(u * Math.PI) * (xb > xa ? 11 : -11);
    vol = f < d + DUREE_COUP - 2;
    const apres = f - (d + DUREE_COUP - 2);
    ecrase = apres >= 0 && apres < 8 ? Math.exp(-apres / 2) * 0.2 : 0;
    [i, k] = p.vers;
  }
  return {x: px, y: py, rot, vol, ecrase, casier: i};
};

/* ---------- Dessin ---------- */
const Symbole: React.FC<{n: number; s?: number; fill?: string}> = ({n, s = 1, fill = c.encre}) => (
  <g transform={`scale(${s})`} fill={fill}>
    {n === 0 && <path d="M0 26 C-44 -4 -26 -34 0 -14 C26 -34 44 -4 0 26z" />}
    {n === 1 && <path d="M0 -28 L27 0 L0 28 L-27 0z" />}
    {n === 2 && <path d="M0 -30 L8 -9 30 -8 13 6 19 28 0 15 -19 28 -13 6 -30 -8 -8 -9z" />}
    {n === 3 && <path d="M10 -28 a28 28 0 1 0 16 40 a24 24 0 0 1 -16 -40z" />}
  </g>
);

const Carton: React.FC<{couleur: number}> = ({couleur}) => (
  <g>
    <rect x={-74} y={-62} width={148} height={124} rx={12} fill={c.colisFonce[couleur]} />
    <rect x={-74} y={-62} width={148} height={108} rx={12} fill={c.colis[couleur]} />
    <rect x={-74} y={-62} width={148} height={22} rx={10} fill={c.creme} opacity={0.3} />
    <rect x={-12} y={-62} width={24} height={124} fill={c.creme} opacity={0.38} />
    <rect x={-42} y={-36} width={84} height={76} rx={8} fill={c.creme} />
    <g transform="translate(0 2)"><Symbole n={couleur} s={0.98} /></g>
  </g>
);

const Casier: React.FC<{i: number; vise: number}> = ({i, vise}) => (
  <g transform={`translate(${CX(i)} 0)`}>
    <rect x={-93} y={704} width={186} height={BAS - 704 + 6} rx={16} fill={c.casierFonce} />
    <rect x={-80} y={704} width={160} height={BAS - 716} fill={c.fondNoir} opacity={0.55} />
    {[0, 1, 2, 3].map((k) => <rect key={k} x={-80} y={slotY(k) + HC / 2 - 4} width={160} height={6} fill={c.casier} opacity={0.8} />)}
    <path d={`M-93 704 h13 v${BAS - 716} h160 v-${BAS - 716} h13 v${BAS - 698} q0 16 -16 16 h-154 q-16 0 -16 -16z`} fill={c.casier} />
    <rect x={-93} y={704} width={186} height={BAS - 698} rx={16} fill="none" stroke={c.feu} strokeWidth={9} opacity={vise} />
    <circle cx={-86} cy={722} r={5} fill={c.creme} opacity={0.5} />
    <circle cx={86} cy={722} r={5} fill={c.creme} opacity={0.5} />
  </g>
);

const Flamme: React.FC<{x: number; y: number; s: number; f: number; g: number; fill: string}> = ({x, y, s, f, g, fill}) => {
  const b = Math.sin(f / 3 + g * 2) * 14;
  return <path transform={`translate(${x} ${y}) scale(${s})`} d={`M-60 0 C-80 -70 -30 -90 ${-18 + b} -190 C10 -150 14 -120 24 -104 C40 -120 40 -140 ${40 + b * 0.6} -156 C76 -100 78 -50 60 0z`} fill={fill} />;
};

/** Le four : un démon qui avale les casiers pleins. */
const Demon: React.FC<{f: number; ouvert: number; mult: number; pouls: number; regard: {x: number; y: number}; colere: number}> = ({f, ouvert, mult, pouls, regard, colere}) => {
  const o = 0.28 + ouvert * 0.72;
  const hautLevre = 1700 - 60 * o - 24;
  const basLevre = 1700 + 150 * o + 30;
  const oeil = (x: number) => {
    const dx = regard.x - x;
    const dy = regard.y - 1510;
    const n = Math.hypot(dx, dy) || 1;
    return {x: (dx / n) * 22, y: (dy / n) * 16};
  };
  const dents = (y: number, sens: number) => Array.from({length: 7}, (_, i) => {
    const x = -258 + i * 74;
    return <path key={i} d={`M${x} ${y} h72 l-36 ${sens * (46 + (i % 2) * 14)}z`} fill={c.creme} />;
  });
  return (
    <g transform={`translate(540 1920) scale(${1 + pouls * 0.06} ${1 + pouls * 0.09}) translate(-540 -1920)`}>
      {/* flammes derrière la tête */}
      {[60, 210, 870, 1020].map((x, i) => <Flamme key={x} x={x} y={1930} s={1.9 + colere * 1.1 + (i % 2) * 0.4} f={f} g={i} fill={i % 2 ? c.feu : c.braise} />)}
      <path d="M170 1520 C60 1470 20 1390 40 1300 C110 1380 200 1390 290 1420z" fill={c.creme} />
      <path d="M910 1520 C1020 1470 1060 1390 1040 1300 C970 1380 880 1390 790 1420z" fill={c.creme} />
      <path d="M60 1960 C50 1600 230 1370 540 1370 C850 1370 1030 1600 1020 1960z" fill={c.braise} />
      <path d="M60 1960 C54 1740 120 1570 230 1480 C160 1620 150 1800 180 1960z" fill={c.feu} opacity={0.55} />
      {/* yeux */}
      {[340, 740].map((x, i) => {
        const p = oeil(x);
        return (
          <g key={x}>
            <ellipse cx={x} cy={1520} rx={88} ry={64} fill={c.creme} />
            <circle cx={x + p.x} cy={1520 + p.y} r={32} fill={c.encre} />
            <circle cx={x + p.x + 10} cy={1510 + p.y} r={9} fill={c.creme} />
            <path d={i ? 'M640 1500 L840 1428 L850 1476 L640 1532z' : 'M440 1500 L240 1428 L230 1476 L440 1532z'} fill={c.braise} />
            <path d={i ? 'M640 1520 L846 1452' : 'M440 1520 L234 1452'} stroke={c.encre} strokeWidth={18} strokeLinecap="round" />
          </g>
        );
      })}
      {/* gueule */}
      <path d={`M240 ${1690} C300 ${hautLevre - 10} 780 ${hautLevre - 10} 840 ${1690} C850 ${basLevre + 40} 230 ${basLevre + 40} 240 ${1690}z`} fill={c.fondNoir} />
      <clipPath id="gueule"><path d={`M240 ${1690} C300 ${hautLevre - 10} 780 ${hautLevre - 10} 840 ${1690} C850 ${basLevre + 40} 230 ${basLevre + 40} 240 ${1690}z`} /></clipPath>
      <g clipPath="url(#gueule)">
        {[330, 450, 570, 690, 780].map((x, i) => <Flamme key={x} x={x} y={basLevre + 60} s={0.9 + ouvert * 0.6} f={f} g={i + 7} fill={i % 2 ? c.feu : c.braise} />)}
        <g transform="translate(540 0)">{dents(hautLevre + 6, 1)}</g>
      </g>
      {/* médaillon du multiplicateur */}
      <g transform={`translate(540 1438) scale(${1 + pouls * 0.35})`}>
        <rect x={mult > 999 ? -152 : -122} y={-54} width={mult > 999 ? 304 : 244} height={104} rx={52} fill={c.encre} />
        <text textAnchor="middle" y={26} fontFamily={c.titre} fontSize={68} fill={c.feu}>×{mult}</text>
      </g>
    </g>
  );
};

const Icone: React.FC<{n: number}> = ({n}) => (
  <g>
    {n === 0 && <g transform="translate(0 0) scale(0.66)"><Carton couleur={0} /></g>}
    {n === 1 && <g><path d="M-44 44 C-62 -6 -20 -22 -14 -66 C12 -44 14 -26 18 -14 C28 -24 30 -36 30 -46 C56 -16 58 20 44 44 C30 64 -28 64 -44 44z" fill={c.braise} /><path d="M-22 46 C-30 18 -6 8 0 -18 C18 4 30 26 20 46 C12 58 -14 58 -22 46z" fill={c.feu} /></g>}
    {n === 2 && <g><path d="M-10 -56 h20 v46 h46 v20 h-46 v46 h-20 v-46 h-46 v-20 h46z" fill={c.colisFonce[1]} /></g>}
    {n === 3 && <path d="M-46 -40 h30 v44 a16 16 0 0 0 32 0 v-44 h30 v44 a46 46 0 0 1 -92 0z" fill={c.colisFonce[3]} />}
    {n === 4 && <path d="M-42 48 h84 v-18 l-14 -10 v-28 a28 28 0 0 0 -56 0 v28 l-14 10z M-10 -48 h20 v14 h-20z" fill={c.colisFonce[2]} />}
  </g>
);

const cartes = [
  {titre: 'Rose vif', a: 'Les colis roses', b: 'valent ×3', n: 0},
  {titre: 'Brasier', a: 'Chaque tri double', b: 'le suivant', n: 1},
  {titre: 'Rab', a: 'Trois coups', b: 'de plus', n: 2},
];

const Carte: React.FC<{i: number; f: number}> = ({i, f}) => {
  const a = tCartes + 4 + i * 6;
  if (f < a || f >= tVolet) return null;
  const e = ressort(f, a, ressorts.vif);
  const choisie = i === 1;
  const pris = va(f, tChoix, tChoix + 8, 0, 1, courbes.sortie);
  const part = choisie ? 0 : va(f, tChoix + 1, tChoix + 9, 0, 1, courbes.entree);
  const flotte = Math.sin(f / 9 + i * 1.7) * 7;
  const x = 540 + (i - 1) * 338;
  const s = (0.6 + 0.4 * e) * (choisie ? 1 + pris * 0.16 : 1);
  return (
    <g transform={`translate(${x} ${980 + (1 - e) * 900 + flotte + part * 1100}) rotate(${(i - 1) * 5 * (choisie ? 1 - pris : 1) + (1 - e) * 30 + part * 24}) scale(${s})`}>
      <rect x={-160} y={-250} width={320} height={500} rx={26} fill={c.encre} />
      <rect x={-150} y={-250} width={300} height={484} rx={22} fill={c.creme} />
      <rect x={-128} y={-226} width={256} height={236} rx={14} fill={choisie ? c.fond : c.casier} opacity={choisie ? 1 : 0.28} />
      <g transform="translate(0 -108) scale(1.42)"><Icone n={cartes[i].n} /></g>
      <text textAnchor="middle" y={84} fontFamily={c.titre} fontSize={48} fill={c.encre}>{cartes[i].titre}</text>
      <text textAnchor="middle" y={144} fontFamily={c.texte} fontWeight={600} fontSize={35} fill={c.encre}>{cartes[i].a}</text>
      <text textAnchor="middle" y={188} fontFamily={c.texte} fontWeight={600} fontSize={35} fill={c.encre}>{cartes[i].b}</text>
      {choisie && <rect x={-154} y={-254} width={308} height={492} rx={26} fill="none" stroke={c.feu} strokeWidth={14} opacity={pris} />}
    </g>
  );
};

const Jeton: React.FC<{n: number; k: number; f: number; actif: number}> = ({n, k, f, actif}) => {
  const e = ressort(f, tM7 + k * 3, ressorts.vif);
  return (
    <g transform={`translate(${540 + (k - 2) * 158} ${518 + (1 - e) * 70 - actif * 22}) rotate(${(k - 2) * 1.5 + actif * 8}) scale(${(0.6 + e * 0.32) * (1 + actif * 0.22)})`} opacity={Math.min(1, e * 1.6)}>
      <rect x={-70} y={-72} width={140} height={150} rx={18} fill={c.encre} />
      <rect x={-66} y={-72} width={132} height={142} rx={16} fill={actif > 0.1 ? c.feu : c.creme} />
      <g transform="scale(0.82)"><Icone n={n} /></g>
    </g>
  );
};

export const TriInfernal: React.FC = () => {
  const f = useCurrentFrame();
  const m = f < tVolet ? m1 : m7;
  const liste = f < tVolet ? colis1 : colis7;
  const acte7 = m === m7;

  const pos = liste.map((x) => ({x, p: position(x, f)}));
  const repas = m.repas.find((r) => f >= r.t - 6 && f < r.t + DUREE_REPAS + 8);
  const ouvert = repas ? va(f, repas.t - 5, repas.t + 3, 0, 1, courbes.sortie) * va(f, repas.t + DUREE_REPAS - 3, repas.t + DUREE_REPAS, 1, 0, courbes.entree) : 0;
  const dernierRepas = [...m.repas].reverse().find((r) => f >= r.t + DUREE_REPAS);
  const pouls = dernierRepas ? Math.max(0, 1 - ressort(f, dernierRepas.t + DUREE_REPAS, ressorts.mou)) : 0;
  const avales = m.repas.filter((r) => f >= r.t + DUREE_REPAS).length;
  const colere = acte7 ? avales / 4 + va(f, tGloire, tGloire + 14, 0, 0.7) : 0;
  const mult = acte7 ? 64 * 2 ** avales : 1;
  const score = m.repas.reduce((s, r) => s + va(f, r.t + DUREE_REPAS, r.t + DUREE_REPAS + 12, 0, r.points, courbes.sortie), 0);
  const objectif = acte7 ? OBJECTIF7 : 40;
  const plein = Math.min(1, score / objectif);
  const restants = (acte7 ? COUPS_MAX : 8) - m.coups.filter((k) => f >= k.t).length;

  const enVol = pos.find((q) => q.p.vol);
  const regard = repas ? {x: CX(repas.casier), y: 1000} : enVol ? enVol.p : {x: 540 + Math.sin(f / 20) * 300, y: 900};

  const force = dernierRepas ? 8 + avales * 7 : 0;
  const dt = dernierRepas ? f - dernierRepas.t - DUREE_REPAS : 99;
  const secX = dt < 12 ? Math.sin(f * 2.7) * force * (1 - dt / 12) : 0;
  const secY = dt < 12 ? Math.cos(f * 2.2) * force * (1 - dt / 12) : 0;

  const voletO = va(f, tVolet - 8, tVolet, 0, 1, courbes.entree) * (f < tVolet ? 1 : 0) + (f >= tVolet ? 1 - va(f, tVolet + 26, tVolet + 35, 0, 1, courbes.sortie) : 0);
  const ombre = va(f, tCartes, tCartes + 8, 0, 0.78) * (acte7 ? 0 : 1);
  const gloire = ressort(f, tGloire, ressorts.mou);
  const coupCourant = m.coups.find((k) => f >= k.t - 5 && f < k.t + DUREE_COUP);

  return (
    <AbsoluteFill style={{background: c.fond}}>
      <Scene>
        <defs>
          <radialGradient id="lueur" cx="0.5" cy="0.92" r="0.85">
            <stop offset="0" stopColor={c.braise} />
            <stop offset="0.45" stopColor={c.fondClair} />
            <stop offset="1" stopColor={c.fond} />
          </radialGradient>
        </defs>
        <rect width={L} height={H} fill={c.fond} />
        <rect width={L} height={H} fill="url(#lueur)" opacity={0.6 + Math.min(1, colere) * 0.4} />
        {/* briques du four */}
        <g opacity={0.2} stroke={c.fondNoir} strokeWidth={7} fill="none">
          {Array.from({length: 16}, (_, r) => (
            <g key={r}>
              <line x1={0} x2={L} y1={r * 122} y2={r * 122} />
              {Array.from({length: 6}, (_, k) => <line key={k} x1={k * 216 + (r % 2 ? 108 : 0)} x2={k * 216 + (r % 2 ? 108 : 0)} y1={r * 122} y2={r * 122 + 122} />)}
            </g>
          ))}
        </g>
        {/* braises qui montent */}
        {Array.from({length: 26}, (_, i) => {
          const v = alea('bv' + i, 3, 8) * (1 + colere);
          const y = H - ((f * v + alea('by' + i, 0, 1900)) % 1950);
          return <circle key={i} cx={alea('bx' + i, 0, L) + Math.sin(f / 12 + i) * 24} cy={y} r={alea('br' + i, 3, 9)} fill={i % 3 ? c.feu : c.braise} opacity={0.75 * (y / H)} />;
        })}

        <g transform={`translate(${secX} ${secY})`}>
          <Demon f={f} ouvert={ouvert} mult={mult} pouls={pouls} regard={regard} colere={Math.min(1.6, colere)} />
          {[0, 1, 2, 3, 4].map((i) => <Casier key={i} i={i} vise={coupCourant && coupCourant.vers === i ? va(f, coupCourant.t, coupCourant.t + 3, 0, 1) * va(f, coupCourant.t + 8, coupCourant.t + DUREE_COUP, 1, 0) : 0} />)}
          {[...pos].sort((a, b) => Number(a.p.vol) - Number(b.p.vol)).map(({x, p}) => {
            if (x.mange !== undefined && f >= x.mange + DUREE_REPAS) return null;
            let {x: px, y: py} = p;
            let s = 1;
            let rot = p.rot;
            if (x.mange !== undefined && f >= x.mange - 4) {
              const u = va(f, x.mange, x.mange + DUREE_REPAS, 0, 1, courbes.entree);
              const saut = Math.sin(va(f, x.mange - 4, x.mange + 6, 0, 1) * Math.PI) * 46;
              const local = py - (BAS - 280);
              px = px + (GUEULE.x - px) * u;
              py = BAS - 280 + (GUEULE.y + 30 - (BAS - 280)) * u + local * (1 - u * 0.75) - saut;
              s = 1 - u * 0.68;
              rot = u * 26 * (px < 540 ? 1 : -1);
            }
            return (
              <g key={(acte7 ? 'b' : 'a') + x.id} transform={`translate(${px} ${py + p.ecrase * 60}) rotate(${rot}) scale(${s * (1 + p.ecrase)} ${s * (1 - p.ecrase)})`}>
                <Carton couleur={x.couleur} />
              </g>
            );
          })}
          {/* éclat du casier plein */}
          {m.repas.map((r, i) => {
            const u = va(f, r.t - 5, r.t + 7, 0, 1, courbes.sortie);
            return u > 0 && u < 1 ? <rect key={i} x={CX(r.casier) - 93 - u * 30} y={704 - u * 30} width={186 + u * 60} height={BAS - 698 + u * 60} rx={26} fill="none" stroke={c.creme} strokeWidth={26 * (1 - u)} /> : null;
          })}
          {/* points gagnés */}
          {m.repas.map((r, i) => {
            const a = r.t + DUREE_REPAS - 1;
            const finale = acte7 && r.couleur === 0;
            const tenue = finale ? 34 : 24;
            if (f < a || f > a + tenue) return null;
            const e = ressort(f, a, ressorts.vif);
            const sort = va(f, a + tenue - 8, a + tenue, 1, 0, courbes.entree);
            return (
              <g key={'p' + i} transform={`translate(540 ${1960 - e * 116}) scale(${(0.5 + e * 0.5) * (0.94 + i * 0.09)})`} opacity={sort} textAnchor="middle">
                <rect x={-300} y={finale ? -170 : -84} width={600} height={finale ? 222 : 136} rx={68} fill={c.encre} />
                {finale && <text y={-84} fontFamily={c.texte} fontWeight={600} fontSize={64} fill={c.creme}>40 × {r.mult} × 3</text>}
                <text y={18} fontFamily={c.titre} fontSize={84} fill={r.couleur === 0 && acte7 ? c.colis[0] : c.feu}>+{nombre(r.points)}</text>
              </g>
            );
          })}
        </g>

        {/* interface */}
        <g transform={`translate(${secX * 0.4} ${(1 - ressort(f, 0, ressorts.sec)) * -500})`} fontFamily={c.texte} fontWeight={600} fill={c.creme}>
          <text x={62} y={136} fontSize={60}>Manche {acte7 ? 7 : 1}</text>
          <text x={L - 62} y={136} fontSize={60} textAnchor="end" fill={acte7 && restants <= 3 ? c.feu : c.creme}>{restants} coup{restants > 1 ? 's' : ''}</text>
          <text x={540} y={304} textAnchor="middle" fontFamily={c.titre} fontSize={150 + pouls * 46} fill={plein >= 1 ? c.feu : c.creme}>{nombre(score)}</text>
          <rect x={62} y={344} width={L - 124} height={34} rx={17} fill={c.fondNoir} />
          <rect x={62} y={344} width={Math.max(34, (L - 124) * plein)} height={34} rx={17} fill={plein >= 1 ? c.feu : c.braise} />
          <text x={540} y={430} fontSize={46} textAnchor="middle">Objectif {nombre(objectif)}</text>
        </g>
        {acte7 && [1, 0, 2, 3, 4].map((n, k) => {
          const actif = m7.repas.reduce((s, r) => {
            if (n === 1 || (n === 0 && r.couleur === 0)) {
              const a = r.t + 4 + (n === 0 ? 4 : 0);
              return s + va(f, a, a + 4, 0, 1, courbes.sortie) * va(f, a + 8, a + 16, 1, 0);
            }
            return s;
          }, 0);
          return <Jeton key={n} n={n} k={k} f={f} actif={actif} />;
        })}

        {/* doigt : casier de départ */}
        {m.coups.map((k, i) => <Doigt key={(acte7 ? 'q' : 'r') + i} f={f} a={k.t} x={CX(k.de)} y={1180} couleur={c.creme} avance={5} />)}

        {/* choix du bonus */}
        <rect width={L} height={H} fill={c.fondNoir} opacity={ombre} />
        {!acte7 && f >= tCartes && (
          <g textAnchor="middle" fill={c.creme} transform={`translate(540 ${560 + (1 - ressort(f, tCartes)) * 130})`} opacity={Math.min(1, ressort(f, tCartes) * 1.4)}>
            <text fontFamily={c.titre} fontSize={92}>Choisis un bonus</text>
          </g>
        )}
        {!acte7 && [0, 2, 1].map((i) => <Carte key={i} i={i} f={f} />)}
        {!acte7 && <Doigt f={f} a={tChoix} x={540} y={880} couleur={c.creme} />}

        {/* changement de manche */}
        {voletO > 0 && (
          <g>
            <path d={`M0 0 h${L} v${H * 0.5 * voletO} ${Array.from({length: 9}, (_, i) => `l-60 ${i % 2 ? 0 : 0} l0 0 l-30 ${90 * voletO} l-30 ${-90 * voletO}`).join(' ')} z`} fill={c.braise} />
            <path d={`M0 ${H} h${L} v${-H * 0.52 * voletO} ${Array.from({length: 9}, () => `l-60 0 l-30 ${-90 * voletO} l-30 ${90 * voletO}`).join(' ')} z`} fill={c.braise} />
            {f >= tVolet - 3 && (
              <g textAnchor="middle" transform={`translate(540 ${(1 - ressort(f, tVolet - 3)) * 160 - va(f, tVolet + 23, tVolet + 28, 0, 260, courbes.entree)})`} opacity={Math.min(1, ressort(f, tVolet - 3) * 1.5) * va(f, tVolet + 23, tVolet + 27, 1, 0)}>
                <text y={960} fontFamily={c.titre} fontSize={150} fill={c.creme}>Manche 7</text>
                <text y={1060} fontFamily={c.texte} fontWeight={600} fontSize={66} fill={c.encre}>Tu as déjà 5 bonus</text>
              </g>
            )}
          </g>
        )}

        {/* score final */}
        {f >= tGloire && f < tFin + 12 && <rect width={L} height={H} fill={c.fondNoir} opacity={va(f, tGloire, tGloire + 6, 0, 0.62)} />}
        {f >= tGloire && f < tFin + 12 && (
          <g transform={`translate(540 ${960 + (1 - gloire) * 240}) scale(${0.5 + gloire * 0.5}) rotate(${-5 + Math.sin(f / 5) * 1.5})`} textAnchor="middle">
            {Array.from({length: 18}, (_, i) => <path key={i} d={`M0 0 L-44 ${-760 * gloire} L44 ${-760 * gloire}z`} fill={i % 2 ? c.feu : c.braise} opacity={0.85} transform={`rotate(${i * 20 + f * 0.8})`} />)}
            <rect x={-500} y={-190} width={1000} height={340} rx={60} fill={c.encre} />
            <text y={46} fontFamily={c.titre} fontSize={190} fill={c.feu}>{nombre(total7)}</text>
            <text y={118} fontFamily={c.texte} fontWeight={600} fontSize={56} fill={c.creme}>Manche gagnée au dernier coup</text>
          </g>
        )}

        {/* écran final : la gueule se referme */}
        {f >= tFin && (() => {
          const o = va(f, tFin, tFin + 10, 0, 1, courbes.entree);
          const choc = f > tFin + 10 ? Math.sin((f - tFin - 10) * 1.7) * va(f, tFin + 10, tFin + 20, 12, 0) : 0;
          const t1 = ressort(f, tFin + 12, ressorts.vif);
          const t2 = ressort(f, tFin + 16, ressorts.vif);
          const t3 = ressort(f, tFin + 20, ressorts.sec);
          const dents = (sens: number) => Array.from({length: 6}, (_, i) => <path key={i} d={`M${i * 180} 0 h180 l-90 ${sens * 230}z`} fill={c.creme} />);
          return (
            <g>
              <g transform={`translate(0 ${-(1 - o) * 1250 + choc})`}>
                <rect y={-40} width={L} height={1010} fill={c.fondNoir} />
                <g transform="translate(0 -40)">{dents(1)}</g>
              </g>
              <g transform={`translate(0 ${(1 - o) * 1250 - choc})`}>
                <rect y={960} width={L} height={1010} fill={c.fondNoir} />
                {[90, 300, 540, 780, 990].map((x, i) => <Flamme key={x} x={x} y={1990} s={2.1 + (i % 2) * 0.7} f={f} g={i} fill={i % 2 ? c.feu : c.braise} />)}
                <g transform="translate(0 1960)">{dents(-1)}</g>
              </g>
              <g textAnchor="middle" fontFamily={c.titre} transform={`translate(540 ${900 + Math.sin(f / 14) * 5})`}>
                <text y={-60 - (1 - t1) * 160} fontSize={300} fill={c.feu} opacity={Math.min(1, t1 * 1.4)}>Tri</text>
                <text y={130 + (1 - t2) * 160} fontSize={176} fill={c.braise} opacity={Math.min(1, t2 * 1.4)}>infernal</text>
                <g fontFamily={c.texte} fontWeight={600} fontSize={62} fill={c.creme} opacity={Math.min(1, t3 * 1.4)} transform={`translate(0 ${(1 - t3) * 60})`}>
                  <text y={262}>Trie, combine tes bonus,</text>
                  <text y={338}>fais exploser le score.</text>
                </g>
              </g>
            </g>
          );
        })()}
      </Scene>
      <Finition teinte={c.fondNoir} force={0.4} />

      <Son a={0} nom="ambiance-four" volume={0.4} />
      {[...m1.coups, ...m7.coups].map((k, i) => <Son key={'c' + i} a={k.t} nom="prend" volume={0.4} vitesse={1 + (i % 4) * 0.06} />)}
      {[...m1.coups, ...m7.coups].map((k, i) => <Son key={'d' + i} a={k.t + DUREE_COUP - 2} nom="carton" volume={0.7} vitesse={0.95 + (i % 3) * 0.08} />)}
      {[...m1.repas, ...m7.repas].map((r, i) => <Son key={'e' + i} a={r.t - 4} nom="complet" volume={0.5} vitesse={1 + i * 0.12} />)}
      {[...m1.repas, ...m7.repas].map((r, i) => <Son key={'g' + i} a={r.t + DUREE_REPAS - 2} nom="gloups" volume={0.85} vitesse={1.1 - i * 0.05} />)}
      {[...m1.repas, ...m7.repas].map((r, i) => <Son key={'h' + i} a={r.t + DUREE_REPAS} nom="compteur" volume={0.45} vitesse={1 + i * 0.1} />)}
      {[0, 1, 2].map((i) => <Son key={'k' + i} a={tCartes + 4 + i * 6} nom="carte" volume={0.6} vitesse={1 + i * 0.08} />)}
      <Son a={tChoix} nom="appui" />
      <Son a={tChoix + 2} nom="feu" volume={0.7} />
      <Son a={tVolet - 8} nom="porte" volume={0.6} />
      <Son a={tGloire} nom="feu" volume={0.9} />
      <Son a={tGloire} nom="gloire" volume={0.6} />
      <Son a={tFin + 9} nom="porte" volume={0.9} />
      <Son a={tFin + 12} nom="fin-tri" volume={0.6} />
    </AbsoluteFill>
  );
};

export const reperesTri = {vol: coups1[1].t + 5, repas: repas1 + 8, cartes: tChoix - 8, manche7: tVolet + 3, jeu: coups7[4].t + 5, repas3: m7.repas[2].t + DUREE_REPAS + 5, gloire: tGloire + 26, fin: tFin + 45};
void CAPACITE;
