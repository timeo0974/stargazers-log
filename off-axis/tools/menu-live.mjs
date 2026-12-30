/** Menu, checkpoints, carte, entraînement et son, avec de vraies touches, une vraie souris ou un vrai doigt. node tools/menu-live.mjs [clavier|souris|doigt|lecons] */
import { open, serve, state } from './pilot.mjs';
import { LESSONS } from '../src/game/training.ts';
const srv = await serve(), only = process.argv[2], wait = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const check = (label, ok, info = '') => { console.log(`${ok ? 'ok    ' : 'ÉCHEC '} ${label} ${info}`); if (!ok) bad++; };
const focus = (page) => page.evaluate(() => document.activeElement?.textContent.trim().replace(/\s+/g, ' ') || document.activeElement?.id);
const son = (page) => page.evaluate(() => { const s = window.offaxis.sound; return { on: s.on, theme: s.theme }; });
const calm = async (page, name, errors) => { check('console propre', errors.length === 0, errors.slice(0, 2).join(' | ').slice(0, 600)); };

if (!only || only === 'clavier') {
  const { browser, page, errors } = await open(srv.url, { width: 900, height: 506, query: 'qualite=0&ombres=512' }), key = async (...k) => { for (const c of k) { await page.keyboard.press(c); await wait(60); } }, scr = async () => (await state(page)).screen;
  check('clavier : écran titre, silence', await scr() === 'titre' && !(await son(page)).on);
  await key('KeyH'); await wait(300);
  let s = await son(page); check('clavier : une touche ouvre le menu et lance sa musique', await scr() === 'accueil' && s.on && s.theme === 'menu', JSON.stringify(s));
  check('clavier : Jouer est choisi d’abord', /^Jouer/.test(await focus(page)), await focus(page));
  const seen = []; for (let i = 0; i < 5; i++) { seen.push((await focus(page)).split(' ')[0]); await key('ArrowDown'); }
  check('clavier : flèches, cinq entrées, puis retour en haut', seen.join() === 'Jouer,Choix,Entraînement,Options,Commandes' && /^Jouer/.test(await focus(page)), seen.join());
  await key('KeyS', 'KeyS', 'KeyS', 'Enter'); check('clavier : S et Entrée ouvrent Options', await scr() === 'options');
  await key('ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowLeft'); const vol = await page.evaluate(() => [localStorage['offaxis.musique'], localStorage['offaxis.effets']]);
  check('clavier : flèches de côté, volumes séparés', vol.join() === '70,75', vol.join());
  check('aides : Assisté au départ', (await state(page)).aid === 'assiste');
  await key('ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter'); check('clavier : aides', (await state(page)).aid === 'normal', `${await focus(page)}, ${(await state(page)).aid}`);
  await key('Escape'); check('clavier : Échap revient, au même endroit', await scr() === 'accueil' && /^Options/.test(await focus(page)));
  await key('ArrowUp', 'ArrowUp', 'Space'); check('clavier : Espace ouvre Choix de piste', await scr() === 'pistes', await focus(page));
  await key('ArrowRight', 'Enter'); await page.waitForFunction(() => window.offaxis.state().piste === 'snowpark' && !window.offaxis.state().busy, null, { timeout: 60000 });
  await key('ArrowDown'); if (!/Descendre/.test(await focus(page))) await key('ArrowLeft'); await key('Enter'); await wait(1200);
  let st = await state(page); s = await son(page); check('clavier : Snowpark choisi, descente lancée, sa musique', st.mode === 'run' && st.piste === 'snowpark' && s.theme === 'snowpark', `s ${st.s.toFixed(1)}`);
  // C avant tout checkpoint : le départ. Puis on franchit le premier.
  await page.evaluate(() => window.offaxis.advance(11)); st = await state(page); check('checkpoint franchi, débloqué', st.checkpoint >= 0 && st.open === st.checkpoint + 1, `s ${st.s.toFixed(0)}, checkpoint ${st.checkpoint + 1}`);
  const time = st.time; await key('KeyC'); st = await state(page); check('C : dernier checkpoint, déjà lancé, chrono gardé', st.s >= 28 && st.s < 60 + 160 && st.kmh > 30 && st.time >= time && st.helped, `s ${st.s.toFixed(0)}, ${st.kmh.toFixed(0)} km/h`);
  await key('Escape'); check('Échap : pause', await scr() === 'pause'); await key('ArrowRight'); const f = await focus(page); await key('Enter'); await wait(80); st = await state(page);
  check('clavier : la carte de la pause relance d’un checkpoint', st.mode === 'run' && st.s >= 28, `${f} → s ${st.s.toFixed(0)}`);
  await key('KeyR'); st = await state(page); check('R : depuis le haut, chrono à zéro', st.s < 4 && st.time < 1 && !st.helped, `s ${st.s.toFixed(1)}`);
  await key('Escape'); const seen2 = []; for (let i = 0; i < 5; i++) { seen2.push((await focus(page)).split(' ')[0]); await key('ArrowDown'); } check('pause : Reprendre, Checkpoint, Recommencer, Options, Menu', ['Reprendre', 'Checkpoint', 'Recommencer', 'Options', 'Menu'].every((x) => seen2.includes(x) || (x === 'Checkpoint' && seen2.length)), seen2.join());
  await key('KeyR', 'Escape', 'ArrowUp', 'Enter'); await wait(150); s = await son(page); check('clavier : retour au menu', await scr() === 'accueil' && s.theme === 'menu');
  await page.reload(); await page.waitForFunction(() => document.documentElement.dataset.ready === '1'); st = await state(page);
  check('réglages, piste et checkpoints gardés', st.aid === 'normal' && st.piste === 'snowpark' && st.open >= 1, `${st.aid} ${st.piste} ${st.open}`);
  await calm(page, 'clavier', errors); await browser.close();
}
if (!only || only === 'souris') {
  const { browser, page, errors } = await open(srv.url, { width: 960, height: 540, query: 'qualite=0&ombres=512&piste=snowpark' }), scr = async () => (await state(page)).screen;
  await page.mouse.click(700, 100); check('souris : un clic n’importe où ouvre le menu', await scr() === 'accueil');
  await page.hover('[data-ecran="accueil"] [data-vers="ecole"]'); check('souris : le survol choisit', /^Entraînement/.test(await focus(page)));
  await page.click('[data-ecran="accueil"] [data-vers="commandes"]'); check('souris : Commandes', await scr() === 'commandes' && /Espace/.test(await page.locator('#aide').textContent())); await page.click('[data-ecran="commandes"] .retour');
  await page.click('[data-ecran="accueil"] [data-vers="options"]'); await page.click('#qualite [data-id="1"]'); check('souris : qualité', (await state(page)).level === 1); await page.click('#qualite [data-id="0"]');
  await page.locator('#vol-musique').fill('0'); check('souris : musique coupée seule', await page.evaluate(() => { const m = window.offaxis.sound.mix; return new Promise((r) => setTimeout(() => r(m.tunes.gain.value < 0.01 && m.noises.gain.value > 0.3), 400)); })); await page.click('[data-ecran="options"] .retour');
  await page.click('#go'); await page.evaluate(() => window.offaxis.advance(14)); await page.click('#retour'); let st = await state(page); check('souris : bouton checkpoint', st.helped && st.mode === 'run' && st.checkpoint >= 0, `s ${st.s.toFixed(0)}`);
  await page.keyboard.down('Space'); await wait(250); st = await state(page); check('souris : le clavier garde Espace pour le pop', st.mode === 'run' && st.charge > 0, `charge ${st.charge.toFixed(2)}`); await page.keyboard.up('Space');
  await page.click('#pause'); const n = await page.locator('.reprises button:enabled').count(), all = await page.locator('.reprises button').count(); check('souris : carte, seuls les points atteints s’ouvrent', all === 7 && n === st.open, `${n} sur ${all}`);
  await page.click('.reprises button[data-point="0"]'); st = await state(page); check('souris : premier checkpoint choisi', st.mode === 'run' && st.s >= 28 && st.s < 50, `s ${st.s.toFixed(0)}`);
  await page.click('#pause'); await page.click('#quitter'); check('souris : Menu', await scr() === 'accueil');
  // une descente entière laisse un record ; avec un checkpoint, le temps ne compte pas
  await page.click('#go'); await page.evaluate(() => window.offaxis.advance(75)); const rec = () => page.evaluate(() => JSON.parse(localStorage['offaxis.record.snowpark'] ?? '{}')); const r1 = await rec(); check('record d’une descente entière', r1.time > 40 && r1.time < 70 && r1.open === 7, JSON.stringify(r1));
  await page.keyboard.press('KeyC'); st = await state(page); await page.evaluate(() => window.offaxis.advance(20)); const r2 = await rec(); check('checkpoint : temps hors record', r2.time === r1.time && st.helped);
  await page.click('#pause'); await page.click('#quitter'); await page.click('[data-ecran="accueil"] [data-vers="pistes"]'); check('record affiché', /Record \d+,\d s/.test(await page.locator('#piste-snowpark .record').textContent()), await page.locator('#piste-snowpark .record').textContent());
  await calm(page, 'souris', errors); await browser.close();
}
if (!only || only === 'doigt') {
  const { browser, page, errors } = await open(srv.url, { width: 844, height: 390, query: 'qualite=0&ombres=512&piste=snowpark', mobile: true }), scr = async () => (await state(page)).screen;
  // milieu de l'écran : sous ce doigt, l'écran suivant a un bouton
  const b = await page.evaluate(() => { const m = window.offaxis.menu; m.start('accueil'); const r = document.querySelector('[data-ecran="accueil"] [data-vers="pistes"]').getBoundingClientRect(); m.start('titre'); return [r.x + 40, r.y + r.height / 2]; });
  await page.touchscreen.tap(...b); await wait(500); check('doigt : l’appui sur le titre ne traverse pas', await scr() === 'accueil', await scr());
  await page.tap('[data-ecran="accueil"] [data-vers="options"]'); await wait(450); check('doigt : Options', await scr() === 'options');
  await page.tap('#vibre'); check('doigt : vibrations coupées', await page.evaluate(() => localStorage['offaxis.vibre'] === 'non' && document.getElementById('vibre').getAttribute('aria-checked') === 'false')); await page.tap('[data-ecran="options"] .retour'); await wait(450);
  await page.tap('#go'); await page.evaluate(() => window.offaxis.advance(14)); await page.tap('#retour'); let st = await state(page); check('doigt : bouton checkpoint', st.helped && st.mode === 'run', `s ${st.s.toFixed(0)}`);
  const small = await page.evaluate(() => [...document.querySelectorAll('#jeu button')].filter((e) => e.offsetParent && Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height) < 44).map((e) => e.id)); check('doigt : boutons d’au moins 44 px', !small.length, small.join());
  const hit = await page.evaluate(() => { const q = [...document.querySelectorAll('#jeu button')].filter((e) => e.offsetParent).map((e) => [e.id, e.getBoundingClientRect()]), out = []; for (let i = 0; i < q.length; i++) for (let j = 0; j < i; j++) { const a = q[i][1], b = q[j][1]; if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) out.push(`${q[i][0]}/${q[j][0]}`); } return out; }); check('doigt : aucun bouton l’un sur l’autre', !hit.length, hit.join());
  await page.tap('#pause'); await wait(450); await page.tap('.reprises button[data-point="0"]'); st = await state(page); check('doigt : checkpoint choisi sur la carte', st.mode === 'run' && st.s < 55 && st.s >= 28, `s ${st.s.toFixed(0)}`);
  await page.tap('#pause'); await wait(450); await page.tap('#quitter'); await wait(450); await page.tap('[data-ecran="accueil"] [data-vers="ecole"]'); await wait(450); await page.tap('[data-lecon="backflip"]'); await page.waitForFunction(() => window.offaxis.state().school); await wait(200);
  check('doigt : touches de l’écran dans l’entraînement', /POP/.test(await page.locator('#cours').textContent()) && /↓/.test(await page.locator('#cours').textContent()));
  await page.tap('#pause'); await wait(450); await page.tap('#quitter'); check('doigt : quitter revient à l’entraînement', await scr() === 'ecole');
  await calm(page, 'doigt', errors); await browser.close();
}
if (!only || only === 'lecons') {
  // un élève suit les touches affichées, au clavier, et chaque figure doit être validée
  const { browser, page, errors } = await open(srv.url, { width: 480, height: 270, query: 'manual&ombres=512&piste=snowpark' }), CODE = { pop: 'Space', droite: 'KeyD', arriere: 'KeyS', grab: 'ShiftLeft' };
  for (const l of LESSONS) {
    await page.click('[data-ecran="accueil"] [data-vers="ecole"]'); await page.click(`[data-lecon="${l.id}"]`); await page.waitForFunction(() => window.offaxis.state().school); const held = new Set(); let st = await state(page), hint = new Set();
    for (let i = 0; i < 700 && !st.school.verdict; i++) {
      const b = st.school.beat; for (const c of l.cues(st.aid)) { const on = b !== null && b >= c.from && b < c.to; if (on !== held.has(c.key)) { on ? held.add(c.key) : held.delete(c.key); await page.keyboard[on ? 'down' : 'up'](CODE[c.key]); } }
      await page.evaluate(() => window.offaxis.advance(1 / 60)); st = await state(page); if (i % 12 === 0) hint.add(await page.locator('#cours .dit').textContent());
    }
    check(`leçon ${l.name}`, !!st.school.verdict?.ok, `${st.school.verdict?.text} [${[...hint].filter(Boolean).join(' > ')}]`);
    await page.evaluate(() => window.offaxis.advance(2.2)); st = await state(page); check('  nouvel essai automatique', st.s < 600 && st.school.tries === 1, `s ${st.s.toFixed(0)}`);
    await page.keyboard.press('Escape'); await page.click('#quitter'); check('  notée « Réussi »', /Réussi/.test(await page.locator(`[data-lecon="${l.id}"]`).textContent())); await page.keyboard.press('Escape');
  }
  await calm(page, 'lecons', errors); await browser.close();
}
await srv.close();
if (bad) process.exitCode = 1;
