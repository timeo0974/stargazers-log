import { ACESFilmicToneMapping, PCFShadowMap, Scene, WebGLRenderer } from 'three';
import { ChaseCamera } from './camera/chase.ts';
import { Input } from './core/input.ts';
import { Loop } from './core/loop.ts';
import { altitudeAt, distanceLeft } from './course/course.ts';
import { deg } from './course/maths.ts';
import { DT } from './physics/constants.ts';
import { noControls, SkierSim } from './physics/skier.ts';
import { Snapshot } from './physics/view.ts';
import { Atmosphere, DAWN } from './render/atmosphere.ts';
import { Flakes } from './render/flakes.ts';
import { buildFinish, buildMountains, buildNets, buildStart } from './render/scenery.ts';
import { bakeGround, bakeShade } from './render/shade.ts';
import { OUTFITS, SkierModel } from './render/skier-model.ts';
import { Spray } from './render/spray.ts';
import { buildTerrain } from './render/terrain.ts';
import { Tracks } from './render/tracks.ts';
import { Forest } from './render/trees.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const debug = params.has('debug') || location.hash === '#debug', manual = params.has('manual');
const touch = matchMedia('(pointer: coarse)').matches;
const Q = touch
  ? { ratio: 1.6, trees: 1700, near: 62, shade: 4096, spray: 420, aniso: 8 }
  : { ratio: 2, trees: 3200, near: 120, shade: 8192, spray: 1100, aniso: 16 };

