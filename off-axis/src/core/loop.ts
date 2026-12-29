import { DT } from '../physics/constants.ts';

/** Physique à pas fixe, rendu libre. `alpha` dit où l'image se situe entre les deux derniers pas. */
export class Loop {
  private acc = 0;
  private last = 0;
  private readonly tick: (at: number) => void;
  private readonly draw: (dt: number, alpha: number) => void;

  constructor(tick: (at: number) => void, draw: (dt: number, alpha: number) => void) { this.tick = tick; this.draw = draw; }

  /** @param now heure de l'image en ms ; absente quand on avance à la main : les touches comptent alors tout de suite */
  advance(seconds: number, now = Infinity) {
    this.acc += seconds;
    // l'epsilon évite de perdre un pas quand le temps tombe pile sur un multiple
    while (this.acc >= DT - 1e-9) {
      this.acc -= DT;
      // heure réelle que ce pas représente : une touche agit au bon pas, même à 30 images par seconde
      this.tick(now - this.acc * 1000);
    }
    this.draw(seconds, Math.min(1, Math.max(0, this.acc / DT)));
  }

  run() {
    const frame = (now: number) => {
      requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - (this.last || now)) / 1000);
      this.last = now;
      this.advance(dt, now);
    };
    requestAnimationFrame(frame);
  }
}
