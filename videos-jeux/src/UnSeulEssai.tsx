import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {Doigt, Finition, Scene, Son, alea, ressort, va} from './outils';
import {H, L, courbes, essai as c, ressorts} from './theme';

/* ---------- Parcours : le même pour tout le monde ---------- */
const PAS_Y = 270;
const SOL = 1290;
const plateformes = [
  {x: 540, l: 300, bouge: 0},
  {x: 820, l: 210, bouge: 0},
  {x: 520, l: 200, bouge: 70},
  {x: 250, l: 200, bouge: 0},
  {x: 560, l: 180, bouge: 0},
  {x: 830, l: 180, bouge: 60},
  {x: 540, l: 170, bouge: 0},
  {x: 260, l: 170, bouge: 0},
  {x: 540, l: 160, bouge: 60},
  {x: 830, l: 210, bouge: 0},
];
const ARRIVEE = 9;
const scies = [
  {x: 715, y: -1175, r: 54},
  {x: 392, y: -1700, r: 50},
];
const px = (i: number, f: number) => plateformes[i].x + Math.sin(f / 13 + i) * plateformes[i].bouge;
const py = (i: number) => -i * PAS_Y;

/* ---------- Temps ---------- */
const DEPART = 54;
const CYCLE = 17;
const VOL = 12;
const tSaut = (k: number) => DEPART + k * CYCLE; // départ du saut k vers k+1
const tRate = tSaut(8) + 6; // petit temps d'hésitation avant le dernier saut
const tBord = tRate + VOL + 2;
const tChute = tBord + 24;
const tSol = tChute + 16;
const tRevue = tSol + 34; // début de la vue d'ensemble
const tCourse = tRevue + 16;
const RAPIDE = 9;
const tFinCourse = tCourse + RAPIDE * 9 + 14;
const tFin = tFinCourse + 50;
export const DUREE_ESSAI = tFin + 70;

type Pose = {x: number; y: number; ex: number; ey: number; rot: number; auSol: boolean; score: number};

const parabole = (u: number, x0: number, y0: number, x1: number, y1: number, h: number) => ({
  x: x0 + (x1 - x0) * u,
  y: y0 + (y1 - y0) * u - 4 * h * u * (1 - u),
});

/** Le joueur, pendant son seul essai. */
const poseJoueur = (f: number): Pose => {
  const respire = Math.sin(f / 7) * 0.025;
  if (f < DEPART - 5) return {x: px(0, f), y: 0, ex: 1 + respire, ey: 1 - respire, rot: 0, auSol: true, score: 0};
  if (f >= tChute) {
    const u = va(f, tChute, tSol + 14, 0, 1, courbes.chute);
    return {x: px(9, f) - 118 - u * 70, y: py(9) + u * 1500, ex: 0.9, ey: 1.14, rot: -u * 300 - 30, auSol: false, score: 97};
  }
  if (f >= tBord) {
    const u = va(f, tBord, tChute, 0, 1, courbes.entree);
    return {x: px(9, f) - 106 - u * 12, y: py(9), ex: 1, ey: 1, rot: Math.sin((f - tBord) * 0.75) * (8 + u * 10) - u * 20, auSol: true, score: 97};
  }
  const k = Math.min(8, Math.floor((f - DEPART) / CYCLE));
  const d = k === 8 ? tRate : tSaut(Math.max(0, k));
  if (f < d || k < 0) {
    const prep = va(f, d - 6, d, 0, 1);
    const i = Math.max(0, k);
    return {x: px(i, f), y: py(i), ex: 1 + prep * 0.22, ey: 1 - prep * 0.26, rot: 0, auSol: true, score: Math.round((i / 9) * 100)};
  }
  const duree = k === 8 ? VOL + 2 : VOL;
  if (f < d + duree) {
    const u = (f - d) / duree;
    const cible = k === 8 ? px(9, d + duree) - 106 : px(k + 1, d + duree);
    const p = parabole(u, px(k, d), py(k), cible, py(k + 1), k === 8 ? 96 : 130);
    const et = Math.sin(u * Math.PI);
    return {...p, ex: 1 - et * 0.1, ey: 1 + et * 0.16, rot: (cible > px(k, d) ? 1 : -1) * Math.sin(u * Math.PI) * 16, auSol: false, score: Math.round(((k + u) / 9) * 100) - (k === 8 ? Math.round(u * 3) : 0)};
  }
  const i = k + 1;
  const att = f - d - duree;
  const suivant = i === 8 ? tRate : tSaut(i);
  const choc = Math.exp(-att / 2) * 0.3;
  const prep = va(f, suivant - 4, suivant, 0, 1) * 0.24;
  return {x: px(i, f), y: py(i), ex: 1 + choc + prep, ey: 1 - choc - prep, rot: 0, auSol: true, score: Math.round((i / 9) * 100)};
};

