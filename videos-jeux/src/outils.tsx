import '@fontsource/limelight/400.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/bowlby-one/400.css';
import '@fontsource/rubik/500.css';
import '@fontsource/rubik/700.css';
import '@fontsource/rammetto-one/400.css';
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import React, {useEffect, useState} from 'react';
import {AbsoluteFill, Audio, Sequence, continueRender, delayRender, interpolate, random, spring, staticFile, useCurrentFrame} from 'remotion';
import {FPS, H, L, courbes, ressorts} from './theme';

/** Interpolation bornée, toujours avec une courbe. */
export const va = (f: number, a: number, b: number, x: number, y: number, courbe = courbes.double) =>
  interpolate(f, [a, b], [x, y], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: courbe});

export const ressort = (f: number, debut: number, config = ressorts.vif) =>
  f < debut ? 0 : spring({frame: f - debut, fps: FPS, config});

export const alea = (graine: string, min: number, max: number) => min + random(graine) * (max - min);

export const nombre = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');

const POLICES = ["400 40px 'Limelight'", "600 40px 'Barlow Condensed'", "700 40px 'Barlow Condensed'", "400 40px 'Bowlby One'", "500 40px 'Rubik'", "700 40px 'Rubik'", "400 40px 'Rammetto One'", "500 40px 'Fredoka'", "600 40px 'Fredoka'"];

export const Polices: React.FC<{children: React.ReactNode}> = ({children}) => {
  const [attente] = useState(() => delayRender('polices'));
  const [pret, setPret] = useState(false);
  useEffect(() => {
    Promise.all(POLICES.map((p) => document.fonts.load(p, 'Éàé€×'))).then(() => {
      setPret(true);
      continueRender(attente);
    });
  }, [attente]);
  return pret ? <>{children}</> : null;
};

/** Couche finale : vignette teintée et grain. */
export const Finition: React.FC<{teinte: string; force?: number; grain?: number}> = ({teinte, force = 0.45, grain = 0.16}) => {
  const f = useCurrentFrame();
  const pas = Math.floor(f / 2);
  return (
    <>
      <AbsoluteFill style={{background: `radial-gradient(ellipse 85% 75% at 50% 48%, transparent 55%, ${teinte} 135%)`, opacity: force}} />
      <AbsoluteFill
        style={{
          backgroundImage: `url(${staticFile('textures/grain.png')})`,
          backgroundPosition: `${Math.floor(alea('gx' + pas, 0, 512))}px ${Math.floor(alea('gy' + pas, 0, 512))}px`,
          mixBlendMode: 'overlay',
          opacity: grain,
        }}
      />
    </>
  );
};

export const Scene: React.FC<{children: React.ReactNode}> = ({children}) => (
  <svg width={L} height={H} viewBox={`0 0 ${L} ${H}`} style={{position: 'absolute', inset: 0}}>
    {children}
  </svg>
);

/** Appui du doigt : pastille qui se contracte puis onde. */
export const Doigt: React.FC<{f: number; a: number; x: number; y: number; couleur: string; avance?: number}> = ({f, a, x, y, couleur, avance = 8}) => {
  if (f < a - avance || f > a + 14) return null;
  const arrive = va(f, a - avance, a, 0, 1, courbes.sortie);
  const onde = va(f, a, a + 14, 0, 1, courbes.sortie);
  const presse = f < a ? 1.25 - 0.25 * arrive : 1 - 0.12 * (1 - onde);
  return (
    <g transform={`translate(${x} ${y + (1 - arrive) * 60})`}>
      <circle r={50 + onde * 80} fill="none" stroke={couleur} strokeWidth={10 * (1 - onde)} opacity={f >= a ? 1 - onde : 0} />
      <circle r={46 * presse} fill={couleur} opacity={0.55 * arrive * (1 - onde)} />
      <circle r={46 * presse} fill="none" stroke={couleur} strokeWidth={7} opacity={arrive * (1 - onde)} />
    </g>
  );
};

export const Son: React.FC<{a: number; nom: string; volume?: number; vitesse?: number}> = ({a, nom, volume = 0.7, vitesse = 1}) => (
  <Sequence from={Math.round(a)} layout="none">
    <Audio src={staticFile(`sons/${nom}.wav`)} volume={volume} playbackRate={vitesse} />
  </Sequence>
);
