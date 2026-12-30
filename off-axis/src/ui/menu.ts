export type Screen = 'titre' | 'accueil' | 'pistes' | 'ecole' | 'options' | 'commandes' | 'pause';
type Tap = 'bouge' | 'choisit' | 'retour';
const WAY: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] };

/** dernier appui au doigt déjà traité, où que ce soit dans la page */
let handled = -1e9;
/**
 * Un second doigt posé pendant que le pouce tient encore le joystick ne produit jamais de `click` :
 * au toucher, on réagit donc au contact lui-même. `click` reste là pour la souris et le clavier.
 * Le `click` qui suit un contact est ignoré partout : l'écran a pu changer, il tomberait sur le bouton d'en dessous.
 */
export function onPress(el: HTMLElement, type: 'pointerdown' | 'pointerup', act: () => void) {
  el.addEventListener(type, (e) => {
    if (e.pointerType === 'mouse' || (el as HTMLButtonElement).disabled) return;
    // le doigt a glissé hors du bouton : il renonce
    const r = el.getBoundingClientRect(); if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return;
    handled = performance.now(); act();
  });
  el.addEventListener('click', () => { if (performance.now() - handled > 600) act(); });
}

/** Pile d'écrans : souris, doigt, flèches ou WASD, Entrée ou Espace, Échap pour revenir. */
export class Menu {
  readonly root: HTMLElement;
  private stack: Screen[] = [];
  private readonly focus = new Map<Screen, HTMLElement>();
  /** appelé quand un écran s'affiche, pour le remplir */
  onOpen: (s: Screen) => void = () => {};
  onSound: (s: Tap) => void = () => {};
  /** Échap ou Retour sur le premier écran */
  onLeave: (s: Screen) => void = () => {};

  constructor(root: HTMLElement) {
    this.root = root;
    for (const b of root.querySelectorAll<HTMLElement>('[data-vers]')) this.tap(b, () => this.open(b.dataset.vers as Screen));
    for (const b of root.querySelectorAll<HTMLElement>('.retour')) this.tap(b, () => this.back(), 'retour');
    // la souris et le clavier partagent la même sélection : jamais deux boutons allumés à la fois
    root.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || (!e.movementX && !e.movementY)) return; const b = (e.target as HTMLElement).closest?.<HTMLElement>('.liste button:enabled'); if (b && b !== document.activeElement) { b.focus({ preventScroll: true }); this.onSound('bouge'); } });
  }
  tap(b: HTMLElement, act: () => void, sound: Tap = 'choisit') { onPress(b, 'pointerup', () => { this.onSound(sound); act(); }); }

  get screen(): Screen | null { return this.stack.at(-1) ?? null; }
  private el(s: Screen) { return this.root.querySelector<HTMLElement>(`[data-ecran="${s}"]`)!; }
  private paint() {
    const now = this.screen; this.root.hidden = !now;
    for (const s of this.root.querySelectorAll<HTMLElement>('[data-ecran]')) s.hidden = s.dataset.ecran !== now;
    if (!now) return;
    this.onOpen(now); this.root.scrollTop = 0;
    const was = this.focus.get(now), first = was?.isConnected && !(was as HTMLButtonElement).disabled ? was : (now === 'options' ? undefined : this.items().find((e) => e.getAttribute('aria-checked') === 'true')) ?? this.items()[0];
    first?.focus({ preventScroll: true });
  }
  private keep() { const now = this.screen, a = document.activeElement; if (now && a instanceof HTMLElement && this.el(now).contains(a)) this.focus.set(now, a); }
  /** ouvre un écran par-dessus celui-ci */
  open(s: Screen) { this.keep(); this.stack.push(s); this.paint(); }
  /** repart d'un premier écran */
  start(s: Screen) { this.focus.clear(); this.stack = [s]; this.paint(); }
  back() { if (this.stack.length > 1) { this.stack.pop(); this.paint(); } else if (this.screen) this.onLeave(this.screen); }
  close() { this.stack = []; (document.activeElement as HTMLElement | null)?.blur?.(); this.paint(); }
  /** remet la sélection au bon endroit si le bouton choisi a disparu */
  refocus() { if (this.screen && !this.el(this.screen).contains(document.activeElement)) this.items()[0]?.focus({ preventScroll: true }); }

  private items() { return this.screen ? [...this.el(this.screen).querySelectorAll<HTMLElement>('button:enabled, input:enabled')].filter((e) => e.offsetParent !== null) : []; }
  /** @returns vrai si la touche servait au menu */
  key(e: KeyboardEvent) {
    if (!this.screen) return false;
    const a = document.activeElement, mine = a instanceof HTMLElement && this.el(this.screen).contains(a) ? a : null;
    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') { e.preventDefault(); if (e.repeat) return true; if (mine && !(mine instanceof HTMLInputElement)) mine.click(); else if (!mine) this.refocus(); return true; }
    const way = WAY[e.code]; if (!way) return false;
    e.preventDefault();
    if (!mine) { this.refocus(); return true; }
    if (mine instanceof HTMLInputElement && way[0]) { const v = mine.value; if (way[0] > 0) mine.stepUp(); else mine.stepDown(); if (mine.value !== v) mine.dispatchEvent(new Event('input', { bubbles: true })); return true; }
    const r = mine.getBoundingClientRect(); let best: HTMLElement | null = null, cost = Infinity;
    const list = way[1] ? mine.closest('.liste') : null;
    for (const o of this.items()) {
      if (o === mine || (list && !list.contains(o))) continue; const q = o.getBoundingClientRect();
      // de côté, on reste sur sa ligne ; seule la carte, à côté de la liste, s'atteint de partout
      if (way[0] && (q.top > r.bottom - 4 || q.bottom < r.top + 4) && !o.closest('.reprises') && !mine.closest('.reprises')) continue;
      // distance dans le sens de la flèche, plus l'écart de côté qui ne se recouvre pas
      const ahead = way[1] ? (way[1] > 0 ? q.top - r.bottom : r.top - q.bottom) : way[0] > 0 ? q.left - r.right : r.left - q.right; if (ahead < -6) continue;
      const aside = way[1] ? Math.max(0, q.left - r.right, r.left - q.right) + Math.abs(q.left - r.left) * 0.05 : Math.max(0, q.top - r.bottom, r.top - q.bottom) * 4 + Math.abs(q.top + q.bottom - r.top - r.bottom) * 0.05, c = Math.max(0, ahead) + aside * 2; if (c < cost) { cost = c; best = o; }
    }
    // au bout d'une liste, on repart de l'autre côté
    if (!best && list) { const all = this.items().filter((o) => list.contains(o)); best = way[1] > 0 ? all[0] : all.at(-1)!; }
    if (best && best !== mine) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest' }); this.onSound('bouge'); }
    return true;
  }
}

/** Groupe de boutons où un seul est choisi. */
export function choices<T extends string>(root: HTMLElement, list: ReadonlyArray<{ id: T; name: string }>, menu: Menu, pick: (id: T) => void) {
  const all = list.map(({ id, name }) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.id = id; b.textContent = name; menu.tap(b, () => pick(id)); return b; });
  root.replaceChildren(...all);
  return (id: T) => { for (const b of all) b.setAttribute('aria-checked', String(b.dataset.id === id)); };
}
