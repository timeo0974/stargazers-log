// Interface : objectif, invite d'action, dialogues, sac, menus, récit. Aucune règle du jeu ici.
import { OBJETS, OBJECTIFS } from '../donnees/objets.js';
import { Reglages } from '../jeu/etat.js';
const $ = i => document.getElementById(i), el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
export class UI {
  constructor() { this.invite = $('invite'); this.invT = this.invite.querySelector('span'); this.rep = $('repere'); $('dialogue').addEventListener('click', e => { if (!e.target.closest('button')) this.avancerTexte?.(); }); }
  montrer(i, v) { $(i).hidden = !v; }
  jeu(v) { this.montrer('hud', v); this.montrer('pouces', v && document.body.classList.contains('tactile')); }
  objectif(id) { const o = OBJECTIFS[id]; $('objTexte').textContent = o.t; const b = $('objectif'); b.classList.remove('neuf'); void b.offsetWidth; b.classList.add('neuf'); }
  distance(t) { if (this.dl !== t) $('objLieu').textContent = this.dl = t; }
  heure(t, j) { if (this.ht !== t) { $('hTexte').textContent = this.ht = t; } if (this.hj !== j) $('hJour').textContent = this.hj = j; }
  cible(t, x, y) { if (t !== this.it) { this.it = t; this.invite.classList.toggle('la', !!t); this.invite.tabIndex = t ? 0 : -1; if (t) this.invT.textContent = t; } this.rep.style.opacity = t && x != null ? 1 : 0; if (t && x != null) this.rep.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
  gain(avant, nom) { const p = el('p', avant + ' '); p.append(el('b', nom)); $('gains').append(p); setTimeout(() => p.remove(), 3700); while ($('gains').children.length > 4) $('gains').firstChild.remove(); }
  fondu(v) { $('fondu').classList.toggle('plein', v); return new Promise(r => setTimeout(r, 720)); }
  // Dialogue : fait défiler les répliques, puis propose les choix. Renvoie l'indice choisi.
  dire(nom, role, lignes, choix, bruit) {
    return new Promise(fin => {
      this.montrer('dialogue', true); $('dNom').textContent = nom; if (role) $('dNom').append(el('small', role)); const T = $('dTexte'), Cx = $('dChoix'), S = $('dSuite'); let i = 0, tout = '', k = 0, minuterie = 0; Cx.replaceChildren();
      const finir = n => { clearInterval(minuterie); this.avancerTexte = this.choisir = null; fin(n); };
      const proposer = () => { S.hidden = choix.length > 0; if (!choix.length) return; choix.forEach((c, n) => { const b = el('button'); b.type = 'button'; b.append(el('i', n + 1), el('span', c)); b.onclick = () => finir(n); Cx.append(b); }); this.choisir = n => { if (n < choix.length) finir(n); }; };
      const afficher = () => { tout = lignes[i]; k = 0; S.hidden = false; S.textContent = 'Continuer'; clearInterval(minuterie); T.textContent = ''; minuterie = setInterval(() => { k = Math.min(tout.length, k + 2); T.textContent = tout.slice(0, k); if (k % 6 < 2) bruit?.(); if (k >= tout.length) complet(); }, 26); };
      const complet = () => { clearInterval(minuterie); minuterie = 0; T.textContent = tout; if (i === lignes.length - 1) proposer(); };
      this.avancerTexte = () => { if (minuterie) complet(); else if (i < lignes.length - 1) { i++; afficher(); } else if (!choix.length) finir(-1); }; afficher();
    });
  }
  finDialogue() { this.montrer('dialogue', false); this.avancerTexte = this.choisir = null; }
  feuille(titre, remplir) { $('pTitre').textContent = titre; const c = $('pCorps'); c.replaceChildren(); remplir(c); this.montrer('panneau', true); (c.querySelector('button') || c).focus?.({ preventScroll: true }); }
  fermer() { this.montrer('panneau', false); }
  boutons(c, l) { const m = el('div', null, 'menu'); for (const [t, f, fort] of l) { const b = el('button', t, fort ? 'fort' : ''); b.type = 'button'; b.onclick = f; m.append(b); } c.append(m); return m; }
  sac(etat, fermer) { this.feuille('Votre sacoche', c => { const u = el('ul', null, 'sac'), d = etat.d; if (d.deniers) { const li = el('li'); li.append(el('b', d.deniers + ' deniers'), el('span', 'La monnaie du royaume.')); u.append(li); } for (const [o, n] of Object.entries(d.sac)) { const li = el('li'), O = OBJETS[o]; li.append(el('b', O.nom + (n > 1 ? ' × ' + n : '')), el('span', O.texte)); u.append(li); } if (!u.children.length) c.append(el('p', 'Vide. Même les dépêches n’ont plus de destinataire.', 'recit')); else c.append(u); this.boutons(c, [['Fermer', fermer, 1]]); }); }
  commandes(retour) { this.feuille('Commandes', c => { const g = el('div', null, 'touches'), T = document.body.classList.contains('tactile') ? [['Pouce gauche', 'Marcher, courir à fond de course'], ['Pouce droit', 'Regarder'], ['Bouton rouge', 'Agir, soulever, poser']] : [[['Z', 'Q', 'S', 'D'], 'Marcher'], [['Maj'], 'Courir'], [['Espace'], 'Sauter'], [['E'], 'Parler, ouvrir, soulever'], [['Clic', 'F'], 'Lancer ce que l’on porte'], [['Tab'], 'Sacoche'], [['Échap'], 'Menu'], [['F3'], 'Images par seconde'], ['Souris', 'Regarder, molette pour la distance']]; for (const [k, t] of T) { const s = el('span'); if (Array.isArray(k)) for (const x of k) s.append(el('kbd', x)); else s.textContent = k; g.append(s, el('span', t)); } c.append(g); this.boutons(c, [['Retour', retour, 1]]); }); }
  reglages(retour, change) { this.feuille('Réglages', c => { const R = Reglages.d, ligne = (t, x) => { const l = el('label', null, 'regle'); l.append(el('span', t), x); c.append(l); }, curseur = (k, a, b, p) => { const i = el('input'); i.type = 'range'; i.min = a; i.max = b; i.step = p; i.value = R[k]; i.oninput = () => { R[k] = +i.value; Reglages.ecrire(); change(k); }; return i; }; const s = el('select'); for (const [v, t] of [['basse', 'Rapide'], ['moyenne', 'Équilibrée'], ['haute', 'Belle']]) { const o = el('option', t); o.value = v; s.append(o); } s.value = R.qualite; s.onchange = () => { R.qualite = s.value; Reglages.ecrire(); change('qualite'); }; ligne('Image', s); ligne('Sons', curseur('son', 0, 1, .05)); ligne('Musique', curseur('musique', 0, 1, .05)); ligne('Vitesse du regard', curseur('sens', .3, 2.2, .1)); const i = el('input'); i.type = 'checkbox'; i.checked = R.inverse; i.onchange = () => { R.inverse = i.checked; Reglages.ecrire(); change('inverse'); }; ligne('Inverser haut et bas', i); const e = el('div'); e.style.height = '18px'; c.append(e); this.boutons(c, [['Retour', retour, 1]]); }); }
  // Récit plein écran, une phrase à la fois
  async recit(lignes, duree = 3600) { const R = $('recit'), p = R.querySelector('p'); R.hidden = false; let stop = false, suite = null; const passe = $('rPasser'), clic = () => suite?.(); passe.onclick = e => { e.stopPropagation(); stop = true; suite?.(); }; R.onclick = clic; this.avancerRecit = clic; const attendre = ms => new Promise(r => { const t = setTimeout(r, ms); suite = () => { clearTimeout(t); r(); }; }); for (const l of lignes) { if (stop) break; p.textContent = l; await new Promise(r => setTimeout(r, 60)); p.classList.add('la'); await attendre(duree + l.length * 26); p.classList.remove('la'); if (!stop) await attendre(650); } R.hidden = true; p.classList.remove('la'); this.avancerRecit = null; }
  charge(k, t) { $('jauge').firstChild.style.width = k * 100 + '%'; if (t) $('chargement').textContent = t; }
  titre(l) { document.body.classList.remove('attente'); $('chargement').hidden = $('jauge').hidden = true; const b = $('tBoutons'); b.replaceChildren(); b.hidden = false; this.boutons(b, l); }
}
