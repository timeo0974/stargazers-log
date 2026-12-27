import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {Doigt, Finition, Scene, Son, alea, nombre, ressort, va} from './outils';
import {H, L, courbes, etage as c, ressorts} from './theme';

/* ---------- Scénario : une seule source de temps pour l'image et le son ---------- */
const FH = 440; // hauteur d'un étage
const SOL = 1230; // sol de l'étage courant à l'écran
const G = 70; // mur gauche intérieur
const D = 930; // mur droit intérieur
const ECH_D = 850;
const ECH_G = 170;

type Mode = 'court' | 'grimpe' | 'cache' | 'hesite' | 'pris' | 'saute' | 'vole';
type Pas = {a: number; b: number; x0: number; x1: number; n0: number; n1: number; mode: Mode};

const pas: Pas[] = [];
let curseur = 0;
const ajoute = (duree: number, x0: number, x1: number, n0: number, n1: number, mode: Mode) => {
  pas.push({a: curseur, b: curseur + duree, x0, x1, n0, n1, mode});
  curseur += duree;
  return curseur;
};
ajoute(36, 130, ECH_D, 18, 18, 'court');
ajoute(14, ECH_D, ECH_D, 18, 19, 'grimpe');
const tCache = ajoute(18, ECH_D, 560, 19, 19, 'court');
const tSort = ajoute(25, 560, 560, 19, 19, 'cache');
ajoute(26, 560, ECH_G, 19, 19, 'court');
ajoute(16, ECH_G, ECH_G, 19, 20, 'grimpe');
const tChoix = ajoute(44, ECH_G, 730, 20, 20, 'court');
const tMonte = ajoute(42, 730, 730, 20, 20, 'hesite');
ajoute(9, 730, ECH_D, 20, 20, 'court');
const t21 = ajoute(20, ECH_D, ECH_D, 20, 21, 'grimpe');
const tPris = ajoute(28, ECH_D, 600, 21, 21, 'court');
const tFinPris = ajoute(44, 600, 600, 21, 21, 'pris');
const t2 = tFinPris;
const tReprise = ajoute(20, 430, 430, 20, 20, 'hesite'); // carton « Nouvelle partie »
const tBord = ajoute(38, 430, 880, 20, 20, 'court');
const tToile = ajoute(14, 880, 1180, 20, 20, 'saute');
const tFinVol = ajoute(64, 1180, 1420, 20, 18.9, 'vole');
const tFin = tFinVol - 6;
export const DUREE_ETAGE = tFin + 70;
const TAP_MONTER = tMonte - 8;
const TAP_SAUTER = tReprise + 25;

const butins = [
  {n: 18, x: 470, valeur: 80},
  {n: 19, x: 350, valeur: 160},
  {n: 20, x: 460, valeur: 320},
];
const etat = (f: number) => {
  const p = pas.find((q) => f < q.b) ?? pas[pas.length - 1];
  const u = p.mode === 'grimpe' ? va(f, p.a, p.b, 0, 1, courbes.double) : va(f, p.a, p.b, 0, 1, courbes.course);
  const x = p.x0 + (p.x1 - p.x0) * u;
  const n = p.n0 + (p.n1 - p.n0) * u;
  return {...p, x, n, u};
};
/** Image exacte où le voleur passe devant chaque butin. */
const prise = butins.map((b) => {
  for (let f = 0; f < tPris; f++) {
    const e = etat(f);
    if (e.mode === 'court' && Math.round(e.n) === b.n && Math.abs(e.x - b.x) < 14) return f;
  }
  return 0;
});
const cumul = (f: number) => butins.reduce((s, b, i) => s + va(f, prise[i], prise[i] + 8, 0, b.valeur, courbes.sortie), 0);
const argent = (f: number) => (f >= t2 ? 560 : f >= tPris ? va(f, tPris + 6, tPris + 28, 560, 0, courbes.double) : cumul(f));
const tailleSac = (f: number) =>
  f >= t2 ? 1.3 : 0.5 + [0.22, 0.26, 0.34].reduce((s, d, i) => s + d * ressort(f, prise[i], ressorts.mou), 0);

const solY = (n: number) => -(n - 18) * FH;

/* ---------- Décor ---------- */
const Ville: React.FC<{dx: number; dy: number}> = ({dx, dy}) => (
  <g>
    <defs>
      <linearGradient id="ciel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor={c.cielHaut} />
        <stop offset="1" stopColor={c.cielBas} />
      </linearGradient>
    </defs>
    <rect width={L} height={H} fill="url(#ciel)" />
    <g transform={`translate(${860 + dx * 0.05} ${300 + dy * 0.04})`}>
      <circle r={250} fill={c.ivoire} opacity={0.07} />
      <circle r={175} fill={c.ivoire} opacity={0.09} />
      <circle r={112} fill={c.ivoire} />
      <circle cx={-34} cy={-20} r={20} fill={c.laiton} opacity={0.25} />
      <circle cx={30} cy={34} r={30} fill={c.laiton} opacity={0.2} />
    </g>
    {[0, 1].map((k) => (
      <g key={k} transform={`translate(${dx * (k ? 0.45 : 0.2)} ${dy * (k ? 0.16 : 0.08)})`}>
        {Array.from({length: 26}, (_, i) => {
          const l = alea(`vl${k}${i}`, 90, 170);
          const h = alea(`vh${k}${i}`, 380, k ? 900 : 1180);
          const x = i * 118 - 260;
          const y = H + 200 - h;
          return (
            <g key={i}>
              <rect x={x} y={y} width={l} height={h + 900} fill={k ? c.ville : c.villeLoin} />
              {Array.from({length: 12}, (_, j) =>
                alea(`f${k}${i}${j}`, 0, 1) > 0.62 ? (
                  <rect key={j} x={x + 18 + (j % 3) * (l / 3.4)} y={y + 40 + Math.floor(j / 3) * 74} width={16} height={26} fill={c.ocre} opacity={k ? 0.75 : 0.35} />
                ) : null,
              )}
            </g>
          );
        })}
      </g>
    ))}
  </g>
);

