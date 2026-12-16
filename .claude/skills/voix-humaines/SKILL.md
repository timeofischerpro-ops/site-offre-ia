---
name: voix-humaines
description: Écouter, choisir et jouer des voix vraiment humaines pour un dialogue en français (deux personnages qui se parlent comme des amis, pas une voix-off de pub). Mesure une voix de référence (hauteur, mélodie, débit, pauses, souffle), transcrit une vidéo avec les minutages et les locuteurs, fait passer un casting parmi 125+ voix libres de droits, génère chaque réplique en plusieurs prises avec un moteur expressif (ElevenLabs via le connecteur MCP, ou en local Chatterbox, Piper), vérifie chaque prise par transcription et garde la meilleure. À utiliser dès que l'utilisateur dit « voix humaine », « voix naturelle », « ça sonne robot », « conversation entre deux personnages », « dialogue amical », « refais les voix », « reproduis cette voix / ce style de voix », « écoute et refais pareil », « utilise ElevenLabs », ou veut réécrire un script plus oral, même sans nommer de moteur de voix. Complète voix-off (voix-off simple, rapide, Kokoro) et ecoute-audio (analyse d'un mix).
---

# Voix humaines

Une voix de synthèse sonne robot pour trois raisons : mélodie trop régulière, rythme identique à chaque phrase, texte écrit comme un document. Ce skill traite les trois : on **écrit pour la bouche**, on **choisit** la voix par mesure puis à l'oreille de l'utilisateur, on **joue** chaque réplique en plusieurs prises et on garde la plus vivante.

Fichiers : `scripts/` (setup_voix.sh, profil_voix.py, transcrire.py, casting.py, dire.py, elevenlabs.py, assembler.py, minutage.py), `references/` (oreille.md, jeu-naturel.md, licences.md, elevenlabs.md).

