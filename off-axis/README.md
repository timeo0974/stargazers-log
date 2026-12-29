# OFF AXIS

Jeu de ski freestyle 3D pour PC et téléphone, en un seul fichier : **`OFF-AXIS.html`**. Il marche hors ligne.
Deux pistes, à choisir dans le menu :

- **Big Air** : 1,1 km au lever du soleil, trois énormes kickers.
- **Snowpark** : 700 m en plein jour, rails, tube, box et petits kickers, sur deux lignes côte à côte (facile à droite, difficile à gauche).

**État : phase 2 sur 6 validée, Snowpark en attente d'avis.** Pas encore de grabs, de noms de figures, de score ni de son.

## Jouer

| | PC (touches lues par position, donc bonnes en QWERTZ) | Téléphone |
|---|---|---|
| Tourner | A / D | pouce, gauche / droite |
| Schuss | W | pouce vers le haut |
| Freiner | S | pouce vers le bas |
| Pop | Espace : maintenir, puis relâcher juste avant le lip | bouton POP, pareil |
| **En l'air** : spin | A / D | pouce, gauche / droite |
| Backflip / frontflip | S / W (réappuyé en l'air) | pouce vers le bas / le haut |
| Cork / bio | A ou D + S / A ou D + W | diagonale bas / haut |
| Flatspin / sideflip | A ou D + flèche ← → / flèche seule | pas encore |
| Demi-vitesse | flèche bas | pas encore |
| **Rails** : arriver en travers | A / D, tenu avant le rail | pouce sur le côté, avant le rail |
| Garder l'équilibre | A / D, un coup bref | pouce, un coup bref |
| Tourner les skis, passer en switch | A / D tenu | pouce tenu sur le côté |
| Sortir en sautant | Espace, puis relâcher | bouton POP, pareil |
| Recommencer | R | toucher l'écran à l'arrivée, ou menu pause |
| Pause | Échap | bouton en haut à droite |

Ajouter `?debug` (ou `#debug` dans l’app Claude) à l’adresse affiche vitesse, axe et inclinaison, phi, psi, degrés, passages tête en bas, pop, angles et résultat de la réception, images par seconde. `?aide=0` coupe l'aide à la réception (réglage aussi dans le menu).

## Ce qui est réglé, et vérifié par les tests

### Big Air

Kickers, sans aucune touche en l'air (toutes les réceptions sont parfaites) :

| | Kicker 1 | Kicker 2 | Kicker 3 |
|---|---|---|---|
| W, sans pop | 4,96 s · 125 m · 7,1 m/s · 11° | 4,76 s · 121 m · 6,7 m/s · 11° | 5,00 s · 127 m · 7,2 m/s · 11° |
| W, pop parfait | 5,41 s · 130 m · 8,9 m/s · 14° | 4,99 s · 119 m · 8,2 m/s · 14° | 5,33 s · 128 m · 8,8 m/s · 14° |
| sans W, sans pop | 3,91 s · 96 m · 6,0 m/s · 11° | 4,59 s · 116 m · 6,3 m/s · 11° | 4,71 s · 118 m · 7,2 m/s · 12° |
| sans W, pop parfait | 4,48 s · 104 m · 8,4 m/s · 15° | 4,89 s · 117 m · 8,0 m/s · 14° | 5,03 s · 120 m · 8,6 m/s · 14° |

Temps en l'air, distance, choc, écart entre trajectoire et pente. Dénivelé 354 m, run de 47 à 48 s, pointe à 173-182 km/h.

Rotations : vrille de 292°/s (321 avec un pop parfait), bascule de 240°/s. En tenant D tout le vol sans pop, on tourne de 1068 à 1385° : le 1440 demande un pop parfait.
Réceptions : parfaite sous 17°, correcte jusqu'à 50°, chute au-delà ou corps penché de plus de 55°. À 180°, c'est un switch, aussi valable.

### Snowpark

| | Durée | Vitesse la plus basse / médiane / la plus haute | Chutes |
|---|---|---|---|
| Ligne facile, sans W | 57,8 s | 36 / 48 / 67 km/h | 0 |
| Ligne facile, W | 50,8 s | 41 / 58 / 76 km/h | 0 |
| Ligne difficile, sans W | 61,7 s | 29 / 46 / 65 km/h | 0 |
| Ligne difficile, W | 52,9 s | 38 / 56 / 75 km/h | 0 |

Rails : accroche seulement par le dessus et à 35 cm de l'axe au plus ; décalé de 60 cm ou trop bas, il n'y a pas d'accroche. En slide, les skis restent à moins de 1 cm du tube. Même résultat à 30, 60 et 144 images par seconde.

## Comment c'est fait

- `src/course/` : une description par piste (`big-air.ts`, `snowpark.ts`), avec sa fonction hauteur, ses kickers et ses rails. `rail.ts` : un rail est une courbe 3D avec un rayon.
- `src/physics/ride.ts` : la glisse sur un rail, l'équilibre et l'angle des skis.
- `src/render/world.ts` : tout ce qui se voit d'une piste ; libéré quand on change de piste.
- `src/course/course.ts` : ce qu'une piste doit fournir, dont `height(x, z)`. Maillage, physique, traces, arbres et caméra passent tous par elle.
- `src/physics/skier.ts` : pas fixe à 120 Hz. Le virage vient de l'inclinaison du corps ; le décollage garde la vitesse du dernier pas sur la face, sans rien ajouter d'autre que le pop.
- `src/physics/air.ts` : rotation en l'air par quaternions, un axe fixe dans le monde (phi) et l'axe tête-pieds (psi). Les degrés sont intégrés, jamais lus dans des angles d'Euler.
- `src/physics/constants.ts` : tous les réglages de sensation.
- `src/camera/chase.ts` : suit la trajectoire, jamais l'orientation du skieur.
- `src/render/` : neige, forêt, brume, skieur, traces, poudreuse. Les ombres du décor sont calculées une seule fois au chargement ; seule l'ombre du skieur est dynamique.

## Performance

- Cinq niveaux d'image : minimal, léger, équilibré, élevé, ultra. Le jeu choisit seul (départ : léger sur téléphone, élevé sur PC), vise 60 images par seconde et retient le niveau trouvé. Bouton « Graphismes » pour l'imposer.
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
node tools/parc-live.mjs                      # Snowpark au doigt, puis changement de piste (ou « doigt », « pistes »)
node tools/passage.mjs dossier facile2 KeyA 12 4x3        # un passage de rail en douze images
node tools/run-parc.mjs dossier facile 40 640x480         # un run complet du Snowpark
node tools/parc.ts                            # durée et vitesses des deux lignes, avec et sans W
node tools/mesure.ts | cmp - tests/big-air.json           # Big Air n'a pas bougé
```

Les outils de capture lisent `dist/` : lancer `npm run build` avant.

## Phases

1. Terrain, glisse, caméra : validée
2. Kickers, rotations, réceptions : validée. **Snowpark** (deuxième piste, rails) : en attente d'avis
3. Skieur complet, animations, grabs
4. Figures, score, HUD
5. Lumière, neige, décor, particules, son
6. Mobile, menus, optimisation

### Restes connus du Snowpark

- Pointe à 75-76 km/h après le kicker final avec W, au-dessus des 65 km/h visés.
- Les kickers donnent 0,9 à 1,9 s en l'air sans pop : un 180 ou un 360, pas de cork 720.
- Neige moins granuleuse que la référence, sapins un peu réguliers, textures peintes par le code et non photographiées.
- En rendu logiciel, une image coûte encore 1,6 fois celle de Big Air.

### Restes connus de la phase 2

- `reference-ski.jpg` n'est pas dans le dépôt : le cork a été comparé à la description écrite, pas à l'image.
- Kicker 1 : 3,9 s sans W, 5,4 s avec W et pop, un peu hors de la cible de 4 à 5,3 s. L'écart vient de la vitesse prise dans la forêt.
- En arrivant lentement (après une chute, en freinant, en virages permanents), on retombe sur la table. Après une chute, le kicker suivant est toujours trop court.
- S ou W ajouté tard dans un spin donne un cork ; D ajouté tard dans un flip n'ajoute que de la vrille.
- Pas de flatspin, de sideflip ni de demi-vitesse au doigt.
- Chute simple et raide, sans ragdoll ; skieur en volumes assemblés, skis rigides (phase 3).
- Images par seconde jamais mesurées sur une vraie carte graphique ni sur un téléphone.
