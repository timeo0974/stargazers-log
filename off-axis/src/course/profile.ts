/**
 * Courbe y(s) obtenue en intégrant une pente. On décrit une piste par ses pentes, pas par ses hauteurs :
 * c'est ce que l'on ressent en skiant, et la hauteur qui en sort est forcément lisse.
 */
export class Profile {
  private readonly ys: Float64Array;
  private readonly ds: Float64Array;
  readonly s0: number;
  readonly step: number;

  /** @param slope dérivée dy/ds, en fonction de s */
  constructor(slope: (s: number) => number, s0: number, s1: number, step = 0.5) {
    const n = Math.ceil((s1 - s0) / step) + 1;
    this.s0 = s0;
    this.step = step;
    this.ys = new Float64Array(n);
    this.ds = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const s = s0 + i * step;
      this.ds[i] = slope(s);
      // Simpson sur chaque pas
      if (i > 0) this.ys[i] = this.ys[i - 1] + (step / 6) * (this.ds[i - 1] + 4 * slope(s - step / 2) + this.ds[i]);
    }
  }

  /** Interpolation cubique d'Hermite : valeur et pente continues, donc aucun à-coup sous les skis. */
  y(s: number) {
    const n = this.ys.length - 1;
    const f = (s - this.s0) / this.step;
    if (f <= 0) return this.ys[0] + (s - this.s0) * this.ds[0];
    if (f >= n) return this.ys[n] + (s - this.s0 - n * this.step) * this.ds[n];
    const i = Math.floor(f), t = f - i, t2 = t * t, t3 = t2 * t;
    return (
      (2 * t3 - 3 * t2 + 1) * this.ys[i] + (t3 - 2 * t2 + t) * this.step * this.ds[i] +
      (3 * t2 - 2 * t3) * this.ys[i + 1] + (t3 - t2) * this.step * this.ds[i + 1]
    );
  }
}

/** Pente (en degrés, négative = descente) donnée à quelques abscisses, raccordée en douceur entre elles. */
export function slopeFromKeys(keys: ReadonlyArray<readonly [number, number]>) {
  return (s: number) => {
    let d = keys[0][1];
    if (s >= keys[keys.length - 1][0]) d = keys[keys.length - 1][1];
    else
      for (let i = 0; i < keys.length - 1; i++) {
        const [a, da] = keys[i], [b, db] = keys[i + 1];
        if (s >= a && s < b) {
          const t = (s - a) / (b - a);
          d = da + (db - da) * t * t * (3 - 2 * t);
          break;
        }
      }
    return Math.tan((d * Math.PI) / 180);
  };
}