## Principe sur « reproduire une voix »
On reproduit un **style** (hauteur, débit, mélodie, énergie, pauses) avec une voix libre de droits choisie par mesure. On clone une voix seulement si c'est **celle de l'utilisateur** et qu'il fournit son propre enregistrement. Pas de clonage d'une personne réelle identifiable (créateur d'une vidéo de référence, célébrité…) : avoir les droits sur la vidéo n'est pas le consentement de la personne sur sa voix. Détail et licences dans `references/licences.md`. Le dire une fois, simplement, puis proposer ce qui marche.

## Déroulé

### 0. Installation (une fois, ~10 min, réseau requis)
```bash
bash <skill>/scripts/setup_voix.sh        # venv ~/.venv-voix : Chatterbox, Piper + 5 modèles FR, Whisper, Kokoro
```
Toujours lancer les scripts avec `~/.venv-voix/bin/python`. Calculs longs : lancer en arrière-plan (`nohup … &`) et surveiller, un appel qui dépasse 2 min est coupé.

### 1. Écouter la référence (si l'utilisateur en fournit une)
```bash
~/.venv-voix/bin/python <skill>/scripts/transcrire.py ref.mp4 --json ref_texte.json   # texte + minutage + qui parle (A, B…)
~/.venv-voix/bin/python <skill>/scripts/profil_voix.py ref.mp4 --debut 4.6 --fin 7.2 --json voix_B.json
```
- Profiler **chaque personnage sur ses propres segments**, jamais le mélange. Lire les chiffres avec `references/oreille.md` et écrire une fiche courte par personnage (« homme 130 Hz, mélodique, rapide »).
- Le texte lu par Whisper est approximatif sur les noms propres et les chiffres : le recouper avec les sous-titres visibles (skill ecoute-audio, `--frames`).

### 2. Réécrire le script en conversation
Lire `references/jeu-naturel.md` avant d'écrire. Règles qui comptent le plus : tutoiement, répliques de 2 à 12 mots, l'autre personnage **réagit** (doute, blague, écho), une info par réplique, une chute à la fin, nombres écrits comme on les dit. Garder le fond informatif (les 6 blocs de l'offre, sans prix ni marque) mais le faire passer par le dialogue. Faire valider le script avant de générer des voix : c'est ce qui coûte le moins cher à corriger.

### 3. Casting des voix
**Si le connecteur ElevenLabs est disponible, commencer par lui** : ses voix sont les plus humaines (souffle, hésitations, balises de jeu). Casting, génération et choix des prises sont décrits dans `references/elevenlabs.md`, à lire avant le premier appel : chaque génération coûte des crédits et un appel ne se relance jamais pour « réessayer ». Les moteurs locaux ci-dessous restent la solution sans connecteur, sans réseau ou sans crédits.

Casting en local :
```bash
~/.venv-voix/bin/python <skill>/scripts/casting.py --texte "<une réplique typique du personnage>" \
   --voix "piper:mls:*" --voix piper:gilles --voix "kokoro:ff_siwis:0.45,am_onyx:0.55" \
   --genre homme --top 8 --out cast_homme [--cible voix_B.json]
```
Produit `casting.md` (classement par naturel et, avec `--cible`, par ressemblance) et `audition.wav` (le top enchaîné, un bip entre chaque). **Envoyer `audition.wav` à l'utilisateur** avec son classement et lui faire choisir : la mesure élimine les mauvaises voix, mais le timbre qui plaît reste une affaire d'oreille. Deux personnages doivent différer d'au moins 5 demi-tons de hauteur ou de timbre (sinon on ne sait plus qui parle).

### 4. Jouer le dialogue
Écrire `dialogue.json` (format en tête de `scripts/dire.py`).

**Avec ElevenLabs** : `python3 scripts/elevenlabs.py prompts dialogue.json` donne voix, modèle et texte balisé (`[whispering]`, `[softly]`, `[sighs]`…) pour chaque réplique. Générer avec `creative_generate_speech` par lots de 4 appels au plus, noter les `session_ids` dans `sessions.json`, puis lancer `~/.venv-voix/bin/python scripts/elevenlabs.py choisir dialogue.json --sessions sessions.json --statuts <résultats de creative_get_flow_run_status> --out vo/`. Le script produit `vo/rapport.json`, au même format que `dire.py` : la suite ne change pas.

**En local** :
```bash
~/.venv-voix/bin/python <skill>/scripts/dire.py dialogue.json --out vo/ --prises 3     # en arrière-plan
```
Deux moteurs au choix par personnage :
- **Piper** (voix MLS/gilles…) : rapide (< 1 s par réplique), stable, mais plus lisse. Bon pour un narrateur ou un personnage calme.
- **Chatterbox** (`"prompt": "extrait.wav"`) : plus expressif, suit l'intention (`intensite`), imite le timbre de l'extrait guide ; lent (CPU : 10 à 25 s par prise), peut avaler ou inventer un mot, d'où la vérification. L'extrait guide : 10 à 20 s propres, une seule voix, sans musique, d'une voix libre de droits (une voix Piper choisie au casting fait très bien l'affaire) ou de l'utilisateur.

`dire.py` génère N prises, les fait transcrire par Whisper, compare au texte attendu, élimine les prises fausses, trop longues ou plates, garde la meilleure, enlève les silences de bord, normalise à -18 LUFS et ajoute si demandé une inspiration (`"souffle": true`). Lire `rapport.json` : toute réplique `a_reprendre` doit être réécrite (un mot rare, un sigle) ou refaite avec `--prises 5 --lignes N`.

### 5. Montage du son
```bash
~/.venv-voix/bin/python <skill>/scripts/assembler.py dialogue.json vo/ --out dialogue.wav --timeline timeline_brut.json
~/.venv-voix/bin/python <skill>/scripts/minutage.py timeline_brut.json --out <projet_video>/ --glossaire "devis, relances"
```
`assembler.py` enchaîne les prises avec des pauses humaines (0,15-0,3 s entre personnages ; `"pause_avant"` dans une ligne pour laisser respirer avant une carte ou une chute). `minutage.py` écrit `timeline.json` (début, fin et **temps de chaque mot**) et `env.json` (enveloppe de voix par image) pour la scène 3D : une carte ou un bruitage tombe pile sur le mot prononcé, la bouche suit la voix. Recaler animations, sous-titres et bruitages sur ces minutages, puis mixer avec le skill **bruitages** (`sfx.py mix`). Ajouter un fond de pièce très bas sous tout le dialogue pour éviter le silence numérique. Contrôler le résultat avec `ecoute-audio` : voix à -18 LUFS chacune, mix final -14 (réseaux) ou -10 (punchy).

## Pièges
- Chatterbox n'a pas de voix par défaut convaincante en français : toujours donner un `prompt` guide.
- `from_pretrained(device='cpu')` (chaîne, pas `torch.device`) sinon erreur CUDA sur machine sans GPU.
- Les prises générées par Whisper-vérification valident les **mots**, pas le **jeu** : écouter ou faire écouter 2 ou 3 répliques clés avant de tout monter.
- Les nombres et sigles : écrire « J plus trois », « C R M » ; le sous-titre garde « J+3 ».
- ElevenLabs : ne jamais relancer un appel pour réessayer (nouvelle facturation) ; au plan gratuit, environ 8 générations par minute au maximum. Détails dans `references/elevenlabs.md`.
- Whisper « small » se trompe sur les mots rares : si une prise bonne à l'oreille est rejetée, passer `--whisper medium` ou valider à la main.
