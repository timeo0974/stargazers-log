# Le Dernier Royaume, V1

Un village médiéval à explorer à la troisième personne, dans le navigateur. Tout tient dans un seul fichier : **`DERNIER-ROYAUME.html`**. Un double-clic suffit, sans installation ni connexion.

## Jouer

| Touche | Action |
|---|---|
| Z Q S D | Marcher |
| Maj | Courir |
| Espace | Sauter |
| E | Parler, ouvrir, prendre |
| Tab | Sacoche |
| Échap | Menu, réglages |
| Souris, molette | Regarder, rapprocher ou éloigner la caméra |

Sur écran tactile : pouce gauche pour marcher, pouce droit pour regarder. La partie se sauvegarde seule, dans le navigateur utilisé.

## Ce que contient la V1

- un personnage à la troisième personne : marche, course, saut, collisions, caméra qui évite les murs ;
- le village de Valombre : cinq bâtiments où l'on entre, un pont, une rivière, une église, un moulin, un pré, un champ ;
- des portes (dont deux fermées à clé), des coffres, des objets à prendre, un lit, un panneau à lire ;
- quatre habitants avec leurs dialogues, et une courte histoire dont le choix final change le lendemain (cinq issues) ;
- le cycle jour et nuit complet, trois temps (clair, couvert, brume), les feux et les lanternes ;
- trois chevaux dans le pré, que l'on peut nourrir.

## Ce qui n'est pas encore fait

- **Monter à cheval.** La base existe : `Marcheur` accepte déjà l'allure du cheval, un test le vérifie. Il manque les animations, l'action de monter et descendre, et l'équilibrage.
- **La pluie et la neige.** Les états du temps se fondent l'un dans l'autre, mais il n'y a ni gouttes, ni sons, ni choix automatique du temps.
- **Les saisons.** Le calendrier avance ; le paysage reste en automne.
- **Commerce, métiers, combats, guerres, monde ouvert.** Les objets ont déjà une valeur en deniers, rien de plus.
- L'église, le moulin et la porte du château ne s'ouvrent pas.

## Organisation

```
src/donnees/   le contenu, sans une ligne de moteur : plan du village, objets, habitants, dialogues, météo
src/moteur/    rendu, caméra, collisions, commandes, son, chargement des modèles
src/monde/     terrain, bâtiments, végétation, ciel, horloge, feux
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
npm test          # joue l'histoire cinq fois et vérifie le socle, les écrans et le tactile
```

Adresses utiles pendant le développement : `?passer` saute l'introduction, `?h=21` choisit l'heure, `?meteo=brume` le temps, `?x=3&z=9&cap=3` l'endroit.

Les sources et licences sont dans [ATTRIBUTIONS.md](ATTRIBUTIONS.md).