/* ---------- Les amis, rejoués ensemble ---------- */
const amis = [
  {nom: 'Léa', couleur: c.violet, chute: 3, score: 38, cote: 1, decal: 3, voie: -24},
  {nom: 'Karim', couleur: c.cyan, chute: 5, score: 61, cote: -1, decal: 0, voie: 24},
  {nom: 'Inès', couleur: c.vert, chute: 7, score: 83, cote: 1, decal: 5, voie: -48},
  {nom: 'Toi', couleur: c.rouge, chute: 8, score: 97, cote: -1, decal: 1, voie: 0},
];
const FIGE = 60; // position figée des plateformes mobiles en vue d'ensemble
const poseFantome = (a: (typeof amis)[number], f: number) => {
  const d = tCourse + a.decal;
  const t = Math.max(0, f - d);
  const k = Math.floor(t / RAPIDE);
  const u = (t % RAPIDE) / RAPIDE;
  const tTombe = d + a.chute * RAPIDE;
  if (k < a.chute) {
    const p = parabole(u, px(k, FIGE), py(k), px(k + 1, FIGE), py(k + 1), 130);
    return {...p, rot: 0, tombe: -1, tTombe};
  }
  const dep = {x: px(a.chute, FIGE), y: py(a.chute)};
  const but = {x: px(a.chute + 1, FIGE), y: py(a.chute + 1)};
  const point = a.chute === 8 ? {x: but.x - 112, y: but.y - 6} : {x: dep.x + (but.x - dep.x) * 0.62, y: dep.y - PAS_Y * 0.62};
  const v = va(f, tTombe, tTombe + 8, 0, 1, courbes.sortie);
  const p = parabole(v, dep.x, dep.y, point.x, point.y, 70);
  return {...p, rot: v * 160, tombe: f - tTombe - 7, tTombe};
};
const trace = (a: (typeof amis)[number], f: number) => {
  let d = `M${px(0, FIGE) + a.voie} -50`;
  for (let g = tCourse + a.decal; g <= Math.min(f, tCourse + a.decal + a.chute * RAPIDE + 8); g += 1) {
    const p = poseFantome(a, g);
    d += ` L${(p.x + a.voie).toFixed(1)} ${(p.y - 50).toFixed(1)}`;
  }
  return d;
};