const Echelle: React.FC<{x: number; n: number}> = ({x, n}) => (
  <g transform={`translate(${x} ${solY(n)})`} stroke={c.laiton} strokeLinecap="round">
    <line x1={-32} y1={0} x2={-32} y2={-FH - 16} strokeWidth={11} />
    <line x1={32} y1={0} x2={32} y2={-FH - 16} strokeWidth={11} />
    {Array.from({length: 10}, (_, i) => (
      <line key={i} x1={-32} x2={32} y1={-26 - i * 44} y2={-26 - i * 44} strokeWidth={9} />
    ))}
  </g>
);

const Piece: React.FC<{n: number; f: number; alarme: number}> = ({n, f, alarme}) => {
  const y = solY(n);
  const h = FH - 36;
  const styles: Record<number, [string, string]> = {
    16: [c.sombre, c.sombreFonce],
    17: [c.menthe, c.mentheFonce],
    18: [c.ocre, c.ocreFonce],
    19: [c.sombre, c.sombreFonce],
    20: [c.menthe, c.mentheFonce],
    21: [c.sombre, c.sombreFonce],
    22: [c.ocre, c.ocreFonce],
    23: [c.sombre, c.sombreFonce],
    24: [c.menthe, c.mentheFonce],
  };
  const [mur, bas] = styles[n];
  const trouX = n % 2 === 0 ? ECH_G : ECH_D; // trappe d'arrivée dans le plancher
  return (
    <g transform={`translate(0 ${y})`}>
      <rect x={G} y={-h} width={D - G} height={h} fill={mur} />
      <rect x={G} y={-96} width={D - G} height={96} fill={bas} />
      <rect x={G} y={-104} width={D - G} height={8} fill={c.ivoire} opacity={0.35} />
      {n === 18 && (
        <g>
          <rect x={250} y={-330} width={130} height={170} fill={c.briqueFonce} />
          <rect x={264} y={-316} width={102} height={142} fill={c.ivoire} />
          <path d="M264 -210 l34 -48 26 30 18 -20 24 38 v36 h-102z" fill={c.mentheFonce} />
          <rect x={560} y={-140} width={210} height={18} fill={c.briqueFonce} />
          <rect x={578} y={-122} width={16} height={122} fill={c.briqueFonce} />
          <rect x={700} y={-122} width={56} height={122} fill={c.briqueFonce} />
          <path d="M612 -140 v-50 l-30 -20 h70 l-24 20 v50z" fill={c.mentheFonce} />
          <rect x={440} y={-44} width={62} height={44} fill={c.briqueFonce} />
        </g>
      )}
      {n === 19 && (
        <g>
          {[430, 690].map((x) => (
            <g key={x}>
              <rect x={x} y={-330} width={96} height={130} fill={c.laiton} opacity={0.6} />
              <rect x={x + 12} y={-318} width={72} height={106} fill={c.sombreFonce} />
              <circle cx={x + 48} cy={-268} r={24} fill={c.menthe} opacity={0.45} />
            </g>
          ))}
          <rect x={240} y={-270} width={130} height={270} fill={c.mur} opacity={0.75} />
          <path d="M318 -58 h64 l-8 58 h-48z" fill={c.laiton} />
        </g>
      )}
      {n === 20 && (
        <g>
          <circle cx={300} cy={-210} r={112} fill={c.sombre} />
          <circle cx={300} cy={-210} r={88} fill={c.laiton} />
          <circle cx={300} cy={-210} r={70} fill={c.sombre} />
          {[0, 60, 120].map((a) => (
            <rect key={a} x={-58} y={-7} width={116} height={14} rx={7} fill={c.ivoire} transform={`translate(300 -210) rotate(${a + f * 0.6})`} />
          ))}
          <rect x={404} y={-40} width={120} height={40} fill={c.briqueFonce} />
          <rect x={560} y={-300} width={110} height={74} fill={c.ivoire} opacity={0.9} />
          <rect x={574} y={-284} width={82} height={8} fill={c.sombre} />
          <rect x={574} y={-266} width={60} height={8} fill={c.sombre} />
          <rect x={574} y={-248} width={72} height={8} fill={c.sombre} />
        </g>
      )}
      {n === 21 && (
        <g>
          <path d="M500 -404 v60 M440 -300 q60 -70 120 0 z" stroke={c.laiton} strokeWidth={8} fill={c.laiton} />
          <rect x={214} y={-86} width={80} height={86} fill={c.ivoire} opacity={0.85} />
          <path d="M620 -90 h170 q20 0 20 22 v68 h-210 v-68 q0 -22 20 -22z" fill={c.briqueFonce} />
          <rect x={390} y={-270} width={130} height={270} fill={c.mur} opacity={0.75} />
        </g>
      )}
      {(n === 17 || n === 22 || n === 16 || n === 23 || n === 24) && (
        <g opacity={0.8}>
          {[330, 520, 710].map((x) => (
            <rect key={x} x={x - 45} y={-310} width={90} height={150} fill={n % 5 === 2 ? c.ivoire : c.mur} opacity={0.4} />
          ))}
          <rect x={420} y={-80} width={200} height={80} fill={c.mur} opacity={0.45} />
        </g>
      )}
      {n === 21 && alarme > 0 && <rect x={G} y={-h} width={D - G} height={h} fill={c.brique} opacity={alarme * 0.72} />}
      {/* plancher percé d'une trappe */}
      <rect x={G} y={0} width={D - G} height={36} fill={c.sombreFonce} />
      <rect x={G - 40} y={0} width={trouX - 58 - (G - 40)} height={36} fill={c.mur} />
      <rect x={trouX + 58} y={0} width={D + 40 - (trouX + 58)} height={36} fill={c.mur} />
    </g>
  );
};