const renderer = new WebGLRenderer({ canvas: $<HTMLCanvasElement>('vue'), antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
renderer.setPixelRatio(Math.min(devicePixelRatio, Number(params.get('ratio')) || Q.ratio));
renderer.toneMapping = ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;

const scene = new Scene(), sky = new Atmosphere(scene), chase = new ChaseCamera();
sky.set(DAWN);
if (matchMedia('(prefers-reduced-motion: reduce)').matches) chase.shake = 0;
renderer.toneMappingExposure = DAWN.exposure;

const sim = new SkierSim(), prev = new Snapshot().take(sim), curr = new Snapshot().take(sim), view = new Snapshot().take(sim);
const input = new Input($('vue'), $('stick'), $('pop')), idle = noControls();
const skier = new SkierModel(OUTFITS[0]), tracks = new Tracks(), spray = new Spray(Q.spray), flakes = new Flakes(touch ? 380 : 700);
let forest: Forest;

type Mode = 'menu' | 'run' | 'pause';
let mode: Mode = 'menu', noteUntil = 0, seenLandings = 0, frames = 0, fps = 0, fpsAt = 0;
let sticky = false;

/** Aide à la réception : réglage gardé d'une visite à l'autre, `?aide=0` pour la couper d'office. */
const store = { get: () => { try { return localStorage.getItem('offaxis.aide'); } catch { return null; } }, set: (v: string) => { try { localStorage.setItem('offaxis.aide', v); } catch { /* navigation privée */ } } };
function setAssist(on: boolean) {
  sim.assist = on;
  $('aider').setAttribute('aria-checked', String(on));
  $('aider').textContent = `Aide à la réception : ${on ? 'oui' : 'non'}`;
}

function note(text: string, seconds = 2.2) {
  $('note').textContent = text;
  $('note').classList.add('on');
  noteUntil = seconds;
}

function restart(go = true) {
  sim.reset(); tracks.reset(); spray.reset();
  seenLandings = 0;
  prev.take(sim); curr.take(sim); view.take(sim);
  chase.snap(view);
  flakes.cut();
  sticky = false;
  $('note').classList.remove('on');
  if (go) { sim.start(); show('run'); }
}

function show(m: Mode) {
  mode = m;
  $('menu').hidden = m === 'run';
  $('hud').hidden = m === 'menu';
  $('pause').hidden = $('pop').hidden = m !== 'run' || !touch;
  $('re').hidden = m !== 'pause';
  $('go').textContent = m === 'pause' ? 'Reprendre' : 'Descendre';
  $('sous').textContent = m === 'pause' ? 'Pause' : 'Phase 2 : sauts et rotations';
}

function tick(at: number) {
  if (mode !== 'run') return;
  prev.copy(curr);
  const c = input.sample(DT, at);
  sim.step(mode === 'run' ? c : idle);
  tracks.step(sim);
  spray.step(sim, DT);
  curr.take(sim);
  if (sim.landings !== seenLandings) {
    seenLandings = sim.landings;
    const j = sim.lastJump!;
    if (j.airTime > 1) note(`${j.airTime.toFixed(1).replace('.', ',')} s · ${j.distance.toFixed(0)} m`);
  }
  if (sim.finished && !sticky && sim.speed < 1.5) {
    sticky = true;
    note(`${sim.finishedAt.toFixed(1).replace('.', ',')} s · pointe ${(sim.maxSpeed * 3.6).toFixed(0)} km/h · ${touch ? 'touche l’écran' : 'R'} pour repartir`, 1e9);
  }
}

function draw(dt: number, alpha: number) {
  const live = mode === 'pause' ? 0 : dt;
  view.mix(prev, curr, alpha);
  if (live > 0) {
    chase.update(view, live, sim.landings, sim.lastJump?.impact ?? 0);
    skier.update(view, live, input.controls.steer);
    flakes.update(chase.cam.position, live, chase.cam.aspect);
    if (mode === 'run') spray.upload();
  }
  skier.root.updateMatrixWorld();
  sky.follow(view.pos);
  forest.update(chase.cam.position.z);
  renderer.render(scene, chase.cam);

  $('vit').textContent = (view.vel.length() * 3.6).toFixed(0);
  $('reste').textContent = distanceLeft(-view.pos.z).toFixed(0);
  $('alt').textContent = altitudeAt(view.pos.y).toFixed(0);
  if (noteUntil > 0 && (noteUntil -= live) <= 0) $('note').classList.remove('on');
  frames++;
  const now = performance.now();
  if (now - fpsAt > 500) { fps = (frames * 1000) / (now - fpsAt); frames = 0; fpsAt = now; }
  if (debug) {
    const j = sim.lastJump, d = (v: number) => deg(v).toFixed(0).padStart(4) + '°', k = sim.rot, up = !sim.grounded;
    // au sol, on garde affichés les chiffres du dernier saut
    const x = up ? { axis: k.axis, tilt: k.tilt, phi: k.phiDone + k.phi, psi: k.psi, total: k.total, inv: k.inverted } : { axis: j?.axis ?? 'aucun', tilt: j?.axisTilt ?? 0, phi: j?.phi ?? 0, psi: j?.psi ?? 0, total: j?.total ?? 0, inv: j?.inverted ?? 0 };
    const p = up || sim.pop.kind !== 'aucun' ? sim.pop : j?.pop ?? sim.pop;
    $('debug').textContent = [
      `vitesse        ${(sim.speed * 3.6).toFixed(1)} km/h   max ${(sim.maxSpeed * 3.6).toFixed(0)}${sim.switch ? '   SWITCH' : ''}${sim.fall >= 0 ? '   CHUTE' : ''}`,
      `en l'air       ${up ? `${sim.airTime.toFixed(2)} s   réception dans ${sim.ttl.toFixed(2)} s` : 'non'}`,
      `axe            ${x.axis}   incliné de ${d(x.tilt)}`,
      `phi ${d(x.phi)}   psi ${d(x.psi)}   total ${d(x.total)}   tête en bas ${x.inv}`,
      `pop            charge ${(sim.charge * 100).toFixed(0).padStart(3)} %   ${p.kind}${p.timing >= 0 ? `, ${(p.timing * 1000).toFixed(0)} ms avant le lip` : ''}${p.strength ? `, force ${(p.strength * 100).toFixed(0)} %` : ''}`,
      `réception      ${j ? `${j.result}${j.switched ? ' en switch' : ''}   skis ${d(j.off)}  corps ${d(j.tilt)}  pente ${d(j.slopeAngle)}  choc ${j.impact.toFixed(1)} m/s` : 'aucune'}`,
      `dernier saut   ${j ? `${j.airTime.toFixed(2)} s  ${j.distance.toFixed(0)} m  +${j.apex.toFixed(1)} m  lip ${(j.takeoffSpeed * 3.6).toFixed(0)} km/h` : 'aucun'}`,
      `inclinaison   ${d(sim.lean)}   dérapage ${d(sim.slip)}   appui ${sim.load.toFixed(2)} g   aide ${sim.assist ? 'oui' : 'non'}`,
      `s ${sim.s.toFixed(1)} m   t ${sim.time.toFixed(1)} s   champ ${chase.verticalFov.toFixed(0)}°   ${fps.toFixed(0)} i/s`,
      `appels ${renderer.info.render.calls}   triangles ${(renderer.info.render.triangles / 1000).toFixed(0)}k`,
    ].join('\n');
  }
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  chase.resize(w, h);
  const px = renderer.getPixelRatio() * h;
  spray.uniforms.uPix.value = px * 0.5;
}

const loop = new Loop(tick, draw);

/** Construit la montagne par étapes, pour que l'écran de départ s'affiche tout de suite. */
async function build() {
  const breath = () => new Promise<void>((r) => setTimeout(r, 0));
  const aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy());
  const size = Math.min(Number(params.get('ombres')) || Q.shade, renderer.capabilities.maxTextureSize), terrain = buildTerrain(aniso);
  const steps: Array<() => void | Promise<void>> = [
    () => scene.add(terrain),
    () => scene.add(buildMountains()),
    () => { forest = new Forest(Q.trees, Q.near); scene.add(forest.group); },
    () => scene.add(buildNets(aniso), buildStart(), buildFinish(), skier.root, tracks.mesh, spray.points, flakes.mesh),
    () => {
      forest.showAllFar();
      const { view } = bakeShade(renderer, scene, sky.mood.light, size);
      return bakeGround(renderer, terrain, view, size, aniso, breath);
    },
    () => {
      spray.uniforms.uLit.value.copy(sky.mood.lightColor).multiplyScalar(1.25).lerp(sky.mood.fogWarm, 0.4);
      spray.uniforms.uDark.value.copy(sky.mood.skyLight).multiplyScalar(0.62);
    },
  ];
  for (const s of steps) { await s(); await breath(); }
}

const press = () => {
  if ($<HTMLButtonElement>('go').disabled) return;
  if (mode === 'pause') show('run');
  else restart();
  // l'appui qui ferme le menu n'est pas un pop
  input.forget('Space');
};
/**
 * Un second doigt posé pendant que le pouce tient le joystick ne produit jamais de `click` :
 * au toucher, on réagit donc au contact lui-même. `click` reste là pour la souris et le clavier.
 */
function onPress(id: string, type: 'pointerdown' | 'pointerup', act: () => void) {
  let handled = -1e9;
  $(id).addEventListener(type, (e) => { if (e.pointerType !== 'mouse') { handled = performance.now(); act(); } });
  $(id).addEventListener('click', () => { if (performance.now() - handled > 600) act(); });
}
onPress('go', 'pointerup', press);
onPress('re', 'pointerup', () => restart());
onPress('aider', 'pointerup', () => { setAssist(!sim.assist); store.set(sim.assist ? '1' : '0'); });
onPress('pause', 'pointerdown', () => show('pause'));
input.onRestart = () => { if (mode !== 'menu') restart(); };
input.onPause = () => { if (mode === 'run') show('pause'); else if (mode === 'pause') show('run'); };
input.onAny = () => { if (sticky && touch) restart(); };
addEventListener('keydown', (e) => { if (mode === 'menu' && ['KeyW', 'Space', 'Enter'].includes(e.code) && !e.repeat) { e.preventDefault(); press(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'run' && !manual) show('pause'); });
addEventListener('resize', resize);

const LINES: Array<[string, Array<[string, string]>]> = touch
  ? [
    ['Au sol', [['Pouce gauche', 'tourner'], ['Haut', 'schuss'], ['Bas', 'freiner'], ['POP', 'maintenir, puis relâcher au lip']]],
    ['En l’air', [['Gauche / droite', 'spin'], ['Haut / bas', 'flip avant / arrière'], ['Diagonale', 'bio ou cork']]],
  ]
  : [
    ['Au sol', [['A D', 'carver'], ['W', 'schuss'], ['S', 'freiner'], ['Espace', 'maintenir, puis relâcher au lip']]],
    ['En l’air', [['A D', 'spin'], ['W', 'frontflip'], ['S', 'backflip'], ['A D + S', 'cork'], ['A D + W', 'bio'], ['A D + ← →', 'flatspin'], ['← →', 'sideflip'], ['↓', 'demi-vitesse']]],
    ['Partie', [['R', 'recommencer'], ['Échap', 'pause']]],
  ];
$('aide').innerHTML = LINES.map(([title, keys]) => `<div><dt>${title}</dt><dd>${keys.map(([k, x]) => `<span><kbd>${k}</kbd>${x}</span>`).join('')}</dd></div>`).join('');
setAssist(params.get('aide') !== '0' && store.get() !== '0');
$('debug').hidden = !debug;

resize();
await build();
restart(false);
show('menu');
$<HTMLButtonElement>('go').disabled = false;
$('go').focus({ preventScroll: true });
if (manual) loop.advance(0);
else loop.run();

/** Crochets de vérification : utilisés par tools/capture.mjs, sans effet sur le jeu. */
declare global { interface Window { offaxis: unknown } }
window.offaxis = {
  sim, chase, input, renderer, scene, skier, view,
  /** photo depuis un point de vue libre, relatif au skieur */
  peek(dx: number, dy: number, dz: number, fov = 30) {
    const c = chase.cam, f = c.fov;
    c.up.set(0, 1, 0); c.position.copy(view.pos); c.position.x += dx; c.position.y += dy; c.position.z += dz;
    c.lookAt(view.pos.x, view.pos.y + 0.75, view.pos.z);
    c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
    renderer.render(scene, c);
    c.fov = f; c.updateProjectionMatrix();
  },
  /** avance de `seconds`, par images de 1/60 s, sans rien dessiner */
  advance(seconds: number) {
    const real = renderer.render;
    renderer.render = () => {};
    for (let i = 0, n = Math.max(1, Math.round(seconds * 60)); i < n; i++) loop.advance(1 / 60);
    renderer.render = real;
  },
  /** dessine l'instant présent */
  render: () => loop.advance(0),
  state: () => ({
    mode, s: sim.s, x: sim.pos.x, y: sim.pos.y, z: sim.pos.z, kmh: sim.speed * 3.6, grounded: sim.grounded, air: sim.airTime, lean: sim.lean, slip: sim.slip, yaw: sim.yaw,
    load: sim.load, crouch: sim.crouch, tuck: sim.tuck, landings: sim.landings, jump: sim.lastJump, finished: sim.finished, time: sim.time, max: sim.maxSpeed * 3.6, fps,
    // phase 2 : rotation en cours (angles en degrés), pop et réception
    axis: sim.rot.axis, axisTilt: deg(sim.rot.tilt), phi: deg(sim.rot.phiDone + sim.rot.phi), psi: deg(sim.rot.psi), degrees: deg(sim.rot.total), inverted: sim.rot.inverted,
    phiRate: deg(sim.rot.phiRate), psiRate: deg(sim.rot.psiRate), group: sim.rot.group, ttl: sim.grounded ? 0 : sim.ttl, q: sim.q.toArray(),
    charge: sim.charge, pop: sim.pop, switch: sim.switch, fallen: sim.fall >= 0, falls: sim.falls, assist: sim.assist,
    landing: sim.lastJump && {
      result: sim.lastJump.result, switched: sim.lastJump.switched, skis: deg(sim.lastJump.off), body: deg(sim.lastJump.tilt), slope: deg(sim.lastJump.slopeAngle), impact: sim.lastJump.impact,
      axis: sim.lastJump.axis, axisTilt: deg(sim.lastJump.axisTilt), phi: deg(sim.lastJump.phi), psi: deg(sim.lastJump.psi), degrees: deg(sim.lastJump.total), inverted: sim.lastJump.inverted, pop: sim.lastJump.pop,
    },
    vx: sim.vel.x, vz: sim.vel.z, keys: [...input.down], calls: renderer.info.render.calls, tris: renderer.info.render.triangles,
  }),
};
document.documentElement.dataset.ready = '1';
