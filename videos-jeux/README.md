# Vidéos des trois idées de jeux

Trois simulations de partie en vertical (1080 x 1920, 30 images par seconde), faites avec [Remotion](https://www.remotion.dev). Ce sont des maquettes animées : les jeux n'existent pas encore.

| Vidéo | Ce qu'on y voit |
| --- | --- |
| `videos/dernier-etage.mp4` | Un voleur monte une tour. Il tente un étage de trop et perd tout, puis il saute à temps et garde son butin. |
| `videos/un-seul-essai.mp4` | L'unique tentative du jour, ratée de peu, puis l'endroit où chaque ami est tombé. |
| `videos/tri-infernal.mp4` | Un tri simple, le choix d'un bonus, puis une manche où le score explose. |

## Refaire les vidéos

```bash
npm install
npm run sons      # recrée les bruitages
npm run rendu     # recrée les trois vidéos
npm run studio    # ouvre l'éditeur Remotion
```

Pour des images de contrôle : `node scripts/rendu.mjs apercus`. Si Remotion ne trouve pas de navigateur, indiquer son chemin dans la variable `CHROME`.

## Où modifier quoi

- `src/theme.ts` : couleurs, polices et courbes d'animation de chaque jeu.
- `src/DernierEtage.tsx`, `src/UnSeulEssai.tsx`, `src/TriInfernal.tsx` : une vidéo par fichier, le minutage est en haut.
- `src/solveur.ts` : les vraies règles du tri. La partie montrée est une solution calculée, pas une animation truquée.
- `scripts/sons.mjs` : tous les bruitages, synthétisés par le code.

## Licences

- Bruitages et dessins : créés dans ce dépôt, aucun fichier externe.
- Polices : Limelight, Barlow Condensed, Bowlby One, Rubik, Rammetto One et Fredoka, sous licence SIL Open Font License.
- Remotion : gratuit pour un particulier ou une petite équipe, payant pour certaines entreprises. À vérifier avant un usage commercial.
