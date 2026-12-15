# Licences et éthique des voix

## Ce qu'on peut utiliser comme voix (y compris en commercial)
| Source | Licence | Usage |
|---|---|---|
| Piper `mls` (125 lecteurs, Multilingual LibriSpeech) | CC BY 4.0 | oui, créditer « voix : MLS (CC BY 4.0) » en description si possible |
| Piper `siwis` | CC BY 4.0 | oui, créditer |
| Piper `gilles` | CC0 | oui |
| Piper `tom` | données AGPLv3 | éviter en commercial (licence contaminante ambiguë pour l'audio) |
| Piper `upmc` (jessica, pierre) | données MaryTTS, licence à vérifier | éviter en commercial sans vérification |
| Kokoro (ff_siwis et autres) | Apache 2.0 | oui |
| Chatterbox | MIT ; sortie tatouée (filigrane audio inaudible) | oui ; la voix produite hérite des droits de l'extrait guide |
| La voix de l'utilisateur lui-même | la sienne | oui, avec son accord explicite dans la conversation |

## Reproduire une voix : ce qu'on fait et ce qu'on ne fait pas
- **On reproduit un style** : hauteur, débit, mélodie, énergie, pauses, timbre approximatif. C'est le travail d'un directeur de casting : trouver la voix libre de droits la plus proche (`casting.py --cible`).
- **On peut cloner la voix de l'utilisateur** s'il fournit son propre enregistrement et dit que c'est sa voix (10-20 s propres, sans musique). C'est souvent le résultat le plus humain.
- **On ne clone pas la voix d'une personne réelle identifiable** (créateur d'une vidéo de référence, célébrité, collègue, client) sans son accord écrit, même si l'utilisateur dit avoir des droits sur la vidéo : les droits sur une vidéo ne sont pas le consentement de la personne sur sa voix. Proposer à la place la voix libre de droits la plus proche du style mesuré.
- Ne jamais faire dire à une voix clonée des propos attribués à la vraie personne.
