// Le temps qu'il fait : enchaîne les états selon la saison, mouille et sèche le sol, tonne. Le ciel, les sons et les particules lisent ce module.
import { METEO, SUITES, DUREES } from '../donnees/meteo.js';
import { U } from '../moteur/matieres.js';
import { borne, vers, mel } from '../moteur/maths.js';
export class Meteo {
  constructor(ciel, horloge) { this.ciel = ciel; this.h = horloge; this.reste = 3; this.mouille = 0; this.flaques = 0; this.neige = 0; this.foudre = 6; this.tonnerres = []; this.auto = true; this.fige = 0; }
  // tout : bascule immédiate ; sinon l'état se fond en quelques secondes
  changer(e, tout = false, duree = null) { this.ciel.changer(e, tout); const [a, b] = DUREES[e]; this.reste = duree ?? mel(a, b, Math.random()); if (tout) { const m = METEO[e]; this.mouille = m.pluie ? 1 : 0; this.flaques = m.pluie; this.neige = m.neige; } }
  suivant() { const p = SUITES[this.h.saison][this.ciel.etat], total = Object.values(p).reduce((a, b) => a + b, 0); let t = Math.random() * total; for (const k in p) if ((t -= p[k]) < 0) return k; return 'clair'; }
  // dt en secondes réelles, dh en heures du jeu
  avancer(dt, dh, tonner) {
    if (this.auto && dh > 0 && (this.reste -= dh) < 0) this.changer(this.suivant()); const m = this.ciel.meteo, sec = m.soleil * (this.h.nuit ? .3 : 1);
    this.mouille = borne(this.mouille + (m.pluie > .05 ? dt * m.pluie * .09 : -dh * (.35 + sec * .8)), 0, 1); this.flaques = borne(this.flaques + (m.pluie > .05 ? dt * m.pluie * .03 : -dh * (.12 + sec * .35)), 0, 1); this.neige = borne(this.neige + (m.neige > .05 ? dt * m.neige * .028 : -dh * (.05 + sec * .3 + m.pluie * .5)), 0, 1); if (this.neige > 0 && m.neige < .05) this.mouille = Math.max(this.mouille, Math.min(.8, this.neige * 2));
    U.mouille.value = this.mouille; U.flaques.value = this.flaques; U.pluie.value = m.pluie; U.neige.value = this.neige; U.ventF.value = m.vent * (1 + .25 * Math.sin(U.temps.value * .37) + .15 * Math.sin(U.temps.value * .91));
    if (m.orage > .5 && dt > 0 && (this.foudre -= dt) < 0) { this.foudre = 5 + Math.random() * 13; this.ciel.eclair = .7 + Math.random() * .3; this.tonnerres.push(.4 + Math.random() * 3.2); } this.tonnerres = this.tonnerres.filter(t => { if (t - dt > 0) return true; tonner?.(); return false; }).map(t => t - dt);
  }
  get etat() { return [this.ciel.etat, +this.reste.toFixed(2), +this.mouille.toFixed(2), +this.flaques.toFixed(2), +this.neige.toFixed(2)]; }
  reprendre(s) { if (!Array.isArray(s) || !METEO[s[0]]) return; this.changer(s[0], true, s[1]); [, , this.mouille, this.flaques, this.neige] = s; }
}
