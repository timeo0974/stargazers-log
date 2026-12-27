# BRIQUE

Jeu 3D de construction et de destruction pour téléphone. Le jeu complet tient dans **`BRIQUE.html`** (2,9 Mo, sans connexion).

## Jouer
Ouvrir `BRIQUE.html` dans un navigateur récent : Safari iOS 16.4 ou plus, Chrome Android récent. Le jeu s'affiche toujours en paysage, même téléphone tenu droit.

- Pouce gauche : marcher. Pouce droit : regarder. Pincer : zoom.
- Boutons : Action (maintenir pour charger), Sauter, outil ou pièce, Construire / Détruire.
- Clavier et souris acceptés pour les essais sur ordinateur.

## Modifier
```
npm install
node build.mjs          # recompile BRIQUE.html
```
| Fichier | Contenu |
|---|---|
| `src/chapters.js` | les six quartiers, objectifs, défis, cartes libres |
| `src/story.js` | textes, cinématiques, 30 souvenirs |
| `src/tools.js` | les neuf outils et leurs réglages |
| `src/mats.js` | matériaux : densité, solidité, son |
| `src/build.js` | aimantation, colle, cordes |
| `src/blocks.js`, `src/physics.js` | casse, énergie d'impact, Rapier |
| `src/juice.js`, `src/fx.js`, `src/audio.js` | secousses, ralenti, vibrations, poussière, sons |

Paramètres d'adresse : `?ch=3` (aller à un chapitre), `?libre=vague|dominos|skyline|marche…`, `?debug` (images par seconde).

## Tester
Playwright et Chromium requis. Captures dans `.tmp/` (à créer).
```
node tests/play.mjs 1        # un robot joue le chapitre 1 (1 à 6)
node tests/escalade.mjs 3    # montée de 6 m avec des blocs posés
node tests/tactile.mjs portrait
node tests/libre.mjs marche
node tests/menus.mjs 667 375
node tests/end.mjs garder    # ou partir
node tests/repos.mjs 5       # stabilité au repos
node tests/souvenirs.mjs 1 2 3
```

## Règles de conception
- Ne jamais endormir un corps Rapier un par un : `settle()` laisse le moteur endormir les groupes entiers, sinon les blocs traversent le sol.
- Un coup = arrêt bref, secousse, son en couches, éclats, vibration. Ces valeurs sont dans `strikeFx` (`src/tools.js`).
- Les blocs posés tiennent par un aimant léger s'ils sont bien appuyés ; en porte-à-faux, il faut la colle.
- En mode libre, les Éclats valent dix fois moins, et « Tout exploser » n'en donne pas.