/* ---------- Dessin ---------- */
const Bonhomme: React.FC<{couleur: string; ex?: number; ey?: number; rot?: number; f: number; peur?: boolean; mort?: boolean; vx?: number}> = ({couleur, ex = 1, ey = 1, rot = 0, f, peur, mort, vx = 0}) => {
  const cligne = f % 74 < 4 ? 0.12 : 1;
  return (
    <g transform={`rotate(${rot} 0 -60) scale(${ex} ${ey})`}>
      <g stroke={c.encre} strokeWidth={15} strokeLinecap="round">
        <line x1={-20} y1={-24} x2={-22} y2={-7} />
        <line x1={20} y1={-24} x2={22} y2={-7} />
        <line x1={-46} y1={-66} x2={peur ? -82 : -62} y2={peur ? -112 + Math.sin(f * 1.5) * 12 : -44} />
        <line x1={46} y1={-66} x2={peur ? 82 : 62} y2={peur ? -112 - Math.sin(f * 1.5) * 12 : -44} />
      </g>
      <rect x={-50} y={-134} width={100} height={118} rx={48} fill={couleur} stroke={c.encre} strokeWidth={10} />
      <path d="M-49 -104 h98" stroke={c.blanc} strokeWidth={16} />
      <path d="M46 -108 l34 -10 -6 18 14 14 -40 -6z" fill={c.blanc} stroke={c.encre} strokeWidth={6} strokeLinejoin="round" />
      {mort ? (
        <g stroke={c.encre} strokeWidth={8} strokeLinecap="round">
          {[-18, 18].map((x) => <path key={x} d={`M${x - 9} -84 l18 18 M${x + 9} -84 l-18 18`} />)}
        </g>
      ) : (
        <g>
          <ellipse cx={-17 + vx} cy={-74} rx={peur ? 17 : 14} ry={(peur ? 19 : 16) * cligne} fill={c.blanc} stroke={c.encre} strokeWidth={5} />
          <ellipse cx={19 + vx} cy={-74} rx={peur ? 17 : 14} ry={(peur ? 19 : 16) * cligne} fill={c.blanc} stroke={c.encre} strokeWidth={5} />
          <circle cx={-14 + vx * 1.6} cy={-73} r={6 * cligne} fill={c.encre} />
          <circle cx={22 + vx * 1.6} cy={-73} r={6 * cligne} fill={c.encre} />
        </g>
      )}
      {peur && <ellipse cx={2} cy={-42} rx={9} ry={11} fill={c.encre} />}
    </g>
  );
};

const Plateforme: React.FC<{i: number; x: number; enfonce: number}> = ({i, x, enfonce}) => {
  const p = plateformes[i];
  const fini = i === ARRIVEE;
  return (
    <g transform={`translate(${x} ${py(i) + enfonce})`}>
      <rect x={-p.l / 2} y={0} width={p.l} height={86} rx={14} fill={c.encre} />
      <rect x={-p.l / 2 + 9} y={9} width={p.l - 18} height={24} rx={7} fill={fini ? c.vert : p.bouge ? c.rouge : c.blanc} />
      {p.bouge > 0 && (
        <g fill={c.blanc}>
          <path d={`M-22 50 l-20 11 20 11z`} />
          <path d={`M22 50 l20 11 -20 11z`} />
        </g>
      )}
      {!p.bouge && !fini && <circle cy={61} r={8} fill={c.blanc} opacity={0.5} />}
      {fini && (
        <g transform="translate(2 0)">
          <rect x={-6} y={-214} width={12} height={218} fill={c.encre} />
          <rect x={6} y={-210} width={112} height={76} fill={c.blanc} stroke={c.encre} strokeWidth={8} />
          {[0, 1, 2, 3, 4, 5].map((k) => (((k % 3) + Math.floor(k / 3)) % 2 === 0 ? <rect key={k} x={10 + (k % 3) * 35} y={-206 + Math.floor(k / 3) * 34} width={35} height={34} fill={c.encre} /> : null))}
        </g>
      )}
    </g>
  );
};

const Scie: React.FC<{x: number; y: number; r: number; f: number}> = ({x, y, r, f}) => (
  <g transform={`translate(${x} ${y}) rotate(${f * 14})`}>
    <path d={Array.from({length: 24}, (_, i) => { const a = (i / 24) * Math.PI * 2; const R = i % 2 ? r : r * 1.28; return `${i ? 'L' : 'M'}${Math.cos(a) * R} ${Math.sin(a) * R}`; }).join(' ') + 'z'} fill={c.blanc} stroke={c.encre} strokeWidth={9} strokeLinejoin="round" />
    <circle r={r * 0.36} fill={c.encre} />
    <circle cx={r * 0.62} r={6} fill={c.encre} />
  </g>
);

