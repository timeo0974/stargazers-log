import { DT } from '../physics/constants.ts';

/** Physique à pas fixe, rendu libre. `alpha` dit où l'image se situe entre les deux derniers pas. */
export class Loop {
  private acc = 0;
  private last = 0;
  private readonly tick: () => void;
  private readonly draw: (dt: number, alpha: number) => void;

  constructor(tick: () => void, draw: (dt: number, alpha: number) => void) { this.tick = tick; this.draw = draw; }

  advance(seconds: number) {
    this.acc += seconds;
    // l'epsilon évite de perdre un pas quand le temps tombe pile sur un multiple
    while (this.acc >= DT - 1e-9) { this.tick(); this.acc -= DT; }
    this.draw(seconds, Math.min(1, Math.max(0, this.acc / DT)));
  }

  run() {
    const frame = (now: number) => {
      requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
      this.last = now;
      this.advance(dt);
    };
    requestAnimationFrame(frame);
  }
}
