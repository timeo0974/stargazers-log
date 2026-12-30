import { clamp, damp } from '../course/maths.ts';
import { noControls, type Controls } from '../physics/skier.ts';

/** Joystick : part de la course à partir de laquelle une direction compte comme une touche, et où elle se relâche. */
const ON = 0.5, OFF = 0.34;
/** Touches de grab, dans l'ordre de GRABS : mute, tail, japan, safety. */
const GRAB: Record<string, number> = { ShiftLeft: 0, ShiftRight: 0, KeyQ: 1, KeyE: 2, KeyF: 3 };

/**
 * Clavier par position physique (event.code) : W, A, S, D restent au même endroit sur un clavier QWERTZ ou AZERTY.
 * Tactile : un joystick apparaît sous le pouce, dans la moitié gauche, et les boutons POP et GRAB à droite.
 *
 * Chaque appui est daté. La physique le lit au pas qui correspond à cette heure : le jeu répond pareil à 30 ou 144 images par seconde.
 */
export class Input {
  /** touches enfoncées à l'instant */
  readonly down = new Set<string>();
  /** touches telles que la physique les voit au pas en cours */
  private readonly live = new Set<string>();
  private queue: Array<{ code: string; on: boolean; at: number }> = [];
  readonly controls: Controls = noControls();
  onRestart = () => {};
  onPause = () => {};
  onCheckpoint = () => {};
  /** n'importe quel appui ; la touche, si c'en est une */
  onAny: (code?: string) => void = () => {};
  private stick: { id: number; x: number; y: number; dx: number; dy: number; h: number; v: number } | null = null;
  private readonly pad: HTMLElement;
  private readonly knob: HTMLElement;

  constructor(surface: HTMLElement, pad: HTMLElement, pop: HTMLElement, grab: HTMLElement | null = null) {
    this.pad = pad;
    this.knob = pad.firstElementChild as HTMLElement;
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // un raccourci système peut avaler le relâchement : on repart de zéro
      if (e.metaKey || e.ctrlKey || e.altKey) { this.clear(); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.set(e.code, true, e.timeStamp);
      if (e.code === 'KeyR') this.onRestart();
      else if (e.code === 'KeyC') this.onCheckpoint();
      else if (e.code === 'Escape') this.onPause();
      else this.onAny(e.code);
    });
    addEventListener('keyup', (e) => {
      this.set(e.code, false, e.timeStamp);
      if (e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') this.clear();
    });
    addEventListener('blur', () => { this.clear(); this.release(); });
    const R = 56;
    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.onAny();
      if (this.stick || e.clientX > innerWidth * 0.62) return;
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0, h: 0, v: 0 };
      this.pad.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      this.pad.classList.add('on');
      this.knob.style.transform = '';
    });
    addEventListener('pointermove', (e) => {
      const s = this.stick;
      if (!s || e.pointerId !== s.id) return;
      s.dx = clamp((e.clientX - s.x) / R, -1, 1);
      s.dy = clamp((e.clientY - s.y) / R, -1, 1);
      this.knob.style.transform = `translate(${s.dx * R * 0.7}px, ${s.dy * R * 0.7}px)`;
    });
    // bouton POP : le même geste que la barre d'espace
    let thumb = -1;
    pop.addEventListener('pointerdown', (e) => { e.preventDefault(); thumb = e.pointerId; pop.classList.add('on'); this.onAny('Space'); this.set('Space', true, e.timeStamp); });
    // bouton GRAB : la direction du joystick au moment de l'appui choisit lequel
    let other = -1, code = '';
    grab?.addEventListener('pointerdown', (e) => {
      e.preventDefault(); other = e.pointerId; grab.classList.add('on'); this.onAny();
      const s = this.stick, far = s ? Math.hypot(s.dx, s.dy) : 0;
      code = !s || far < 0.4 ? 'ShiftLeft' : Math.abs(s.dx) > Math.abs(s.dy) * 1.4 ? 'KeyF' : s.dy > 0 ? 'KeyQ' : 'KeyE';
      this.set(code, true, e.timeStamp);
    });
    const up = (e: PointerEvent) => {
      if (other === e.pointerId) { other = -1; grab?.classList.remove('on'); this.set(code, false, e.timeStamp); }
      if (this.stick?.id === e.pointerId) this.release();
      if (thumb === e.pointerId) { thumb = -1; pop.classList.remove('on'); this.set('Space', false, e.timeStamp); }
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  /** départ du joystick, si le pouce touche l'écran */
  get thumb() { return this.stick; }

  private set(code: string, on: boolean, at: number) {
    if (on) this.down.add(code); else this.down.delete(code);
    this.queue.push({ code, on, at });
  }

  /** Oublie toutes les touches. */
  clear() { this.down.clear(); this.live.clear(); this.queue.length = 0; }
  /** Oublie une touche sans attendre son relâchement (Espace qui vient de fermer le menu, par exemple). */
  forget(code: string) { this.down.delete(code); this.live.delete(code); this.queue = this.queue.filter((q) => q.code !== code); }

  private release() {
    this.stick = null;
    this.pad.classList.remove('on');
  }

  /** Une fois par pas physique. @param at heure que ce pas représente, en ms */
  sample(dt: number, at = Infinity) {
    while (this.queue.length && this.queue[0].at <= at) {
      const q = this.queue.shift()!;
      if (q.on) this.live.add(q.code); else this.live.delete(q.code);
      if (q.on && q.code in GRAB) this.controls.air.grab = GRAB[q.code];
      if (q.on && q.code === 'KeyW') this.controls.air.last = 1;
      if (q.on && q.code === 'KeyS') this.controls.air.last = -1;
    }
    const k = (c: string) => (this.live.has(c) ? 1 : 0), c = this.controls, a = c.air;
    // les touches montent vite mais pas d'un coup : le carving reste rond
    let steer = k('KeyD') - k('KeyA'), tuck = k('KeyW'), brake = k('KeyS'), tau = 0.07;
    a.spin = steer; a.front = a.up = tuck > 0; a.back = brake > 0;
    a.side = k('ArrowRight') - k('ArrowLeft'); a.slow = k('ArrowDown') > 0;
    c.jump = k('Space') > 0;
    // la dernière touche de grab pressée gagne, tant qu'elle est tenue
    if (a.grab >= 0 && !Object.keys(GRAB).some((q) => GRAB[q] === a.grab && this.live.has(q))) { a.grab = -1; for (const q in GRAB) if (this.live.has(q)) a.grab = GRAB[q]; }
    if (this.stick) {
      const s = this.stick, { dx, dy } = s, dead = 0.14;
      steer = Math.sign(dx) * Math.max(0, (Math.abs(dx) - dead) / (1 - dead)) ** 1.35;
      tuck = clamp((-dy - 0.3) / 0.4, 0, 1);
      brake = clamp((dy - 0.35) / 0.45, 0, 1);
      tau = 0.035;
      // en l'air, le joystick devient quatre touches ; l'hystérésis évite qu'une direction clignote
      const snap = (v: number, was: number) => (Math.abs(v) > (was && Math.sign(v) === was ? OFF : ON) ? Math.sign(v) : 0);
      s.h = snap(dx, s.h); s.v = snap(dy, s.v);
      a.spin = s.h; a.front = s.v < 0; a.back = s.v > 0; a.last = -s.v; a.up = dy < -0.3;
    }
    c.steer = damp(c.steer, steer, tau, dt);
    c.tuck = tuck;
    c.brake = damp(c.brake, brake, 0.05, dt);
    return c;
  }
}
