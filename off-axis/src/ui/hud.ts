import type { SkierSim, JumpInfo } from '../physics/skier.ts';
import type { AidLevel } from '../physics/constants.ts';
import { GRABS } from '../physics/grabs.ts';
import { armedFamily, figureName, liveFamily } from '../game/figures.ts';
import type { Act } from '../game/coach.ts';
import type { Cue, Key, Lesson } from '../game/training.ts';
import { seconds } from '../game/records.ts';

const deg = (r: number) => (r * 180) / Math.PI;
/** Nombre entier affiché : aucun texte n'est fabriqué tant qu'il ne change pas. */
export class Count { private was = NaN; private readonly el: HTMLElement; constructor(el: HTMLElement) { this.el = el; } set(v: number) { const n = Math.round(v); if (n !== this.was) { this.was = n; this.el.textContent = String(n); } } }
/** N'écrit dans la page que ce qui change : rien à recalculer les autres images. */
class Slot { private was = ''; private readonly el: HTMLElement; constructor(el: HTMLElement) { this.el = el; } set(t: string) { if (t !== this.was) this.el.textContent = this.was = t; } }
class Bar { private was = -1; private readonly el: HTMLElement; constructor(el: HTMLElement) { this.el = el; } set(v: number) { const q = Math.round(v * 100); if (q !== this.was) { this.was = q; this.el.style.transform = `scaleX(${q / 100})`; } } }

const TURN = 2 * Math.PI, R = 15, LOOP = 2 * Math.PI * R;
const VERDICT: Record<JumpInfo['outcome'], string> = { propre: 'Propre', 'rattrapée': 'Rattrapée', 'déséquilibrée': 'Déséquilibrée', 'chutée': 'Chute' };

/** Jauge d'élan sur la neige, puis nom de la figure et degrés en l'air. */
export class Hud {
  private readonly figure: HTMLElement; private readonly name: Slot; private readonly turn: Slot; private readonly sub: Slot; private readonly ring: SVGCircleElement;
  private readonly gauge: HTMLElement; private readonly squat: Bar; private readonly wind: Bar; private readonly armed: Slot;
  private hold = 0; private state = '';
  /** dernière figure écrite : rien n'est refait tant que ni le nom ni le degré ne changent */
  private family = ''; private grab = ''; private turned = -1; private shown = false;
  /** visible, et comment : `air` en vol, `ok` ou `rate` à la réception, vide sinon */
  private mark(s: string) { if (s !== this.state) { this.figure.className = this.state = s; } }

  constructor(figure: HTMLElement, gauge: HTMLElement) {
    this.figure = figure; this.gauge = gauge; const q = (e: HTMLElement, s: string) => e.querySelector<HTMLElement>(s)!;
    this.name = new Slot(q(figure, 'b')); this.turn = new Slot(q(figure, 'em')); this.sub = new Slot(q(figure, 'small')); this.ring = figure.querySelector('.plein')!;
    this.squat = new Bar(q(gauge, '.appui u')); this.wind = new Bar(q(gauge, '.elan u')); this.armed = new Slot(q(gauge, '.elan b'));
  }
  reset() { this.hold = 0; this.mark(''); this.gauge.classList.remove('on'); }

