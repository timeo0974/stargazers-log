import { ACESFilmicToneMapping, Scene, WebGLRenderer } from 'three';
import { ChaseCamera } from './camera/chase.ts';
import { Input } from './core/input.ts';
import { Loop } from './core/loop.ts';
import { BIG_AIR } from './course/big-air.ts';
import { altitudeAt, distanceLeft, type Course } from './course/course.ts';
import { deg } from './course/maths.ts';
import { AID_LEVELS, AIDS, DT, type AidLevel } from './physics/constants.ts';
import { GRABS } from './physics/grabs.ts';
import { SkierSim } from './physics/skier.ts';
import { Snapshot } from './physics/view.ts';
import { air, Atmosphere, DAWN, DAY } from './render/atmosphere.ts';
import { Cascades } from './render/cascades.ts';
import { Flakes } from './render/flakes.ts';
import { Mirror, reflects } from './render/mirror.ts';
import { Pipeline } from './render/pipeline.ts';
import { Governor, LEVELS, Shift } from './render/quality.ts';
import { OUTFITS, SkierModel } from './render/skier-model.ts';
import { Spray } from './render/spray.ts';
import { Tracks } from './render/tracks.ts';
import { World } from './render/world.ts';
import { SNOWPARK } from './course/snowpark.ts';
import { snowName } from './course/surface.ts';
import { Sound } from './audio/sound.ts';
import { Progress } from './game/checkpoints.ts';
import { describe, keepFigure, keepTime, parseRecord, seconds } from './game/records.ts';
import { beat, LESSONS, Session } from './game/training.ts';
import { Count, Advice, Hud, Score } from './ui/hud.ts';
import { Coach, type Act } from './game/coach.ts';
import { BigMap, MiniMap } from './ui/map.ts';
import { choices, Menu, onPress } from './ui/menu.ts';
import viewBigAir from './ui/apercu-bigair.webp';
import viewSnowpark from './ui/apercu-snowpark.webp';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const params = new URLSearchParams(location.search);
const debug = params.has('debug') || location.hash === '#debug', manual = params.has('manual');
/** captures : tous les reflets et toutes les ombres à chaque image. `&vrai` garde l'étalement du vrai jeu, pour mesurer son coût. */
const whole = manual && !params.has('vrai');
const touch = matchMedia('(pointer: coarse)').matches;
const Q = touch
  ? { trees: 1700, cards: 256, shade: 4096, spray: 420, aniso: 8, start: 1, frame: 1000 / 60, samples: 2, mirror: 64, rock: 2048, clouds: 1024 }
  : { trees: 3200, cards: 512, shade: 8192, spray: 1100, aniso: 16, start: 3, frame: 1000 / 60, samples: 4, mirror: 128, rock: 4096, clouds: 2048 };

