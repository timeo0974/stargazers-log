# Table rase

Un jeu à la première personne. Tu es un petit personnage aux gants rouges dans un monde sans bord, enfoui sous des bottes de paille teinte : environ 1 309 milliards. Éventre-les. Chaque parcelle vidée dévoile un dessin, et une histoire en huit chapitres se joue autour du départ.
Jeu 3D pour téléphone (portrait ou paysage) et PC, en un seul fichier : **`TABLE-RASE.html`**. Il marche hors ligne.

## Jouer

| | Téléphone | PC |
|---|---|---|
| Marcher | pouce gauche | ZQSD |
| Regarder | glisser à droite | souris, ou flèches gauche et droite |
| Arracher au centre de l'écran | gros bouton, maintenu ou glissé | clic gauche maintenu |
| Arracher à un endroit précis | toucher bref, ou doigt posé puis glissé | |
| Sauter | bouton flèche | Espace |
| Grand bond | toucher le plan | cliquer sur le plan |
| Changer d'outil | barre du bas | touches 1 à 8, molette |
| Menu | bouton en haut à droite | Échap |

Si la page interdit de capturer la souris, le clic gauche casse sous le curseur et le clic droit glissé tourne la tête.

Si rien n'est dans le viseur, la main se rabat après un cinquième de seconde sur la botte la plus proche devant soi ; s'il n'y en a plus, le jeu dit d'avancer.

Chaque botte rapporte un grain, plus si tu enchaînes. Les grains achètent :

- **huit outils**, dans l'ordre : la main (offerte), la pelle, le marteau, l'aspirateur, la bille géante, la dynamite, la tornade, le trou noir ;
- pour chaque outil, **deux améliorations** et **une évolution** qui change sa façon de casser ;
- **l'équipement** du personnage : baskets, ressorts, gants longs, sac, chrono, détecteur d'or ;
- **les robots** : nombre, moteurs, pinces.

Les bottes défaites font monter de **niveau** : +2 % de grains et un point pour l'**arbre de compétences** (quatre branches de six : Force, Butin, Corps, Chaos).
L'**album** garde les treize dessins ; chacun rapporte 4 % de grains pour toujours.

Bottes spéciales : dorée (20 grains), noire aux braises (explose), arc-en-ciel (emporte toute une couleur), cerclée de fer (il faut le marteau, plus fort, ou la compétence Brise-fer).

### L'histoire

Le Souffleur a soufflé de la paille sur le monde entier pour que plus rien ne s'en aille. Huit chapitres, un monument par décor autour du départ. À chaque fois : défaire assez de bottes pour nourrir Braise, une petite flamme, puis ouvrir le cœur caché dans le monument. Chaque cœur rend quelque chose au monde (oiseaux, cloche et musique, vent, fête, feu, étoiles). Rien n'est obligatoire : on peut l'ignorer et revenir quand on veut. L'album garde les planches et le résumé. Une partie d'avant l'histoire garde tout ; seules les parcelles des monuments redeviennent neuves.

### Le monde

24 576 × 24 576 parcelles de 48 × 32 cases, refermé sur lui-même, en huit décors. Rien n'est stocké : une parcelle est recalculée depuis son adresse, toujours pareille. Seules les 5 × 5 parcelles autour du joueur existent en détail ; au-delà, des blocs simplifiés jusqu'à l'horizon. Les bottes déjà enlevées sont gardées dans le navigateur, parcelle par parcelle.

Dans l'app Claude, le stockage du navigateur d'une page intégrée peut s'effacer à la fermeture. La partie est donc aussi copiée dans l'espace privé du joueur sur l'artifact (`src/nuage.js`, options `db`, `user` et `ui` à déclarer), toutes les 20 secondes et à chaque pause. La partie la plus avancée gagne ; « Tout effacer » efface aussi cette copie. Fichier ouvert seul : rien ne change.
Le total affiché vient d'une moyenne mesurée (2 168 bottes par parcelle, sur 21 444 tirées au hasard, ± 10) : c'est une estimation, pas un compte.

### Téléphone couché

