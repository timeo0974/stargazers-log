import { ACESFilmicToneMapping, Scene, WebGLRenderer } from 'three';
import { ChaseCamera } from './camera/chase.ts';
import { Input } from './core/input.ts';
import { Loop } from './core/loop.ts';
import { BIG_AIR } from './course/big-air.ts';
import { altitudeAt, distanceLeft, type Course } from './course/course.ts';
import { deg } from './course/maths.ts';
import { AID_LEVELS, AIDS, DT, type AidLevel } from './physics/constants.ts';
import { GRABS } from './physics/grabs.ts';
import { noControls, SkierSim } from './physics/skier.ts';
import { Snapshot } from './physics/view.ts';
import { air, Atmosphere, DAWN, DAY } from './render/atmosphere.ts';
import { Cascades } from './render/cascades.ts';
import { Flakes } from './render/flakes.ts';
import { Mirror, reflects } from './render/mirror.ts';
import { Pipeline } from './render/pipeline.ts';
import { Governor, LEVELS } from './render/quality.ts';
import { OUTFITS, SkierModel } from './render/skier-model.ts';
import { Spray } from './render/spray.ts';
import { Tracks } from './render/tracks.ts';
import { World } from './render/world.ts';
import { SNOWPARK } from './course/snowpark.ts';
import { snowName } from './course/surface.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const debug = params.has('debug') || location.hash === '#debug', manual = params.has('manual');
/** captures : tous les reflets et toutes les ombres à chaque image. `&vrai` garde l'étalement du vrai jeu, pour mesurer son coût. */
const whole = manual && !params.has('vrai');
const touch = matchMedia('(pointer: coarse)').matches;
const Q = touch
  ? { trees: 1700, near: 62, shade: 4096, spray: 420, aniso: 8, start: 1, frame: 1000 / 60, samples: 2, mirror: 64, rock: 2048, clouds: 1024 }
  : { trees: 3200, near: 120, shade: 8192, spray: 1100, aniso: 16, start: 3, frame: 1000 / 60, samples: 4, mirror: 128, rock: 4096, clouds: 2048 };

