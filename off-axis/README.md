# OFF AXIS

Jeu de ski freestyle 3D pour PC et téléphone, en un seul fichier : **`OFF-AXIS.html`**. Il marche hors ligne.
Deux pistes, à choisir dans le menu :

- **Big Air** : 1,1 km au lever du soleil, trois énormes kickers.
- **Snowpark** : 700 m en plein jour, rails, tube, box et petits kickers, sur deux lignes côte à côte (facile à droite, difficile à gauche).

**État : point 1 (backflip et filet) en attente d'avis.** L'étape 2 de la refonte (optimisation) n'est pas commencée. Pas encore de score.

## Jouer

**Faire une figure** (réglage de départ, Assisté) :

1. Sur le kicker, tenir POP (Espace). Le lâcher au bord.
2. En l'air, pousser → (D) pour tourner, ↓ (S) pour un backflip, les deux pour un cork.
3. Garder la direction jusqu'à « Lâche ! », puis laisser venir la neige.

Un guide affiche chaque geste au bon moment. Après huit figures réussies, il ne dit plus que « Lâche ! ». Il se coupe dans Options.

| | PC (touches lues par position, donc bonnes en QWERTZ) | Téléphone |
|---|---|---|
| Tourner | A / D | pouce, gauche / droite |
| Schuss | W | pouce vers le haut |
| Freiner | S | pouce vers le bas |
| Pop | Espace : maintenir, puis relâcher juste avant le lip | bouton POP, pareil |
| **Lancer une rotation en l'air (Assisté)** | A / D, S, W, ou deux à la fois | pouce, dans la direction voulue |
| **Armer une rotation, sur la neige (tous les niveaux)** : spin | Espace tenu + A / D | POP tenu + pouce, gauche / droite |
| Backflip / frontflip | Espace tenu + S / W réappuyé | POP tenu + pouce vers le bas / le haut |
| Cork / bio | Espace tenu + A ou D + S / W | POP tenu + diagonale bas / haut |
| **En l'air** : se grouper, tourner plus vite | tenir la même touche | tenir le pouce |
| S'ouvrir, ralentir | lâcher, ou touche opposée | lâcher |
| Grabs : mute, tail, japan, safety | Maj, Q, E, F | GRAB, avec le pouce au milieu, en bas, en haut, sur le côté |
| Flatspin / sideflip (Assisté) | A ou D + flèche ← → / flèche seule | pas encore |
| **Rails** : arriver en travers | A / D, tenu avant le rail | pouce sur le côté, avant le rail |
| Garder l'équilibre | A / D, un coup bref | pouce, un coup bref |
| Tourner les skis, passer en switch | A / D tenu | pouce tenu sur le côté |
| Sortir en sautant | Espace, puis relâcher | bouton POP, pareil |
| Se relever tout de suite pendant une chute | Espace | POP |
| Repartir du dernier checkpoint | C, ou bouton drapeau | bouton drapeau |
| Recommencer depuis le haut | R | menu pause, ou toucher l'écran à l'arrivée |
| Pause, avec la carte | Échap, ou bouton | bouton en haut à droite |
| Menus | flèches ou WASD, Entrée, Échap ; ou la souris | le doigt |

Aides, dans Options (ou `?aide=assiste`, `normal`, `realiste`). Elles corrigent plus ou moins, les lois physiques restent les mêmes :

- **Assisté**, par défaut : une direction poussée en l'air lance la rotation. Sur un petit kicker, le skieur tourne plus vite pour avoir le temps d'un tour.
- **Normal** : la rotation s'arme sur la neige, rien ne se lance en l'air. Touches lâchées, le skieur s'ouvre ou se regroupe un peu pour finir son tour.
- **Réaliste** : presque pas de correction.

Ajouter `?debug` (ou `#debug` dans l’app Claude) à l’adresse affiche vitesse, rotation, réception, et l'état des deux skis : carre, appui, prise, neige, équilibre et élan armé.

## Ce qui est réglé, et vérifié par les tests

### Big Air

Kickers, sans aucune touche en l'air (toutes les réceptions sont parfaites) :

