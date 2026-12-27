// Personnage animé : fondus entre animations, vitesse des pas accordée au déplacement, objets en main.
import * as THREE from 'three';
import { Modeles } from '../moteur/modeles.js';
const CADENCE = { Walking_B: .88, Running_B: 4.6 }; // vitesse du pied au sol, en m/s, mesurée sur les clips
const but = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), QA = new THREE.Quaternion(), QB = new THREE.Quaternion(), QI = new THREE.Quaternion();
export class Personnage {
  constructor(scene, { modele, texture, cacher = [], tete = .84, taille = 1 }) {
    this.g = new THREE.Group(); this.corps = Modeles.personnage(modele, texture); this.corps.scale.multiplyScalar(taille); this.g.add(this.corps); scene.add(this.g); this.os = {}; this.corps.traverse(o => { if (cacher.some(c => o.name.includes(c))) o.visible = false; if (!o.isMesh) this.os[o.name.replace(/\./g, '')] = o; });
    if (this.os.head) this.os.head.scale.setScalar(tete); // tête un peu réduite : silhouettes plus adultes que le modèle d'origine
    this.mix = new THREE.AnimationMixer(this.corps); this.actions = {}; this.courante = null; this.regard = 0; this.regardBut = 0; this.mix.addEventListener('finished', e => { if (this.unique && e.action === this.unique) { const f = this.fini; this.unique = null; this.fini = null; f?.(); this.jouer(this.suite || 'Idle_A', .22); } });
  }
  action(n) { if (!this.actions[n]) { const c = Modeles.clips[n]; if (!c) throw new Error('Animation absente : ' + n); this.actions[n] = this.mix.clipAction(c); } return this.actions[n]; }
  jouer(n, fondu = .18, vitesse = 1) { if (this.unique) { this.suite = n; return; } const a = this.action(n); a.timeScale = vitesse; if (this.courante === a) return; a.reset().setLoop(THREE.LoopRepeat, Infinity).fadeIn(fondu).play(); this.courante?.fadeOut(fondu); this.courante = a; this.nom = n; }
  faire(n, { vitesse = 1, fini = null, suite = 'Idle_A', tenir = false } = {}) { const a = this.action(n); a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.timeScale = vitesse; a.fadeIn(.12).play(); if (this.courante && this.courante !== a) this.courante.fadeOut(.12); this.courante = a; this.nom = n; if (tenir) { this.unique = null; return; } this.unique = a; this.fini = fini; this.suite = suite; }
  locomotion(m) { const v = m.reelle ?? 0; if (!m.auSol) return this.jouer('Jump_Idle', .12); if (v < .18) return this.jouer(this.repos || 'Idle_A', .22); const n = v < 2.9 ? 'Walking_B' : 'Running_B'; this.jouer(n, .16, Math.min(1.8, Math.max(.45, v / CADENCE[n]))); }
  tenir(n, main = 'handslotr', o = {}) { const m = Modeles.objet(n), q = this.os[main]; if (!q) throw new Error('Main absente : ' + main); m.scale.multiplyScalar((o.e || 1) / .7); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0); q.add(m); return m; }
  avancer(dt, m = null) { if (m) { this.g.position.copy(m.pos); this.g.rotation.y = m.cap; } this.mix.update(dt); this.regard += (this.regardBut - this.regard) * Math.min(1, dt * 6); if (this.os.head && Math.abs(this.regard) > .01) this.os.head.rotateY(this.regard); }
  // Prise à deux mains : après l'animation, chaque bras est réorienté vers le flanc de l'objet porté
  porter(centre, r, h, k = 1) {
    this.g.updateMatrixWorld(true); const sx = Math.cos(this.g.rotation.y), sz = -Math.sin(this.g.rotation.y); for (const [c, s] of [['l', 1], ['r', -1]]) { but.set(centre.x + sx * s * r, centre.y - h, centre.z + sz * s * r); for (const [n, f] of [['upperarm', 'lowerarm'], ['lowerarm', 'hand']]) { const o = this.os[n + c] || this.g.getObjectByName(n + c), e = this.os[f + c] || this.g.getObjectByName(f + c); if (!o || !e) continue; this.os[n + c] = o; this.os[f + c] = e; o.getWorldPosition(A); e.getWorldPosition(B); QA.setFromUnitVectors(B.sub(A).normalize(), D.copy(but).sub(A).normalize()); if (k < 1) QA.slerp(QI.identity(), 1 - k); o.parent.getWorldQuaternion(QB); o.quaternion.premultiply(QB.clone().invert().multiply(QA).multiply(QB)); o.updateMatrixWorld(true); } }
  }
}