const renderer = new WebGLRenderer({ canvas: $<HTMLCanvasElement>('vue'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.info.autoReset = false;

const scene = new Scene(), sky = new Atmosphere(scene, renderer, Q.clouds), chase = new ChaseCamera();
sky.set(DAWN);
if (matchMedia('(prefers-reduced-motion: reduce)').matches) chase.shake = 0;

const sim = new SkierSim(), prev = new Snapshot().snap(sim), curr = new Snapshot().snap(sim), view = new Snapshot().snap(sim);
const input = new Input($('vue'), $('stick'), $('pop'), $('grab')), idle = noControls();
let skier = new SkierModel(OUTFITS[0]), dressed = OUTFITS[0];
const tracks = new Tracks(), spray = new Spray(Q.spray), flakes = new Flakes(touch ? 380 : 700);
let world: World | null = null;
const pipeline = new Pipeline(renderer, Q.samples), cascades = new Cascades(), mirror = new Mirror(renderer, Q.mirror);
for (const o of [sky.sky, sky.sun, sky.hemi]) reflects(o);
pipeline.follow(skier.root);

/** Qualité d'image : automatique, ou imposée depuis le menu ou par `?qualite=0` à `4`. Les captures se font toujours en ultra. */
const governor = new Governor(manual ? LEVELS.length - 1 : Q.start, Q.frame);
let quiet = false;
function applyLevel() {
  const l = LEVELS[governor.level];
  renderer.setPixelRatio(Math.min(devicePixelRatio, Number(params.get('ratio')) || l.ratio));
  air.uPom.value = l.pom; air.uTaps.value = l.taps;
  cascades.setup(l.shadow, l.cascades);
  resize();
  $('image').textContent = `Graphismes : ${governor.forced === null ? `auto (${l.name})` : l.name}`;
}

type Mode = 'menu' | 'run' | 'pause';
let mode: Mode = 'menu', noteUntil = 0, seenLandings = 0, seenCuts = 0, frames = 0, fps = 0, fpsAt = 0;
let sticky = false;
/** image à redessiner même en pause ; secondes passées au menu ; une image sur deux */
let stale = true, waited = 0, skipped = false;
/** reflets et ombres à refaire en entier à la prochaine image */
let fresh = false;

/** Aides : réglage gardé d'une visite à l'autre, `?aide=assiste`, `normal` ou `realiste` pour l'imposer. */
// l'indice des niveaux a changé : l'ancien réglage « image » n'est plus lu
const store = { get: (k = 'aide') => { try { return localStorage.getItem(`offaxis.${k}`); } catch { return null; } }, set: (v: string, k = 'aide') => { try { localStorage.setItem(`offaxis.${k}`, v); } catch { /* navigation privée */ } } };
function setAid(level: AidLevel) {
  sim.aidLevel = level;
  $('aider').textContent = `Aides : ${AIDS[level].name}`;
  if (sim.course) help(sim.course);
}

function note(text: string, seconds = 2.2) {
  $('note').textContent = text;
  $('note').classList.add('on');
  noteUntil = seconds;
}

function restart(go = true) {
  sim.reset(); tracks.reset(); spray.reset();
  seenLandings = seenCuts = 0;
  prev.snap(sim); curr.snap(sim); view.snap(sim);
  chase.snap(view);
  flakes.cut(); pipeline.cut(); mirror.cut(); world?.pond?.reset();
  governor.pause();
  sticky = false;
  $('note').classList.remove('on');
  if (go) { sim.start(); show('run'); }
}

function show(m: Mode) {
  mode = m; stale = true;
  $('menu').hidden = m === 'run';
  $('hud').hidden = m === 'menu';
  $('pause').hidden = $('pop').hidden = $('grab').hidden = m !== 'run' || !touch;
  $('re').hidden = m !== 'pause';
  $('go').textContent = m === 'pause' ? 'Reprendre' : 'Descendre';
  $('sous').textContent = m === 'pause' ? 'Pause' : 'Deux pistes : Big Air et Snowpark';
}

function tick(at: number) {
  if (mode !== 'run') return;
  prev.copy(curr);
  const c = input.sample(DT, at);
  sim.step(mode === 'run' ? c : idle);
  tracks.step(sim);
  spray.step(sim, DT);
  curr.snap(sim);
  // remis sur la piste après être sorti : ni la caméra ni le skieur ne traversent l'image
  if (sim.cuts !== seenCuts) { seenCuts = sim.cuts; prev.copy(curr); view.copy(curr); chase.snap(view); pipeline.cut(); }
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
  skier.update(view);
  if (live > 0) {
    chase.update(view, live, sim.landings, sim.lastJump?.impact ?? 0);
    flakes.update(chase.cam.position, live, chase.cam.aspect);
    if (mode === 'run') spray.upload(sim.course.centerX);
  }
  skier.root.updateMatrixWorld();
  sky.follow(view.pos);
  air.uTime.value += live;
  world?.park?.update(air.uTime.value);
  pipeline.track(chase.cam, live);
  renderer.info.reset();
  world?.pond?.update(renderer, view.pos, view.vel.length(), live);
  // menu : trente images par seconde suffisent après quelques secondes. Pause : l'image ne change plus, on ne redessine rien.
  // Le téléphone reste froid, donc rapide au moment de jouer.
  waited = mode === 'menu' ? waited + dt : 0; skipped = !skipped;
  const rest = !manual && (mode === 'pause' ? !stale : waited > 5 && skipped);
  if (!quiet && !rest) { paint(); stale = false; }
  if (!manual && dt > 0 && mode !== 'pause' && waited <= 5 && governor.sample(dt * 1000)) { applyLevel(); if (governor.forced === null) store.set(String(governor.level), 'auto'); }

  $('vit').textContent = (view.vel.length() * 3.6).toFixed(0);
  $('reste').textContent = distanceLeft(sim.course, -view.pos.z).toFixed(0);
  $('alt').textContent = altitudeAt(sim.course, view.pos.y).toFixed(0);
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
      `vitesse        ${(sim.speed * 3.6).toFixed(1)} km/h   max ${(sim.maxSpeed * 3.6).toFixed(0)}${sim.switch ? '   SWITCH' : ''}${sim.fall >= 0 ? `   CHUTE (${sim.cause}) ${sim.fall.toFixed(1)} s` : ''}`,
      `en l'air       ${up ? `${sim.airTime.toFixed(2)} s   réception dans ${sim.ttl.toFixed(2)} s` : 'non'}`,
      `axe            ${x.axis}   incliné de ${d(x.tilt)}`,
      `phi ${d(x.phi)}   psi ${d(x.psi)}   total ${d(x.total)}   tête en bas ${x.inv}`,
      `pop            charge ${(sim.charge * 100).toFixed(0).padStart(3)} %   ${p.kind}${p.timing >= 0 ? `, ${(p.timing * 1000).toFixed(0)} ms avant le lip` : ''}${p.strength ? `, force ${(p.strength * 100).toFixed(0)} %` : ''}`,
      `réception      ${j ? `${j.result}${j.switched ? ' en switch' : ''}   skis ${d(j.off)}  corps ${d(j.tilt)}  pente ${d(j.slopeAngle)}  choc ${j.impact.toFixed(1)} m/s` : 'aucune'}`,
      `dernier saut   ${j ? `${j.airTime.toFixed(2)} s  ${j.distance.toFixed(0)} m  +${j.apex.toFixed(1)} m  lip ${(j.takeoffSpeed * 3.6).toFixed(0)} km/h` : 'aucun'}`,
      `inclinaison   ${d(sim.lean)}   dérapage ${d(sim.slip)}   charge ${sim.load.toFixed(2)} g   aides ${AIDS[sim.aidLevel].name}`,
      `skis           ${sim.skis.map((q) => `carre ${d(q.edge)} appui ${(q.press * 100).toFixed(0)} % prise ${(q.used * 100).toFixed(0)} %`).join('   |   ')}   ${snowName(sim.skis[0].snow)}`,
      `équilibre     ${d(sim.balance.side)} côté ${d(sim.balance.fore)} avant   rattrapage ${(sim.balance.fight * 100).toFixed(0)} %   élan armé ${(sim.arm.spin * 100).toFixed(0)} / ${(sim.arm.flip * 100).toFixed(0)}   grab ${sim.grab > 0.05 ? GRABS[sim.grabKind].name : 'aucun'}`,
      ...(sim.course.rails.length ? [`rail           ${sim.ride.rail ? `${sim.ride.rail.id}   skis ${d(sim.ride.turn)}   balance ${d(sim.ride.sway)}` : sim.aim ? `vise ${sim.aim.id}` : sim.lastRail ? `dernier : ${sim.lastRail.id}  ${sim.lastRail.length.toFixed(1)} m  ${sim.lastRail.time.toFixed(2)} s  sortie ${d(sim.lastRail.out)}  ${sim.lastRail.end}` : 'aucun'}`] : []),
      `s ${sim.s.toFixed(1)} m   t ${sim.time.toFixed(1)} s   champ ${chase.verticalFov.toFixed(0)}°   ${fps.toFixed(0)} i/s`,
      `image ${LEVELS[governor.level].name}   appels ${renderer.info.render.calls}   triangles ${(renderer.info.render.triangles / 1000).toFixed(0)}k`,
    ].join('\n');
  }
}

/** Dessine l'instant présent avec tous les effets. `still` : photo depuis un point de vue libre. */
function paint(still = false) {
  if (!world) return;
  const l = LEVELS[governor.level], cam = chase.cam;
  world.focus(cam, l.trees);
  if (whole || fresh) mirror.cut();
  cascades.update(renderer, scene, sky.mood.light, view.pos, cam, whole || fresh);
  mirror.update(renderer, scene, view.pos, l.mirror);
  pipeline.render(scene, cam, world.fires, world.fires.update(cam), still);
  fresh = false;
}

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  chase.resize(w, h);
  const px = renderer.getPixelRatio() * h;
  spray.uniforms.uPix.value = px * 0.5;
  pipeline.resize(LEVELS[governor.level]);
  stale = true;
}