const renderer = new WebGLRenderer({ canvas: $<HTMLCanvasElement>('vue'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: manual });
renderer.toneMapping = ACESFilmicToneMapping;
renderer.info.autoReset = false;
// demander à chaque shader s'il a bien compilé oblige à l'attendre : réservé aux essais
renderer.debug.checkShaderErrors = manual || debug;

const scene = new Scene(), sky = new Atmosphere(scene, renderer, Q.clouds), chase = new ChaseCamera();
sky.set(DAWN);
if (matchMedia('(prefers-reduced-motion: reduce)').matches) chase.shake = 0;

const sim = new SkierSim(), prev = new Snapshot().snap(sim), curr = new Snapshot().snap(sim), view = new Snapshot().snap(sim);
const input = new Input($('vue'), $('stick'), $('pop'), $('grab'));
let skier = new SkierModel(OUTFITS[0]), dressed = OUTFITS[0];
const tracks = new Tracks(), spray = new Spray(Q.spray), flakes = new Flakes(touch ? 380 : 700);
let world: World | null = null;
const pipeline = new Pipeline(renderer, Q.samples), cascades = new Cascades(), mirror = new Mirror(renderer, Q.mirror);
reflects(sky.sky);
// les lumières comptent dans toutes les passes : sinon chaque matière est réexaminée à chaque changement de passe
for (const o of [sky.sun, sky.hemi]) o.layers.enableAll();
pipeline.follow(skier);

/** Qualité d'image : automatique, ou imposée depuis le menu ou par `?qualite=0` à `4`. Les captures se font toujours en ultra. */
const governor = new Governor(manual ? LEVELS.length - 1 : Q.start, Q.frame);
let quiet = false;
const shift = new Shift(LEVELS[governor.level]);
/** Pendant la descente, les réglages glissent ; au menu, en pause et dans les essais, ils changent d'un coup. */
function applyLevel(soft = false) {
  const l = LEVELS[governor.level];
  shift.go(l, soft);
  renderer.setPixelRatio(Math.min(devicePixelRatio, Number(params.get('ratio')) || l.ratio));
  air.uTaps.value = l.taps;
  cascades.setup(l.shadow);
  resize();
  const auto = document.querySelector('#qualite [data-id="auto"]');
  if (auto) auto.textContent = governor.forced === null ? `Auto (${l.name})` : 'Auto';
}

type Mode = 'menu' | 'run' | 'pause';
let mode: Mode = 'menu', noteUntil = 0, seenLandings = 0, seenCuts = 0, seenFalls = 0, seenRails = 0, seenHits = 0, frames = 0, fps = 0, fpsAt = 0;
let sticky = false;
/** image à redessiner même en pause ; secondes passées au menu ; une image sur deux */
let stale = true, waited = 0, skipped = false;
/** reflets et ombres à refaire en entier à la prochaine image */
let fresh = false;

/** Aides : réglage gardé d'une visite à l'autre, `?aide=assiste`, `normal` ou `realiste` pour l'imposer. */
// l'indice des niveaux a changé : l'ancien réglage « image » n'est plus lu
const store = { get: (k = 'aide') => { try { return localStorage.getItem(`offaxis.${k}`); } catch { return null; } }, set: (v: string, k = 'aide') => { try { localStorage.setItem(`offaxis.${k}`, v); } catch { /* navigation privée */ } } };
const COURSES: readonly Course[] = [BIG_AIR, SNOWPARK];
const PREVIEW: Record<Course['id'], [string, string]> = { bigair: [viewBigAir, 'Lever du soleil, trois kickers géants, 4 à 5 s en l’air'], snowpark: [viewSnowpark, 'Grand jour, rails, box et kickers, deux lignes côte à côte'] };
/** piste choisie au menu : l'entraînement se passe au Snowpark, sans changer ce choix */
let chosen: Course = BIG_AIR;
/** une montagne est en construction */
let busy = true;
const records = Object.fromEntries(COURSES.map((c) => [c.id, parseRecord(store.get(`record.${c.id}`))])) as Record<Course['id'], ReturnType<typeof parseRecord>>;
const journeys = Object.fromEntries(COURSES.map((c) => [c.id, new Progress(c, records[c.id].open)])) as Record<Course['id'], Progress>;
const learnt = new Set((store.get('lecons') ?? '').split(' ').filter((l) => LESSONS.some((x) => x.id === l)));
/** checkpoint utilisé : le temps de cette descente ne compte plus pour le record */
let helped = false;
/** entraînement en cours, et verdict du dernier essai */
const coach = new Coach();
/** figures réussies avec le guide : passé un certain nombre, il ne dit plus que « Lâche ! » */
let acquired = Number(store.get('acquis')) || 0, act: Act = '';
const KNOWN = 8;
let school: Session | null = null, verdict: { ok: boolean; text: string } | null = null;

const sound = new Sound(), hud = new Hud($('figure'), $('jauge')), advice = new Advice($('conseil'), $('pop'), $('fleches')), score = new Score($('cours')), mini = new MiniMap($('mini')), menu = new Menu($('menu'));
const percent = (k: string, d: number) => { const v = Number(store.get(k) ?? d); return Number.isFinite(v) ? Math.min(100, Math.max(0, v)) : d; };
const taste = { musique: percent('musique', 60), effets: percent('effets', 80), vibre: store.get('vibre') !== 'non', guide: store.get('guide') !== 'non' };
const shakes = typeof navigator.vibrate === 'function' && touch;
const buzz = (p: number | number[]) => { if (shakes && taste.vibre && !manual) navigator.vibrate(p); };
const keepRecord = () => { const r = records[sim.course.id]; if (!school) r.top = Math.max(r.top, Math.floor(sim.maxSpeed * 3.6)); r.open = journeys[sim.course.id].open; store.set(JSON.stringify(r), `record.${sim.course.id}`); };

function setAid(level: AidLevel) { sim.aidLevel = level; }

function note(text: string, time = 2.2) {
  $('note').textContent = text;
  $('note').classList.add('on');
  noteUntil = time;
}

/** Le skieur vient d'être posé ailleurs : la caméra, les effets et le son repartent d'ici, sans traverser l'image. */
function jumpCut() {
  spray.reset(); tracks.lift();
  seenLandings = sim.landings; seenCuts = sim.cuts; seenFalls = sim.falls; seenRails = sim.rails; seenHits = sim.railHits + sim.netHits;
  prev.snap(sim); curr.snap(sim); view.snap(sim);
  chase.snap(view);
  flakes.cut(); pipeline.cut(); mirror.cut();
  governor.pause();
  sticky = false; noteUntil = 0; verdict = null;
  $('note').classList.remove('on');
  hud.reset(); coach.reset(); act = ''; sound.sync(sim);
}

/** Recommence depuis le haut, ou refait l'élan du tremplin à l'entraînement. */
function restart(go = true) {
  if (go && !school && sim.time > 0) keepRecord();
  helped = false; journeys[sim.course.id].reset();
  if (school && go) school.begin(sim);
  else { sim.reset(); tracks.reset(); world?.pond?.reset(); if (go) sim.start(); }
  jumpCut();
  if (go) show('run');
}

/** Repart d'un checkpoint, par défaut le dernier franchi. Avant le premier, c'est le départ. */
function revive(i = journeys[sim.course.id].last) {
  if (school || i < 0) return restart();
  const p = journeys[sim.course.id].pick(i);
  helped = true;
  sim.place(p.s, p.u, p.v);
  jumpCut(); show('run');
}

function show(m: Mode) {
  mode = m; stale = true;
  $('hud').hidden = $('jeu').hidden = m !== 'run';
  if (m === 'run') {
    const learning = !!school;
    $('hud').classList.toggle('lecon', learning); $('cours').hidden = !learning; $('mini').hidden = $('retour').hidden = learning;
    if (school) { score.setup(school.lesson, sim.aidLevel, touch); score.count(school.tries, school.wins); }
    else { const j = journeys[sim.course.id]; mini.setup(sim.course, j.points, j.open); }
    advice.setup(touch, !AIDS[sim.aidLevel].launch);
    menu.close(); sound.play(sim.course.id);
  } else if (m === 'pause') { sound.rest(); menu.start('pause'); }
  else { sound.hush(); sound.play('menu'); menu.start('accueil'); }
}

function tick(at: number) {
  if (mode !== 'run') return;
  prev.copy(curr);
  const c = input.sample(DT, at);
  sim.step(c);
  act = coach.step(sim, c, DT);
  tracks.step(sim);
  spray.step(sim, DT);
  curr.snap(sim);
  // remis sur la piste après être sorti : ni la caméra ni le skieur ne traversent l'image
  if (sim.cuts !== seenCuts) { seenCuts = sim.cuts; prev.copy(curr); view.copy(curr); chase.snap(view); pipeline.cut(); }
  if (sim.falls !== seenFalls) {
    seenFalls = sim.falls; buzz([90, 40, 140]); hud.fail();
    if (!school) note([taste.guide && coach.why, touch ? 'POP : se relever' : 'Espace : se relever · C : checkpoint · R : départ'].filter(Boolean).join('. '), 3.2);
  }
  if (sim.landings !== seenLandings) {
    seenLandings = sim.landings;
    const j = sim.lastJump!;
    hud.land(j); buzz(Math.min(70, Math.round(j.impact * 7)));
    if (!school && j.axis !== 'aucun' && j.total > 2.6 && j.outcome !== 'chutée' && acquired < KNOWN) store.set(String(++acquired), 'acquis');
    if (!school && keepFigure(records[sim.course.id], j)) keepRecord();
  }
  if (sim.rails !== seenRails) { seenRails = sim.rails; buzz(18); }
  if (sim.railHits + sim.netHits !== seenHits) { seenHits = sim.railHits + sim.netHits; buzz(45); }
  if (school) {
    const r = school.step(sim, DT);
    if (r === 'encore') { school.begin(sim); jumpCut(); }
    else if (r) { verdict = r; score.count(school.tries, school.wins); sound.shot(r.ok ? 'bravo' : 'raté'); if (r.ok) { learnt.add(school.lesson.id); store.set([...learnt].join(' '), 'lecons'); } }
    return;
  }
  const j = journeys[sim.course.id];
  if (sim.fall < 0 && j.step(sim.s, sim.pos.x)) { note(`Checkpoint : ${j.points[j.last].name}`, 1.6); sound.shot('checkpoint'); keepRecord(); mini.setup(sim.course, j.points, j.open); }
  if (sim.finished && !sticky && sim.speed < 1.5) {
    sticky = true;
    const best = keepTime(records[sim.course.id], sim.finishedAt, !helped); keepRecord();
    if (best) sound.shot('bravo');
    note(`${seconds(sim.finishedAt)}${best ? ', record battu !' : helped ? ', hors record : checkpoint utilisé' : ''} Pointe ${(sim.maxSpeed * 3.6).toFixed(0)} km/h. ${touch ? 'Touche l’écran' : 'R'} pour repartir`, 1e9);
  }
}

const dials = { speed: new Count($('vit')), left: new Count($('reste')), high: new Count($('alt')) };
function draw(dt: number, alpha: number) {
  const live = mode === 'pause' ? 0 : dt;
  view.mix(prev, curr, alpha);
  skier.update(view);
  if (live > 0) {
    chase.update(view, live, sim.landings, sim.lastJump?.impact ?? 0);
    flakes.update(chase.cam.position, live, chase.cam.aspect);
    if (mode === 'run') {
      spray.upload(sim.course.centerX);
      sound.update(sim); hud.update(sim, live);
      if (school) score.update(beat(sim), verdict); else { mini.move(view.pos.x, -view.pos.z); advice.show(taste.guide && (acquired < KNOWN || act === 'lache' || act === 'rien') ? act : '', input.thumb); }
    }
  }
  skier.root.updateMatrixWorld();
  sky.follow(view.pos);
  air.uTime.value += live;
  world?.park?.update(air.uTime.value, -chase.cam.position.z);
  pipeline.track(chase.cam, live);
  renderer.info.reset();
  world?.pond?.update(renderer, view.pos, view.vel.length(), live);
  // menu : trente images par seconde suffisent après quelques secondes. Pause : l'image ne change plus, on ne redessine rien.
  // Le téléphone reste froid, donc rapide au moment de jouer.
  waited = mode === 'menu' ? waited + dt : 0; skipped = !skipped;
  const rest = !manual && (mode === 'pause' ? !stale : waited > 5 && skipped);
  shift.step(dt);
  if (!quiet && !rest) { paint(); stale = false; }
  if (!manual && dt > 0 && mode !== 'pause' && waited <= 5 && governor.sample(dt * 1000)) { applyLevel(true); if (governor.forced === null) store.set(String(governor.level), 'auto'); }

  dials.speed.set(view.vel.length() * 3.6); dials.left.set(distanceLeft(sim.course, -view.pos.z)); dials.high.set(altitudeAt(sim.course, view.pos.y));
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
  const l = LEVELS[governor.level], cam = chase.cam, now = shift.now;
  air.uPom.value = now.pom; air.uDeep.value = now.deep; cascades.show(now.cascades);
  world.focus(cam, view.pos, now);
  cascades.update(renderer, scene, sky.mood.light, view.pos, cam, world.cast, whole || fresh);
  mirror.update(renderer, scene, view.pos, l.mirror, whole || fresh);
  pipeline.render(scene, cam, world.fires, world.fires.update(cam), now, still);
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

/** Change de tenue. */
function dress(o: (typeof OUTFITS)[number]) {
  if (o === dressed) return;
  skier.dispose();
  skier = new SkierModel(o); dressed = o;
  scene.add(skier.root);
  pipeline.follow(skier);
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
  world = await World.build(renderer, scene, sky, course, { trees: Q.trees, cards: Q.cards, shade, aniso, rock: Q.rock }, breath, (fires) => pipeline.prepare(scene, chase.cam, fires, cascades.mat));
  if (again) return raise(course);
  fresh = stale = true;
}

// Un téléphone peut vider la carte graphique quand on change d'application. On met en pause, puis on recalcule la montagne au retour, sans perdre la descente.
renderer.domElement.addEventListener('webglcontextlost', () => { if (mode === 'run' && !manual) show('pause'); });
renderer.domElement.addEventListener('webglcontextrestored', async () => {
  sky.veil(renderer, Q.clouds);
  if (!world) { again = true; return; }
  setBusy(true);
  await raise(world.course);
  setBusy(false);
});

/** Pendant la construction d'une montagne, on ne peut pas encore descendre. */
function setBusy(on: boolean) {
  busy = on;
  for (const id of ['go', 'descendre', 'entrer']) $<HTMLButtonElement>(id).disabled = on;
  $('entrer').textContent = on ? 'Préparation de la montagne…' : touch ? 'Touche l’écran pour commencer' : 'Appuie sur une touche pour commencer';
  $('descendre').textContent = on ? 'Préparation…' : 'Descendre';
  $('go-piste').textContent = on ? 'préparation…' : chosen.name;
  for (const b of document.querySelectorAll('#pistes button')) b.setAttribute('aria-checked', String((b as HTMLElement).dataset.piste === chosen.id));
}

/** Construit une piste et y pose le skieur au départ. */
async function load(course: Course) {
  setBusy(true);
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
  school = null;
  restart(false);
  setBusy(false);
}
scene.add(skier.root, tracks.mesh, spray.points, flakes.mesh);

/** Lance la descente choisie ; l'entraînement a pu laisser l'autre montagne en place. */
async function play() {
  if (busy) return;
  if (sim.course !== chosen) await load(chosen);
  school = null; restart();
  // l'appui qui ferme le menu n'est pas un pop
  input.forget('Space');
}
async function learn(id: string) {
  if (busy) return;
  if (sim.course !== SNOWPARK) await load(SNOWPARK);
  tracks.reset(); school = new Session(id); restart();
  input.forget('Space');
}
const resume = () => { show('run'); input.forget('Space'); };
function quit() { const was = school; keepRecord(); school = null; restart(false); show('menu'); if (was) menu.open('ecole'); }

// --- menu
const button = (html: string) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = html; return b; };
$('pistes').replaceChildren(...COURSES.map((c) => {
  const b = button(`<img alt="" src="${PREVIEW[c.id][0]}"><b>${c.name}</b><small>${PREVIEW[c.id][1]}</small><small class="record"></small>`);
  b.id = `piste-${c.id}`; b.dataset.piste = c.id; b.setAttribute('role', 'radio');
  menu.tap(b, () => { if (busy || chosen === c) return; chosen = c; store.set(c.id, 'piste'); void load(c); });
  return b;
}));
$('lecons').replaceChildren(...LESSONS.map((l) => { const b = button(`<b>${l.name}</b><small></small><em></em>`); b.dataset.lecon = l.id; menu.tap(b, () => void learn(l.id)); return b; }));
menu.tap($('go'), () => void play());
menu.tap($('descendre'), () => void play());
menu.tap($('reprendre'), resume);
menu.tap($('cp'), () => { revive(); input.forget('Space'); });
menu.tap($('re'), () => { restart(); input.forget('Space'); });
menu.tap($('quitter'), quit, 'retour');
const enter = () => { if (busy || menu.screen !== 'titre') return; sound.wake(); sound.shot('choisit'); menu.start('accueil'); };
onPress($('menu').querySelector('[data-ecran="titre"]')!, 'pointerup', enter);
const bigMap = new BigMap($('carte'), (i) => { sound.shot('choisit'); revive(i); input.forget('Space'); });

const AID_TEXT: Record<AidLevel, string> = { assiste: 'En l’air, une direction suffit pour tourner. Grosse aide à la réception. Le plus simple.', normal: 'La rotation s’arme sur la neige, pendant la compression. Petite aide à la réception.', realiste: 'Même élan que Normal, presque aucune aide à la réception.' };
const pickAid = choices<AidLevel>($('aides'), AID_LEVELS.map((id) => ({ id, name: AIDS[id].name })), menu, (id) => { setAid(id); store.set(id, 'niveau'); fill('options'); });
const setImage = (n: number | null, soft = false) => { governor.force(n); if (n === null) governor.level = Q.start; applyLevel(soft); };
const pickImage = choices($('qualite'), [{ id: 'auto', name: 'Auto' }, ...LEVELS.map((l, i) => ({ id: String(i), name: l.name[0].toUpperCase() + l.name.slice(1) }))], menu, (id) => {
  setImage(id === 'auto' ? null : Number(id)); store.set(id === 'auto' ? '' : id, 'graphismes'); fill('options');
});
let device: 'clavier' | 'doigt' = touch ? 'doigt' : 'clavier';
const pickDevice = choices($('manette'), [{ id: 'clavier', name: 'Clavier' }, { id: 'doigt', name: 'Écran tactile' }], menu, (id) => { device = id as typeof device; fill('commandes'); });
for (const k of ['musique', 'effets'] as const) $(`vol-${k}`).addEventListener('input', () => {
  taste[k] = Number($<HTMLInputElement>(`vol-${k}`).value); store.set(String(taste[k]), k); sound.volumes(taste.musique / 100, taste.effets / 100); fill('options');
  if (k === 'effets') sound.shot('bouge');
});
menu.tap($('vibre'), () => { taste.vibre = !taste.vibre; store.set(taste.vibre ? 'oui' : 'non', 'vibre'); buzz(40); fill('options'); });

// le remettre en marche le fait reparler depuis le début
menu.tap($('guide'), () => { taste.guide = !taste.guide; store.set(taste.guide ? 'oui' : 'non', 'guide'); if (taste.guide) store.set(String(acquired = 0), 'acquis'); fill('options'); });

/** Remplit un écran avec l'état du moment. */
function fill(s: string) {
  if (s === 'pistes') for (const c of COURSES) $(`piste-${c.id}`).querySelector('.record')!.textContent = describe(records[c.id]);
  if (s === 'ecole') for (const b of document.querySelectorAll<HTMLElement>('#lecons button')) { b.querySelector('small')!.textContent = LESSONS.find((l) => l.id === b.dataset.lecon)!.goal(sim.aidLevel); b.querySelector('em')!.textContent = learnt.has(b.dataset.lecon!) ? 'Réussi' : 'À apprendre'; }
  if (s === 'options') {
    for (const k of ['musique', 'effets'] as const) { const e = $<HTMLInputElement>(`vol-${k}`); e.value = String(taste[k]); e.nextElementSibling!.textContent = taste[k] ? `${taste[k]} %` : 'coupé'; }
    pickAid(sim.aidLevel); $('aides-texte').textContent = AID_TEXT[sim.aidLevel];
    pickImage(governor.forced === null ? 'auto' : String(governor.forced));
    const g = $('guide'); g.setAttribute('aria-checked', String(taste.guide)); g.textContent = taste.guide ? 'Affiché' : 'Masqué';
    const v = $<HTMLButtonElement>('vibre'); v.disabled = !shakes; v.setAttribute('aria-checked', String(shakes && taste.vibre)); v.textContent = !shakes ? 'Pas disponibles sur cet appareil' : taste.vibre ? 'Activées' : 'Coupées';
  }
  if (s === 'commandes') { pickDevice(device); help(chosen, device === 'doigt'); }
  if (s === 'pause') {
    const j = journeys[sim.course.id], cp = $<HTMLButtonElement>('cp');
    cp.hidden = $('carte').hidden = !!school; cp.disabled = j.last < 0;
    cp.querySelector('small')!.textContent = j.last < 0 ? 'aucun encore' : j.points[j.last].name; $('re').querySelector('small')!.textContent = school ? 'le tremplin' : 'depuis le haut';
    if (!school) bigMap.setup(sim.course, j.points, j.open, j.last, view.pos.x, -view.pos.z);
  }
}
menu.onOpen = fill;
menu.onSound = (s) => sound.shot(s);
menu.onLeave = (s) => { if (s === 'pause') resume(); };

// --- pendant la descente. Un clic ne prend pas le clavier : Espace reste le pop.
$('jeu').addEventListener('mousedown', (e) => e.preventDefault());
onPress($('pause'), 'pointerdown', () => { sound.shot('retour'); show('pause'); });
onPress($('retour'), 'pointerdown', () => { sound.shot('choisit'); revive(); });
input.onRestart = () => { if (mode === 'run' || menu.screen === 'pause') restart(); };
input.onCheckpoint = () => { if (mode === 'run' || menu.screen === 'pause') { sound.shot('choisit'); revive(); } };
input.onPause = () => { if (mode === 'run') show('pause'); else { sound.shot('retour'); menu.back(); } };
input.onAny = (code) => {
  if (mode !== 'run') return;
  // à terre, le geste du pop relève tout de suite
  if (code === 'Space' && sim.fall >= 0 && sim.rise === 0) sim.getUp();
  if (sticky && touch) restart();
};
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  sound.wake();
  if (menu.screen === 'titre') { if (e.code !== 'Escape' && !e.repeat) { e.preventDefault(); enter(); } return; }
  menu.key(e);
});
// un navigateur n'ouvre le son que pendant un vrai geste : fin de contact, clic ou touche
for (const type of ['pointerup', 'click']) addEventListener(type, () => sound.wake(), true);
sound.volumes(taste.musique / 100, taste.effets / 100);
document.addEventListener('visibilitychange', () => { sound.sleep(document.hidden); if (document.hidden && mode === 'run' && !manual) show('pause'); });
addEventListener('resize', () => { resize(); if (mode === 'run') show('run'); else if (menu.screen === 'pause') fill('pause'); });

