# Journal – scénarios et modèles Make

Tableaux relevés les 17 et 18/12/2026. L'état allumé ou éteint du 25/12 est dans `.claude/journal-tests.md`.

### Scénarios du propriétaire (jamais modifiés, en pause jusqu'au 04/01/2027)

| Scénario | ID | Déclencheur | Prochaine exécution | Dernier run | Résultat |
|---|---|---|---|---|---|
| Prospection continue – 5/jour, envoi auto avec CV | 9199952 | planifié | 18/12 07:07 | 17/12 07:07 | succès (≈ 20 ops par run) |
| Prospection – réponses puis relances 7j | 9200166 | planifié | 18/12 06:30 | 15/12 08:53 | succès (une seule exécution enregistrée) |

### Scénarios de notification et de journal (actifs)

| Scénario | ID | Déclencheur | Dernier run | Résultat |
|---|---|---|---|---|
| Journal – nouvelle ligne dans la feuille | 9257627 | instantané | 17/12 16:13 | 4 runs, succès, 2 ops chacun |
| Notification – client mis en service | 9254839 | instantané | 17/12 13:09 | 3 runs, succès, 2 ops chacun |
| Notification – questionnaire client reçu | 9254541 | instantané | 17/12 13:09 | 2 runs, succès, 2 ops chacun |
| Prospect – envoi du devis validé | 9282648 | instantané (webhook appelé par `valider_devis_prospect`) | 18/12 17:06 | 1 run, succès, 8 ops (PDF du devis + CGV joints). L'ancien 9282538 (devis écrit dans le mail) est désactivé. |

### Les 17 modèles « [Modèle] » (désactivés, conforme à CLAUDE.md)

Relevé du 18/12 (nuit) : 5 scénarios actifs seulement (2 de prospection, Journal, 2 notifications). Les 17 modèles sont inactifs. Consommation : 745 opérations sur 10 000 (remise à zéro le 17/01/2027), aucune dépensée pendant la vérification de nuit. Tous les modèles ont été rejoués avec succès le 17/12 au soir (rapport dans les fichiers du projet, `tests-make/rapport-tests.md`).


| # | Modèle | ID | Déclencheur | Dernier run | Résultat récent | Point d'attention |
|---|---|---|---|---|---|---|
| 1 | Dossiers – nouveau dossier et mail de bienvenue | 9242235 | instantané | 17/12 11:33 | succès (≈ 15 runs) | – |
| 2 | Facturation – relance des impayés | 9242260 | planifié | 17/12 10:24 | succès (runs de 13 ops) | – |
| 3 | Devis – détection de l'envoi | 9242292 | planifié | 17/12 10:37 | succès (run de 23 ops) | – |
| 4 | Facturation – export mensuel pour le comptable | 9242278 | planifié | 17/12 10:24 | succès | – |
| 5 | Rapport hebdomadaire | 9242277 | planifié | 17/12 10:24 | succès | – |
| 6 | Point du matin | 9242275 | planifié | 17/12 10:33 | succès | Erreurs du 16/12 21:56–22:37 (403 scopes, validation, fonction « or » introuvable), corrigées |
| 7 | Facturation – saisie des factures fournisseurs | 9242246 | planifié | 17/12 10:32 | succès (run de 19 ops) | – |
| 8 | Dossiers – demande d'avis Google après chantier | 9252075 | planifié | 17/12 11:03 | succès | 1 seul run |
| 9 | Emails – rappel des rendez-vous de demain | 9252071 | planifié | 17/12 11:03 | succès | 1 seul run |
| 10 | Dossiers – relance des pièces manquantes | 9242259 | planifié | 17/12 10:24 | succès (12 ops) | – |
| 11 | Dossiers – compte rendu de réunion et mail de suivi | 9242244 | instantané | 17/12 10:38 | succès (7 ops par run) | 175,9 crédits cumulés, le plus coûteux après le tri |
| 12 | Devis – relances J+3, J+7 et J+14 | 9242255 | planifié | 17/12 10:24 | succès (12 ops) | – |
| 13 | Emails – prise de rendez-vous | 9251936 | instantané | 17/12 11:00 | **4 échecs sur 6** (10:58–11:00) | Erreur de date, voir anomalie 1 |
| 14 | Devis – remerciement après signature | 9242234 | instantané | 17/12 10:20 | succès | – |
| 15 | Facturation – brouillon de facture client | 9242233 | instantané | 17/12 08:42 | 1 échec à 08:41 puis succès | Échec `montant_ttc` null, données de test (anomalie 5) |
| 16 | Devis – brouillon de devis | 9242213 | instantané | 17/12 10:38 | succès (5 ops) | 125 crédits cumulés |
| 17 | Emails et demandes – tri, accusé et brouillon | 9242291 | planifié | 17/12 11:05 | succès (runs de 35 à 77 ops) | **Runs observés alors qu'il est inactif**, voir anomalie 2 |
| 18 | Bilan mensuel chiffré | 9269770 | planifié (1er du mois, 08:20) | jamais lancé | – | Créé le 18/12, inactif |
| 19 | Standard – appel manqué, SMS, demande triée et alerte | 9269780 | instantané (webhook) | jamais lancé | – | Créé le 18/12, inactif ; clé partagée à régler |
| 20 | Suivi – rappels d'entretien et de contrats | 9271522 | planifié (lun.–ven. 08:45) | 18/12 08:12 | succès (12 ops) | Créé le 18/12, inactif ; feuille de test dans le Drive du propriétaire |
| 21 | Devis – veille des marchés publics (BOAMP) | 9278399 | planifié (lundi 07:00) | jamais lancé | – | Créé le 18/12, inactif ; départements et mots-clés du client à régler |
| 22 | Suivi – brouillon de réponse aux avis Google | 9278411 | Google Business Profile (toutes les heures) | jamais lancé | – | Créé le 18/12, inactif ; connexion Google Business Profile du client à ajouter |
| 23 | Facturation – alerte mauvais payeurs | 9279695 | planifié (lundi 07:15) | 18/12 14:36 | succès (3 ops) | Créé le 18/12, inactif |