/** Le ticket : une seule entrée par jour. */
const Ticket: React.FC<{dechire?: number}> = ({dechire = 0}) => (
  <g>
    <g transform={`translate(${-dechire * 16} 0) rotate(${-dechire * 3})`}>
      <path d="M-420 -210 h590 v420 h-590 v-150 a60 60 0 0 0 0 -120z" fill={c.blanc} stroke={c.encre} strokeWidth={12} strokeLinejoin="round" />
      <text x={-108} y={-84} textAnchor="middle" fontFamily={c.texte} fontWeight={700} fontSize={43} fill={c.encre}>Dimanche 27 décembre</text>
      <text x={-98} y={46} textAnchor="middle" fontFamily={c.titre} fontSize={102} fill={c.rouge}>1 essai</text>
      <text x={-108} y={134} textAnchor="middle" fontFamily={c.texte} fontWeight={700} fontSize={43} fill={c.encre}>Le même pour tous</text>
    </g>
    <g transform={`translate(${dechire * 34} ${dechire * 44}) rotate(${dechire * 12} 170 210)`}>
      <path d="M170 -210 h250 v150 a60 60 0 0 0 0 120 v150 h-250z" fill={c.rouge} stroke={c.encre} strokeWidth={12} strokeLinejoin="round" />
      <path d="M170 -190 v380" stroke={c.blanc} strokeWidth={8} strokeDasharray="4 26" strokeLinecap="round" />
      <text x={286} y={42} textAnchor="middle" fontFamily={c.titre} fontSize={120} fill={c.blanc}>1</text>
    </g>
  </g>
);

const Nuage: React.FC<{x: number; y: number; s: number}> = ({x, y, s}) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M-120 40 a46 46 0 0 1 20 -88 a70 70 0 0 1 130 -18 a56 56 0 0 1 90 106z" fill={c.blanc} opacity={0.55} />
);

