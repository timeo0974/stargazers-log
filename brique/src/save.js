// Sauvegarde locale (tolère l'absence de localStorage).
const KEY = 'brique.v1';
const DEF = () => ({ ecl: 0, tools: ['marteau'], upg: {}, ch: {}, souls: [], skins: ['chantier'], skin: 'chantier', ends: [], seen: {}, set: { q: 'auto', sfx: .9, mus: .55, vib: true, sens: 1, inv: false, shake: 1 }, total: 0 });
export let save = DEF(); let mem = false;
export function load() { try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) { const d = DEF(); save = { ...d, ...s, set: { ...d.set, ...s.set } }; } } catch { mem = true; } return save; }
export function store() { if (mem) return; try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { mem = true; } }
export function wipe() { save = DEF(); store(); return save; }
