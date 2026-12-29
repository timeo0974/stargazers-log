import type { Vec3 } from '../course/course.ts';
import { rad } from '../course/maths.ts';

export type GrabName = 'mute' | 'tail' | 'japan' | 'safety';
/** Un grab : quelle main, quel ski, où, et comment le corps se place pour l'atteindre. */
export interface Grab {
  name: GrabName;
  /** ski attrapé : 1 = du même côté que la main, -1 = l'autre */
  ski: number;
  /** point du ski, dans son repère : x vers l'extérieur du ski, y vers le haut, z vers le talon */
  at: Vec3;
  /** corps groupé pendant le grab : c'est lui qui fixe l'inertie, donc la vitesse de rotation */
  group: number;
  /** hauteur du bassin au-dessus des skis, et recul */
  hip: number; back: number;
  /** buste : penché en avant, penché vers le ski attrapé, tourné vers lui */
  pitch: number; roll: number; twist: number;
  /** ski attrapé puis l'autre : pointe vers le bas (+), pointe vers l'intérieur (+), pied levé (m) */
  held: readonly [number, number, number]; free: readonly [number, number, number];
}
export const GRABS: readonly Grab[] = [
  // main devant les jambes, sur la carre extérieure de l'autre ski, juste devant la fixation : les skis se croisent
  { name: 'mute', ski: -1, at: { x: 0.05, y: 0.012, z: -0.3 }, group: 0.92, hip: 0.42, back: 0.24, pitch: 1.25, roll: 0.3, twist: 0.5, held: [-0.1, 0.3, 0.09], free: [0.12, 0.06, 0] },
  // main dans le dos, sur le talon du ski : le corps se cambre, il tourne moins vite
  { name: 'tail', ski: 1, at: { x: 0.02, y: 0.1, z: 0.82 }, group: 0.45, hip: 0.6, back: 0.16, pitch: 0.42, roll: 0.22, twist: -0.42, held: [0.92, -0.02, 0.1], free: [0.42, 0, 0] },
  // main derrière les genoux, sur l'autre ski, derrière le talon
  { name: 'japan', ski: -1, at: { x: 0.05, y: 0.012, z: 0.3 }, group: 0.78, hip: 0.46, back: 0.17, pitch: 0.72, roll: 0.34, twist: -0.36, held: [0.62, 0.16, 0.13], free: [0.26, 0.04, 0] },
  // main sur la carre extérieure du ski du même côté, sous le pied
  { name: 'safety', ski: 1, at: { x: 0.052, y: 0.012, z: 0.06 }, group: 0.9, hip: 0.42, back: 0.22, pitch: 1.1, roll: 0.4, twist: 0.22, held: [0, -0.08, 0.07], free: [0.1, 0.04, 0] },
];
export const grabIndex = (n: GrabName) => GRABS.findIndex((g) => g.name === n);
/** Temps pour attraper et pour lâcher (s), et temps avant la neige où la main lâche toute seule. */
export const REACH = { take: 0.1, drop: 0.09, clear: 0.34, min: rad(0) } as const;
