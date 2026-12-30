import type { JumpInfo } from '../physics/skier.ts';
import { figureName } from './figures.ts';

/** Ce qu'on garde d'une piste, sur cet appareil. */
export interface Record_ { /** descente entière, du départ, sans checkpoint (s) */ time: number | null; /** plus haute vitesse (km/h) */ top: number; /** plus grosse figure posée */ figure: string; degrees: number; /** checkpoints débloqués */ open: number }
const EMPTY: Record_ = { time: null, top: 0, figure: '', degrees: 0, open: 0 };
const num = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : 0);

/** Lit ce qui a été gardé. Une valeur abîmée ou modifiée à la main est ignorée. */
export function parseRecord(text: string | null): Record_ {
  try {
    const r = JSON.parse(text ?? '') as Partial<Record_>;
    return { time: num(r.time, 3600) || null, top: num(r.top, 400), figure: typeof r.figure === 'string' ? r.figure.replace(/[^A-Z0-9 /+]/g, '').slice(0, 60) : '', degrees: num(r.degrees, 9999), open: Math.floor(num(r.open, 20)) };
  } catch { return { ...EMPTY }; }
}
/** @returns vrai si cette figure devient la plus grosse */
export function keepFigure(r: Record_, j: JumpInfo) {
  const d = Math.round((j.total * 180) / Math.PI), name = figureName(j);
  if (j.outcome === 'chutée' || !name || d < r.degrees + 20 || d < 160) return false;
  r.figure = name; r.degrees = d; return true;
}
/** @returns vrai si ce temps est le meilleur */
export function keepTime(r: Record_, time: number, whole: boolean) {
  if (!whole || !(time > 0) || (r.time !== null && time >= r.time)) return false;
  r.time = time; return true;
}
export const seconds = (t: number) => `${t.toFixed(1).replace('.', ',')} s`;
export const describe = (r: Record_) => (r.time === null && !r.figure ? 'Pas encore de record' : [r.time !== null && `Record ${seconds(r.time)}`, r.figure, r.top > 0 && `${r.top.toFixed(0)} km/h`].filter(Boolean).join(' · '));