  update(k: SkierSim, dt: number) {
    // --- sur la neige : compression et élan
    const { spin, flip } = k.arm, wound = Math.max(Math.abs(spin), Math.abs(flip)), ready = k.grounded && k.fall < 0 && (k.charge > 0 || wound > 0.04);
    this.gauge.classList.toggle('on', ready);
    // en Assisté, l'élan ne se montre que s'il existe : la rotation se lance en l'air
    this.gauge.classList.toggle('simple', k.aid.launch && wound <= 0.04);
    if (ready) { this.squat.set(k.charge); this.wind.set(Math.min(1, wound)); this.armed.set(armedFamily(spin, flip) || 'Tout droit'); }
    // --- en l'air
    if (!k.grounded && k.fall < 0 && !k.ride.rail) {
      const r = k.rot, family = liveFamily(r), grab = k.grab > 0.6 ? GRABS[k.grabKind].name.toUpperCase() : '';
      if (family || grab) {
        const flips = r.axis === 'backflip' || r.axis === 'frontflip', a = Math.abs(r.total), per = r.axis === 'spin' ? Math.PI : TURN, off = Math.abs(a - Math.round(a / per) * per);
        // l'anneau se remplit à chaque tour et vire à l'orange quand les skis sont dans le bon sens pour poser
        const turned = Math.round(deg(a)), pose = !!family && a > 1 && off < (flips ? 0.44 : 0.52);
        if (family !== this.family || grab !== this.grab || turned !== this.turned || !this.shown) {
          this.family = family; this.grab = grab; this.turned = turned; this.shown = true;
          this.name.set(family && grab ? `${family} / ${grab}` : family || grab); this.turn.set(family ? `${turned}°` : ''); this.sub.set('');
          this.ring.style.strokeDasharray = `${((family ? a % TURN : 0) / TURN) * LOOP} ${LOOP}`;
        }
        this.mark(family ? (pose ? 'air pose' : 'air') : 'air seul'); this.hold = 0;
      } else if (this.hold <= 0) this.mark('');
      return;
    }
    this.shown = false;
    if (this.hold > 0 && (this.hold -= dt) <= 0) this.mark(''); else if (this.hold <= 0) this.mark('');
  }

  /** Réception : nom complet, arrondi au demi-tour, et tenue. */
  land(j: JumpInfo) {
    const name = figureName({ ...j, out: j.rail ? j.rail.out : null }); if (!name && j.airTime < 0.9) return;
    this.name.set(name || seconds(j.airTime)); this.turn.set('');
    this.sub.set([VERDICT[j.outcome] + (j.switched ? ' en switch' : ''), name && j.airTime > 0.9 && seconds(j.airTime), j.airTime > 0.9 && `${j.distance.toFixed(0)} m`].filter(Boolean).join(' · '));
    this.mark(j.outcome === 'chutée' ? 'rate' : 'ok'); this.hold = 2.4;
  }
  /** La réception n'a pas tenu. */
  fail() { if (this.state === 'ok') { this.mark('rate'); this.sub.set('Chute'); } else if (this.state.startsWith('air')) this.mark(''); }
}

/** Phrases du guide : la grande, puis la petite. */
const SAY = (touch: boolean, normal: boolean): Record<Act, [string, string]> => {
  const pop = touch ? 'POP' : 'ESPACE', dirs = touch ? '→ ou ↓' : 'D ou S', side = touch ? '→' : 'D', tour = touch ? '→ tourne, ↓ backflip' : 'D tourne, S backflip';
  return {
    '': ['', ''], droit: ['', ''],
    pop: [`Tiens ${pop}`, `puis, en l’air, pousse ${dirs}`], 'lache-pop': [`Lâche ${pop} !`, normal ? '' : `puis pousse ${dirs}`],
    'pop-direction': [`Tiens ${pop} et ${dirs}`, 'la rotation se prépare sur la neige'], direction: [`Pousse aussi ${dirs}`, `sans lâcher ${pop}`],
    pousse: [`Pousse ${dirs}`, tour], 'pousse-spin': [`Pousse ${side}`, 'plus le temps pour un flip'], tiens: ['Tiens', ''], lache: ['Lâche !', ''],
    rien: ['Rien d’armé', `pousse ${dirs} avant le bord, ou choisis Assisté dans Options`],
  };
};
/** Guide pendant la descente : quoi presser maintenant, en grand, et le bouton concerné qui s'allume. */
export class Advice {
  private was = ''; private words = SAY(false, false); private readonly big: Slot; private readonly small: Slot;
  private readonly root: HTMLElement; private readonly pop: HTMLElement; private readonly pad: HTMLElement;
  constructor(root: HTMLElement, pop: HTMLElement, pad: HTMLElement) { this.root = root; this.pop = pop; this.pad = pad; this.big = new Slot(root.querySelector('b')!); this.small = new Slot(root.querySelector('small')!); }
  setup(touch: boolean, normal: boolean) { this.words = SAY(touch, normal); this.was = '-'; this.show(''); }
  /** @param thumb où se trouve le pouce gauche, s'il touche l'écran : les flèches se placent dessous */
  show(act: Act, thumb: { x: number; y: number } | null = null) {
    const aim = act === 'pousse' || act === 'pousse-spin' || act === 'pop-direction' || act === 'direction', key = `${act} ${aim && thumb ? `${thumb.x} ${thumb.y}` : ''}`;
    if (key === this.was) return; this.was = key;
    const [big, small] = this.words[act]; if (big) { this.big.set(big); this.small.set(small); }
    this.root.className = `${big ? 'on' : ''}${act === 'lache' || act === 'lache-pop' ? ' va' : ''}`;
    this.pop.classList.toggle('appel', act === 'pop' || act === 'pop-direction'); this.pop.classList.toggle('va', act === 'lache-pop');
    this.pad.className = aim ? (act === 'pousse-spin' ? 'on cote' : 'on') : ''; if (aim) { this.pad.style.left = thumb ? `${thumb.x}px` : ''; this.pad.style.top = thumb ? `${thumb.y}px` : ''; }
  }
}