export const UnSeulEssai: React.FC = () => {
  const f = useCurrentFrame();
  const j = poseJoueur(f);
  const revue = va(f, tRevue, tRevue + 18, 0, 1, courbes.double);
  const final = f >= tFin;

  // caméra : moyenne des positions récentes, pour un suivi souple
  let suivi = 0;
  const N = 10;
  for (let i = 0; i < N; i++) suivi += Math.max(poseJoueur(Math.min(f, tChute) - i).y, py(9)) / N;
  const echelle = 1.22 - revue * 0.68;
  const cx = 540;
  const camY = (SOL - suivi * 1.22) * (1 - revue) + 1668 * revue;
  const secousse = f >= tSol && f < tSol + 14 ? Math.sin(f * 2.6) * va(f, tSol, tSol + 14, 22, 0) : 0;
  const zoomBord = f >= tBord && f < tRevue + 18 ? va(f, tBord, tChute, 0, 0.12) * (1 - revue) * (f > tChute ? va(f, tChute, tSol, 1, 0) : 1) : 0;

  const tTicketSort = 38;
  const ticket = ressort(f, 0, ressorts.vif);
  const ticketPart = va(f, tTicketSort, tTicketSort + 10, 0, 1, courbes.entree);
  const score = f < tRevue ? j.score : 97;
  const montreRate = f >= tSol + 1 && f < tRevue + 6;
  const rate = ressort(f, tSol + 1, ressorts.vif);
  const rateSort = va(f, tRevue, tRevue + 6, 1, 0, courbes.entree);
  const vx = plateformes[Math.min(9, Math.floor(j.score / 11.2) + 1)].x > j.x ? 5 : -5;
  const deriveFond = Math.sin(f / 40) * 14;

  return (
    <AbsoluteFill style={{background: c.fond}}>
      <Scene>
        <rect width={L} height={H} fill={c.fond} />
        {/* rayons */}
        <g transform={`translate(540 ${1900}) rotate(${f * 0.08})`} fill={c.fondChiffre} opacity={0.42}>
          {Array.from({length: 14}, (_, i) => (
            <path key={i} d="M0 0 L-150 -2600 L150 -2600z" transform={`rotate(${(i / 14) * 360})`} />
          ))}
        </g>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <Nuage key={i} x={alea('nx' + i, 60, 1020) + deriveFond * (i % 2 ? 1 : -1)} y={((alea('ny' + i, 0, 1) * 2300 + i * 330 - suivi * 0.32) % 2400) - 200} s={alea('ns' + i, 0.7, 1.25)} />
        ))}
        {/* chiffre géant : la progression */}
        {revue < 1 && (
          <text x={540} y={960} textAnchor="middle" fontFamily={c.titre} fontSize={430} fill={c.chiffre} opacity={0.8 * (1 - revue) * va(f, tTicketSort, tTicketSort + 10, 0, 1)}>
            {score}
          </text>
        )}

        <g transform={`translate(${cx + secousse} ${camY}) scale(${echelle}) translate(${-540} 0)`}>
          <g transform={`translate(${830 - 0} ${py(9)}) scale(${1 + zoomBord}) translate(${-830} ${-py(9)})`}>
            {plateformes.map((p, i) => {
              const xx = revue > 0 ? px(i, f) * (1 - revue) + px(i, FIGE) * revue : px(i, f);
              const dessus = j.auSol && Math.abs(j.y - py(i)) < 2 && revue === 0;
              const enf = dessus ? (1 - Math.min(1, j.ey)) * 34 : 0;
              return <Plateforme key={i} i={i} x={xx} enfonce={enf} />;
            })}
            {scies.map((s, i) => <Scie key={i} {...s} f={f} />)}
            {/* essai du joueur */}
            {revue === 0 && f < tSol + 14 && (
              <g transform={`translate(${j.x} ${j.y + (j.auSol ? (1 - Math.min(1, j.ey)) * 34 : 0)})`}>
                {!j.auSol && f < tChute && <ellipse cx={0} cy={26} rx={22} ry={8} fill={c.encre} opacity={0.18} />}
                <Bonhomme couleur={c.rouge} ex={j.ex} ey={j.ey} rot={j.rot} f={f} peur={f >= tBord} vx={f >= tBord ? -5 : vx} />
              </g>
            )}
            {/* poussière à chaque réception */}
            {Array.from({length: 8}, (_, k) => {
              const t = f - tSaut(k) - VOL;
              if (t < 0 || t > 12 || revue > 0) return null;
              const u = va(t, 0, 12, 0, 1, courbes.sortie);
              return [-1, 1].map((s) => (
                <circle key={k + '' + s} cx={px(k + 1, tSaut(k) + VOL) + s * (50 + u * 60)} cy={py(k + 1) - 12 - u * 16} r={18 * (1 - u)} fill={c.blanc} stroke={c.encre} strokeWidth={5 * (1 - u)} />
              ));
            })}
            {/* les amis, tous en même temps */}
            {revue > 0 && !final && amis.map((a) => <path key={'t' + a.nom} d={trace(a, f)} fill="none" stroke={a.couleur} strokeWidth={13} strokeDasharray="2 27" strokeLinecap="round" />)}
            {revue > 0 && !final &&
              amis.map((a) => {
                const p = poseFantome(a, f);
                const etiq = p.tombe >= 0 ? ressort(f, p.tTombe + 7, ressorts.vif) : 0;
                const apparait = ressort(f, tRevue + 6 + a.decal, ressorts.vif);
                const cote = a.cote;
                return (
                  <g key={a.nom} transform={`translate(${p.x} ${p.y})`}>
                    <g transform={`scale(${(p.tombe >= 0 ? 0.92 : 1) * apparait})`}>
                      <Bonhomme couleur={a.couleur} f={f} rot={p.tombe >= 0 ? 12 * cote : p.rot * 0.1} mort={p.tombe >= 0} />
                    </g>
                    {etiq > 0 && (
                      <g transform={`translate(${cote * (a.nom === 'Toi' ? 296 : 335)} -70) scale(${etiq * (a.nom === 'Toi' ? 1.12 : 1)})`}>
                        <rect x={-206} y={-66} width={412} height={132} rx={66} fill={a.couleur} stroke={c.encre} strokeWidth={10} />
                        <text textAnchor="middle" y={22} fontFamily={c.texte} fontWeight={700} fontSize={64} fill={c.blanc}>{a.nom} {a.score} %</text>
                      </g>
                    )}
                  </g>
                );
              })}
          </g>
        </g>

        {/* interface */}
        {f > tTicketSort + 6 && revue < 1 && (
          <g transform={`translate(540 ${190 - (1 - ressort(f, tTicketSort + 6, ressorts.vif)) * 300 - revue * 340})`}>
            <rect x={-280} y={-66} width={560} height={132} rx={66} fill={c.encre} />
            <circle cx={-214} r={44} fill={c.rouge} />
            <text x={-214} y={20} textAnchor="middle" fontFamily={c.titre} fontSize={52} fill={c.blanc}>{f >= tSol ? 0 : 1}</text>
            <text x={34} y={20} textAnchor="middle" fontFamily={c.texte} fontWeight={700} fontSize={58} fill={c.blanc}>essai restant</text>
          </g>
        )}
        {Array.from({length: 9}, (_, k) => (
          <Doigt key={k} f={f} a={k === 8 ? tRate : tSaut(k)} x={540} y={1730} couleur={c.encre} avance={5} />
        ))}
        {f >= 0 && ticketPart < 1 && (
          <g transform={`translate(540 ${820 + (1 - ticket) * -900 - ticketPart * 1200}) rotate(${-6 + (1 - ticket) * -22 + Math.sin(f / 9) * 1.2}) scale(${0.9 + 0.1 * ticket})`}>
            <Ticket />
          </g>
        )}
        {montreRate && (
          <g transform={`translate(540 ${860 + (1 - rate) * 200}) scale(${0.7 + rate * 0.3}) rotate(${-4})`} opacity={rateSort} textAnchor="middle">
            <rect x={-470} y={-250} width={940} height={440} rx={40} fill={c.encre} />
            <text y={-10} fontFamily={c.titre} fontSize={250} fill={c.fond}>97 %</text>
            <text y={118} fontFamily={c.texte} fontWeight={700} fontSize={76} fill={c.blanc}>Raté de 12 cm</text>
          </g>
        )}
        {f >= tRevue + 8 && !final && (
          <g textAnchor="middle" transform={`translate(540 ${168 - (1 - ressort(f, tRevue + 8, ressorts.sec)) * 260})`}>
            <text fontFamily={c.titre} fontSize={92} fill={c.encre}>Et tes amis ?</text>
          </g>
        )}
        {f >= tFinCourse && !final && (
          <g textAnchor="middle" transform={`translate(540 ${1822 + (1 - ressort(f, tFinCourse, ressorts.vif)) * 240})`}>
            <rect x={-500} y={-80} width={1000} height={136} rx={68} fill={c.encre} />
            <text y={8} fontFamily={c.texte} fontWeight={700} fontSize={56} fill={c.blanc}>1er sur 4. Prochain essai demain.</text>
          </g>
        )}
        {/* écran final : le ticket est déchiré */}
        {final && (() => {
          const o = va(f, tFin, tFin + 9, 0, 1, courbes.sortie);
          const e = ressort(f, tFin + 5, ressorts.vif);
          const d = ressort(f, tFin + 18, ressorts.mou);
          const t1 = ressort(f, tFin + 8, ressorts.vif);
          const t2 = ressort(f, tFin + 18, ressorts.sec);
          return (
            <g>
              <circle cx={540} cy={960} r={1150 * o} fill={c.rouge} />
              <g opacity={0.16} fill={c.encre} transform={`translate(540 960) rotate(${f * 0.15})`}>
                {Array.from({length: 12}, (_, i) => <path key={i} d={`M0 0 L-120 ${-1300 * o} L120 ${-1300 * o}z`} transform={`rotate(${i * 30})`} />)}
              </g>
              <g transform={`translate(540 ${1210 + (1 - e) * 700}) rotate(${-5 + Math.sin(f / 14)}) scale(0.96)`}>
                <Ticket dechire={d} />
              </g>
              <g textAnchor="middle" fontFamily={c.titre} fill={c.blanc} transform={`translate(540 ${640 - (1 - t1) * 140})`} opacity={Math.min(1, t1 * 1.4)}>
                <text y={-110} fontSize={186}>Un seul</text>
                <text y={88} fontSize={236}>essai</text>
              </g>
              <g textAnchor="middle" fontFamily={c.texte} fontWeight={700} fontSize={60} fill={c.blanc} transform={`translate(540 ${1580 + (1 - t2) * 70})`} opacity={Math.min(1, t2 * 1.4)}>
                <text>Un parcours par jour,</text>
                <text y={78}>le même pour tout le monde.</text>
              </g>
            </g>
          );
        })()}
      </Scene>
      <Finition teinte={c.encre} force={0.28} grain={0.13} />

      <Son a={0} nom="ambiance-vent" volume={0.4} />
      <Son a={0} nom="souffle" volume={0.5} />
      <Son a={6} nom="tampon" volume={0.7} />
      <Son a={tTicketSort} nom="souffle" volume={0.45} />
      {Array.from({length: 9}, (_, k) => <Son key={k} a={k === 8 ? tRate : tSaut(k)} nom="bond" volume={0.55} vitesse={1 + k * 0.055} />)}
      {Array.from({length: 8}, (_, k) => <Son key={'r' + k} a={tSaut(k) + VOL} nom="reception" volume={0.5} />)}
      <Son a={tBord} nom="vacille" volume={0.6} />
      <Son a={tChute} nom="chute" volume={0.6} />
      <Son a={tSol} nom="choc" volume={0.9} />
      <Son a={tRevue} nom="souffle" volume={0.6} />
      {Array.from({length: 9}, (_, k) => <Son key={'f' + k} a={tCourse + k * RAPIDE} nom="bond" volume={0.3} vitesse={1.3 + k * 0.05} />)}
      {amis.map((a) => <Son key={a.nom} a={tCourse + a.decal + a.chute * RAPIDE + 7} nom="pop" volume={0.75} vitesse={1 + a.chute * 0.06} />)}
      <Son a={tFinCourse} nom="piece" volume={0.5} />
      <Son a={tFin} nom="souffle" volume={0.7} />
      <Son a={tFin + 18} nom="dechire" volume={0.8} />
      <Son a={tFin + 8} nom="fin-essai" volume={0.6} />
    </AbsoluteFill>
  );
};

/** Contrôle : le joueur ne doit jamais toucher une scie pendant son essai. */
export const margeScies = () => {
  let min = Infinity;
  for (let f = 0; f < tBord; f++) {
    const p = poseJoueur(f);
    for (const s of scies) min = Math.min(min, Math.hypot(p.x - s.x, p.y - 75 - s.y) - s.r * 1.28 - 58);
  }
  return Math.round(min);
};

export const reperesEssai = {ticket: 16, saut: tSaut(3) + 7, bord: tBord + 14, rate: tSol + 20, revue: tCourse + 40, classement: tFinCourse + 24, fin: tFin + 45};