const loop = new Loop(tick, draw);

const COURSES: readonly Course[] = [BIG_AIR, SNOWPARK];

/** Change de tenue. */
function dress(o: (typeof OUTFITS)[number]) {
  if (o === dressed) return;
  skier.dispose();
  skier = new SkierModel(o); dressed = o;
  scene.add(skier.root);
  pipeline.follow(skier.root);
}

const breath = () => new Promise<void>((r) => setTimeout(r, 0));
/** la carte graphique a tout oublié pendant la construction : à recommencer */
let again = false;
/** Construit la montagne d'une piste. La précédente est libérée d'abord. */
async function raise(course: Course): Promise<void> {
  again = false;
  world?.dispose();
  world = null;
  const aniso = Math.min(Q.aniso, renderer.capabilities.getMaxAnisotropy()), shade = Math.min(Number(params.get('ombres')) || Q.shade, renderer.capabilities.maxTextureSize);
  world = await World.build(renderer, scene, sky, course, { trees: Q.trees, near: Q.near, shade, aniso, rock: Q.rock }, breath);
  if (again) return raise(course);
  fresh = stale = true;
}

// Un téléphone peut vider la carte graphique quand on change d'application. On met en pause, puis on recalcule la montagne au retour, sans perdre la descente.
renderer.domElement.addEventListener('webglcontextlost', () => { if (mode === 'run' && !manual) show('pause'); });
renderer.domElement.addEventListener('webglcontextrestored', async () => {
  sky.veil(renderer, Q.clouds);
  if (!world) { again = true; return; }
  const go = $<HTMLButtonElement>('go');
  go.disabled = true;
  await raise(world.course);
  go.disabled = false;
});