const Rideau: React.FC<{f: number}> = ({f}) => {
  const o = Math.sin(f / 5) * 16;
  const p = Math.cos(f / 7) * 12;
  return (
    <g transform={`translate(${D + 6} ${solY(20) - 336})`}>
      <path d={`M0 0 h34 C${60 + o} 70 ${70 + p} 130 ${112 + o} 214 C${84 + p} 206 ${66 + o} 226 ${44 + p} 214 C${20 + o * 0.4} 140 4 80 0 0z`} fill={c.ivoire} />
      <path d={`M16 0 C${36 + o} 80 ${44 + p} 140 ${76 + o} 212`} stroke={c.laiton} strokeWidth={5} fill="none" opacity={0.6} />
    </g>
  );
};

const Mur: React.FC = () => (
  <g fill={c.mur}>
    <rect x={G - 40} y={solY(25)} width={40} height={FH * 12} />
    {Array.from({length: 11}, (_, i) => {
      const n = 25 - i;
      return n === 20 ? (
        <g key={n}>
          <rect x={D} y={solY(n) - FH + 36} width={40} height={70} />
          <rect x={D} y={solY(n) - 34} width={40} height={70} />
          <rect x={D} y={solY(n) - 334} width={40} height={300} fill={c.cielBas} />
          <rect x={D - 14} y={solY(n) - 46} width={74} height={16} fill={c.ivoire} />
          <rect x={D - 14} y={solY(n) - 348} width={74} height={16} fill={c.ivoire} />
        </g>
      ) : (
        <rect key={n} x={D} y={solY(n) - FH + 36} width={40} height={FH} />
      );
    })}
  </g>
);

/* ---------- Personnages ---------- */
const Sac: React.FC<{s: number; balance: number; dir: number}> = ({s, balance, dir}) => (
  <g transform={`translate(-22 -152) rotate(${balance}) scale(${s})`}>
    <path d="M0 0 C-30 10 -92 34 -88 88 C-84 132 -14 136 6 104 C22 76 14 26 0 0z" fill={c.laiton} />
    <path d="M-70 98 C-50 124 -14 122 2 98 C-10 134 -84 132 -88 88z" fill={c.briqueFonce} opacity={0.35} />
    <path d="M-12 6 l-20 -20 26 6 10 -20 8 24z" fill={c.laiton} />
    <text transform={`translate(-40 92) scale(${dir} 1)`} fontFamily={c.texte} fontWeight={700} fontSize={54} fill={c.briqueFonce} textAnchor="middle">€</text>
  </g>
);

const Voleur: React.FC<{phase: number; mode: Mode; sac: number; f: number; dir: number; sansSac?: boolean}> = ({phase, mode, sac, f, dir, sansSac}) => {
  const grimpe = mode === 'grimpe';
  const vole = mode === 'vole' || mode === 'saute';
  const arret = mode === 'hesite' || mode === 'cache' || mode === 'pris';
  const amp = arret ? 0 : 1;
  const rebond = arret ? Math.sin(f / 5) * 2 : -Math.abs(Math.sin(phase)) * 10;
  const pied = (d: number) =>
    vole
      ? {x: 14 + d * 7, y: 6 + Math.sin(f / 6 + d) * 8}
      : grimpe
        ? {x: d ? 18 : -18, y: -Math.max(0, Math.sin(phase + d)) * 34}
        : {x: (arret ? (d ? 20 : -20) : Math.sin(phase + d) * 44) , y: -Math.max(0, Math.cos(phase + d)) * 26 * amp};
  const pencher = mode === 'court' ? 7 + sac * 5 : 0;
  const regard = mode === 'hesite' ? Math.sin(f / 7) * 7 : 5;
  return (
    <g>
      {[Math.PI, 0].map((d) => {
        const p = pied(d);
        return (
          <g key={d}>
            <path d={`M0 ${-72 + rebond} Q${p.x * 0.5 + 14} ${-40 + p.y * 0.6} ${p.x} ${-10 + p.y}`} stroke={d ? c.briqueFonce : c.brique} strokeWidth={24} fill="none" strokeLinecap="round" />
            <ellipse cx={p.x + 8} cy={-6 + p.y} rx={20} ry={11} fill={c.encre} />
          </g>
        );
      })}
      <g transform={`translate(0 ${rebond}) rotate(${pencher} 0 -72)`}>
        {!sansSac && <Sac s={sac} dir={dir} balance={arret ? Math.sin(f / 9) * 2 : Math.sin(phase * 2) * 5} />}
        <rect x={-36} y={-152} width={72} height={90} rx={30} fill={c.ivoire} />
        {[0, 1, 2].map((i) => (
          <rect key={i} x={-36} y={-136 + i * 25} width={72} height={12} fill={c.encre} />
        ))}
        {mode === 'pris' ? (
          <g stroke={c.ivoire} strokeWidth={20} strokeLinecap="round">
            <line x1={-26} y1={-134} x2={-58} y2={-206 + Math.sin(f) * 5} />
            <line x1={26} y1={-134} x2={62} y2={-206 - Math.sin(f) * 5} />
          </g>
        ) : vole ? (
          <g stroke={c.ivoire} strokeWidth={20} strokeLinecap="round">
            <line x1={-22} y1={-134} x2={-30} y2={-214} />
            <line x1={22} y1={-134} x2={34} y2={-214} />
          </g>
        ) : (
          <path d={`M18 -132 Q${46} ${-112} ${grimpe ? 30 : 26 + Math.sin(phase) * 26 * amp} ${grimpe ? -150 - Math.sin(phase) * 26 : -92}`} stroke={c.ivoire} strokeWidth={20} fill="none" strokeLinecap="round" />
        )}
        <circle cx={6} cy={-186} r={40} fill={c.peau} />
        <path d="M-34 -192 a40 40 0 0 1 80 0z" fill={c.brique} />
        <rect x={-38} y={-200} width={88} height={14} rx={7} fill={c.briqueFonce} />
        <rect x={-32} y={-187} width={78} height={24} rx={6} fill={c.encre} />
        <circle cx={12 + regard} cy={-175} r={mode === 'pris' ? 11 : 8} fill={c.ivoire} />
        <circle cx={34 + regard} cy={-175} r={mode === 'pris' ? 11 : 8} fill={c.ivoire} />
        <circle cx={14 + regard * 1.3} cy={-175} r={4} fill={c.encre} />
        <circle cx={36 + regard * 1.3} cy={-175} r={4} fill={c.encre} />
        {mode === 'pris' && <ellipse cx={24} cy={-154} rx={8} ry={6} fill={c.encre} />}
      </g>
    </g>
  );
};

