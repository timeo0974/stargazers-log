// État de la partie : drapeaux (conséquences des choix), sac, objectif. Une seule source, sauvegardée d'un bloc.
import { OBJETS } from '../donnees/objets.js';
const CLE = 'dernier-royaume.v1';
export const neuf = () => ({ v: 1, drapeaux: {}, sac: {}, deniers: 0, objectif: 'pont', pris: [], coffres: [], joueur: null, heure: 17.4, jour: 1 });
export class Etat {
  constructor() { this.d = neuf(); this.ecoutes = []; }
  quand(f) { this.ecoutes.push(f); } dire(genre, x) { for (const f of this.ecoutes) f(genre, x); }
  drapeau(n) { return !!this.d.drapeaux[n]; }
  lever(n, v = true) { if (v) this.d.drapeaux[n] = 1; else delete this.d.drapeaux[n]; this.dire('drapeau', n); }
  a(o) { return this.d.sac[o] || 0; }
  donner(o, n = 1) { if (!OBJETS[o]) throw new Error('Objet inconnu : ' + o); this.d.sac[o] = this.a(o) + n; this.dire('gain', o); }
  retirer(o, n = 1) { this.d.sac[o] = this.a(o) - n; if (this.d.sac[o] <= 0) delete this.d.sac[o]; this.dire('perte', o); }
  payer(n) { this.d.deniers = Math.max(0, this.d.deniers + n); this.dire('deniers', n); }
  objectif(n) { if (this.d.objectif === n) return; this.d.objectif = n; this.dire('objectif', n); }
  ok(si, monde = {}) { return (si || []).every(c => { if (c[0] === '!') return !this.ok([c.slice(1)], monde); const [g, v] = c.split(':'); return g === 'objet' ? this.a(v) > 0 : g === 'deniers' ? this.d.deniers >= +v : g === 'nuit' ? !!monde.nuit : this.drapeau(c); }); }
  effets(l) { for (const [g, x] of l || []) ({ drapeau: () => this.lever(x), enleve: () => this.lever(x, false), donne: () => this.donner(x), retire: () => this.retirer(x), deniers: () => this.payer(x), objectif: () => this.objectif(x) })[g](); }
  sauver() { try { localStorage.setItem(CLE, JSON.stringify(this.d)); return true; } catch { return false; } }
  charger() { try { const s = JSON.parse(localStorage.getItem(CLE)); if (s?.v !== 1) return false; this.d = { ...neuf(), ...s }; return true; } catch { return false; } }
  static existe() { try { return JSON.parse(localStorage.getItem(CLE))?.v === 1; } catch { return false; } }
  effacer() { try { localStorage.removeItem(CLE); } catch { /* stockage indisponible */ } this.d = neuf(); }
}
export const Reglages = { d: { qualite: 'moyenne', son: .8, musique: .6, sens: 1, inverse: false }, lire() { try { Object.assign(this.d, JSON.parse(localStorage.getItem('dernier-royaume.reglages')) || {}); } catch { /* valeurs par défaut */ } return this.d; }, ecrire() { try { localStorage.setItem('dernier-royaume.reglages', JSON.stringify(this.d)); } catch { /* tant pis */ } } };
