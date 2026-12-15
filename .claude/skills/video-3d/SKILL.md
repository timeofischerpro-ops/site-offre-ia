---
name: video-3d
description: Produire de A à Z une vraie vidéo verticale 3D low-poly (9:16, 1080×1920, MP4 avec voix, sous-titres dynamiques, bruitages et musique) façon TikTok/Reels/Shorts. Scène Three.js animée image par image, cartes d'interface, personnages en blocs, éclairage de nuit ou de jour, rendu Playwright et montage ffmpeg. À utiliser dès que l'utilisateur demande de « générer la vidéo », de faire une vidéo explicative, une pub, un short, une démo animée, une animation 3D ou cubique/Minecraft, de « faire pareil que cette vidéo », ou de transformer un script ou un storyboard en vidéo, même sans dire « 3D » ni « Three.js », et même si aucun générateur vidéo IA n'est disponible.
---

# Vidéo 3D verticale

Pas de générateur vidéo IA ici : on **construit** la scène en Three.js, on la rend image par image dans Chromium headless, puis on monte avec ffmpeg. Le résultat est déterministe, net, modifiable plan par plan et libre de droits. Il faut le dire à l'utilisateur : c'est de l'animation programmée, pas de la génération IA, donc les mouvements sont plus schématiques.

Les fichiers sont dans le dossier de ce skill : `scripts/render.sh`, `scripts/record.cjs`, `assets/template/` (gabarit + `lib3d.js`), `assets/exemple-automatisation/` (production complète de 46 s), `references/`.

## Déroulé

### 1. Script minuté (avant tout code)
Écrire un tableau : scène, début–fin, voix-off, ce qui se passe à l'écran, bruitage. Règles de rythme dans `references/direction-artistique.md` §2 : hook de 3 à 4 s, scènes de 4 à 6 s, un changement visuel toutes les 1,5 à 3 s. Faire valider le texte si l'utilisateur l'a fourni : ses textes restent mot pour mot.

### 2. Projet
```bash
bash <skill>/scripts/render.sh nouveau <projet>     # copie le gabarit (index.html, main.js, lib3d.js, police)
```
- `main.js` : `window.VIDEO = {duree, fps}`, décor, personnages, sous-titres, puis `renderAt(t)`.
- `index.html` : une `div` par carte, pastille ou titre (classes `card`, `row`, `box`, `pill .ok/.hot`, `big`).
- `lib3d.js` fournit le décor (`pegboardWall`, `cityWindow`, `counter`, `deskLamp`, `backdrop`), les personnages (`cubeMascot`, `blockPerson`), les lumières (`nightLights`, `dayLights`), le temps (`ss`, `vis`, `hop`, `pulse`), les surcouches (`setO`, `slide`, `flight`) et les sous-titres mot à mot (`subtitles`). Ajouter des briques dans `lib3d.js` plutôt que de recopier du code.

**Règle d'or** : `renderAt(t)` ne dépend que de `t`. Pas de `requestAnimationFrame`, pas de `Date.now()`, pas d'aléatoire non initialisé (utiliser `rng(seed)`). Sinon les images saccadent ou changent d'un rendu à l'autre.

### 3. Aperçus, puis regarder
```bash
bash <skill>/scripts/render.sh apercu <projet> "1,5.5,9,14,20"   # un instant par scène, au milieu de l'action
```
Ouvrir chaque PNG avec Read et vérifier : texte lisible et dans les zones sûres, pas de carte sur la mascotte, couleurs vives (sinon `emissive`), sous-titres sur 2 lignes maximum. Corriger, puis relancer les aperçus. C'est l'étape qui fait la qualité : compter 2 ou 3 allers-retours.

### 4. Rendu complet (en arrière-plan)
```bash
bash <skill>/scripts/render.sh images <projet>    # ~6 images/s : 46 s à 30 fps ≈ 4 min
```
Pendant le rendu, faire le son.

### 5. Son
- Voix : skill **voix-off** (`tts.py repliques.json --total <duree>`), avec des débuts de répliques = débuts des sous-titres + 0,1 à 0,15 s.
- Bruitages, musique et mix : skill **bruitages** (`sfx.py gen`, `sfx.py musique --duree <duree>`, `sfx.py mix plan.json`). Un bruitage par apparition à l'écran, calé sur les mêmes instants que les `vis()` / `ss()` de `main.js`.
- Une référence sonore fournie ? Skill **ecoute-audio** d'abord, pour en tirer niveau, rythme et densité de bruitages.

### 6. Montage et contrôle
```bash
bash <skill>/scripts/render.sh monter <projet> mix.wav <projet>/video.mp4    # "-" à la place de mix.wav = muet
```
Contrôler : `ffprobe` (1080×1920, h264 + aac, bonne durée), 2 ou 3 images extraites (`ffmpeg -ss T -i video.mp4 -frames:v 1 x.jpg`) à regarder, et `ecoute-audio` sur la vidéo (LUFS proche de la cible). Puis envoyer le MP4 à l'utilisateur avec l'outil d'envoi de fichiers.

## Points d'expert

- **Lisibilité mobile** : texte de 38 px minimum, une idée par carte, contraste carte claire sur fond sombre.
- **Narration visuelle** : la mascotte = l'outil, l'humain = le client. La lumière raconte : lampe qui s'allume à la solution, ville qui s'allume à la fin.
- **Anticipation** : l'élément apparaît 0,1 à 0,3 s avant que la voix le nomme. Le bruitage tombe sur l'apparition, pas sur le mot.
- **Fin** : recul de caméra, titre court (3 à 5 mots), carillon. Pas d'écran noir.
- **Intégrité** : pas de prix, de chiffres ou de résultats inventés présentés comme réels. Pas de logo, de personnage ou de voix d'un tiers repris à l'identique.

## Références

- `references/direction-artistique.md` : zones sûres, rythme, style low-poly, lumière, jeu des personnages, caméra, palettes. Le lire avant d'écrire une nouvelle scène.
- `references/depannage.md` : erreurs fréquentes (import map, Playwright ESM, image noire, couleurs ternes, lenteur, échappement ffmpeg).
- `assets/exemple-automatisation/` : timeline réelle de 46 s, avec 10 scènes et 6 blocs d'offre, à imiter pour une vidéo longue.
- `assets/exemple-dialogue/` : dialogue à deux voix de 63 s (plans coupés, gros plans, bouche synchronisée sur la voix, bloom, grain), à imiter quand la référence est un sketch entre deux personnages.

## Prérequis

Node ≥ 18, Playwright avec Chromium (`require('playwright')` ; sinon `npm i -g playwright && npx playwright install chromium`, ou `CHROMIUM_PATH=/chemin/chromium`), ffmpeg, python3. `three@0.160.0` s'installe automatiquement dans le projet.