| | Kicker 1 | Kicker 2 | Kicker 3 |
|---|---|---|---|
| W, sans pop | 5,07 s · 108 m · 7,4 m/s · 11° | 5,04 s · 114 m · 6,8 m/s · 11° | 4,76 s · 99 m · 7,5 m/s · 13° |
| W, pop parfait | 5,48 s · 112 m · 8,7 m/s · 13° | 5,38 s · 116 m · 8,1 m/s · 13° | 5,03 s · 99 m · 8,7 m/s · 15° |
| sans W, sans pop | 3,77 s · 77 m · 6,4 m/s · 12° | 3,87 s · 85 m · 6,7 m/s · 13° | 3,80 s · 77 m · 5,3 m/s · 10° |
| sans W, pop parfait | 4,27 s · 82 m · 8,2 m/s · 15° | 4,38 s · 91 m · 8,0 m/s · 14° | 4,30 s · 82 m · 7,2 m/s · 14° |

Temps en l'air, distance, choc, écart entre trajectoire et pente. Dénivelé 439 m, run de 51 à 56 s, pointe à 130-141 km/h.
Le dénivelé est passé de 354 à 439 m : à 100 km/h debout sur 20°, l'ancienne pente ne donnait plus 4 s en l'air.

### Glisse et virages, aux trois niveaux d'aide

| Sur 20° | Debout | Schuss | Charge à 56° |
|---|---|---|---|
| Damée | 99,6 km/h | 137,4 km/h | 1,85 g |
| Glacée | 102,1 km/h | 140,8 km/h | 1,20 g, le ski dérape |
| Poudreuse | 62,4 km/h | 71,0 km/h | 1,47 g |
| Tassée | 94,9 km/h | 130,9 km/h | 1,85 g |

Rayon de coupe d'environ 17 m. Slalom de 0,5 à 1 s par virage : 15 à 42 % plus lent que la ligne droite.

### Rotations et réceptions

- L'élan armé est un moment cinétique ; en l'air, seule la posture change la vitesse. Constant à 2 % près, hors aides.
- Armé à fond puis lâché à l'envol, en Normal : spin 900, backflip, frontflip, cork 720 et bio 900 retombent sur les trois kickers.
- En Assisté : vrille de 288°/s, bascule de 240°/s, comme avant.
- Réception jugée en continu : propre, rattrapée, déséquilibrée ou chutée, selon l'angle, la force et l'équilibre. À 180°, c'est un switch, aussi valable.
- Chute : ragdoll de 23 points, qui part de la pose, de la vitesse et de la rotation du choc. On repart à moins de 20 km/h, ou tout de suite avec Espace.

- Une rotation armée part pour tout pop relâché de 0 à 0,35 s avant le bord, sur les deux pistes, aux trois niveaux, à 30, 60 et 144 images par seconde. Un micro-contact ne l'annule pas.

### Espace, S et W

- Espace tenu, S et W ne font qu'armer la rotation : ni frein, ni schuss, aux trois niveaux. La touche garde ce rôle jusqu'à ce qu'on la lâche, même si Espace est lâché trop tôt.
- S pressé jusqu'à 0,2 s avant Espace compte aussi pour la figure. Sans Espace, S freine comme avant.
- Exception voulue : W gardé depuis le schuss reste un schuss et n'arme rien.
- En Assisté, 2 380 sauts simulés (Espace et la touche plus ou moins tôt, 0,2 s de réaction au guide), figure faite et réception debout : backflip 594 sur 595 (avant : 310), frontflip 592 sur 595 (avant : 123), cork 1101 sur 1190 (avant : 458).

### Guide

- Il suit aussi le frontflip et les corks penchés. « Lâche ! » n'est pas une minuterie : la fin du saut est rejouée avec les touches lâchées, et le guide ne le dit que si la réception est bonne. Écart avec la vraie réception : moins de 6°.
- Un joueur simulé qui ne fait que lire le guide, avec 0,15 à 0,45 s de réaction, réussit au moins 9 figures sur 10 sur les deux pistes (spin et backflip).
- Pousser une direction en l'air tourne toujours, avec ou sans pop, sur tous les kickers.

### Filet

- Jusqu'à 15 km/h : simple choc, à tous les angles. De face, chute dès 17 km/h environ ; à 45°, dès 20 ; à 20°, entre 25 et 40.
- Le corps et les skis fixés ne dépassent jamais le filet de plus de 3 cm, de 10 à 120 km/h.

### Entraînement, checkpoints et carte

