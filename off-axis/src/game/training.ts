import type { AidLevel } from '../physics/constants.ts';
import type { JumpInfo, SkierSim } from '../physics/skier.ts';
import { SNOWPARK, EASY } from '../course/snowpark.ts';
import { figureName, GRAB_MIN } from './figures.ts';

/** Tremplin d'entraînement : le kicker final du Snowpark, ligne facile, abordé toujours pareil. */
export const RAMP = { lip: 602, from: 560, u: EASY } as const;

export type Key = 'pop' | 'droite' | 'arriere' | 'grab';
/** Une touche tenue de `from` à `to`, en secondes autour du bord : négatif = avant, positif = en l'air. */
export interface Cue { key: Key; from: number; to: number }
export interface Lesson {
  id: '360' | 'backflip' | 'cork' | 'grab';
  name: string;
  /** ce qu'on apprend, en une phrase */
  goal(level: AidLevel): string;
  /** vitesse d'approche : le temps en l'air qui va avec la figure (m/s) */
  v: number;
  cues(level: AidLevel): Cue[];
  done(j: JumpInfo): boolean;
  /** conseil quand c'est raté */
  advice(j: JumpInfo | null, level: AidLevel): string;
}

const POP: Cue = { key: 'pop', from: -0.95, to: -0.1 }, WIND = -0.8, HANDS_OFF = 0.12;
/** Assisté : la direction se pousse en l'air, juste après le saut */
const PUSH = 0.25;
/** délai entre la réception et le verdict (s) */
const SETTLE = 0.4;
const landed = (j: JumpInfo) => j.outcome !== 'chutée', easy = (l: AidLevel) => l === 'assiste';
/** pop oublié ou lâché trop tard : la cause la plus fréquente d'une rotation trop courte */
const pop = (j: JumpInfo | null) => (!j ? 'Garde les skis droits jusqu’au bord' : j.pop.kind === 'aucun' ? 'Le pop manquait : tiens-le avant le bord' : j.pop.kind === 'trop tard' ? 'Pop trop tard : lâche-le tout juste avant le bord' : j.pop.timing > 0.35 ? 'Pop trop tôt : lâche-le plus près du bord' : '');
const degrees = (j: JumpInfo) => (j.total * 180) / Math.PI;
/** Assisté : trop court ou trop long, et rien d'autre à savoir */
const turned = (j: JumpInfo, goal: number) => (j.axis === 'aucun' ? 'En l’air, pousse la direction et garde-la' : degrees(j) < goal ? 'Lâché trop tôt : tiens un peu plus longtemps' : 'Lâché trop tard : lâche un peu plus tôt');

export const LESSONS: readonly Lesson[] = [
  {
    id: '360', name: '360', v: 14,
    goal: (l) => (easy(l) ? 'Un tour complet. Saute, puis pousse sur le côté en l’air.' : 'Un tour complet. L’élan s’arme sur la neige, puis on lâche tout au bord.'),
    cues: (l) => [POP, easy(l) ? { key: 'droite', from: PUSH, to: 1.12 } : { key: 'droite', from: WIND, to: HANDS_OFF }],
    done: (j) => landed(j) && figureName(j).startsWith('360'),
    advice: (j, l) => (easy(l) && j ? turned(j, 330) : pop(j) || (degrees(j!) < 330 ? 'Pas assez d’élan : appuie sur la direction dès le début de la compression' : 'Presque : lâche tout dès l’envol')),
  },
  {
    id: 'backflip', name: 'BACKFLIP', v: 18,
    goal: (l) => (easy(l) ? 'Un tour en arrière. Saute, puis pousse vers le bas en l’air.' : 'Un tour en arrière. Groupé, on tourne vite ; on lâche pour s’ouvrir et atterrir.'),
    cues: (l) => [POP, easy(l) ? { key: 'arriere', from: PUSH, to: 1.35 } : { key: 'arriere', from: WIND, to: 1.25 }],
    done: (j) => landed(j) && figureName(j).startsWith('BACKFLIP'),
    advice: (j, l) => (easy(l) && j ? turned(j, 340) : pop(j) || (degrees(j!) < 340 ? 'Trop ouvert : reste groupé un peu plus longtemps' : 'Trop de tour : lâche un peu plus tôt')),
  },
  {
    id: 'cork', name: 'CORK', v: 19,
    goal: (l) => (easy(l) ? 'Vrille et bascule ensemble. En l’air, pousse en diagonale : côté et bas.' : 'Vrille et bascule ensemble : direction et arrière en même temps, puis on reste groupé.'),
    cues: (l) => { const from = easy(l) ? PUSH : WIND, to = easy(l) ? 1.6 : 1.2; return [POP, { key: 'droite', from, to }, { key: 'arriere', from, to }]; },
    done: (j) => landed(j) && figureName(j).startsWith('CORK'),
    advice: (j, l) => (easy(l) && j ? turned(j, 690) : pop(j) || (degrees(j!) < 690 ? 'Reste groupé un peu plus longtemps' : 'Lâche un peu plus tôt')),
  },
  {
    id: 'grab', name: 'GRAB', v: 18, goal: () => 'Attraper le ski en plein vol, et le lâcher avant la neige.',
    cues: () => [POP, { key: 'grab', from: 0.3, to: 1.4 }],
    done: (j) => landed(j) && j.grabs.some((g) => g.time >= GRAB_MIN),
    advice: (j) => pop(j) || (j!.grabs.length ? 'Tiens le grab plus longtemps' : 'Attrape le ski dès que tu es en l’air'),
  },
];

/** Où en est le saut, en secondes autour du bord : négatif avant, positif en l'air. NaN quand ce n'est plus le moment. */
export function beat(k: SkierSim) {
  if (k.fall >= 0 || k.landings > 0) return NaN;
  if (!k.grounded) return k.airTime;
  return k.s < RAMP.lip ? -(RAMP.lip - k.s) / Math.max(-k.vel.z, 1) : NaN;
}

/** Une série d'essais sur la même figure. */
export class Session {
  lesson: Lesson;
  tries = 0; wins = 0;
  /** temps depuis la réception ou la chute, ou -1 */
  private since = -1;
  private seen = 0;
  constructor(id: string) { this.lesson = LESSONS.find((l) => l.id === id) ?? LESSONS[0]; }

  /** remet le skieur en haut de l'élan */
  begin(k: SkierSim) {
    k.reset();
    k.place(RAMP.from, SNOWPARK.centerX(RAMP.lip) + RAMP.u - SNOWPARK.centerX(RAMP.from), this.lesson.v);
    this.since = -1; this.seen = k.landings;
  }

  /** @returns le verdict quand un essai se termine, puis 'encore' quand il est temps de recommencer */
  step(k: SkierSim, dt: number): { ok: boolean; text: string } | 'encore' | null {
    if (this.since < 0) { if (k.landings > this.seen || k.fall >= 0 || k.s > RAMP.lip + 60) this.since = 0; return null; }
    const before = this.since; this.since += dt;
    // une réception de justesse peut encore finir en chute : on attend un instant avant de juger
    if (before < SETTLE && this.since >= SETTLE) {
      const j = k.landings > this.seen && k.s > RAMP.lip ? k.lastJump! : null, ok = !!j && k.fall < 0 && this.lesson.done(j);
      this.tries++; if (ok) this.wins++;
      return { ok, text: ok ? `${figureName(j!)} réussi !` : this.lesson.advice(j, k.aidLevel) };
    }
    if (this.since > SETTLE + (k.fall >= 0 ? 2.3 : 1.5)) { this.since = -1; return 'encore'; }
    return null;
  }
}