Réglé sur l'iPhone 15 : 852 × 315 (app Claude, qui garde 78 px en haut pour ses boutons), 852 × 393 (plein écran), 852 × 343 et 734 × 343 (Safari), 734 × 290 (page avec un bandeau au-dessus). Rien sous l'encoche, textes d'au moins 12 px, boutons d'au moins 44 px de haut. Les améliorations n'apparaissent au-dessus des outils que quand on peut les payer, pour garder la vue dégagée ; elles sont toutes dans l'Atelier.

Dans l'app Claude, la page demande les côtés de l'écran avec `<meta name="claude:viewport-fit-sides" content="cover">`. L'app refuse toute image 3D sous sa barre du haut : la bande prend donc la couleur du ciel (`--ciel`). `text-size-adjust:100%` empêche Safari de grossir les textes.

### Vibrations

Android : `navigator.vibrate`. iPhone : Safari n'a pas cette fonction ; un interrupteur invisible (`<input type="checkbox" switch>`) posé sur l'écran et les boutons fait « toc » quand un doigt le touche. Depuis iOS 26.5, un script ne peut plus le déclencher seul : il ne reste que les touchers brefs. PC : rien.

## Construire et tester

```
npm install
node build.mjs                              # écrit TABLE-RASE.html
node tests/bot.mjs 20                       # un robot joue 20 minutes et achète : rythme de l'économie
node tests/monde.mjs glisse                 # la fenêtre glisse sans erreur (aussi : couture, memoire, appui, total)
node tests/competences.mjs force            # effet mesuré de chaque compétence (butin, corps, chaos)
node tests/ameliorations.mjs main pelle     # effet mesuré de chaque amélioration et évolution (aussi : eq, rob)
node tests/vibre.mjs                        # vibrations : Android, iPhone imité, réglage « Non »
node tests/tactile.mjs p                    # vrais événements tactiles (p portrait, l paysage, i iPhone 15 couché ; ajouter « iphone » pour les calques à vibrations)
node tests/dessus.mjs                       # iPhone : rien d'invisible devant les boutons, chaque bouton répond
node tests/iphone.mjs                       # iPhone 15 couché : six tailles réelles, encoche, chevauchements, textes d'au moins 12 px
node tests/rotation.mjs                     # iPhone 15 : rotation en jeu, encoche non signalée, fiches de l'arbre, ciel
node tests/pc.mjs                           # souris et clavier, avec et sans capture
node tests/marche.mjs                       # marcheur fou : jamais hors du monde ni dans une botte
node tests/hud.mjs                          # interface sur plusieurs écrans, chevauchements
node tests/live.mjs                         # boucle réelle, bac à sable et CSP stricte
node tests/divers.mjs q ville               # poids d'affichage (few : dernières bottes, son : niveaux sonores)
node tests/bugs.mjs                         # un essai par bug corrigé (accepte un autre fichier HTML en argument)
node tests/singe.mjs 1,2,3 60              # joue n'importe comment et recompte le monde après chaque geste
node tests/doigts.mjs 1 700                # touchers au hasard partout : jeu, boutons, menus, rotations, veille
node tests/debut.mjs                        # débutant immobile qui garde le bouton appuyé : la paille part, puis « avance »
node tests/histoire.mjs 0                   # un chapitre (0 à 7) joué à mains nues, jusqu'à son dernier cœur
node tests/nuage.cjs compte                # partie gardée sur le compte Claude (aussi : anonyme, sans)
```

Les tests utilisent le Chromium et le Playwright de la machine (`/opt/pw-browsers`).

## Dans `src/`

`worlds.js` parcelles et décors ; `objets.js` sculptures et silhouettes ; `monde.js` fenêtre glissante, horizon, mémoire des parcelles ; `grid.js` grille, appuis, recherche ; `loin.js` rendu de l'horizon ; `gfx.js` rendu, ombres, ciel, caméra ; `drawings.js` dessins ; `progres.js` prix, équipement, robots, niveaux, arbre ; `tools.js` outils et leurs effets ; `player.js` marche, sauts, vol plané ; `hands.js` mains ; `loose.js` paille en l'air ; `histoire.js` chapitres, paroles, planches ; `vivant.js` Braise, le Souffleur, oiseaux, lueur des cœurs ; `models.js` outils en 3D ; `audio.js` sons, musique, vibrations ; `ui.js` écran de jeu ; `menu.js` atelier, arbre, album, réglages ; `state.js` sauvegarde ; `main.js` boucle et commandes.
