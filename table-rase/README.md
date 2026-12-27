# Table rase

Le monde entier est couvert de briques à tenons. Fais-les toutes disparaître, et un dessin caché apparaît dessous.
Jeu 3D pour téléphone (portrait ou paysage) et PC, en un seul fichier : **`TABLE-RASE.html`**. Il marche hors ligne.

## Jouer

| | Téléphone | PC |
|---|---|---|
| Utiliser l'outil | un doigt sur les briques | clic gauche |
| Se déplacer | deux doigts, ou toucher le plan | clic droit, flèches |
| Zoomer, tourner | pincer, tourner deux doigts | molette, + et − |
| Changer d'outil | barre du bas | touches 1 à 8 |

Chaque brique rapporte un tenon, plus si tu enchaînes. Les tenons achètent, dans l'ordre : la main (offerte), la pelle, le marteau, l'aspirateur, la bille géante, la dynamite, la tornade, le trou noir. Chaque outil a deux améliorations. Jusqu'à cinq robots ramassent tout seuls.

Briques spéciales : dorée (25 tenons), noire à points orange (explose), arc-en-ciel (emporte toute une couleur), acier et roche (il faut le marteau ou plus fort).

Six mondes, puis des mondes sans fin tirés au sort. La progression est gardée dans le navigateur.

## Construire et tester

```
npm install
node build.mjs                          # écrit TABLE-RASE.html
node tests/bot.mjs 0 6                  # un robot joue du monde 1 au monde 7
node tests/tactile.mjs p                # vrais événements tactiles (p portrait, l paysage)
node tests/ameliorations.mjs main pelle # effet mesuré de chaque amélioration
node tests/appui.mjs                    # rien ne reste suspendu en l'air
node tests/live.mjs                     # boucle réelle, bac à sable et CSP stricte
node tests/divers.mjs son               # niveaux sonores (q : qualités, few : dernières briques)
```

Les tests utilisent le Chromium et le Playwright de la machine (`/opt/pw-browsers`).

## Dans `src/`

`grid.js` grille, appuis, recherche ; `worlds.js` mondes sculptés puis découpés en briques ; `drawings.js` dessins cachés ; `gfx.js` rendu, ombres, caméra ; `loose.js` briques en l'air ; `tools.js` outils, économie, robots ; `models.js` outils en 3D ; `audio.js` sons et musique ; `ui.js` interface ; `main.js` boucle, doigts, sauvegarde.