const Garde: React.FC<{x: number; n: number; dir: number; phase: number; marche: boolean; ouverture: number; angle: number; opacite?: number; portee?: number}> = ({x, n, dir, phase, marche, ouverture, angle, opacite = 1, portee = 520}) => (
  <g transform={`translate(${x} ${solY(n)}) scale(${dir} 1)`} opacity={opacite}>
    <defs>
      <linearGradient id="cone" x1="0" x2="1">
        <stop offset="0" stopColor="#FFF6CF" stopOpacity={0.85} />
        <stop offset="1" stopColor="#FFF6CF" stopOpacity={0.05} />
      </linearGradient>
    </defs>
    {[Math.PI, 0].map((d) => {
      const px = marche ? Math.sin(phase + d) * 34 : d ? 18 : -18;
      return <line key={d} x1={0} y1={-86} x2={px} y2={-10} stroke={c.encre} strokeWidth={26} strokeLinecap="round" />;
    })}
    <rect x={-42} y={-176} width={84} height={106} rx={26} fill="#4F86A6" />
    <rect x={-42} y={-104} width={84} height={12} fill={c.encre} />
    <circle cx={16} cy={-140} r={8} fill={c.ocre} />
    <circle cx={4} cy={-208} r={38} fill={c.peau} />
    <path d="M-38 -218 q42 -52 84 0z" fill={c.encre} />
    <rect x={-10} y={-224} width={72} height={12} rx={6} fill={c.encre} />
    <circle cx={22} cy={-204} r={5} fill={c.encre} />
    <path d="M10 -188 q16 -10 34 2 q-18 8 -34 -2z" fill={c.briqueFonce} />
    <g transform={`translate(30 -132) rotate(${angle})`}>
      <polygon points={`40,-12 ${portee * ouverture},${-110 * (portee / 520)} ${portee * ouverture},${130 * (portee / 520)} 40,12`} fill="url(#cone)" />
      <line x1={-12} y1={0} x2={26} y2={0} stroke="#4F86A6" strokeWidth={20} strokeLinecap="round" />
      <rect x={18} y={-12} width={34} height={24} rx={6} fill={c.encre} />
    </g>
  </g>
);

const Butin: React.FC<{i: number; f: number}> = ({i, f}) => {
  const b = butins[i];
  const p = prise[i];
  if (f > p + 10 && f < t2) return null;
  if (f >= t2) return null;
  const vol = va(f, p, p + 9, 0, 1, courbes.sortie);
  const flotte = Math.sin(f / 6 + i) * 5;
  const yBase = [-70, -88, -62][i];
  return (
    <g transform={`translate(${b.x - vol * 40} ${solY(b.n) + yBase + flotte - Math.sin(vol * Math.PI) * 110}) scale(${1 - vol * 0.75})`} opacity={1 - vol ** 6}>
      <circle r={62} fill={c.ivoire} opacity={0.28 + Math.sin(f / 5) * 0.08} />
      {i === 0 && (
        <g>
          {[0, 1, 2].map((k) => (
            <g key={k} transform={`translate(${-k * 4} ${14 - k * 16})`}>
              <rect x={-40} y={-10} width={80} height={24} rx={3} fill={k % 2 ? c.mentheFonce : '#2F7B5F'} />
              <rect x={-8} y={-10} width={16} height={24} fill={c.ivoire} />
            </g>
          ))}
        </g>
      )}
      {i === 1 && <path d="M-16 -44 h32 l-5 16 c34 16 28 58 4 76 h-30 c-24 -18 -30 -60 4 -76z" fill={c.ocre} stroke={c.briqueFonce} strokeWidth={6} />}
      {i === 2 && (
        <g>
          {[[-34, 14], [34, 14], [0, -20]].map(([x, y], k) => (
            <path key={k} d={`M${x - 24} ${y - 14} h48 l12 28 h-72z`} fill={c.ocre} stroke={c.ocreFonce} strokeWidth={5} />
          ))}
        </g>
      )}
    </g>
  );
};

