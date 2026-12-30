import type { Course } from '../course/course.ts';
import type { Checkpoint } from '../game/checkpoints.ts';

const V = { x: 0, y: 0, z: 0 };
const INK = '#1d2561', WARM = '#ff9a5c', PIPE = '#6fe0ff';
/** De la piste au dessin : la largeur est agrandie, sinon la piste ne serait qu'un trait. */
export class Projection {
  readonly w: number; readonly h: number;
  private readonly s0: number; private readonly ky: number; private readonly x0: number; private readonly kx: number; private readonly pad: number;
  constructor(c: Course, w: number, h: number, pad: number) {
    this.w = w; this.h = h; this.pad = pad; this.s0 = c.start.s;
    let lo = Infinity, hi = -Infinity; for (let s = c.start.s; s <= c.finish; s += 5) { lo = Math.min(lo, c.centerX(s) - c.halfWidth(s)); hi = Math.max(hi, c.centerX(s) + c.halfWidth(s)); }
    this.ky = (h - pad * 2) / (c.finish - c.start.s); this.kx = Math.min((w - pad * 2) / (hi - lo), this.ky * 5); this.x0 = w / 2 - ((lo + hi) / 2) * this.kx;
  }
  x(x: number) { return this.x0 + x * this.kx; }
  y(s: number) { return this.pad + (s - this.s0) * this.ky; }
}

/** Dessine la piste, ses sauts et ses rails. Une seule fois par piste et par taille : rien n'est redessiné pendant la descente. */
export function drawMap(canvas: HTMLCanvasElement, c: Course, points: readonly Checkpoint[], open: number, w: number, h: number) {
  const r = Math.min(devicePixelRatio || 1, 2), big = w > 90, p = new Projection(c, w, h, big ? 12 : 7), g = canvas.getContext('2d')!;
  canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
  g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round';
  const side = (k: number) => { for (let s = c.start.s; s <= c.finish; s += 4) g.lineTo(p.x(c.centerX(s) + k * c.halfWidth(s)), p.y(s)); }, back = () => { for (let s = c.finish; s >= c.start.s; s -= 4) g.lineTo(p.x(c.centerX(s) - c.halfWidth(s)), p.y(s)); };
  g.beginPath(); side(1); back(); g.closePath(); g.fillStyle = 'rgb(240 244 255 / .86)'; g.fill(); g.lineWidth = big ? 2 : 1.4; g.strokeStyle = INK; g.stroke();
  // arrivée en damier
  const n = 8, x0 = p.x(c.centerX(c.finish) - c.halfWidth(c.finish)), x1 = p.x(c.centerX(c.finish) + c.halfWidth(c.finish)), q = (x1 - x0) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) { g.fillStyle = INK; g.fillRect(x0 + i * q, p.y(c.finish) - (j + 1) * q * 0.7, q, q * 0.7); }
  // sauts : la face, et une flèche dans le sens du vol. Les rampes devant un rail appartiennent au rail.
  for (const k of c.kickers) {
    if (k.pop !== undefined && k.pop < 1) continue;
    const x = p.x(c.centerX(k.lip) + k.u), y = p.y(k.lip), a = Math.max(big ? 7 : 4, (p.x(k.half) - p.x(0)) * 0.85), t = big ? 9 : 5;
    g.fillStyle = INK; g.beginPath(); g.moveTo(x - a, y - t * 0.5); g.lineTo(x + a, y - t * 0.5); g.lineTo(x, y + t); g.closePath(); g.fill();
  }
  for (const t of c.rails) {
    t.at(0, V); const x = p.x(V.x), y0 = p.y(t.s0), y1 = Math.max(p.y(t.s1), y0 + (big ? 7 : 4)); t.at(t.length, V); const xe = p.x(V.x);
    g.strokeStyle = INK; g.lineWidth = big ? 6 : 4.4; g.beginPath(); g.moveTo(x, y0); g.lineTo(xe, y1); g.stroke();
    g.strokeStyle = PIPE; g.lineWidth = big ? 3.4 : 2.4; g.stroke();
  }
  points.forEach((cp, i) => {
    const y = p.y(cp.s), l = p.x(c.centerX(cp.s) - c.halfWidth(cp.s)), e = p.x(c.centerX(cp.s) + c.halfWidth(cp.s)), on = i < open;
    g.strokeStyle = on ? '#d9541a' : 'rgb(29 37 97 / .4)'; g.lineWidth = big ? 2 : 1.4; g.setLineDash(on ? [] : [3, 3]); g.beginPath(); g.moveTo(l, y); g.lineTo(e, y); g.stroke(); g.setLineDash([]);
    if (big) { g.strokeStyle = 'rgb(255 255 255 / .8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(e, y); g.lineTo(w, y); g.stroke(); }
    g.beginPath(); g.arc(e, y, big ? 5.5 : 3.2, 0, 7); g.fillStyle = on ? WARM : '#fff'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = INK; g.stroke();
  });
  return p;
}

