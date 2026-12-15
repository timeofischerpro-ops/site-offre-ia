---
name: voix-off
description: Créer une voix-off humaine et naturelle (synthèse neuronale Kokoro, hors ligne) calée au dixième de seconde sur le minutage d'une vidéo, en français ou en anglais, voix douce, posée ou énergique, féminine ou masculine. À utiliser dès qu'il faut faire parler une vidéo, un short TikTok/Reels, une démo, une pub ou un tutoriel, remplacer une voix robotique, « faire une voix douce humaine », générer une narration à partir d'un script, ou caler des répliques sur des sous-titres, même si l'utilisateur ne dit pas « TTS ».
---

# Voix-off

Le moteur est Kokoro v1.0 (ONNX, CPU, environ 350 Mo de modèles), avec espeak-ng en repli robotique. Les scripts sont dans le dossier `scripts/` de ce skill.

## 1. Installer (une fois par machine)

```bash
bash <dossier-du-skill>/scripts/setup_kokoro.sh      # pip kokoro-onnx + modèles dans ~/.cache/kokoro
```
Les modèles viennent des releases GitHub de `thewh1teagle/kokoro-onnx`. Si le téléchargement est bloqué, `tts.py` se replie sur espeak-ng : il faut alors **le dire à l'utilisateur**, car la voix sera robotique.

## 2. Écrire les répliques pour l'oral

La qualité perçue dépend autant du texte que de la voix.
- Une idée par réplique, 6 à 14 mots. Une phrase longue sonne lue.
- Écrire comme on parle : nombres en toutes lettres quand c'est ambigu (« trente minutes »), symboles épelés (« J plus 3 », pas « J+3 »). Les sous-titres, eux, gardent la forme écrite.
- La ponctuation pilote la respiration : virgule pour une micro-pause, point pour une vraie pause, « ? » pour la montée finale.
- Prévoir le débit : environ 2,5 à 3 mots par seconde en style doux, 3,5 en énergique. `max` = durée du créneau moins 0,3 s de marge.

Format `repliques.json` :
```json
[
  {"start": 0.35, "max": 3.6, "text": "Devis, relances, emails, factures. Encore tout à la main ?"},
  {"start": 4.35, "max": 2.6, "text": "Voici ce que l'IA peut prendre en charge."}
]
```

## 3. Générer

```bash
python3 <dossier-du-skill>/scripts/tts.py repliques.json --out vo/ --voix femme-douce --style douce --total 46
```
- `--voix` accepte un préréglage, un nom Kokoro ou un mélange `"ff_siwis:0.5,am_onyx:0.5"`.

  | Préréglage | Voix | Rendu |
  |---|---|---|
  | `femme-douce` | `ff_siwis` | française native, chaleureuse (par défaut) |
  | `homme-pose` | 45 % siwis + 55 % onyx | masculine grave (~130–150 Hz), possible léger accent |
  | `neutre` | 60 % siwis + 40 % michael | médium |
  | `en-femme` / `en-homme` | `af_heart` / `am_michael` | anglais américain |

  Kokoro n'a qu'une voix française native (féminine). Les voix masculines françaises sont des mélanges avec des voix anglaises. Il faut prévenir l'utilisateur qu'un léger accent est possible et lui faire valider à l'écoute.
- `--style` : `douce` (lente, compression légère, petite ambiance), `neutre`, `energique` (rapide, présence +3 dB à 3 kHz, compression forte, adaptée aux shorts « punchy »).
- `--pitch -1` : grave d'un demi-ton (rubberband). Rester entre -2 et +2, au-delà le timbre se dégrade.
- La vitesse s'ajuste automatiquement pour tenir dans `max`. Si une réplique dépasse quand même, le script l'indique (`⚠ DÉPASSE`) et sort en code 2 : il faut **raccourcir le texte** plutôt qu'accélérer davantage.

Sorties : `ligne_XX.wav`, `voix_complete.wav` (répliques posées à leur minutage, normalisée à -16 LUFS) et `rapport.json`.

## 4. Vérifier sans écouter

- Lire `rapport.json` : aucun `depasse: true`, vitesses entre 0,9 et 1,2 (au-delà, le texte est trop long).
- Lancer le skill `ecoute-audio` sur `voix_complete.wav` : voix « probable », pauses aux bons endroits.
- Demander à l'utilisateur d'écouter un extrait avant de monter toute la vidéo. C'est le seul vrai contrôle du timbre.

## 5. Mixer

Passer `voix_complete.wav` au skill `bruitages` (`sfx.py mix`) avec la musique et les effets. La musique y est baissée automatiquement sous la voix.

## Éthique

On ne clone pas la voix d'une personne réelle, et on n'imite pas un créateur précis. Si l'utilisateur veut **sa** voix, il faut un enregistrement de lui (micro, téléphone), qu'on nettoie avec la même chaîne de traitement (`ffmpeg -af` du style choisi), ou un service de clonage qu'il utilise lui-même, avec son consentement.
