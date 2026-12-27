import React from 'react';
import {Composition, registerRoot} from 'remotion';
import {DUREE_ETAGE, DernierEtage, reperesEtage} from './DernierEtage';
import {DUREE_TRI, TriInfernal, reperesTri} from './TriInfernal';
import {DUREE_ESSAI, UnSeulEssai, margeScies, reperesEssai} from './UnSeulEssai';
import {Polices} from './outils';
import {FPS, H, L} from './theme';

const avecPolices = (C: React.FC): React.FC => () => <Polices><C /></Polices>;
const Etage = avecPolices(DernierEtage);
const Essai = avecPolices(UnSeulEssai);
const Tri = avecPolices(TriInfernal);

const Racine: React.FC = () => (
  <>
    <Composition id="dernier-etage" component={Etage} durationInFrames={DUREE_ETAGE} fps={FPS} width={L} height={H} defaultProps={{reperes: reperesEtage}} />
    <Composition id="un-seul-essai" component={Essai} durationInFrames={DUREE_ESSAI} fps={FPS} width={L} height={H} defaultProps={{reperes: reperesEssai}} />
    <Composition id="tri-infernal" component={Tri} durationInFrames={DUREE_TRI} fps={FPS} width={L} height={H} defaultProps={{reperes: reperesTri}} />
  </>
);
if (margeScies() < 0) throw new Error(`Le personnage touche une scie (${margeScies()} px)`);
registerRoot(Racine);