const RAIL = (touch: boolean): [string, Array<[string, string]>] => ['Rails', touch
  ? [['Côté, avant le rail', 'arriver en travers'], ['Côté, un coup bref', 'garder l’équilibre'], ['Côté, tenu', 'tourner les skis'], ['POP', 'sortir en sautant']]
  : [['A D avant le rail', 'arriver en travers'], ['A D, un coup bref', 'garder l’équilibre'], ['A D tenu', 'tourner les skis'], ['Espace', 'sortir en sautant']]];
type Lines = Array<[string, Array<[string, string]>]>;
/** Les commandes dépendent des aides : en Assisté, une touche en l'air lance la rotation ; sinon, elle s'arme sur la neige. */
const lines = (launch: boolean, touch: boolean): Lines => touch
  ? [
    ['Au sol', [['Pouce gauche', 'tourner'], ['Haut', 'schuss'], ['Bas', 'freiner'], ['POP', 'maintenir, puis relâcher au lip']]],
    launch ? ['En l’air', [['Gauche / droite', 'spin'], ['Haut / bas', 'flip avant / arrière'], ['Diagonale', 'bio ou cork']]]
      : ['Rotation', [['POP + gauche / droite', 'armer un spin'], ['POP + bas', 'armer un backflip'], ['En l’air, tenir', 'se grouper, tourner vite'], ['Lâcher', 's’ouvrir, ralentir']]],
    ['Grab', [['GRAB', 'mute'], ['+ bas, haut, côté', 'tail, japan, safety']]],
    ['Partie', [['Drapeau', 'repartir du dernier checkpoint'], ['POP, à terre', 'se relever tout de suite'], ['II', 'pause, carte, recommencer']]],
  ]
  : [
    ['Au sol', [['A D', 'carver'], ['W', 'schuss'], ['S', 'freiner'], ['Espace', 'maintenir, puis relâcher au lip']]],
    launch ? ['En l’air', [['A D', 'spin'], ['W', 'frontflip'], ['S', 'backflip'], ['A D + S', 'cork'], ['A D + W', 'bio'], ['A D + ← →', 'flatspin'], ['← →', 'sideflip'], ['↓', 'demi-vitesse']]]
      : ['Rotation', [['Espace + A D', 'armer un spin'], ['+ S', 'un backflip'], ['+ W réappuyé', 'un frontflip'], ['+ A D et S', 'un cork'], ['En l’air, tenir', 'se grouper, tourner vite'], ['Lâcher', 's’ouvrir, ralentir']]],
    ['Grabs', [['Maj', 'mute'], ['Q', 'tail'], ['E', 'japan'], ['F', 'safety']]],
    ['Partie', [['C', 'repartir du dernier checkpoint'], ['R', 'recommencer depuis le haut'], ['Espace, à terre', 'se relever tout de suite'], ['Échap', 'pause']]],
  ];
