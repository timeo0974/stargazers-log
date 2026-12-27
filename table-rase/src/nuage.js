// La partie, gardée aussi dans l'espace privé du joueur sur son artifact. Dans l'app Claude pour iPhone, le stockage du navigateur
// d'une page intégrée s'efface à la fermeture de l'app : sans cette copie, tout serait à refaire. Ailleurs (fichier ouvert seul), rien ne change.
import { save, parts, on, adopte } from './state.js';
/** etat : 'non' (pas de compte ici), 'attente', 'oui', 'panne'. */
export const N = { etat: 'non', ecrits: 0, rate: false };
const LOT = 3, lotDe = k => { const [x, z] = k.split(','); return 'z' + (x / LOT | 0) + '_' + (z / LOT | 0); }; // un document par carré de 3 × 3 parcelles
let col = null, dit = () => { }, la = new Map(), sales = new Set(), cours = null, fait = null; export const pret = new Promise(r => { fait = r; });
/** Une partie vaut mieux qu'une autre si elle a été recommencée après elle, ou si elle a cassé plus de briques. */
const mieux = (a, b) => (a.ep || 0) - (b.ep || 0) || a.n - b.n;
const lot = z => { const o = {}; let n = 0; for (const [k, v] of parts) if (lotDe(k) === z) { o[k] = v; n++; } return n ? o : null; };
on('part', k => sales.add(lotDe(k))); on('efface', () => { for (const z of la.keys()) if (z !== 'partie') sales.add(z); pousse(); });
/** f(depuis) : appelée quand une meilleure partie arrive du compte. */
export async function ouvre(f) {
  dit = f; if (!window.claude?.use) return fait(); N.etat = 'attente';
  try {
    const [db, qui] = await Promise.all([claude.use('db'), claude.use('user')]), id = db && qui ? await qui.id() : null; if (!id) { N.etat = 'non'; return fait(); } col = db.collection('data/users/' + id);
    let stop = null, fini = false; const lu = s => { if (fini || s.metadata.fromCache) return; fini = true; setTimeout(() => stop?.()); recoit(s.docs); }; stop = col.onSnapshot(lu, () => { if (fini) return; fini = true; N.etat = 'panne'; fait(); });
  } catch { N.etat = 'panne'; fait(); }
}
/** Première lecture sûre : on garde la meilleure des deux parties, puis on n'écrit que les différences. */
function recoit(docs, suite) {
  la = new Map(docs.map(d => [d.id, JSON.stringify(d.data())])); const d = docs.find(d => d.id === 'partie')?.data()?.s; let s = null; try { s = d ? JSON.parse(d) : null; } catch { } N.etat = 'oui';
  if (s?.v === 2 && mieux(s, save) > 0) { const p = new Map(); for (const q of docs) if (q.id[0] === 'z') for (const [k, v] of Object.entries(q.data().p || {})) p.set(k, v); adopte(s, p); sales.clear(); dit(); }
  else { for (const k of parts.keys()) sales.add(lotDe(k)); for (const z of la.keys()) if (z !== 'partie') sales.add(z); if (save.n && !suite) pousse(); }
  fait();
}
/** Écrit ce qui a changé, un document à la fois. Une seule écriture en cours ; ce qui change entre-temps part au tour suivant. */
export function pousse() { if (N.etat !== 'oui') return cours; return cours ||= ecrit().then(() => { N.rate = false; }, () => { N.rate = true; }).finally(() => { cours = null; }); }
async function ecrit() {
  const met = async (id, v) => { const j = v && JSON.stringify(v); if (la.get(id) === (j ?? undefined)) return; if (v) await col.doc(id).set(v); else await col.doc(id).delete(); if (v) la.set(id, j); else la.delete(id); N.ecrits++; };
  const q = await col.doc('partie').get(); if (q.exists && !q.metadata.fromCache) { let s = null; try { s = JSON.parse(q.data().s); } catch { } if (s?.v === 2 && mieux(s, save) > 0) { const r = await col.get(); if (!r.metadata.fromCache) recoit(r.docs, 1); return; } } // un autre appareil est allé plus loin : on prend sa partie au lieu de l'écraser
  await met('partie', { s: JSON.stringify(save) }); for (const z of [...sales]) { sales.delete(z); const o = lot(z); try { await met(z, o && { p: o }); } catch (e) { sales.add(z); throw e; } }
}
