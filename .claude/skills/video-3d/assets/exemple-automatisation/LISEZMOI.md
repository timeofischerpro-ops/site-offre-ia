# Exemple complet : « L'IA fait le répétitif, vous gardez la main » (46 s, 10 scènes)

Production réelle, écrite avant `lib3d.js` : tout le décor est construit directement dans `main.js`.
À lire pour voir une timeline longue (cartes, frise J+3/J+7/J+14, tri d'emails, registre, compte rendu,
tiroir qui s'ouvre, graphique, bouton « Valider », titre final) et le calage des sous-titres sur la voix.

- `index.html` attend la police dans `fonts/` et `three` dans `node_modules/` (adapter les chemins).
- `build_audio_historique.py` : première version du mixage (espeak + effets) ; utiliser aujourd'hui
  les skills `voix-off` et `bruitages`, plus simples et meilleurs.