- Entraînement : 360, backflip, cork et grab sur le kicker final du Snowpark. Suivre les touches affichées, même avec 0,08 s de retard, réussit chaque figure en Assisté et en Normal.
- Checkpoints : 3 sur Big Air, 7 sur Snowpark, avant chaque saut et chaque zone de rails. La vitesse de reprise suffit pour chaque module, sur les deux lignes, aux trois niveaux.
- Une descente avec checkpoint ne compte pas pour le record de temps. Records, réglages et checkpoints débloqués restent sur l'appareil.

### Son

- Tout est calculé par le code avec Web Audio : aucun fichier. Trois morceaux originaux : menu, Big Air, Snowpark.
- Chaque note est calculée une fois, puis rejouée : environ 5 % d'un cœur de cette machine, contre 22 % pour Big Air en la recalculant à chaque fois.
- Niveaux mesurés hors ligne, jamais écoutés : crêtes entre -3 et -5 dB, aucune saturation.

### Snowpark

| | Durée | Vitesse la plus basse / médiane / la plus haute | Chutes |
|---|---|---|---|
| Ligne facile, sans W | 55,1 s | 38 / 51 / 73 km/h | 0 |
| Ligne facile, W | 49,0 s | 41 / 59 / 81 km/h | 0 |
| Ligne difficile, sans W | 57,7 s | 31 / 49 / 74 km/h | 0 |
| Ligne difficile, W | 50,9 s | 40 / 59 / 82 km/h | 0 |

Rails : accroche seulement par le dessus et à 35 cm de l'axe au plus ; décalé de 60 cm ou trop bas, il n'y a pas d'accroche. En slide, les skis restent à moins de 1 cm du tube. Même résultat à 30, 60 et 144 images par seconde.

## Comment c'est fait

- `src/course/` : une description par piste (`big-air.ts`, `snowpark.ts`), avec sa fonction hauteur, ses kickers et ses rails. `rail.ts` : un rail est une courbe 3D avec un rayon.
- `src/physics/ride.ts` : la glisse sur un rail, l'équilibre et l'angle des skis.
- `src/render/world.ts` : tout ce qui se voit d'une piste ; libéré quand on change de piste.
- `src/course/course.ts` : ce qu'une piste doit fournir, dont `height(x, z)`. Maillage, physique, traces, arbres et caméra passent tous par elle.
- `src/physics/skier.ts` : pas fixe à 120 Hz. Le virage vient de l'inclinaison du corps ; le décollage garde la vitesse du dernier pas sur la face, sans rien ajouter d'autre que le pop.
- `src/physics/air.ts` : rotation en l'air par quaternions, un axe fixe dans le monde (phi) et l'axe tête-pieds (psi). Les degrés sont intégrés, jamais lus dans des angles d'Euler.
- `src/course/surface.ts` : les quatre neiges. `obstacles.ts` : arbres, pylônes, poteaux.
- `src/physics/balance.ts` : centre de masse par rapport aux skis, rattrapage et perte d'équilibre.
- `src/physics/pose.ts` et `body.ts` : la pose du corps, calculée par la physique ; le rendu ne fait que la dessiner. `grabs.ts` : les quatre grabs.
- `src/physics/ragdoll.ts` : la chute, en points et contraintes, avec limites d'articulations et fixations qui lâchent.
- `src/physics/constants.ts` : tous les réglages de sensation.
- `src/game/` : noms des figures, guide (`coach.ts`), checkpoints, entraînement, records.
- `src/audio/` : `music.ts` les morceaux, `effects.ts` les effets lus dans la physique, `sound.ts` les volumes et le démarrage au premier appui.
- `src/ui/` : `menu.ts` la navigation, `hud.ts` la jauge, le nom des figures et la partition d'entraînement, `map.ts` les deux cartes.
- `src/camera/chase.ts` : suit la trajectoire, jamais l'orientation du skieur.
- `src/render/` : neige, forêt, brume, skieur, traces, poudreuse. Les ombres du décor sont calculées une seule fois au chargement ; seule l'ombre du skieur est dynamique.

## Performance

