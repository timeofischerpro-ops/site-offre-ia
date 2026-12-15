# Écrire et diriger un dialogue qui sonne vrai

## Écrire pour la bouche (français oral)
- **Tutoiement, contractions** : « t'as », « t'es », « j'sais pas » s'écrit « je sais pas » (la négation sans « ne » suffit à faire oral).
- **Petits mots** avec parcimonie, un toutes les 3-4 répliques : « bah », « bon », « attends », « franchement », « ok ». Trop = caricature.
- **Répliques courtes** : 2 à 12 mots. Une info par réplique. La longue tirade se coupe par une réaction de l'autre.
- **Réactions** : l'autre personnage relance (« Sans que j'y pense ? »), doute (« Toi ? T'es un cube. »), plaisante. C'est ce qui transforme une liste en conversation.
- **Répétition-écho** : reprendre les mots de l'autre (« — Sans que j'y pense ? — Sans que t'y penses. ») = complicité immédiate.
- **Chute** : finir sur une blague ou un retournement, pas sur un slogan.
- **Écrire les nombres comme on les dit** : « J plus trois », « une demi-heure ». Les sous-titres gardent « J+3 ».
- **Ponctuation = jeu** : « … » hésitation, « ? » montée, « ! » énergie, point = chute franche. Une virgule = micro-pause.

## Diriger (paramètres de `dire.py`)
| Intention | intensite | souffle | Remarque |
|---|---|---|---|
| fatigué, las | 0,25-0,35 | oui | débit lent, phrase qui tombe |
| neutre, info | 0,45-0,55 | non | |
| taquin, complice | 0,6-0,7 | non | |
| surpris, enthousiaste | 0,75-0,9 | oui | souffle avant = surprise crédible |
| pince-sans-rire (chute) | 0,3 | non | contraste avec la réplique d'avant |

- Varier l'intensité d'une réplique à l'autre : un dialogue tout à 0,8 fatigue, tout à 0,5 endort.
- 3 prises par réplique minimum avec Chatterbox ; garder celle que Whisper comprend parfaitement ET qui a la mélodie la plus vivante (fait automatiquement).

## Rythme d'un échange
- Entre deux personnages : 0,15-0,3 s (réponse vive), 0,5-0,8 s (temps de réflexion, avant une chute).
- Même personnage qui enchaîne : 0,1-0,2 s.
- Possible chevauchement de 0,1 s sur une réaction courte (« Ok… ») : très naturel.
- Fond de pièce constant sous tout le dialogue (bruit rose très bas, -60 dB) : supprime l'effet « silence numérique ».

## Le mixage des voix
- Chaque réplique sort à -18 LUFS : les deux personnages ont le même niveau perçu.
- Léger panoramique facultatif (homme 10 % à droite, mascotte 10 % à gauche) si la vidéo les place ainsi.
- Même petite réverbération de pièce sur les deux voix (elles sont dans le même bureau).
