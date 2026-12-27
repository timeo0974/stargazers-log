# Table rase

Un jeu à la première personne. Tu es un petit personnage dans un monde entièrement couvert de briques à tenons. Fais-les toutes disparaître, et un dessin caché apparaît dessous.
Jeu 3D pour téléphone (portrait ou paysage) et PC, en un seul fichier : **`TABLE-RASE.html`**. Il marche hors ligne.

## Jouer

| | Téléphone | PC |
|---|---|---|
| Marcher | pouce gauche | ZQSD |
| Regarder | glisser à droite | souris, ou flèches gauche et droite |
| Casser au centre de l'écran | gros bouton, maintenu ou glissé | clic gauche maintenu |
| Casser à un endroit précis | toucher bref, ou doigt posé puis glissé | |
| Sauter | bouton flèche | Espace |
| Grand bond | toucher le plan | cliquer sur le plan |
| Changer d'outil | barre du bas | touches 1 à 8, molette |
| Menu | bouton en haut à droite | Échap |

Si la page interdit de capturer la souris, le clic gauche casse sous le curseur et le clic droit glissé tourne la tête.

Chaque brique rapporte un tenon, plus si tu enchaînes. Les tenons achètent, dans l'ordre : la main (offerte), la pelle, le marteau, l'aspirateur, la bille géante, la dynamite, la tornade, le trou noir. Chaque outil a deux améliorations. Jusqu'à cinq robots ramassent tout seuls.

Briques spéciales : dorée (25 tenons), noire à points orange (explose), arc-en-ciel (emporte toute une couleur), acier et roche (il faut le marteau ou plus fort).

Six mondes, puis des mondes sans fin tirés au sort. La progression est gardée dans le navigateur.

## Construire et tester

```
npm install
node build.mjs                          # écrit TABLE-RASE.html
node tests/bot.mjs 0 6                  # un robot joue du monde 1 au monde 7
node tests/tactile.mjs p                # vrais événements tactiles (p portrait, l paysage)
node tests/pc.mjs                       # souris et clavier, avec et sans capture
node tests/marche.mjs 0 1 2 3           # marcheur fou : jamais hors du monde ni dans une brique
node tests/hud.mjs                      # interface sur plusieurs écrans, chevauchements
node tests/ameliorations.mjs main pelle # effet mesuré de chaque amélioration
node tests/appui.mjs                    # rien ne reste suspendu en l'air
node tests/live.mjs                     # boucle réelle, bac à sable et CSP stricte
node tests/divers.mjs son               # niveaux sonores (q : qualités, few : dernières briques)
```

Les tests utilisent le Chromium et le Playwright de la machine (`/opt/pw-browsers`).

## Dans `src/`

`grid.js` grille, appuis, recherche ; `worlds.js` mondes sculptés puis découpés en briques ; `drawings.js` dessins cachés ; `gfx.js` rendu, ombres, ciel, caméra ; `player.js` marche, saut, chutes ; `hands.js` mains et outils tenus ; `loose.js` briques en l'air ; `tools.js` outils, économie, robots ; `models.js` outils en 3D ; `audio.js` sons et musique ; `ui.js` interface ; `main.js` boucle, doigts, sauvegarde.