/* ---------- Interface ---------- */
const Cadran: React.FC<{n: number; f: number}> = ({n, f}) => {
  const entree = ressort(f, 0, ressorts.sec);
  const angle = (m: number) => -75 + (m - 17) * 30;
  return (
    <g transform={`translate(540 ${330 - (1 - entree) * 260})`}>
      <path d="M-236 24 a236 236 0 0 1 472 0z" fill={c.laiton} />
      <path d="M-218 14 a218 218 0 0 1 436 0z" fill={c.encre} />
      {[17, 18, 19, 20, 21, 22].map((m) => {
        const a = ((angle(m) - 90) * Math.PI) / 180;
        const actif = Math.abs(m - n) < 0.5;
        return (
          <text key={m} x={Math.cos(a) * 172} y={Math.sin(a) * 172 + 18} textAnchor="middle" fontFamily={c.titre} fontSize={actif ? 58 : 44} fill={actif ? c.ocre : c.ivoire}>
            {m}
          </text>
        );
      })}
      <g transform={`rotate(${angle(n) + Math.sin(f / 2.2) * 0.8})`}>
        <path d="M-9 0 L0 -132 L9 0z" fill={c.brique} />
      </g>
      <circle r={26} fill={c.laiton} />
      <circle r={12} fill={c.encre} />
    </g>
  );
};

const Compteur: React.FC<{f: number}> = ({f}) => {
  const v = argent(f);
  const coup = prise.reduce((s, p) => s + (f >= p && f < p + 14 ? 1 - ressort(f, p) : 0), 0);
  const perdu = f > tPris + 4 && f < t2;
  const secousse = perdu ? Math.sin(f * 2.4) * va(f, tPris + 4, tPris + 30, 14, 0) : 0;
  const entree = ressort(f, 3, ressorts.sec);
  return (
    <g transform={`translate(${540 + secousse} ${418 - (1 - entree) * 320}) scale(${1 + coup * 0.22})`}>
      <path d="M-170 -58 h340 l26 58 -26 58 h-340 l-26 -58z" fill={perdu ? c.brique : c.ivoire} />
      <text textAnchor="middle" y={28} fontFamily={c.titre} fontSize={82} fill={perdu ? c.ivoire : c.encre}>
        {nombre(v)} €
      </text>
    </g>
  );
};

const Plaque: React.FC<{f: number; a: number; z: number; tap: number; x: number; titre: string; sous: string; fond: string; bord: string; texte: string}> = ({f, a, z, tap, x, titre, sous, fond, bord, texte}) => {
  if (f < a || f > z) return null;
  const e = ressort(f, a);
  const s = va(f, z - 6, z, 1, 0, courbes.entree);
  const appui = tap > 0 ? va(f, tap, tap + 3, 0, 1) * va(f, tap + 3, tap + 8, 1, 0) : 0;
  return (
    <g transform={`translate(${x} ${1500 + (1 - e) * 260}) scale(${(0.85 + 0.15 * e) * (0.9 + 0.1 * s) * (1 - appui * 0.09)})`} opacity={Math.min(1, e * 1.5) * s}>
      <rect x={-232} y={-116} width={464} height={250} fill={bord} />
      <rect x={-232} y={-132 + appui * 14} width={464} height={244} fill={fond} />
      <text textAnchor="middle" y={-14 + appui * 14} fontFamily={c.titre} fontSize={104} fill={texte}>{titre}</text>
      <text textAnchor="middle" y={62 + appui * 14} fontFamily={c.texte} fontWeight={700} fontSize={54} fill={texte}>{sous}</text>
    </g>
  );
};

const Pieces: React.FC<{f: number}> = ({f}) => {
  const t = f - tPris - 5;
  if (t < 0 || f >= t2) return null;
  return (
    <g transform={`translate(640 ${solY(21) - 120})`}>
      {Array.from({length: 34}, (_, i) => {
        const vx = alea('px' + i, -15, 13);
        const vy = alea('py' + i, -30, -10);
        let y = vy * t + 0.95 * t * t;
        const solRel = 104;
        if (y > solRel) y = solRel - Math.abs(Math.sin((t - i * 0.3) * 0.35)) * Math.max(0, 40 - t * 1.6);
        const x = vx * Math.min(t, 24);
        return (
          <g key={i} transform={`translate(${Math.max(-540, Math.min(270, x))} ${y})`}>
            <ellipse rx={20 * Math.max(0.25, Math.abs(Math.cos(t * 0.3 + i)))} ry={20} fill={c.ocre} stroke={c.ocreFonce} strokeWidth={5} />
          </g>
        );
      })}
    </g>
  );
};

const Parachute: React.FC<{o: number; f: number}> = ({o, f}) => (
  <g transform={`translate(4 -214) rotate(${Math.sin(f / 9) * 5}) scale(${0.25 + o * 0.75} ${o})`}>
    {[-170, -60, 60, 170].map((x) => (
      <line key={x} x1={x * 0.12} y1={0} x2={x} y2={-190} stroke={c.ivoire} strokeWidth={5} />
    ))}
    {[0, 1, 2, 3].map((i) => (
      <path key={i} d={`M${-210 + i * 105} -180 q52 -36 105 0 C${-105 + i * 105 - (i - 1.5) * 24} -300 ${(i - 1) * 30} -350 0 -352 C${(i - 2) * 30} -350 ${-210 + i * 105 - (i - 1.5) * 24} -300 ${-210 + i * 105} -180z`} fill={i % 2 ? c.ivoire : c.brique} />
    ))}
  </g>
);

