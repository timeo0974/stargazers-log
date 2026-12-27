# Le Dernier Royaume, V1.1

Un village médiéval à explorer à la troisième personne, dans le navigateur. Tout tient dans un seul fichier : **`DERNIER-ROYAUME.html`**. Un double-clic suffit, sans installation ni connexion.

## Jouer

| Touche | Action |
|---|---|
| Z Q S D | Marcher |
| Maj | Courir |
| Espace | Sauter |
| E | Parler, ouvrir, prendre, soulever, poser |
| Clic ou F | Lancer ce que l’on porte |
| Tab | Sacoche |
| Échap | Menu, réglages |
| F3 | Images par seconde et charge de travail |
| Souris, molette | Regarder, rapprocher ou éloigner la caméra |

Sur écran tactile : pouce gauche pour marcher, pouce droit pour regarder. La partie se sauvegarde seule, dans le navigateur utilisé.

## Ce que contient le jeu

- un personnage à la troisième personne : marche, course, saut, collisions, caméra qui évite les murs ;
- le village de Valombre : cinq bâtiments où l'on entre, un pont, une rivière, une église, un moulin, un pré, un champ ;
- des portes (dont deux fermées à clé), des coffres, des objets à prendre, un lit, un panneau à lire ;
- quatre habitants avec leurs dialogues, et une courte histoire dont le choix final change le lendemain (cinq issues) ;
- trente-trois objets libres (tonneaux, caisses, tabourets, bouteilles) que l'on pousse, porte, lance, et dont certains se brisent ;
- le jour et la nuit, quatre saisons, et six temps qui s'enchaînent seuls : clair, couvert, brume, pluie, orage, neige ;
- trois chevaux dans le pré, que l'on peut nourrir.

## Le rendu, point par point

La liste demandée vient d'Unreal Engine. Certains de ces systèmes n'existent pas dans un navigateur : la colonne de droite dit ce qui est fait à la place.

| Demande | État | Ce qui est fait |
|---|---|---|
| Nanite | équivalent simple | trois niveaux de détail pour les arbres (feuilles, version allégée, image), tuiles et pierres une à une de près seulement, ombres dessinées avec des formes allégées |
| Lumen | équivalent simple | occlusion ambiante et lumière rebondie calculées à l'écran ; les pièces fermées reçoivent moins de ciel. Une lumière hors champ ne rebondit pas |
| Virtual Shadow Maps | équivalent simple | ombres en deux cascades, fines de près et larges au loin |
| Photogrammetry | fait en partie | sept matières sur dix viennent de vrais relevés photo ; pavés, moellons et chaume sont calculés. Les objets et personnages ne sont pas scannés |
| PBR Materials | fait | couleur, relief, rugosité et occlusion pour tout le décor |
| Hardware Ray Tracing | impossible en navigateur | à la place, vrai reflet de la scène dans la rivière, et reflet du ciel dans les flaques |
| Volumetric Fog | fait | brume traversée par les ombres du soleil et de la lune, halos des lanternes |
| Subsurface Scattering | fait, approché | lumière à travers feuilles et herbe, peau qui rougit au bord de l'ombre |
| Virtual Texturing | inutile ici | toutes les matières tiennent dans deux tableaux de textures partagés |
| Parallax Occlusion Mapping | fait | pavés de la place et murs de moellons |
| Dynamic Weather | fait | six temps selon la saison, sol qui se mouille et sèche, flaques, neige qui tient, tonnerre |
| Procedural Foliage | fait | arbres, buissons, fougères, herbe, blé et roseaux fabriqués par le code |
| Chaos Physics | équivalent | objets libres avec la bibliothèque cannon-es ; les bâtiments ne se détruisent pas |
| Niagara VFX | équivalent simple | fumée, braises, étincelles, feuilles mortes, lucioles, poussière, éclaboussures |
| Color Grading | fait | étalonnage selon l'heure, le temps et l'intérieur, halo lumineux, vignette |

Trois qualités dans les réglages. **Rapide** se passe de relief, d'occlusion, de brume volumétrique, de reflet et de halo. Si l'image ralentit, la finesse baisse toute seule.

## Ce qui n'est pas encore fait

- **Monter à cheval.** La base existe : `Marcheur` accepte déjà l'allure du cheval, un test le vérifie. Il manque les animations, l'action de monter et descendre, et l'équilibrage.
- **Les personnages** gardent leur style de figurine, qui jure avec un décor plus réaliste. Il faudrait d'autres modèles.
- **Les habitants** ne se mettent pas à l'abri quand il pleut. Le blé est le même toute l'année.
- Les objets déplacés reviennent à leur place quand on recharge la partie.
- **Commerce, métiers, combats, guerres, monde ouvert.** Les objets ont déjà une valeur en deniers, rien de plus.
- L'église, le moulin et la porte du château ne s'ouvrent pas.

## Organisation

```
src/donnees/   le contenu, sans une ligne de moteur : plan du village, objets, habitants, dialogues, météo, objets physiques
src/moteur/    rendu, matières, particules, physique, caméra, collisions, commandes, son, modèles
src/monde/     terrain, bâtiments, arbres, végétation, ciel, météo, effets, horloge, feux
src/acteurs/   marcheur (déplacement), personnage (animation), habitants
src/jeu/       état de la partie et sauvegarde, interactions
src/ui/        interface
src/main.js    assemble le tout et fait tourner la boucle
```

Pour ajouter un dialogue, un objet ou un habitant, seul `src/donnees/` change. C'est aussi la partie réutilisable telle quelle si le jeu passe un jour sous Unreal ; le reste du code serait à réécrire.

## Reconstruire et tester

```
npm install
npm run build     # recrée DERNIER-ROYAUME.html
npm test          # joue l'histoire cinq fois, vérifie le socle, la physique, la météo, les trois qualités, les écrans et le tactile
```

Adresses utiles pendant le développement : `?passer` saute l'introduction, `?h=21` choisit l'heure, `?meteo=orage` le temps, `?jour=14` le jour (donc la saison), `?qualite=basse` la qualité, `?x=3&z=9&cap=3` l'endroit.

Les sources et licences sont dans [ATTRIBUTIONS.md](ATTRIBUTIONS.md).
