# L'oreille : écouter une voix avec des chiffres

On ne peut pas écouter, mais on peut mesurer ce qu'une oreille entraînée entend. `profil_voix.py` donne ces valeurs ; ce fichier dit comment les lire et quoi en faire.

## Sommaire
1. Les 8 mesures et leurs zones
2. Lire une référence (vidéo avec musique)
3. Archétypes de voix
4. Ce qui trahit une voix de synthèse
5. Diagnostic → correction

## 1. Les 8 mesures

| Mesure | Ce qu'on entend | Zones repères |
|---|---|---|
| `f0_hz` | grave ↔ aigu | homme 85-155 (grave < 105), femme 165-255, enfant/personnage 260+ |
| `etendue_st` | mélodie de la phrase | < 4 monotone, lu ; 6-10 conversation vivante ; > 12 très joué, comique, enfant |
| `variation_st` | mouvement de la voix | < 1,8 plat ; 2,2-4,5 naturel |
| `debit_syl_s` | vitesse | 3,5-4,5 posé (pub, livre audio) ; 4,5-5,5 conversation ; 6-7,5 short TikTok nerveux |
| `pauses_pct` | respiration du texte | < 10 récité d'un bloc ; 15-30 naturel ; > 40 haché, hésitant |
| `dynamique_db` | relief syllabe à syllabe | < 4 plat ; 5-8 vivant (mesure faussée si musique ou forte compression) |
| `brillance_hz` | timbre sombre ↔ clair | < 1500 chaud, sombre ; > 2200 clair, présent (faussée par la musique) |
| `souffle` | voix timbrée ↔ voilée | < 0,08 très nette ; 0,1-0,2 naturelle ; > 0,35 chuchotée, cassée |
| `micro_var` | vie fine de la hauteur | < 0,12 lisse = synthèse ; 0,15-0,3 humain |

## 2. Lire une référence

1. Transcrire d'abord : `transcrire.py ref.mp4` donne le texte, les minutages et une estimation de qui parle (hauteur par segment).
2. Profiler chaque personnage sur ses propres segments (`--debut/--fin`), jamais sur le mélange.
3. Avec une musique dessous, ne garder que `f0_hz`, `etendue_st`, `debit_syl_s`, `pauses_pct` ; les autres sont pollués.
4. Écrire la fiche : « homme, 130 Hz, très mélodique (10 st), rapide (7 syl/s), réponses courtes ».

## 3. Archétypes

| Rôle | f0 | étendue | débit | intensité `dire.py` |
|---|---|---|---|---|
| Copain fatigué, pince-sans-rire | 95-130 | 5-7 | 4-5 | 0,3-0,5 |
| Personnage enthousiaste / mascotte | 150-260 | 10-16 | 5,5-7 | 0,7-0,9 |
| Expert rassurant | 100-140 / 170-210 | 5-8 | 4-4,5 | 0,4 |
| Short viral | variable | 9-14 | 6-7,5 | 0,7-0,9 |

## 4. Ce qui trahit une synthèse

- Mélodie trop régulière (`etendue_st` < 5, `micro_var` < 0,12).
- Même débit sur toutes les répliques : un humain accélère sur ce qui est évident, ralentit sur ce qui compte.
- Pas d'inspiration avant une longue réplique ou une surprise.
- Silence numérique pur entre les répliques (ajouter un fond de pièce au mixage).
- Phrases écrites (« Voici ce que l'IA peut prendre en charge. ») : aucun humain ne parle comme ça à un ami.
- Fin de phrase toujours descendante : les questions doivent monter, les relances rester suspendues (« Et les factures… ? »).

## 5. Diagnostic → correction

| Symptôme mesuré | Correction |
|---|---|
| `etendue_st` < 5 | monter `intensite` (0,7) ou `expressivite` de la voix ; réécrire avec ponctuation expressive (« ? », « ! », « … ») |
| débit trop lent vs référence | raccourcir le texte (le plus efficace), puis `rythme` 0,4 ; en dernier recours `atempo=1.08` au mixage |
| débit trop rapide, mots avalés | `rythme` 0,6, virgules, couper la réplique en deux |
| similarité < 0,86 (mots faux) | plus de prises (`--prises 5`), écrire le mot autrement (« dévi » → « devis » ; épeler les sigles), éviter les mots anglais rares |
| prise trop longue (hallucination) | rejetée automatiquement ; sinon raccourcir la réplique |
| voix trop différente de la cible | refaire le casting avec `--cible profil.json`, changer d'extrait guide |
