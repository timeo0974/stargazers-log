/**
 * Vraies règles du tri : on déplace le groupe du dessus vers un casier vide
 * ou vers un casier dont le dessus a la même couleur. Un casier plein d'une
 * seule couleur part au four.
 */
export const CAPACITE = 4;
export type Casiers = number[][];
export type Coup = {de: number; vers: number; combien: number; couleur: number; complet: boolean};

const fini = (c: number[]) => c.length === CAPACITE && c.every((x) => x === c[0]);

export const joue = (s: Casiers, de: number, vers: number): {suite: Casiers; coup: Coup} | null => {
  const a = s[de];
  const b = s[vers];
  if (de === vers || !a.length || fini(a) || b.length === CAPACITE) return null;
  const couleur = a[a.length - 1];
  if (b.length && b[b.length - 1] !== couleur) return null;
  let groupe = 0;
  while (groupe < a.length && a[a.length - 1 - groupe] === couleur) groupe++;
  if (groupe === a.length && !b.length) return null; // coup inutile
  const combien = Math.min(groupe, CAPACITE - b.length);
  const suite = s.map((c) => c.slice());
  suite[de].splice(suite[de].length - combien, combien);
  for (let i = 0; i < combien; i++) suite[vers].push(couleur);
  return {suite, coup: {de, vers, combien, couleur, complet: fini(suite[vers])}};
};

/** Parcours en largeur : solution la plus courte, avec une couleur imposée en dernier. */
export const resous = (depart: Casiers, derniere: number): Coup[] => {
  const file: {s: Casiers; coups: Coup[]}[] = [{s: depart, coups: []}];
  const vus = new Set([JSON.stringify(depart)]);
  while (file.length) {
    const {s, coups} = file.shift()!;
    if (s.every((c) => !c.length || fini(c))) {
      const finales = coups.filter((c) => c.complet);
      if (finales[finales.length - 1]?.couleur === derniere) return coups;
      continue;
    }
    for (let i = 0; i < s.length; i++)
      for (let k = 0; k < s.length; k++) {
        const r = joue(s, i, k);
        if (!r) continue;
        // l'ordre des tris compte : la couleur imposée ne doit pas finir avant les autres
        if (r.coup.complet && r.coup.couleur === derniere && coups.filter((c) => c.complet).length < 3) continue;
        const cle = JSON.stringify(r.suite);
        if (vus.has(cle)) continue;
        vus.add(cle);
        file.push({s: r.suite, coups: [...coups, r.coup]});
      }
  }
  throw new Error('Pas de solution');
};
