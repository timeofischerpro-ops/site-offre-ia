# Direction artistique — vidéos 3D verticales low-poly

## Sommaire
1. Format et zones sûres
2. Rythme et découpage
3. Style low-poly
4. Éclairage
5. Personnages et jeu
6. Caméra
7. Surcouches et sous-titres
8. Palettes prêtes

## 1. Format et zones sûres (1080×1920, 9:16)
- Interface TikTok/Reels par-dessus la vidéo : haut 0–220 px (onglets), droite > 940 px (boutons like/partage),
  bas > 1700 px (légende, pseudo). Aucun texte important dans ces zones.
- Organisation éprouvée : cartes et titres dans la bande 230–720 px, décor 3D 540–1390 px, sous-titres 1470–1680 px.
- Un seul point d'attention à la fois : une carte OU un titre, jamais deux blocs de texte simultanés.

## 2. Rythme et découpage
- Hook en 0–3 s : question ou problème concret, visuel en mouvement dès la première image (pas de fondu au noir).
- Un changement visuel toutes les 1,5 à 3 s (carte, saut, lumière, mouvement de caméra). Une scène dure 4 à 6 s.
- Structure courte : hook (3–4 s) → promesse (3 s) → 3 à 6 points (5 s chacun) → preuve ou garde-fou (4 s) → fin (4–5 s).
- Durées : 20–35 s idéal pour un short, 45–60 s maximum si chaque scène apporte une information.
- Animer en anticipation : l'élément arrive 0,1 à 0,3 s AVANT le mot qui le nomme dans la voix.

## 3. Style low-poly
- Uniquement des primitives (BoxGeometry, CylinderGeometry à 6–8 segments, SphereGeometry à 8–14 segments).
- `flatShading: true`, `roughness` 0,85–0,95, `metalness` 0 : facettes visibles, rendu « jouet ».
- Couleurs franches, peu de dégradés ; textures dessinées en canvas 2D (trous, fenêtres) plutôt que des images.
- Couleur d'accent (orange `#FF5A1F` par défaut) réservée au personnage-mascotte et aux mots-clés : c'est le fil conducteur visuel.
- Ajouter un léger `emissive` aux couleurs clés (ex. `0x4a1606` pour l'orange) sinon elles virent au brun dans une scène sombre.

## 4. Éclairage
- Nuit (par défaut) : hémisphère violet froid (1,1–1,2) + directionnelle lunaire + lampe ponctuelle ambrée `#FFC766`
  (intensité 3–4, distance 20). Contraste chaud/froid = ambiance « bureau tard le soir ».
- Jour : `dayLights` (hémisphère blanc 1,4 + soleil chaud). Baisser l'emissive des matériaux.
- Raconter avec la lumière : lampe qui s'allume au moment de la solution, fenêtres de la ville qui s'allument
  à la conclusion (`city.draw(t, ratio)`), baisse de 30 % de la lampe pour le plan final.

## 5. Personnages et jeu
- Mascotte (cube) = l'outil/l'IA ; humain = le client/l'utilisateur. Chacun a un rôle stable dans toute la vidéo.
- Gestes lisibles et brefs : saut (0,7–0,9 s, hauteur 0,5–0,9), révérence (rotation.x 0,35 sur 0,7 s),
  bras levé (rotation.z -1,3 sur 0,6 s), tête qui se tourne (rotation.y ±0,35 sur 1 s).
- Respiration permanente : `+ 0.02 * Math.sin(t * 3)` sur y évite l'effet « figé ».
- Ne pas reproduire à l'identique les personnages, logos ou décors d'un autre créateur : reprendre l'esthétique, pas le design.

## 6. Caméra
- Par défaut : distance 22, fov 40, regard à y = 1 (tout le décor tient en largeur).
- Mouvements lents et continus : balancement x = 0,35·sin(0,3·t), recul final +2 à +2,5 sur 3–5 s.
- Gros plan : rapprocher z à 14–16 et viser l'objet (lookAt) sur 0,6 s avec `ss`, puis revenir.
  Jamais de coupe sèche de caméra au milieu d'une phrase.

## 7. Surcouches et sous-titres
- Tout texte en HTML (net, police locale), jamais en 3D.
- Cartes claires `#fbf7f0` sur décor sombre, titres 50 px, lignes 38 px, coche orange pour « fait ».
- Pastilles d'état : sombre (neutre), orange `.hot` (alerte/en cours), vert `.ok` (validé).
- Sous-titres : 64 px, gras, blancs, ombre portée, mot à mot, 1 à 2 lignes, 3 à 4 mots-clés en orange par phrase maximum.
- Ne jamais afficher de chiffres, prix ou résultats inventés présentés comme réels ; libeller « Démonstration » si l'interface montre des données fictives.

## 8. Palettes prêtes
| Ambiance | Fond | Mur | Accent | Humain |
|---|---|---|---|---|
| Bureau de nuit (défaut) | `#120d1a` | perforé `#E3BE84` | `#FF5A1F` | chemise `#2A3FB0` |
| Studio clair | `#EDE6DA` | `#F6F1E8` | `#2F6BFF` | chemise `#1D1A24` |
| Tech néon | `#0A0F1F` | `#1A2240` | `#22D3EE` | chemise `#A855F7` |
| Chaleureux artisan | `#2A1A12` | `#C9935A` | `#F59E0B` | chemise `#3F6B3A` |
