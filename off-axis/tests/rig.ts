/** Banc d'essai : le vrai clavier, la vraie boucle et la vraie physique, sans navigateur. Seul l'écran est simulé. */
import { vi } from 'vitest';
import { Input } from '../src/core/input.ts';
import { Loop } from '../src/core/loop.ts';
import { BIG_AIR, KICKERS } from '../src/course/big-air.ts';
import type { Course } from '../src/course/course.ts';
import { centerX, SNOWPARK } from '../src/course/snowpark.ts';
import type { Rail } from '../src/course/rail.ts';
import type { AidLevel } from '../src/physics/constants.ts';
import { SkierSim } from '../src/physics/skier.ts';

export type Code = 'KeyA' | 'KeyD' | 'KeyW' | 'KeyS' | 'Space' | 'ArrowLeft' | 'ArrowRight' | 'ArrowDown' | 'ShiftLeft' | 'KeyQ' | 'KeyE' | 'KeyF' | 'KeyR';
type Handler = (e: Record<string, unknown>) => void;

export class Rig {
  readonly sim: SkierSim;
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

  /** @param aid les tests des phases 2 et Snowpark décrivent une rotation lancée en l'air : c'est le mode Assisté */
  constructor(hz = 60, course: Course = BIG_AIR, aid: AidLevel = 'assiste') {
    this.hz = hz;
    this.sim = new SkierSim(course); this.sim.aidLevel = aid;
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

export const rail = (id: string): Rail => SNOWPARK.rails.find((r) => r.id === id)!;

/** Snowpark : un pilote qui suit une ligne avec A et D, comme un joueur. */
export class Park extends Rig {
  readonly line: number;
  constructor(line: number, hz = 60, aid: AidLevel = 'assiste') { super(hz, SNOWPARK, aid); this.line = line; }
  /** suit la ligne, à `offset` mètres près, jusqu'à la condition */
  follow(done: (k: SkierSim) => boolean, offset = 0, max = 90) {
    let since = 0, tapUntil = 0;
    this.until((k) => {
      if (done(k)) return true;
      if (k.ride.rail) {
        // équilibre : un coup bref à l'opposé, 0,2 s après avoir vu le corps partir
        const lean = k.ride.sway + k.ride.swayRate * 0.12;
        if (Math.abs(lean) < 0.09) since = this.now;
        if (this.now < tapUntil) return false;
        this.lift('KeyA', 'KeyD');
        if (this.now - since > 200 && this.now - tapUntil > 90) { this.press(lean > 0 ? 'KeyA' : 'KeyD'); tapUntil = this.now + 110; }
        return false;
      }
      since = this.now;
      const v = Math.hypot(k.vel.x, k.vel.z), ahead = 3 + v * 0.55, want = Math.atan2(centerX(k.s + ahead) + this.line + offset - k.pos.x, ahead), dir = v > 1 ? Math.atan2(k.vel.x, -k.vel.z) : 0;
      const e = k.grounded && k.fall < 0 ? want - dir - k.lean * 0.12 : 0;
      if (e > 0.03) this.press('KeyD'); else this.lift('KeyD');
      if (e < -0.03) this.press('KeyA'); else this.lift('KeyA');
      return false;
    }, max);
    return this.lift('KeyA', 'KeyD');
  }
  /** arrive en face d'un rail, à `before` mètres de son début */
  to(r: Rail, before = 2.2, offset = 0) { return this.follow((k) => k.s > r.s0 - before, offset); }
}
