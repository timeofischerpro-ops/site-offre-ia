# Dépannage

| Symptôme | Cause | Correctif |
|---|---|---|
| `Failed to resolve module specifier "three"` | import map absente | garder `<script type="importmap">` avant `main.js` (gabarit) |
| `Cannot find package 'playwright'` depuis un `.mjs` | les imports ESM ignorent les modules globaux | utiliser `record.cjs` (require) ou `npm i playwright` dans le projet |
| Timeout `window.ready` | erreur JS dans `main.js` | lire les lignes « ERREUR PAGE » ; tester `node --check` n'aide pas (module navigateur) : corriger puis relancer `apercu` |
| Image noire | caméra derrière un plan, ou `renderer.render` jamais appelé | vérifier `camera.position.z` > objets, appeler `renderAt(0)` avant `ready` |
| Couleurs ternes / orange qui devient brun | éclairage nocturne faible | `emissive` sur le matériau, lampe 3,5–4, hémisphère 1,1+ |
| Texte flou | texte dessiné en 3D ou `deviceScaleFactor` ≠ 1 | texte en HTML, viewport 1080×1920 à l'échelle 1 |
| Saccades | animation dépendante du temps réel | tout calculer depuis `t` dans `renderAt(t)` ; pas de `requestAnimationFrame`, pas de `Date.now()` |
| Rendu lent | WebGL logiciel (SwiftShader) | ~6 images/s : 30 s ≈ 2,5 min. Aperçus d'abord, rendu complet une seule fois, en arrière-plan |
| ffmpeg `Invalid argument` sur `aevalsrc` | virgule non échappée ou fonction inexistante (`frac`) | utiliser `sfx.py` (échappement auto) ; `floor()` au lieu de `frac()` |
| Son décalé de l'image | durées différentes | `render.sh monter` coupe l'audio à la durée des images ; plan de mix avec `"duree"` identique à `VIDEO.duree` |
| Carte par-dessus la mascotte | zones qui se chevauchent | cartes dans 230–720 px, mascotte vers 735–935 px ; décaler la carte ou faire sauter la mascotte ailleurs |
