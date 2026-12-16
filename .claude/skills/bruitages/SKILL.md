---
name: bruitages
description: Créer le sound design d'une vidéo, c'est-à-dire bruitages (pop, ding, whoosh, clic, notification, impact, montée…), musique de fond libre de droits (lo-fi, ambient, pulse, piano) et mixage final voix + musique + effets au bon niveau LUFS, avec la musique qui baisse automatiquement sous la voix. À utiliser dès qu'une vidéo, un short TikTok/Reels, une démo ou une pub a besoin de son, d'ambiance, de « bruitages comme la référence », d'une musique de fond, d'un mix plus fort ou plus « punchy », ou quand un son est trop faible ou trop fort, même si l'utilisateur ne parle pas de mixage.
---

# Bruitages, musique et mixage

Tout est synthétisé (ffmpeg et numpy), donc libre de droits et sans téléchargement. Le script est `scripts/sfx.py`, dans le dossier de ce skill.

## Boîte à outils

```bash
S=<dossier-du-skill>/scripts/sfx.py
python3 $S gen --out sfx/            # 16 bruitages ; --liste pour voir à quoi sert chacun
python3 $S musique --style lofi --duree 46 --out music.wav   # lofi | ambient | pulse | piano, --bpm, --tonalite A, --majeur
python3 $S mix plan.json --out mix.wav
python3 $S niveau mix.wav            # LUFS, LRA, crête
```

## Placer les bruitages comme un monteur

Un bruitage **ponctue une action visible**. Sans action à l'écran, il fait bruit parasite.

| À l'écran | Bruitage | Volume |
|---|---|---|
| Carte, panneau qui glisse | `whoosh` (lent) / `swoosh` (rapide), lancé 0,1 s **avant** le mouvement | 0,5–0,6 |
| Élément qui apparaît | `pop` ou `bulle` | 0,6–0,7 |
| Case cochée, pastille, ligne qui s'affiche | `tick` | 0,6–0,7 |
| Tâche terminée, validation | `ding`, `succes` | 0,5–0,8 |
| Bouton pressé | `clic` | 0,8–0,9 |
| Alerte, indicateur qui dérive | `alerte`, `erreur` | 0,6–0,7 |
| IA qui écrit, saisie | `clavier` | 0,4 |
| Révélation, titre fort | `montee` puis `impact` | 0,6–0,8 |
| Titre final | `carillon` | 0,7 |

Règles :
- Caler sur l'image à ±0,05 s. Un son en retard se remarque plus qu'un son en avance.
- Garder au moins 0,25 s entre deux bruitages, sauf série volontaire (trois `tick`).
- Pas de bruitage sur un mot-clé de la voix : il le masquerait. Le décaler juste avant ou juste après.
- Densité typique d'un short : un bruitage toutes les 0,8 à 1,5 s. Au-delà, ça fatigue.

## Choisir la musique

| Style | BPM | Ambiance |
|---|---|---|
| `lofi` | 80–90 | Nuit, bureau, détente concentrée, craquements vinyle |
| `piano` | 75–85 | Doux, pédagogique, rassurant |
| `ambient` | 60–75 | Contemplatif, sans batterie |
| `pulse` | 105–120 | Tech, énergique, démo produit |

Mineur pour une ambiance nocturne ou introspective, `--majeur` pour une ambiance positive ou commerciale. Faire durer la musique toute la vidéo : `--duree` égal à la durée totale.

## Plan de mixage

```json
{
  "duree": 46,
  "lufs": -14,
  "voix":    [{"fichier": "vo/voix_complete.wav", "debut": 0, "vol": 1.0}],
  "musique": {"fichier": "music.wav", "vol": 0.35, "ducking": true, "fondu_fin": 2},
  "sfx":     [{"fichier": "sfx/whoosh.wav", "debut": 7.2, "vol": 0.6},
              {"fichier": "sfx/ding.wav", "debut": 13.7, "vol": 0.6}]
}
```
- `ducking` : la musique baisse de plusieurs dB quand la voix parle (compression déclenchée par la voix), puis remonte dans les pauses.
- `lufs` : **-14** pour les réseaux sociaux (TikTok, Reels, YouTube normalisent autour de cette valeur). **-10** pour un rendu « punchy » de short viral : une compression master s'ajoute automatiquement. La crête finale est limitée à -1 dBTP.
- Niveaux de départ : voix 1,0, musique 0,3 à 0,4 (0,2 pour le style `pulse`), bruitages 0,5 à 0,7.

## Contrôle

1. `sfx.py niveau mix.wav` : LUFS à ±0,5 de la cible, crête ≤ -0,8 dBFS.
2. Skill `ecoute-audio` sur le mix : voix « probable », fond musical détecté, transitoires aux bons instants.
3. Si l'utilisateur fournit une référence, comparer LUFS, taux d'activité et nombre de transitoires, puis ajuster les volumes et la densité de bruitages.

## Droits

Utiliser la musique ou les bruitages d'une autre vidéo seulement si l'utilisateur en a les droits **et** fournit les fichiers séparés : on ne peut pas les extraire proprement d'un mélange. Les placer alors dans le plan comme n'importe quel fichier.