- Cinq niveaux d'image : minimal, léger, équilibré, élevé, ultra. Le jeu choisit seul (départ : léger sur téléphone, élevé sur PC), vise 60 images par seconde et retient le niveau trouvé. Réglage « Qualité » dans Options pour l'imposer.
- Le relief a quatre niveaux de détail selon la distance ; l'écart reste sous un pixel, sans fente entre les morceaux.
- Calculés une seule fois au chargement (`src/render/bake.ts`, `shade.ts`) : ombres du décor, nuages, roche des montagnes.
- En pause, rien n'est redessiné. Au menu, une image sur deux après cinq secondes.
- Si le téléphone vide la carte graphique (changement d'application), la montagne est recalculée au retour et la descente reprend.
- Coût d'une image en rendu logiciel, avant et après : téléphone, Snowpark 322 → 145 ms, Big Air 206 → 91 ms ; PC, 1170 → 450 ms et 1040 → 280 ms. Ces chiffres se comparent entre eux, ils ne donnent pas les images par seconde d'un vrai appareil.

## Construire et tester

```
npm install
npm run dev                      # version de travail
npm test                         # physique, sauts et figures, caméra, boucle de jeu
npm run tune                     # des pilotes automatiques descendent et affichent les chiffres du run
npm run build                    # écrit OFF-AXIS.html
node tools/capture.mjs dossier paysage        # captures d'un run joué avec de vraies touches (ou portrait)
node tools/closeup.mjs dossier                # gros plans du skieur
node tools/figures.mjs dossier paysage        # spin 720, cork 720, bio 720 et backflip en huit images (ou portrait)
node tools/receptions.mjs dossier             # chute et réception en switch
node tools/live.mjs                           # temps réel : clavier, pause, doigt (ou « clavier », « doigt »)
node tools/gestes-live.mjs doigt               # Espace + S, W, D+S avant le bord, et filet (« clavier », « doigt », « filet »)
node tools/parc-live.mjs                      # Snowpark au doigt, puis changement de piste (ou « doigt », « pistes »)
node tools/menu-live.mjs                      # menus, checkpoints, carte, entraînement (ou « clavier », « souris », « doigt », « lecons »)
node tools/ecoute.mjs [dossier] [musique|effets|descente]   # niveaux du son, et fichiers .wav à écouter
node tools/apercus.mjs                        # refait les images du choix de piste
node tools/passage.mjs dossier facile2 KeyA 12 4x3        # un passage de rail en douze images
node tools/run-parc.mjs dossier facile 40 640x480         # un run complet du Snowpark
node tools/parc.ts                            # durée et vitesses des deux lignes, avec et sans W
node tools/mesure.ts | cmp - tests/big-air.json           # Big Air n'a pas bougé
```

Les outils de capture lisent `dist/` : lancer `npm run build` avant.

## Phases

1. Terrain, glisse, caméra : validée
2. Kickers, rotations, réceptions : validée. **Snowpark** livré. Refonte : 1 physique livrée, puis figures, checkpoints, cartes, menu et son (en attente d'avis) ; restent 2 optimisation, 3 environnement vivant, 4 son placé dans l'espace et sensations
3. Skieur complet, animations, grabs
4. Figures, score, HUD
5. Lumière, neige, décor, particules, son
6. Mobile, menus, optimisation

### Restes connus du Snowpark

- Pointe à 81-82 km/h après le kicker final avec W, au-dessus des 65 km/h visés.
- Les kickers donnent 0,9 à 1,9 s en l'air sans pop : un 180 ou un 360, pas de cork 720.
- Neige moins granuleuse que la référence, sapins un peu réguliers, textures peintes par le code et non photographiées.
- En rendu logiciel, une image coûte encore 1,6 fois celle de Big Air.

### Restes connus du menu et du son

- Musique et effets jamais écoutés par leur auteur : seuls les niveaux et le spectre sont vérifiés.
- Pas de vibrations sur iPhone : le navigateur ne le permet pas.
- En Normal et en Réaliste, le petit kicker du Snowpark (1,1 à 1,5 s en l'air) reste trop court pour un backflip complet.

### Restes connus de la phase 2

- `reference-ski.jpg` n'est pas dans le dépôt : le cork a été comparé à la description écrite, pas à l'image.
- Sans jamais W ni pop, 3,8 s en l'air ; avec W et un pop parfait, jusqu'à 5,5 s : un peu hors de la cible de 4 à 5,3 s.
- En arrivant lentement (après une chute, en freinant, en virages permanents), on retombe sur la table. Après une chute, le kicker suivant est toujours trop court.
- S ou W ajouté tard dans un spin donne un cork ; D ajouté tard dans un flip n'ajoute que de la vrille.
- Pas de flatspin, de sideflip ni de demi-vitesse au doigt.
- Une chute dans la réception à 45° peut glisser 4 à 7 s avant de repasser sous 20 km/h.
- Skieur en volumes assemblés, skis rigides.
- Images par seconde jamais mesurées sur une vraie carte graphique ni sur un téléphone.