function help(c: Course, touch: boolean) {
  const launch = AIDS[sim.aidLevel].launch, l = lines(launch, touch), pop = touch ? 'POP' : 'Espace', dirs = touch ? '→ pour tourner, ↓ pour un backflip, les deux pour un cork' : 'D pour tourner, S pour un backflip, les deux pour un cork';
  $('gestes').innerHTML = `<b>Faire une figure</b><ol>${(launch
    ? [`Sur le kicker, tiens ${pop}. Lâche-le au bord.`, `En l’air, pousse ${dirs}.`, 'Garde la direction jusqu’à «\u00a0Lâche\u00a0!\u00a0», puis laisse venir la neige.']
    : [`Sur le kicker, tiens ${pop} et pousse ${dirs}.`, `Au bord, lâche ${pop}. En l’air, rien ne se lance : tout se prépare avant.`, 'Garde la direction pour tourner vite, lâche-la pour ralentir et te poser.']).map((x) => `<li>${x}</li>`).join('')}</ol>`;
  $('aide').innerHTML = (c.rails.length ? [...l.slice(0, 2), RAIL(touch), ...l.slice(2)] : l).map(([title, keys]) => `<div><dt>${title}</dt><dd>${keys.map(([k, x]) => `<kbd>${k}</kbd><span>${x}</span>`).join('')}</dd></div>`).join('');
}
// « Normal » était l'ancien réglage de départ : gardé d'avant, il ne compte plus comme un choix
{ const old = store.get('aides'), want = params.get('aide') ?? store.get('niveau') ?? (old === 'realiste' ? old : null); setAid(AID_LEVELS.find((l) => l === want) ?? 'assiste'); }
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
  chosen = COURSES.find((c) => c.id === want) ?? BIG_AIR;
  document.body.classList.toggle('doigt', touch);
  // les captures commencent au menu ; une vraie visite, par l'écran titre
  menu.start(manual ? 'accueil' : 'titre'); sound.play('menu');
  await load(chosen);
  menu.refocus();
  if (!manual) sound.ready(chosen.id);
}
if (manual) loop.advance(0);
else loop.run();