/** Charge une piste et revient au menu. */
async function load(course: Course) {
  const go = $<HTMLButtonElement>('go'), picks = COURSES.map((c) => $<HTMLButtonElement>(`piste-${c.id}`));
  for (const b of [go, ...picks]) b.disabled = true;
  COURSES.forEach((c, i) => picks[i].setAttribute('aria-checked', String(c === course)));
  go.textContent = 'Préparation de la piste…';
  await breath();
  sim.use(course); chase.course = course;
  dress(course === SNOWPARK ? OUTFITS[1] : OUTFITS[0]);
  sky.set(course === SNOWPARK ? DAY : DAWN);
  renderer.toneMappingExposure = sky.mood.exposure;
  await raise(course);
  spray.uniforms.uLit.value.copy(sky.mood.lightColor).multiplyScalar(1.25).lerp(sky.mood.fogWarm, 0.4);
  spray.uniforms.uDark.value.copy(sky.mood.skyLight).multiplyScalar(0.62);
  // en plein jour, la poudreuse doit être un peu plus claire que la neige du sol, avec la même pointe de mauve
  if (course === SNOWPARK) { spray.uniforms.uLit.value.setRGB(1.5, 1.44, 1.56); spray.uniforms.uDark.value.setRGB(0.66, 0.64, 0.8); }
  restart(false);
  show('menu');
  for (const b of [go, ...picks]) b.disabled = false;
  help(course);
  store.set(course.id, 'piste');
}
scene.add(skier.root, tracks.mesh, spray.points, flakes.mesh);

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
onPress('aider', 'pointerup', () => { setAid(AID_LEVELS[(AID_LEVELS.indexOf(sim.aidLevel) + 1) % AID_LEVELS.length]); store.set(sim.aidLevel, 'aides'); });
const setImage = (n: number | null) => { governor.force(n); if (n === null) governor.level = Q.start; applyLevel(); };
onPress('image', 'pointerup', () => {
  const n = governor.forced === null ? 0 : governor.forced + 1;
  setImage(n < LEVELS.length ? n : null);
  store.set(governor.forced === null ? '' : String(governor.forced), 'graphismes');
});
onPress('pause', 'pointerdown', () => show('pause'));
// à terre, R relève tout de suite ; debout, R recommence
input.onRestart = () => { if (mode === 'run' && sim.fall >= 0 && sim.rise === 0) sim.getUp(); else if (mode !== 'menu') restart(); };
input.onPause = () => { if (mode === 'run') show('pause'); else if (mode === 'pause') show('run'); };
input.onAny = () => { if (sticky && touch) restart(); };
addEventListener('keydown', (e) => { if (e.target instanceof HTMLButtonElement && e.target.id !== 'go') return; if (mode === 'menu' && ['KeyW', 'Space', 'Enter'].includes(e.code) && !e.repeat) { e.preventDefault(); press(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'run' && !manual) show('pause'); });
addEventListener('resize', resize);

const RAIL: [string, Array<[string, string]>] = ['Rails', touch
  ? [['Côté, avant le rail', 'arriver en travers'], ['Côté, un coup bref', 'garder l’équilibre'], ['Côté, tenu', 'tourner les skis'], ['POP', 'sortir en sautant']]
  : [['A D avant le rail', 'arriver en travers'], ['A D, un coup bref', 'garder l’équilibre'], ['A D tenu', 'tourner les skis'], ['Espace', 'sortir en sautant']]];
type Lines = Array<[string, Array<[string, string]>]>;
/** Les commandes dépendent des aides : en Assisté, une touche en l'air lance la rotation ; sinon, elle s'arme sur la neige. */
const lines = (launch: boolean): Lines => touch
  ? [
    ['Au sol', [['Pouce gauche', 'tourner'], ['Haut', 'schuss'], ['Bas', 'freiner'], ['POP', 'maintenir, puis relâcher au lip']]],
    launch ? ['En l’air', [['Gauche / droite', 'spin'], ['Haut / bas', 'flip avant / arrière'], ['Diagonale', 'bio ou cork']]]
      : ['Rotation', [['POP + gauche / droite', 'armer un spin'], ['POP + bas', 'armer un backflip'], ['En l’air, tenir', 'se grouper, tourner vite'], ['Lâcher', 's’ouvrir, ralentir']]],
    ['Grab', [['GRAB', 'mute'], ['+ bas, haut, côté', 'tail, japan, safety']]],
  ]
  : [
    ['Au sol', [['A D', 'carver'], ['W', 'schuss'], ['S', 'freiner'], ['Espace', 'maintenir, puis relâcher au lip']]],
    launch ? ['En l’air', [['A D', 'spin'], ['W', 'frontflip'], ['S', 'backflip'], ['A D + S', 'cork'], ['A D + W', 'bio'], ['A D + ← →', 'flatspin'], ['← →', 'sideflip'], ['↓', 'demi-vitesse']]]
      : ['Rotation', [['Espace + A D', 'armer un spin'], ['+ S', 'un backflip'], ['+ W réappuyé', 'un frontflip'], ['+ A D et S', 'un cork'], ['En l’air, tenir', 'se grouper, tourner vite'], ['Lâcher', 's’ouvrir, ralentir']]],
    ['Grabs', [['Maj', 'mute'], ['Q', 'tail'], ['E', 'japan'], ['F', 'safety']]],
    ['Partie', [['R', 'recommencer, ou se relever'], ['Échap', 'pause']]],
  ];
function help(c: Course) { const l = lines(AIDS[sim.aidLevel].launch); $('aide').innerHTML = (c.rails.length ? [...l.slice(0, 2), RAIL, ...l.slice(2)] : l).map(([title, keys]) => `<div><dt>${title}</dt><dd>${keys.map(([k, x]) => `<span><kbd>${k}</kbd>${x}</span>`).join('')}</dd></div>`).join(''); }
{ const want = params.get('aide') ?? store.get('aides'); setAid(AID_LEVELS.find((l) => l === want) ?? 'normal'); }
$('debug').hidden = !debug;
{
  const want = params.get('qualite') ?? (manual ? null : store.get('graphismes'));
  if (want && LEVELS[Number(want)]) governor.force(Number(want));
  // le niveau que cet appareil tenait la dernière fois
  else if (!manual) { const was = store.get('auto'); if (was && LEVELS[Number(was)]) governor.level = Number(was); }
}
applyLevel();
{
  const want = params.get('piste') ?? store.get('piste');
  await load(COURSES.find((c) => c.id === want) ?? BIG_AIR);
}
for (const c of COURSES) onPress(`piste-${c.id}`, 'pointerup', () => { if (sim.course !== c && !$<HTMLButtonElement>('go').disabled) void load(c); });
$('go').focus({ preventScroll: true });
if (manual) loop.advance(0);
else loop.run();

/** Crochets de vérification : utilisés par tools/capture.mjs, sans effet sur le jeu. */
declare global { interface Window { offaxis: unknown } }
window.offaxis = {
  sim, chase, input, renderer, scene, get skier() { return skier; }, view, air,
  /** change de piste */
  load: (id: string) => load(COURSES.find((c) => c.id === id) ?? BIG_AIR),
  /** photo depuis un point de vue libre, relatif au skieur */
  peek(dx: number, dy: number, dz: number, fov = 30) {
    const c = chase.cam, f = c.fov;
    c.up.set(0, 1, 0); c.position.copy(view.pos); c.position.x += dx; c.position.y += dy; c.position.z += dz;
    c.lookAt(view.pos.x, view.pos.y + 0.75, view.pos.z);
    c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
    paint(true);
    c.fov = f; c.updateProjectionMatrix();
  },
  /** avance de `seconds`, par images de 1/60 s, sans rien dessiner */
  advance(seconds: number) {
    quiet = true;
    for (let i = 0, n = Math.max(1, Math.round(seconds * 60)); i < n; i++) loop.advance(1 / 60);
    quiet = false;
  },
  /** impose un niveau de qualité (0 à 4), ou null pour l'automatique */
  quality: (n: number | null) => setImage(n),
  /** dessine l'instant présent */
  render: () => loop.advance(0),
  state: () => ({
    // rail en cours : angles en degrés, et écart réel entre la semelle de chaque ski et le tube (m, négatif = dedans)
    rail: sim.ride.rail && { id: sim.ride.rail.id, t: sim.ride.t, turn: deg(sim.ride.turn), sway: deg(sim.ride.sway), time: sim.ride.time, gap: skier.gaps(sim.ride.rail) },
    lastRail: sim.lastRail && { ...sim.lastRail, on: deg(sim.lastRail.on), off: deg(sim.lastRail.off), out: deg(sim.lastRail.out) }, rails: sim.rails, railHits: sim.railHits, aim: sim.aim?.id ?? null,
    mode, piste: sim.course.id, level: governor.level, s: sim.s, x: sim.pos.x, y: sim.pos.y, z: sim.pos.z, kmh: sim.speed * 3.6, grounded: sim.grounded, air: sim.airTime, lean: sim.lean, slip: sim.slip, yaw: sim.yaw,
    load: sim.load, crouch: sim.crouch, tuck: sim.tuck, landings: sim.landings, jump: sim.lastJump, finished: sim.finished, time: sim.time, max: sim.maxSpeed * 3.6, fps,
    // phase 2 : rotation en cours (angles en degrés), pop et réception
    axis: sim.rot.axis, axisTilt: deg(sim.rot.tilt), phi: deg(sim.rot.phiDone + sim.rot.phi), psi: deg(sim.rot.psi), degrees: deg(sim.rot.total), inverted: sim.rot.inverted,
    phiRate: deg(sim.rot.phiRate), psiRate: deg(sim.rot.psiRate), group: sim.rot.group, ttl: sim.grounded ? 0 : sim.ttl, q: sim.q.toArray(),
    charge: sim.charge, pop: sim.pop, switch: sim.switch, fallen: sim.fall >= 0, rise: sim.rise, falls: sim.falls, assist: sim.assist, aid: sim.aidLevel, cause: sim.cause, tumbles: sim.tumbles,
    balance: { side: deg(sim.balance.side), fore: deg(sim.balance.fore), fight: sim.balance.fight }, drift: sim.drift, snow: snowName(sim.skis[0].snow), arm: { ...sim.arm }, grab: sim.grab > 0.05 ? GRABS[sim.grabKind].name : null, grabGap: skier.grabGap(view),
    landing: sim.lastJump && {
      result: sim.lastJump.result, outcome: sim.lastJump.outcome, risk: sim.lastJump.risk, grabs: sim.lastJump.grabs, switched: sim.lastJump.switched, skis: deg(sim.lastJump.off), body: deg(sim.lastJump.tilt), slope: deg(sim.lastJump.slopeAngle), impact: sim.lastJump.impact,
      axis: sim.lastJump.axis, axisTilt: deg(sim.lastJump.axisTilt), phi: deg(sim.lastJump.phi), psi: deg(sim.lastJump.psi), degrees: deg(sim.lastJump.total), inverted: sim.lastJump.inverted, pop: sim.lastJump.pop,
    },
    vx: sim.vel.x, vz: sim.vel.z, keys: [...input.down], calls: renderer.info.render.calls, tris: renderer.info.render.triangles,
  }),
};
document.documentElement.dataset.ready = '1';
