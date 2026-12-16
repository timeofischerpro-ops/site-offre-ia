# ElevenLabs : voix les plus humaines, via le connecteur MCP

ElevenLabs (modèle `eleven_v4`) donne des voix nettement plus humaines que Piper ou Chatterbox : souffle, hésitations, intention, balises de jeu. C'est le moteur à proposer dès que l'utilisateur trouve les voix locales « robot ». Coût : des crédits du compte de l'utilisateur (environ 30 à 140 crédits par prise selon la longueur).

## Accès : le connecteur, jamais une clé dans la conversation
- Passer par le connecteur MCP ElevenLabs de l'utilisateur (outils `creative_list_voices`, `creative_generate_speech`, `creative_get_flow_run_status`). La clé API reste dans le connecteur.
- Si le connecteur n'est pas là : la clé ne se colle jamais dans le chat. Proposer le formulaire sécurisé de l'environnement (`request_credential` pour api.elevenlabs.io), ou que l'utilisateur ajoute le connecteur. Si l'utilisateur refuse, revenir aux moteurs locaux.
- Le connecteur « restreint » ne fait que voix et parole : pas de musique ni de bruitages. Ceux-là restent au skill bruitages.

## Déroulé
1. **Casting** : `creative_list_voices`, filtrer langue française et accent. Générer une réplique typique du personnage avec 2 ou 3 voix candidates, envoyer les prises et faire choisir à l'oreille. Un `voice_id` vient **toujours** de `creative_list_voices` ou de l'utilisateur, jamais de mémoire. Noter les ids retenus dans `dialogue.json` (`"elevenlabs": {"voix": {"H": "...", "C": "..."}}`).
   - Hauteur : pour « un peu plus aigu », chercher une autre voix (les réglages du modèle ne transposent pas). Deux personnages doivent rester bien distincts (homme grave et femme claire, par exemple).
2. **Un seul flow** : créer le flow une fois (ou reprendre le `flow_id` du premier appel) et le passer à tous les appels, pour que toutes les prises restent ensemble.
3. **Prompts** : `python3 scripts/elevenlabs.py prompts dialogue.json` donne, pour chaque réplique, la voix, le modèle et le texte avec sa balise de jeu. Appeler `creative_generate_speech` avec ces valeurs, sans changer `generations_count` (2 prises par défaut, l'utilisateur choisit si besoin).
4. **Noter les sessions** : chaque appel renvoie `session_ids`. Les écrire au fur et à mesure dans `sessions.json` (`{"1": ["sid_a", "sid_b"], …}`), sinon on ne sait plus quelle prise va avec quelle réplique.
5. **Statuts** : `creative_get_flow_run_status(flow_id, session_ids)` par paquets de 20 sessions au maximum. Le résultat est souvent trop long et le connecteur l'écrit dans un fichier : garder ce fichier tel quel.
6. **Choix des prises** : `~/.venv-voix/bin/python scripts/elevenlabs.py choisir dialogue.json --sessions sessions.json --statuts <fichiers> --out vo/ [--fixe N=<generation_id>]`. Le script télécharge, transcrit, garde la meilleure prise, nettoie et écrit `vo/rapport.json`. `--fixe` impose une prise que l'utilisateur a validée à l'oreille.
7. **Montage et minutage** : `assembler.py`, puis `minutage.py`, comme pour les autres moteurs (voir SKILL.md, étape 5).

## Règles du connecteur, à respecter
- **Ne jamais relancer un appel pour « réessayer »** : chaque appel démarre et facture une nouvelle génération. Si un appel échoue, lire l'erreur avant toute chose.
- **Limite par minute du plan gratuit** : au-delà d'environ 8 générations d'affilée (4 appels de 2 prises), les appels suivants sont refusés. Envoyer par lots de 4 appels au plus, attendre environ une minute (en tâche de fond) entre deux lots. Si un refus tombe, arrêter les générations pour ce tour, le dire à l'utilisateur, puis reprendre seulement les répliques manquantes.
- Les liens de téléchargement expirent (environ 1 h pour elevenlabsusercontent.com, 2 h pour le lien de secours storage.googleapis.com) : télécharger dans la foulée. Si tout a expiré, rappeler `creative_get_flow_run_status`, qui renvoie des liens neufs, sans régénérer.
- Annoncer le coût approximatif avant une grosse série (dialogue complet) ; `estimate_only: true` donne le prix sans générer.

## Jouer avec les balises (eleven_v4)
| Ton du dialogue | Balise mise par `elevenlabs.py` | Gain au montage |
|---|---|---|
| chuchote | `[whispering]` | -5 dB |
| doux | `[softly]` | -2 dB |
| desespere | `[sighs]` (soupir en début de réplique) | -1 dB |
| calme | `[calmly]` | 0 |
| fort | aucune : la voix porte déjà | +2 dB |
| crie | `[shouting]` | +3 dB |

- Testées sur ce projet : `[whispering]`, `[softly]`, `[sighs]`. `[calmly]` et `[shouting]` sont à écouter avant de lancer tout un dialogue.
- Le ton est déjà joué dans la prise : les gains de montage sont plus faibles que pour Piper ou Chatterbox. Un champ `"balise"` dans une ligne remplace la balise déduite (`""` pour aucune).
- Une balise par réplique suffit. Les points de suspension (« Ouf… », « Bon… ») donnent déjà de vraies hésitations.
- Garder le désespoir, le chuchoté et les autres tons forts pour 1 ou 2 répliques. Si tout le dialogue est joué, plus rien ne ressort.
- Le texte reste la forme parlée (« trois, sept et quatorze jours ») ; les balises ne vont jamais dans les sous-titres.

## Vérification
- Whisper « small » entend mal certaines liaisons sur ces voix (« Et tes » → « était », « mes données » → « mais donnez »). `elevenlabs.py` marque `a_reprendre` sous 0,75 de similarité : repasser ces répliques avec `--whisper medium` avant de conclure qu'une prise est fausse. Si medium les entend bien, la prise est bonne.
- Faire écouter 2 ou 3 répliques clés avant de monter toute la vidéo : la transcription valide les mots, pas le jeu.

## Licence et éthique
- Les voix de la bibliothèque ElevenLabs s'utilisent selon le plan de l'utilisateur. Sur le plan gratuit, l'usage commercial et l'attribution demandée sont à vérifier dans ses conditions : le signaler une fois si la vidéo sert à vendre.
- Le clonage instantané (Voice Lab) suit la même règle que partout ailleurs dans ce skill : seulement la voix de l'utilisateur, à partir de son propre enregistrement. Jamais une personne réelle identifiable.