/** Crochets de vérification : utilisés par tools/capture.mjs, sans effet sur le jeu. */
declare global { interface Window { offaxis: unknown } }
window.offaxis = {
  levels: LEVELS, sim, chase, input, renderer, scene, get skier() { return skier; }, view, air,
  /** change de piste */
  load: async (id: string) => { chosen = COURSES.find((c) => c.id === id) ?? BIG_AIR; await load(chosen); show('menu'); },
  /** entraînement, checkpoint */
  learn: (id: string) => learn(id), revive: (i?: number) => revive(i), menu, sound,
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
  /** impose un niveau de qualité (0 à 4), ou null pour l'automatique. `soft` : en douceur, comme en pleine descente */
  quality: (n: number | null, soft = false) => setImage(n, soft), get shift() { return shift; },
  /** une image du vrai jeu : physique, animation, dessin */
  frame: (dt: number) => loop.advance(dt),
  /** dessine l'instant présent */
  render: () => loop.advance(0),
  state: () => ({
    // rail en cours : angles en degrés, et écart réel entre la semelle de chaque ski et le tube (m, négatif = dedans)
    rail: sim.ride.rail && { id: sim.ride.rail.id, t: sim.ride.t, turn: deg(sim.ride.turn), sway: deg(sim.ride.sway), time: sim.ride.time, gap: skier.gaps(sim.ride.rail) },
    lastRail: sim.lastRail && { ...sim.lastRail, on: deg(sim.lastRail.on), off: deg(sim.lastRail.off), out: deg(sim.lastRail.out) }, rails: sim.rails, railHits: sim.railHits, aim: sim.aim?.id ?? null,
    mode, screen: menu.screen, busy, piste: sim.course.id, checkpoint: journeys[sim.course.id].last, open: journeys[sim.course.id].open, helped, act, acquired, school: school && { id: school.lesson.id, tries: school.tries, wins: school.wins, beat: beat(sim), verdict }, figure: $('figure').textContent!.replace(/\s+/g, ' ').trim(), level: governor.level, s: sim.s, x: sim.pos.x, y: sim.pos.y, z: sim.pos.z, kmh: sim.speed * 3.6, grounded: sim.grounded, air: sim.airTime, lean: sim.lean, slip: sim.slip, yaw: sim.yaw,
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