const LABEL: Record<'clavier' | 'doigt', Record<Key, string>> = { clavier: { pop: 'ESPACE', droite: 'D', arriere: 'S', grab: 'MAJ' }, doigt: { pop: 'POP', droite: '→', arriere: '↓', grab: 'GRAB' } };
const AHEAD = 1.7, PX = 118;

/** Partition d'entraînement : une ligne par touche. Les barres glissent vers la touche : elle s'allume quand il faut la tenir. */
export class Score {
  private readonly root: HTMLElement; private readonly rows: HTMLElement; private readonly say: Slot; private readonly head: Slot; private readonly tally: Slot;
  private cues: Cue[] = []; private bars: Array<{ row: HTMLElement; key: HTMLElement; bar: HTMLElement; edge: HTMLElement; on: boolean }> = []; private words = LABEL.clavier;
  constructor(root: HTMLElement) { this.root = root; this.rows = root.querySelector('.lignes')!; const q = (s: string) => new Slot(root.querySelector<HTMLElement>(s)!); this.say = q('.dit'); this.head = q('.titre'); this.tally = q('.bilan'); }

  setup(lesson: Lesson, level: AidLevel, touch: boolean) {
    this.cues = lesson.cues(level); this.words = touch ? LABEL.doigt : LABEL.clavier; this.head.set(lesson.name);
    this.bars = this.cues.map((c) => {
      const row = document.createElement('div'); row.className = 'ligne'; row.innerHTML = '<kbd></kbd><span><u></u><i></i></span>';
      const key = row.querySelector('kbd')!, bar = row.querySelector('u')!, edge = row.querySelector('i')!;
      key.textContent = this.words[c.key]; bar.style.width = `${(c.to - c.from) * PX}px`;
      return { row, key, bar, edge, on: false };
    });
    this.rows.replaceChildren(...this.bars.map((b) => b.row));
  }
  count(tries: number, wins: number) { this.tally.set(tries ? `${wins} réussi${wins > 1 ? 's' : ''} sur ${tries}` : 'Premier essai'); }

  /** @param beat secondes autour du bord, NaN quand le saut est fini */
  update(beat: number, verdict: { ok: boolean; text: string } | null) {
    this.root.classList.toggle('ok', !!verdict?.ok); this.root.classList.toggle('rate', !!verdict && !verdict.ok);
    const list = (c: Cue[]) => [...new Set(c.map((q) => this.words[q.key]))].join(' + '); let on: Cue[] = [], soon: Cue[] = [], off: Cue[] = [];
    this.cues.forEach((c, i) => {
      const b = this.bars[i], live = beat >= c.from && beat < c.to; if (live !== b.on) { b.on = live; b.key.classList.toggle('on', live); }
      const x = Number.isNaN(beat) ? -999 : (c.from - beat) * PX; b.bar.style.transform = `translateX(${x.toFixed(1)}px)`; b.edge.style.transform = `translateX(${(Number.isNaN(beat) ? -999 : -beat * PX).toFixed(1)}px)`;
      if (live) on.push(c); else if (beat < c.from && c.from - beat < AHEAD) soon.push(c); else if (beat >= c.to && beat < c.to + 0.45) off.push(c);
    });
    this.say.set(verdict ? verdict.text : Number.isNaN(beat) ? '' : off.length ? `Lâche ${list(off)}${on.length ? `, garde ${list(on)}` : ''}` : on.length ? `Tiens ${list(on)}` : soon.length ? `Prépare ${list(soon)}` : beat < 0 ? 'Reste droit' : 'Laisse venir la neige');
  }
}
