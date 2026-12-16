# Exemple : dialogue homme ↔ cube (63 s)

Version « sketch » : deux personnages se répondent, plans coupés toutes les 1,5 à 4 s, gros plans, blocs « ? » qui se retournent en numéros, cartes sombres à bord jaune, sous-titres blancs en haut.

## Ce que montre cet exemple
- **Minutage piloté par la voix** : `dialogue.py` (qui parle, texte dit, sous-titre écrit) → génération TTS une première fois pour mesurer les durées → `build_timeline.py` écrit `timeline.json` (début/fin de chaque réplique) et `rep_H.json` / `rep_C.json` pour la génération définitive (une piste par personnage, `voix-off/tts.py --total`).
- **Bouche synchronisée** : `env.json` = enveloppe de chaque piste voix à 30 images/s (RMS filtré 1,2 kHz, attaque rapide, relâche douce) ; `main.js` la lit pour ouvrir la bouche de l'homme et faire « parler » le cube (écrasement du corps).
- **Rendu ciné** : tone mapping ACES, ombres, `UnrealBloomPass` (seuil 0,9 : seules les fenêtres de la ville et l'ampoule brillent), passe finale vignette + grain + étalonnage chaud. Import map : `"three/addons/": "./node_modules/three/examples/jsm/"`.
- **Plans calculés** : `cu(cible, direction_du_visage, distance, décalage, hauteur…)` place une caméra de gros plan devant un personnage ; les personnages sont tournés de 30 à 40° vers la caméra (« ouverture » théâtre) pour que les deux visages se voient.
- **Ville en profondeur** : 3 plans de façades (z −20, −40, −70) avec flou croissant, dessinés une fois puis floutés en une seule passe (ne jamais mettre `ctx.filter` avant des milliers de `fillRect` : c'est des minutes de calcul).

## Pour réutiliser
Copier `main.js` et `index.html` dans un projet créé par `render.sh nouveau`, ajouter `timeline.json`, `env.json` et la police (Nunito, OFL, sur fonts.gstatic.com), puis adapter `CARDS`, `CUTS` et `POSES`.
Rendu : ~2 images/s en 1080×1920 avec bloom et ombres (63 s ≈ 16 min).
