---
name: ecoute-audio
description: Analyser l'audio d'une vidéo ou d'un son sans pouvoir l'écouter (voix, pauses, bruitages, musique de fond, tempo, niveau LUFS, sous-titres incrustés) et en tirer un cahier des charges sonore. À utiliser dès que l'utilisateur envoie un MP4, MOV, MP3, WAV ou un enregistrement d'écran en disant « écoute », « analyse le son », « je veux la même voix / la même musique / les mêmes bruitages », « reproduis l'ambiance sonore », « compare mon mix à la référence », ou quand il faut vérifier un mix avant livraison, même s'il ne dit pas « analyse ».
---

# Écoute audio

Claude n'entend pas le son. Ce skill remplace l'oreille par des mesures : on mesure le signal, on regarde le spectre et on lit les sous-titres à l'écran. Il faut le dire clairement à l'utilisateur et ne jamais prétendre avoir « écouté ».

## Démarche

1. **Lancer l'analyse** (le script est dans le dossier `scripts/` de ce skill) :
   ```bash
   python3 <dossier-du-skill>/scripts/analyse_audio.py <fichier> --out <dossier> [--frames]
   ```
   `--frames` extrait une image par seconde. C'est utile dès qu'une vidéo a des sous-titres incrustés, car c'est souvent la seule façon de connaître le texte dit.
2. **Lire `rapport.md`**, puis regarder les images avec l'outil Read :
   - `spectre.png` : la voix forme des stries horizontales (formants) entre 100 Hz et 4 kHz. Les bruitages sont des traits verticaux brefs qui montent haut, au-delà de 10 kHz. Une musique forme des lignes continues et régulières, y compris pendant les pauses de la voix.
   - `planche.png` ou `images/` : sous-titres, rythme de montage, moments où un élément apparaît (c'est souvent là que tombe un bruitage).
3. **Croiser** les transitoires du rapport avec les changements visibles à l'image. Un transitoire qui tombe sur une apparition à l'écran est presque sûrement un bruitage. Pendant une phrase, c'est souvent une consonne (t, k, s).
4. **Rédiger le cahier des charges sonore** (gabarit ci-dessous), puis passer la main aux skills `voix-off` et `bruitages` pour produire.

## Lire les mesures

| Mesure | Interprétation |
|---|---|
| LUFS intégré | -14 = standard réseaux sociaux. -9 à -10 = très compressé, « punchy », typique des shorts viraux. -18 ou moins = trop calme sur mobile. |
| LRA (plage de loudness) | < 4 LU = voix très compressée et régulière, 6 à 10 = naturel. |
| Taux d'activité | > 70 % = débit soutenu, pauses courtes. Moyenne des passages < 1,5 s = phrases hachées et rythmées. |
| Fond musical | Le script compare les graves pendant la voix et pendant les pauses. Un écart < 8 dB indique un fond continu, > 16 dB l'absence de fond (ou presque). |
| Tempo | Mesuré sur la grosse caisse, dans les graves. Fiable seulement si la confiance dépasse 2. Il peut sortir à la moitié ou au double du tempo réel. |
| Voix | « modulation périodique » signale une musique rythmée sans voix. « diffuse » indique de la parole. |

## Transcription

Le script utilise `faster_whisper` ou `whisper` s'ils sont installés et que leurs modèles sont téléchargeables. Dans un conteneur au réseau restreint, ce n'est généralement pas le cas. Le texte se lit alors sur les sous-titres incrustés (`--frames`), et on le dit à l'utilisateur.

## Cahier des charges sonore (gabarit)

```
Référence : <fichier>, <durée> s, <niveau> LUFS
Voix : <homme/femme si déductible des sous-titres ou du contexte, sinon inconnu>, débit <soutenu/posé>, passages moyens <x> s, pauses <y> s
Bruitages : <n> transitoires, calés sur <apparitions / transitions / mots-clés>
Musique : <présente/absente>, tempo ~<bpm>, niveau <discret/marqué> sous la voix
Cible de mix : <LUFS> intégré, crête -1 dBTP
```

## Limites et éthique

- On ne peut pas isoler proprement voix, musique et bruitages d'un mélange (pas de séparation de pistes ici). Pour réutiliser une musique ou des bruitages, il faut les fichiers sources.
- On ne reproduit pas la voix d'une personne réelle ni la musique d'un tiers sans ses droits. On peut reproduire un **style** (débit, énergie, densité de bruitages, niveau), ce qui est souvent ce que l'utilisateur veut vraiment. Si la référence vient d'un autre créateur, le signaler et proposer cette voie.
- Pour vérifier un mix maison, lancer le script sur le fichier final et comparer avec la référence (LUFS, taux d'activité, nombre de transitoires).
