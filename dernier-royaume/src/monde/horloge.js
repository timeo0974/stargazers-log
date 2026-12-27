// Horloge du monde : heure, jour, saison. Les autres systèmes s'abonnent au lieu d'être appelés en dur.
import { JOURS_PAR_SAISON, SAISONS } from '../donnees/meteo.js';
export class Horloge {
  constructor() { this.heure = 17.4; this.jour = 1; this.saisonDepart = 2; this.minutesParSeconde = 1; this.pause = false; this.ecoutes = { heure: [], jour: [], nuit: [] }; }
  quand(evenement, f) { this.ecoutes[evenement].push(f); return this; }
  dire(e, ...a) { for (const f of this.ecoutes[e]) f(...a); }
  get saison() { return SAISONS[(this.saisonDepart + Math.floor((this.jour - 1) / JOURS_PAR_SAISON)) % 4]; }
  get nuit() { return this.heure < 5.9 || this.heure > 19.6; }
  get texte() { const h = Math.floor(this.heure), m = Math.floor((this.heure - h) * 60 / 10) * 10; return `${h} h ${String(m).padStart(2, '0')}`; }
  avancer(dt) { if (!this.pause) this.ajouter(dt * this.minutesParSeconde / 60); }
  ajouter(h) { const n0 = this.nuit, a = Math.floor(this.heure); this.heure += h; while (this.heure >= 24) { this.heure -= 24; this.jour++; this.dire('jour', this.jour); } if (Math.floor(this.heure) !== a) this.dire('heure', Math.floor(this.heure)); if (this.nuit !== n0) this.dire('nuit', this.nuit); }
  allerA(h) { this.ajouter((h - this.heure + 24) % 24); }
}
