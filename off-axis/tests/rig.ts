/** Banc d'essai : le vrai clavier, la vraie boucle et la vraie physique, sans navigateur. Seul l'écran est simulé. */
import { vi } from 'vitest';
import { Input } from '../src/core/input.ts';
import { Loop } from '../src/core/loop.ts';
import { KICKERS } from '../src/course/course.ts';
import { SkierSim } from '../src/physics/skier.ts';

export type Code = 'KeyA' | 'KeyD' | 'KeyW' | 'KeyS' | 'Space' | 'ArrowLeft' | 'ArrowRight' | 'ArrowDown';
type Handler = (e: Record<string, unknown>) => void;

export class Rig {
  readonly sim = new SkierSim();
  readonly input: Input;
  readonly hz: number;
  private readonly on: Record<string, Handler[]> = {};
  private readonly plan: Array<{ at: number; code: Code; down: boolean }> = [];
  private frame: (now: number) => void = () => {};
  private readonly held = new Set<Code>();
  /** appelé à chaque pas physique */
  each: (k: SkierSim) => void = () => {};
  /** heure de l'écran simulé, en ms */
  now = 1000;

  constructor(hz = 60) {
    this.hz = hz;
    const el = () => ({ addEventListener: () => {}, style: {}, classList: { add: () => {}, remove: () => {} }, firstElementChild: { style: {} } }) as unknown as HTMLElement;
    vi.stubGlobal('addEventListener', (type: string, f: Handler) => { (this.on[type] ??= []).push(f); });
    vi.stubGlobal('requestAnimationFrame', (f: (now: number) => void) => { this.frame = f; return 1; });
    this.input = new Input(el(), el(), el());
    const loop = new Loop((at) => { this.sim.step(this.input.sample(1 / 120, at)); this.each(this.sim); }, () => {});
    loop.run();
    this.frame(this.now);
    this.sim.start();
  }

  private fire(code: Code, down: boolean, at: number) {
    if (down === this.held.has(code)) return;
    if (down) this.held.add(code); else this.held.delete(code);
    for (const f of this.on[down ? 'keydown' : 'keyup']) f({ code, key: code, timeStamp: at, repeat: false, preventDefault() {} });
  }
  press(...c: Code[]) { for (const k of c) this.fire(k, true, this.now); return this; }
  lift(...c: Code[]) { for (const k of c.length ? c : [...this.held]) this.fire(k, false, this.now); return this; }
  /** programme une touche `after` secondes après maintenant, à la milliseconde près, comme un vrai doigt entre deux images */
  later(after: number, code: Code, down: boolean) { this.plan.push({ at: this.now + after * 1000, code, down }); this.plan.sort((a, b) => a.at - b.at); return this; }

  /** Affiche des images jusqu'à la condition. */
  until(done: (k: SkierSim) => boolean, max = 70) {
    const end = this.now + max * 1000;
    while (!done(this.sim)) {
      if (this.now > end) throw new Error(`jamais atteint : s=${this.sim.s.toFixed(0)}, ${this.sim.grounded ? 'au sol' : 'en l’air'}`);
      this.now += 1000 / this.hz;
      while (this.plan.length && this.plan[0].at <= this.now) { const p = this.plan.shift()!; this.fire(p.code, p.down, p.at); }
      this.frame(this.now);
    }
    return this;
  }
  wait(seconds: number) { const end = this.now + seconds * 1000 - 0.01; return this.until(() => this.now >= end); }

  /** temps avant le prochain lip */
  toLip(i = 0) { const k = this.sim; return k.grounded ? (KICKERS[i].lip - k.s) / Math.max(-k.vel.z, 1) : 99; }
  /** monte le kicker `i`, avec un pop parfait si demandé, et s'arrête juste après l'envol */
  launch(i = 0, pop = true) {
    this.until((k) => k.s > KICKERS[i].lip - 45);
    if (pop) { this.press('Space').until(() => this.toLip(i) < 0.09); this.lift('Space'); }
    return this.until((k) => !k.grounded && k.s > KICKERS[i].lip - 1);
  }
  /** laisse retomber et rend le compte rendu du saut */
  land() { const n = this.sim.landings; this.until((k) => k.landings > n, 9); return this.sim.lastJump!; }
}
