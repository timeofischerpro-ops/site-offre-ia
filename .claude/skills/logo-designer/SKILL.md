---
name: logo-designer
description: Concevoir un logo de A à Z (nom de marque, wordmark, monogramme, icône, favicon) et proposer plusieurs prototypes comparables en fond clair et sombre, en SVG vectoriel avec texte vectorisé, puis livrer la version choisie (SVG clair/sombre, monochrome, favicon, PNG). À utiliser dès que l'utilisateur demande un logo, une identité visuelle, un monogramme, un favicon, « propose-moi plusieurs logos », « refais mon logo », ou veut ajouter un mot ou un symbole à un logo existant, même sans dire « SVG ».
---

# Logo designer

On **construit** les logos en SVG (formes + texte converti en tracés), on les compare sur une planche, l'utilisateur choisit, on affine puis on livre. Pas de générateur d'images : le résultat est net à toutes les tailles, modifiable et libre de droits.

Fichiers du skill : `scripts/outline.py` (texte → tracés SVG), `assets/exemple-fischer-automate/make_prototypes.py` (exemple complet : 6 concepts + planche de comparaison, à copier et adapter).

## 1. Cadrer (avant de dessiner)

Relever, dans la conversation et dans le projet (CSS, polices, couleurs, textes) :
- **Nom exact** et casse (ex. « fischer. automate », avec le point), ce qu'il faut garder du logo existant et ce que l'utilisateur aime (ex. le logo du pied de page).
- **Cible et ton** : artisans / TPE → humain, rassurant, pas « sci-fi ». Une marque d'automatisation évite les clichés : engrenage, cerveau, tête de robot, ampoule, circuits en néon.
- **Contraintes** : polices déjà auto-hébergées (`fonts/`), palette du site, usages (en-tête 30 px, favicon 32 px, signature d'email, fond clair ET sombre).
- **Originalité** : ne jamais imiter le logo d'une marque existante. Un concept doit venir du sens du nom (ici : le point final, l'interrupteur, la validation, le flux), pas d'une forme générique.

## 2. Concevoir 6 concepts réellement différents

Varier les **axes**, pas la couleur : (1) le point/la ponctuation qui prend un sens, (2) un objet-métaphore (interrupteur, coche, flèche de boucle), (3) un monogramme dessiné, (4) une pastille d'application, (5) un geste manuscrit/signature, (6) un schéma (nœuds reliés). Garder une seule couleur d'accent, un seul gras pour le wordmark, un mot secondaire plus léger ou d'une autre famille (écriture manuscrite, chasse fixe) s'il est demandé.

Règle de restriction : une idée forte par logo. Retirer tout ce qui ne sert pas le sens ou la lisibilité à 30 px.

## 3. Construire

```python
from outline import Face
funnel = Face("fonts/funnel-display.woff2", {"wght": 600})   # police variable : figer l'axe
d, largeur = funnel.path("fischer", size=104, x=24, y=118, tracking=-0.055)
```
- Texte **toujours vectorisé** (`<path>`), jamais `<text>` : le logo doit s'afficher sans la police.
- Fond **transparent**, `viewBox` serré, `role="img"` et `aria-label`. Deux versions : **clair** et **sombre** (inverser encre et accent, pas seulement le fond).
- Placer les éléments à partir de la largeur retournée par `path()` ; les formes (points, pastilles, flèches) se calculent en proportion de la taille du texte.
- Polices : n'utiliser que des fichiers présents dans le projet, ou installables depuis npm (`npm pack @fontsource/<nom>`, licence OFL à copier dans `fonts/`). Ne pas contourner un accès refusé.

## 4. Présenter

1. Copier `make_prototypes.py`, remplacer les concepts, générer dans un dossier de travail **non commité** (le dépôt est servi en public par GitHub Pages : ne publier que le logo retenu).
2. Rendre `planche.html` avec Playwright (`deviceScaleFactor: 2`, `fullPage: true`), regarder l'image, corriger (chevauchements, gaps, pointes de flèche, équilibre des masses), puis envoyer l'image à l'utilisateur.
3. Pour chaque concept : une phrase sur l'idée, fond clair + sombre, et le rendu à **30 px** (taille d'en-tête). Écrire en français simple, sans jargon de design.

## 5. Livrer la version choisie

Après le choix : affiner (une ou deux itérations demandées), puis fournir :
- `logo-clair.svg`, `logo-sombre.svg`, `logo-monochrome.svg` (une seule couleur, pour tampon, fax, gravure) ;
- `icone.svg` (symbole seul, carré) + `favicon.svg`, PNG 32, 180 (apple-touch-icon) et 512 ;
- zone de protection (marge = hauteur du point ou du « f ») et taille minimale (ex. 24 px de haut).

Pour un site : remplacer le logo dans l'en-tête, le pied de page, les pages légales et le favicon, en respectant les règles du projet (CLAUDE.md : vérifier le rendu, commit en français, push de la branche, fast-forward vers `main`, `git ls-remote`).

## Contrôle final

- Lisible à 30 px et à 16 px (favicon) ; contraste suffisant sur fond clair et sombre.
- Aucune dépendance à une police installée ; SVG qui s'ouvre dans un navigateur sans fichier externe.
- Licences des polices (OFL) présentes dans le dépôt si un fichier de police est ajouté.
- Pas de donnée personnelle (nom, téléphone, email) dans le logo ni dans les métadonnées SVG.
