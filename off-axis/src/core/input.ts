import { clamp, damp } from '../course/maths.ts';
import type { Controls } from '../physics/skier.ts';

/**
 * Clavier par position physique (event.code) : W, A, S, D restent au même endroit sur un clavier QWERTZ ou AZERTY.
 * Tactile : un joystick apparaît sous le pouce, dans la moitié gauche.
 */
export class Input {
  readonly down = new Set<string>();
  readonly controls: Controls = { steer: 0, tuck: 0, brake: 0 };
  onRestart = () => {};
  onPause = () => {};
  onAny = () => {};
  private stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private readonly pad: HTMLElement;
  private readonly knob: HTMLElement;

  constructor(surface: HTMLElement, pad: HTMLElement) {
    this.pad = pad;
    this.knob = pad.firstElementChild as HTMLElement;
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      // un raccourci système peut avaler le relâchement : on repart de zéro
      if (e.metaKey || e.ctrlKey || e.altKey) { this.down.clear(); return; }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      this.down.add(e.code);
      if (e.code === 'KeyR') this.onRestart();
      else if (e.code === 'Escape') this.onPause();
      else this.onAny();
    });
    addEventListener('keyup', (e) => {
      this.down.delete(e.code);
      if (e.key === 'Meta' || e.key === 'Control' || e.key === 'Alt') this.down.clear();
    });
    addEventListener('blur', () => { this.down.clear(); this.release(); });
    const R = 56;
    surface.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      this.onAny();
      if (this.stick || e.clientX > innerWidth * 0.62) return;
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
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
    const up = (e: PointerEvent) => { if (this.stick?.id === e.pointerId) this.release(); };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  private release() {
    this.stick = null;
    this.pad.classList.remove('on');
  }

  /** Une fois par pas physique. Les touches montent vite mais pas d'un coup : le carving reste rond. */
  sample(dt: number) {
    const k = (c: string) => (this.down.has(c) ? 1 : 0), c = this.controls;
    let steer = k('KeyD') - k('KeyA'), tuck = k('KeyW'), brake = k('KeyS'), tau = 0.07;
    if (this.stick) {
      const { dx, dy } = this.stick, dead = 0.14;
      steer = Math.sign(dx) * Math.max(0, (Math.abs(dx) - dead) / (1 - dead)) ** 1.35;
      tuck = clamp((-dy - 0.3) / 0.4, 0, 1);
      brake = clamp((dy - 0.35) / 0.45, 0, 1);
      tau = 0.035;
    }
    c.steer = damp(c.steer, steer, tau, dt);
    c.tuck = tuck;
    c.brake = damp(c.brake, brake, 0.05, dt);
    return c;
  }
}