const Ameliorations: React.FC<{f: number}> = ({f}) => {
  const a = tToile + 10;
  if (f < a) return null;
  const items: [string, React.ReactNode][] = [
    ['Sac plus grand', <path key="s" d="M0 -40 C-20 -30 -46 -6 -44 18 C-40 46 40 46 44 18 C46 -6 20 -30 0 -40z M-14 -44 h28 l-8 12 h-12z" fill={c.laiton} />],
    ['Pas feutrés', <path key="p" d="M-44 -20 h34 l8 22 38 10 q12 4 10 22 h-90z" fill={c.menthe} />],
    ['Parachute rapide', <path key="t" d="M-48 0 a48 44 0 0 1 96 0 l-44 40 h-8z" fill={c.brique} />],
  ];
  return (
    <g>
      {items.map(([nom, icone], i) => {
        const e = ressort(f, a + i * 7);
        return (
          <g key={nom} transform={`translate(${200 + i * 340} ${1590 + (1 - e) * 220}) scale(${0.7 + e * 0.3})`} opacity={Math.min(1, e * 1.4)}>
            <path d="M-158 -120 h316 v220 h-316z" fill={c.ivoire} />
            <path d="M-158 90 h316 v16 h-316z" fill={c.laiton} />
            <g transform={`translate(0 -42) rotate(${Math.sin(f / 10 + i) * 4})`}>{icone}</g>
            <text textAnchor="middle" y={60} fontFamily={c.texte} fontWeight={700} fontSize={47} fill={c.encre}>{nom}</text>
          </g>
        );
      })}
    </g>
  );
};

/** Écran final : les portes de l'ascenseur se ferment. */
const Portes: React.FC<{f: number}> = ({f}) => {
  if (f < tFin) return null;
  const o = va(f, tFin, tFin + 11, 0, 1, courbes.entree);
  const choc = f > tFin + 11 ? Math.sin((f - tFin - 11) * 1.6) * va(f, tFin + 11, tFin + 22, 9, 0) : 0;
  const lignes = (sens: number) => (
    <g stroke={c.laiton} strokeWidth={9} fill="none">
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} d={`M0 ${520 + i * 74} L${sens * (540 - i * 0)} ${160 + i * 74}`} opacity={0.9 - i * 0.14} />
      ))}
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={'b' + i} d={`M0 ${1400 - i * 74 + 70} L${sens * 540} ${1760 - i * 74 + 70}`} opacity={0.9 - i * 0.14} />
      ))}
    </g>
  );
  const t1 = ressort(f, tFin + 14, ressorts.vif);
  const t2b = ressort(f, tFin + 18, ressorts.vif);
  const t3 = ressort(f, tFin + 21, ressorts.sec);
  const respire = 1 + Math.sin(f / 16) * 0.006;
  return (
    <g>
      <g transform={`translate(${540 - (1 - o) * 560 + choc} 0)`}>
        <rect x={-560} width={560} height={H} fill={c.brique} />
        {lignes(-1)}
        <rect x={-8} width={8} height={H} fill={c.briqueFonce} />
      </g>
      <g transform={`translate(${540 + (1 - o) * 560 - choc} 0)`}>
        <rect width={560} height={H} fill={c.brique} />
        {lignes(1)}
        <rect width={8} height={H} fill={c.briqueFonce} />
      </g>
      <g transform={`translate(540 960) scale(${respire})`} textAnchor="middle" fontFamily={c.titre} fill={c.ivoire}>
        <text y={-60 + (1 - t1) * 90} fontSize={206} opacity={Math.min(1, t1 * 1.4)}>Dernier</text>
        <text y={168 + (1 - t2b) * 90} fontSize={206} opacity={Math.min(1, t2b * 1.4)}>Étage</text>
        <g opacity={Math.min(1, t3 * 1.4)} transform={`translate(0 ${(1 - t3) * 50})`} fontFamily={c.texte} fontWeight={700} fontSize={62}>
          <text y={286}>Saute maintenant,</text>
          <text y={354}>ou tente un étage de plus.</text>
        </g>
      </g>
    </g>
  );
};

