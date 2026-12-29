# OFF AXIS

Jeu de ski freestyle 3D pour PC et téléphone, en un seul fichier : **`OFF-AXIS.html`**. Il marche hors ligne.
Une piste, trois énormes kickers, lever de soleil.

**État : phase 1 sur 6** (terrain, glisse, caméra). Pas encore de figures, de score ni de son.

## Jouer

| | PC (touches lues par position, donc bonnes en QWERTZ) | Téléphone |
|---|---|---|
| Tourner | A / D | pouce, gauche / droite |
| Schuss | W | pouce vers le haut |
| Freiner | S | pouce vers le bas |
| Recommencer | R | toucher l'écran à l'arrivée, ou menu pause |
| Pause | Échap | bouton en haut à droite |

Ajouter `?debug` (ou `#debug` dans l’app Claude) à l’adresse affiche vitesse, temps en l'air, angle de réception, appui en g et images par seconde.

## Ce qui est réglé, et vérifié par les tests

| Demande | Mesuré (trois façons de jouer : schuss sauf avant les kickers, jamais de schuss, aucune touche) |
|---|---|
| 1,1 km, 350 m de dénivelé | 1 100 m, 355 m |
| 45 à 60 s | 49 à 50 s jusqu'à l'arrêt |
| 100 à 130 km/h au lip | 102 à 110 km/h |
| 3,5 à 4,5 s en l'air | 3,6 à 4,5 s |
| kickers espacés de 8 s | 8,3 à 8,4 s |
| pointe à 180-200 km/h | 185 km/h en schuss, 177 sans |

En virages permanents ou en freinant, on arrive trop lentement (85 km/h) et on retombe sur la table : c'est voulu.

## Comment c'est fait

- `src/course/course.ts` : la fonction `height(x, z)`. Maillage, physique, traces, arbres et caméra passent tous par elle.
- `src/physics/skier.ts` : pas fixe à 120 Hz. Le virage vient de l'inclinaison du corps ; le décollage garde la vitesse du dernier pas sur la face, sans rien ajouter.
- `src/physics/constants.ts` : tous les réglages de sensation.
- `src/camera/chase.ts` : suit la trajectoire, jamais l'orientation du skieur.
- `src/render/` : neige, forêt, brume, skieur, traces, poudreuse. Les ombres du décor sont calculées une seule fois au chargement ; seule l'ombre du skieur est dynamique.

## Construire et tester

```
npm install
npm run dev                      # version de travail
npm test                         # physique, caméra et boucle de jeu
npm run tune                     # des pilotes automatiques descendent et affichent les chiffres du run
npm run build                    # écrit OFF-AXIS.html
node tools/capture.mjs dossier paysage        # captures d'un run joué avec de vraies touches (ou portrait)
node tools/closeup.mjs dossier                # gros plans du skieur
node tools/live.mjs                           # temps réel : clavier, pause, doigt (ou « clavier », « doigt »)
```

Les outils de capture lisent `dist/` : lancer `npm run build` avant.

## Phases

1. **Terrain, glisse, caméra** : en attente d'avis
2. Kickers, rotations, réceptions
3. Skieur complet, animations, grabs
4. Figures, score, HUD
5. Lumière, neige, décor, particules, son
6. Rails, mobile, menus, optimisation

### Restes connus de la phase 1

- `reference-ski.jpg` n'était pas dans le dépôt : comparaison faite avec le cahier des charges écrit, pas avec l'image.
- Images par seconde jamais mesurées sur une vraie carte graphique ni sur un téléphone.
- Montagnes lointaines trop lisses, sapins à grandes facettes (phase 5).
- Skieur fait de volumes assemblés, skis rigides (phase 3).
- Pas de chute : une réception ratée ralentit, sans plus (phase 3).