/** Bande étroite pendant la descente : le fond est fixe, seul le point du skieur bouge. */
export class MiniMap {
  private readonly canvas: HTMLCanvasElement; private readonly dot: HTMLElement; private p: Projection | null = null; private key = ''; private x = -1; private y = -1;
  constructor(root: HTMLElement) { this.canvas = root.querySelector('canvas')!; this.dot = root.querySelector('i')!; }
  setup(c: Course, points: readonly Checkpoint[], open: number) {
    const h = Math.round(Math.max(130, Math.min(innerHeight - 190, 380))), key = `${c.id} ${open} ${h}`; if (key === this.key) return;
    this.key = key; this.p = drawMap(this.canvas, c, points, open, 54, h);
  }
  move(x: number, s: number) {
    if (!this.p) return;
    // au demi-pixel : le reste du temps, rien n'est écrit dans la page
    const px = Math.round(this.p.x(x) * 2) / 2, py = Math.round(Math.min(this.p.h, Math.max(0, this.p.y(s))) * 2) / 2;
    if (px !== this.x || py !== this.y) { this.x = px; this.y = py; this.dot.style.transform = `translate(${px}px, ${py}px)`; }
  }
}

/** Grande carte : un vrai bouton par checkpoint, relié à sa place sur la piste. */
export class BigMap {
  private readonly root: HTMLElement; private readonly pick: (i: number) => void;
  constructor(root: HTMLElement, pick: (i: number) => void) { this.root = root; this.pick = pick; }
  setup(c: Course, points: readonly Checkpoint[], open: number, last: number, x: number, s: number) {
    const w = 118, h = Math.round(Math.max(points.length * 42 + 10, Math.min(innerHeight - (innerWidth < innerHeight ? 460 : innerHeight > 420 ? 150 : 70), 520))), canvas = document.createElement('canvas'), p = drawMap(canvas, c, points, open, w, h);
    const me = document.createElement('i'); me.className = 'moi'; me.style.transform = `translate(${p.x(x)}px, ${p.y(Math.min(Math.max(s, c.start.s), c.finish))}px)`;
    // deux modules proches : leurs boutons s'écartent, un trait les relie à leur place
    const at = points.map((q) => p.y(q.s)), gap = 42, y = [...at];
    for (let i = 1; i < y.length; i++) y[i] = Math.max(y[i], y[i - 1] + gap);
    for (let i = y.length - 1, top = h - 20; i >= 0; i--, top = y[i + 1] - gap) y[i] = Math.min(y[i], top);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', '34'); svg.setAttribute('height', String(h)); svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = y.map((v, i) => `<path d="M0 ${at[i]}L14 ${at[i]}L26 ${v}H34"/>`).join('');
    const list = document.createElement('div'); list.className = 'reprises'; list.style.height = `${h}px`;
    points.forEach((q, i) => {
      const b = document.createElement('button'); b.type = 'button'; b.style.top = `${y[i] - 19}px`; b.disabled = i >= open; b.dataset.point = String(i);
      b.append(q.name); const t = document.createElement('small'); t.textContent = i >= open ? 'pas encore atteint' : i === last ? 'dernier passé' : q.kind; b.append(t);
      b.setAttribute('aria-label', i >= open ? `${q.name}, pas encore atteint` : `Repartir de : ${q.name}`);
      b.addEventListener('click', () => this.pick(i)); list.append(b);
    });
    const key = document.createElement('p'); key.className = 'legende'; key.innerHTML = '<span><i></i>Toi</span><span><i class="saut"></i>Saut</span><span><i class="rail"></i>Rail</span><span><i class="cp"></i>Checkpoint</span>';
    this.root.replaceChildren(canvas, me, svg, list, key);
  }
}
