import type { GrabName } from '../physics/grabs.ts';
import type { AirRotation, Axis } from '../physics/air.ts';

const TURN = Math.PI * 2, MANY = ['', '', 'DOUBLE ', 'TRIPLE ', 'QUAD '];
/** Un grab compte s'il est tenu au moins un quart de seconde. */
export const GRAB_MIN = 0.25;

export interface Figure {
  axis: Axis;
  /** bascule, vrille et total, en radians */
  phi: number; psi: number; total: number;
  /** passages tête en bas */
  inverted: number;
  fromSwitch: boolean;
  grabs: ReadonlyArray<{ name: GrabName; time: number }>;
  /** rotation faite depuis la sortie d'un rail (radians), sinon null */
  out?: number | null;
}

/** Nom de la rotation seule, arrondie au demi-tour. Vide pour un saut droit. */
export function rotationName(f: Pick<Figure, 'axis' | 'phi' | 'psi' | 'total' | 'inverted'>) {
  const half = (a: number) => Math.round(Math.abs(a) / Math.PI) * 180;
  if (f.axis === 'aucun' || f.axis === 'spin') { const d = half(f.psi); return d ? `${d}` : ''; }
  if (f.axis === 'cork' || f.axis === 'bio' || f.axis === 'flatspin') {
    // bascule à peine lancée : ce n'est encore qu'un spin
    const d = half(f.total); if (!d) return '';
    return `${MANY[Math.min(4, f.inverted)] ?? ''}${f.axis.toUpperCase()} ${d}`;
  }
  const n = Math.max(f.inverted, Math.round(f.phi / TURN)); if (!n) return '';
  const spin = half(f.psi);
  return `${MANY[Math.min(4, n)] ?? ''}${f.axis.toUpperCase()}${spin ? ` ${spin}` : ''}`;
}

/** Figure complète : [SWITCH] [DOUBLE] [CORK] [degrés] / GRABS. Vide si rien n'a été fait. */
export function figureName(f: Figure) {
  const out = f.out == null ? 0 : Math.round(Math.abs(f.out) / (Math.PI / 2)) * 90;
  const turn = f.out != null && f.axis !== 'cork' && f.axis !== 'bio' && f.axis !== 'backflip' && f.axis !== 'frontflip' ? (out ? `${out} OUT` : '') : rotationName(f);
  const grabs = [...new Set(f.grabs.filter((g) => g.time >= GRAB_MIN).map((g) => g.name.toUpperCase()))].join(' + ');
  const main = turn && f.fromSwitch ? `SWITCH ${turn}` : turn;
  return main && grabs ? `${main} / ${grabs}` : main || grabs;
}

/** En l'air : famille de la figure en cours, sans les degrés. */
export function liveFamily(r: AirRotation) {
  if (r.axis === 'aucun' || (r.axis === 'spin' && Math.abs(r.psi) < 0.35)) return '';
  if (r.axis === 'spin') return r.psi > 0 ? 'SPIN DROITE' : 'SPIN GAUCHE';
  const twisted = r.axis === 'cork' || r.axis === 'bio' || r.axis === 'flatspin';
  const n = twisted ? r.inverted : Math.max(r.inverted, Math.floor((r.phiDone + r.phi) / TURN + 0.25));
  return `${MANY[Math.min(4, n)] ?? ''}${r.axis.toUpperCase()}`;
}

/** Au sol : ce que l'élan armé donnera, d'après les deux sens de rotation. */
export function armedFamily(spin: number, flip: number) {
  const s = Math.abs(spin) > 0.08, f = Math.abs(flip) > 0.08;
  if (s && f) return flip < 0 ? 'CORK' : 'BIO';
  if (f) return flip < 0 ? 'BACKFLIP' : 'FRONTFLIP';
  return s ? (spin > 0 ? 'SPIN DROITE' : 'SPIN GAUCHE') : '';
}