/* ---------- Composition ---------- */
export const DernierEtage: React.FC = () => {
  const f = useCurrentFrame();
  const e = etat(f);
  const anterieur = etat(Math.max(0, f - 5));
  // la caméra suit avec un léger retard, puis se décale vers la ville au moment du saut
  const camN = f >= t2 && f < tReprise + 6 ? 20 : (e.n + anterieur.n) / 2;
  const camX = f >= tBord - 10 ? -va(f, tBord - 10, tToile + 18, 0, 800, courbes.double) : 0;
  const derive = Math.sin(f / 22) * 5;
  const choc = f >= tPris && f < tPris + 16 ? Math.sin(f * 2.7) * va(f, tPris, tPris + 16, 18, 0) : 0;
  const zoom = 1 + va(f, tChoix - 4, tMonte, 0, 0.06) * (f < tMonte + 6 ? 1 : 0) + (f >= tMonte + 6 ? va(f, tMonte + 6, tMonte + 16, 0.06, 0) : 0) + (f >= tPris && f < t2 ? va(f, tPris, tFinPris, 0, 0.07, courbes.sortie) : 0);
  const saut = e.mode === 'saute' ? -Math.sin(e.u * Math.PI * 0.6) * 120 : e.mode === 'vole' ? -114 * va(f, tToile, tToile + 10, 1, 0) : 0;
  const x = e.x;
  const y = solY(e.n) + saut;
  const dir = e.mode === 'grimpe' ? 1 : e.x1 < e.x0 || (e.mode === 'cache') || e.mode === 'pris' ? -1 : 1;
  const phase = e.mode === 'grimpe' ? e.u * Math.PI * 5 : Math.abs(e.x - e.x0) / 34;
  const camY = -solY(camN) + SOL;

  const alarme = f >= tPris && f < t2 ? 0.55 + 0.45 * Math.sin((f - tPris) * 0.55) : 0;

  // garde du 19e : il éclaire la salle puis repart
  const g19a = tCache - 6;
  const g19 = {x: va(f, g19a, g19a + 12, 200, 262), sort: va(f, tSort - 9, tSort + 2, 0, 1)};
  const montre19 = f >= g19a - 2 && f < tSort + 3;
  const montre21 = f >= tPris - 9 && f < t2;

  const volet = va(f, t2 - 5, t2, 0, 1, courbes.entree) * (f < t2 ? 1 : 0) + (f >= t2 ? va(f, tReprise - 2, tReprise + 6, 1, 0, courbes.sortie) : 0);

  const rate = ressort(f, tPris + 12, ressorts.vif);
  const rateSort = va(f, t2 - 6, t2 - 1, 1, 0, courbes.entree);

  return (
    <AbsoluteFill style={{background: c.cielHaut}}>
      <Scene>
        <Ville dx={camX + derive} dy={(camN - 18) * 90} />
        <g transform={`translate(540 ${SOL - 150}) scale(${zoom}) translate(-540 ${-(SOL - 150)})`}>
          <g transform={`translate(${camX + derive + choc} ${camY + choc * 0.6})`}>
            {[16, 17, 18, 19, 20, 21, 22, 23, 24].map((n) => (Math.abs(n - camN) < 4 ? <Piece key={n} n={n} f={f} alarme={alarme} /> : null))}
            {[16, 17, 18, 19, 20, 21, 22, 23].map((n) => (Math.abs(n - camN) < 4 ? <Echelle key={n} n={n} x={n % 2 === 0 ? ECH_D : ECH_G} /> : null))}
            {butins.map((_, i) => (Math.abs(butins[i].n - camN) < 3 ? <Butin key={i} i={i} f={f} /> : null))}
            {/* diamant du 21e, jamais atteint */}
            {(
              <g transform={`translate(254 ${solY(21) - 134 + Math.sin(f / 6) * 5})`}>
                <circle r={70} fill={c.ivoire} opacity={0.22 + Math.sin(f / 4) * 0.08} />
                <path d="M-44 -14 L-24 -40 H24 L44 -14 L0 40z" fill="#BFEAF2" />
                <path d="M-44 -14 H44 L0 40z M-24 -40 L-14 -14 L0 40 L14 -14 L24 -40" fill="none" stroke="#5AA7BA" strokeWidth={5} />
              </g>
            )}
            {montre19 && (
              <Garde x={g19.x - g19.sort * 60} n={19} dir={g19.sort > 0.05 ? -1 : 1} phase={f / 3} marche ouverture={va(f, g19a, g19a + 8, 0.2, 1) * (1 - g19.sort)} angle={Math.sin((f - g19a) / 5) * 4} portee={515 - g19.x - 30} opacite={va(f, g19a - 2, g19a + 3, 0, 1) * (1 - g19.sort ** 3)} />
            )}
            {montre21 && (
              <Garde x={va(f, tPris - 9, tPris + 1, 440, 400)} n={21} dir={1} phase={f / 3} marche={f < tPris} ouverture={va(f, tPris - 9, tPris, 0.2, 1, courbes.sortie)} angle={2} opacite={va(f, tPris - 9, tPris - 5, 0, 1)} />
            )}
            <g transform={`translate(${x} ${y})`}>
              {e.mode === 'vole' && <Parachute o={ressort(f, tToile, ressorts.mou)} f={f} />}
              <g transform={`scale(${dir} 1) rotate(${e.mode === 'saute' ? 18 * Math.sin(e.u * Math.PI) : e.mode === 'vole' ? Math.sin(f / 9) * 5 : 0})`}>
                <Voleur phase={phase} dir={dir} mode={e.mode} sac={tailleSac(f)} f={f} sansSac={e.mode === 'pris' && f > tPris + 5} />
              </g>
              {e.mode === 'pris' && (
                <text y={-268} textAnchor="middle" fontFamily={c.titre} fontSize={130} fill={c.ocre} transform={`scale(${ressort(f, tPris, ressorts.mou)})`}>!</text>
              )}
            </g>
            {/* colonne derrière laquelle il se cache */}
            {Math.abs(19 - camN) < 3 && (
              <g transform={`translate(560 ${solY(19)})`}>
                <rect x={-44} y={-FH + 36} width={88} height={FH - 36} fill={c.menthe} opacity={1} />
                <rect x={-44} y={-FH + 36} width={26} height={FH - 36} fill={c.mentheFonce} />
                <rect x={-62} y={-26} width={124} height={26} fill={c.mentheFonce} />
                <rect x={-62} y={-FH + 36} width={124} height={26} fill={c.mentheFonce} />
              </g>
            )}
            <Pieces f={f} />
            <Mur />
            <Rideau f={f} />
            {butins.map((b, i) => {
              if (f < prise[i] || f > prise[i] + 22) return null;
              const m = va(f, prise[i], prise[i] + 22, 0, 1, courbes.sortie);
              return (
                <text key={i} x={b.x} y={solY(b.n) - 240 - m * 70} textAnchor="middle" fontFamily={c.titre} fontSize={84} fill={c.encre} stroke={c.ivoire} strokeWidth={16} strokeLinejoin="round" paintOrder="stroke" opacity={1 - m ** 4}>
                  +{b.valeur} €
                </text>
              );
            })}
          </g>
        </g>
        {/* bas d'écran assombri pour lire les choix */}
        <defs>
          <linearGradient id="bas" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={c.mur} stopOpacity={0} />
            <stop offset="0.45" stopColor={c.mur} stopOpacity={0.88} />
            <stop offset="1" stopColor={c.mur} stopOpacity={0.96} />
          </linearGradient>
        </defs>
        <rect y={1230} width={L} height={690} fill="url(#bas)" />
        {f >= tPris && f < t2 && <rect y={1262} width={L} height={660} fill={c.mur} opacity={0.72 * Math.min(1, rate) * rateSort} />}
        <Cadran n={f >= tToile ? 20 : e.n} f={f} />
        <Compteur f={f} />
        <Plaque f={f} a={tChoix} z={tMonte + 6} tap={TAP_MONTER} x={286} titre="Monter" sous="gagner 640 € de plus" fond={c.brique} bord={c.briqueFonce} texte={c.ivoire} />
        <Plaque f={f} a={tChoix + 5} z={tMonte + 6} tap={-1} x={794} titre="Sauter" sous="garder 560 €" fond={c.menthe} bord={c.mentheFonce} texte={c.encre} />
        <Plaque f={f} a={tReprise + 2} z={TAP_SAUTER + 12} tap={-1} x={286} titre="Monter" sous="gagner 640 € de plus" fond={c.brique} bord={c.briqueFonce} texte={c.ivoire} />
        <Plaque f={f} a={tReprise + 5} z={TAP_SAUTER + 12} tap={TAP_SAUTER} x={794} titre="Sauter" sous="garder 560 €" fond={c.menthe} bord={c.mentheFonce} texte={c.encre} />
        <Doigt f={f} a={TAP_MONTER} x={286} y={1590} couleur={c.ivoire} />
        <Doigt f={f} a={TAP_SAUTER} x={794} y={1590} couleur={c.ivoire} />
        {f >= tPris + 12 && f < t2 && (
          <g transform={`translate(540 ${1470 + (1 - rate) * 160}) scale(${0.8 + rate * 0.2})`} opacity={Math.min(1, rate * 1.5) * rateSort} textAnchor="middle" fontFamily={c.titre} fontSize={150} fill={c.ivoire}>
            <text>Un étage</text>
            <text y={150}>de trop.</text>
          </g>
        )}
        {f >= tToile + 2 && (
          <g textAnchor="middle" transform={`translate(540 ${1346 + (1 - ressort(f, tToile + 2)) * 80})`} opacity={Math.min(1, ressort(f, tToile + 2) * 1.4)}>
            <text fontFamily={c.titre} fontSize={92} fill={c.ivoire}>Butin sauvé</text>
            <text y={78} fontFamily={c.texte} fontWeight={700} fontSize={56} fill={c.ocre}>De quoi t'améliorer</text>
          </g>
        )}
        <Ameliorations f={f} />
        {volet > 0 && <rect y={H * (f < t2 ? 1 - volet : 0)} width={L} height={H * volet} fill={c.encre} />}
        {f >= t2 - 2 && f < tReprise + 4 && (
          <g textAnchor="middle" fill={c.ivoire} transform={`translate(540 ${940 + (1 - ressort(f, t2 - 2)) * 120 - va(f, tReprise - 3, tReprise + 4, 0, 500, courbes.entree)})`} opacity={Math.min(1, ressort(f, t2 - 2) * 1.5) * va(f, tReprise - 3, tReprise + 3, 1, 0)}>
            <text fontFamily={c.titre} fontSize={136}>Nouvelle</text>
            <text y={136} fontFamily={c.titre} fontSize={136}>partie</text>
            <text y={236} fontFamily={c.texte} fontWeight={700} fontSize={62} fill={c.ocre}>Étage 20, 560 € en poche</text>
          </g>
        )}
        <Portes f={f} />
      </Scene>
      <Finition teinte="#04121D" />

      <Son a={0} nom="ambiance-nuit" volume={0.35} />
      {pas.filter((p) => p.mode === 'court').flatMap((p) => Array.from({length: Math.floor((p.b - p.a) / 6)}, (_, i) => <Son key={`p${p.a}-${i}`} a={p.a + i * 6} nom="pas" volume={0.3} vitesse={i % 2 ? 1 : 1.12} />))}
      {pas.filter((p) => p.mode === 'grimpe').flatMap((p) => Array.from({length: 4}, (_, i) => <Son key={`g${p.a}-${i}`} a={p.a + i * 4} nom="barreau" volume={0.35} vitesse={1 + i * 0.07} />))}
      {prise.map((p, i) => <Son key={'b' + i} a={p} nom="piece" volume={0.6} vitesse={1 + i * 0.12} />)}
      <Son a={tCache - 4} nom="lampe" volume={0.5} />
      <Son a={tChoix} nom="tension" volume={0.55} />
      <Son a={TAP_MONTER} nom="appui" />
      <Son a={tPris - 1} nom="alarme" volume={0.5} />
      <Son a={tPris + 5} nom="pieces-tombent" volume={0.7} />
      <Son a={TAP_SAUTER} nom="appui" />
      <Son a={t2 - 5} nom="souffle" volume={0.5} />
      <Son a={tBord} nom="souffle" volume={0.7} />
      <Son a={tToile} nom="toile" volume={0.8} />
      {[0, 1, 2].map((i) => <Son key={'a' + i} a={tToile + 10 + i * 7} nom="piece" volume={0.45} vitesse={1 + i * 0.15} />)}
      <Son a={tFin + 10} nom="porte" volume={0.9} />
      <Son a={tFin + 14} nom="fin-etage" volume={0.6} />
    </AbsoluteFill>
  );
};

export const reperesEtage = {choix: tChoix + 25, tapMonter: TAP_MONTER, etage21: t21, pris: tPris + 24, tapSauter: TAP_SAUTER, vol: tToile + 34, fin: tFin + 45, cache: tSort - 14};
