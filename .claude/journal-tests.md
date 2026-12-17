# Journal de bord – automatisations et site

Fichier lu par Claude au début de chaque session (référencé dans `CLAUDE.md`).
À mettre à jour après chaque test, changement d'état de scénario, incident ou décision importante.
Heures en UTC (Paris = UTC+1 en hiver).

---

## 1. État Make (relevé du 17/12/2026, vers 11 h 05 UTC)

**Environnement** : zone `eu1`, organisation « My Organization ». Tous les scénarios sont dans l'espace privé « timeo's space » (id équipe `4006899`). L'équipe « My Team » (`4006898`) n'a aucun scénario.

### Scénarios du propriétaire (actifs, jamais modifiés)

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

### Les 17 modèles « [Modèle] » (désactivés, conforme à CLAUDE.md)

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

---

## 2. Anomalies ouvertes

1. **Prise de rendez-vous (9251936) : échecs de date.** Le 17/12 entre 10:58 et 11:00, 4 runs sur 6 ont échoué à l'étape `if` → `dateParameter` (« not a valid date ») avec les valeurs `2026-12-18T10:15:00.000Z`, `2026-12-18T15:00:00Z` et `2027-03-05T14:00:00Z`. Cause non identifiée. À inspecter avant toute activation. Scénario inactif, donc sans impact en production.
2. **« Emails et demandes – tri » (9242291) tourne alors qu'il est marqué inactif.** Runs « auto » relevés : 08:52, 08:55, 08:59, 09:01, 10:25 (77 ops, 79 crédits), 11:05 (35 ops). Ce modèle agit sur la boîte du propriétaire, et CLAUDE.md interdit de l'activer. À vérifier : si ce sont des tests lancés à la main, pas de souci. Sinon, contrôler les brouillons et accusés envoyés dans Gmail et l'état du planning.
3. **Coût du tri.** Un run de 77 ops = 79 crédits. CLAUDE.md indique environ 9 ops par mail trié. Le volume par run semble trop élevé : vérifier les filtres (mails déjà traités, ou plusieurs mails d'un coup) avant activation.
4. **Prospection continue : une réponse HTML d'erreur le 15/12 à 08:58** (2 crédits). Isolée, non reproduite depuis (runs OK les 15, 16 et 17/12).
5. **Facture de test F-2026-003** (client « Cabinet Morel & Associés ») : `montant_ttc` vide, insertion refusée le 17/12 à 08:41. Corrigé par le run suivant. Données de test à purger avant le premier vrai client (checklist d'installation).

---

## 3. Journal chronologique

| Date (UTC) | Événement |
|---|---|
| 15/12 08:19–08:57 | Création des scénarios de prospection (9199377, 9200166, 9199952). |
| 15/12 08:58 | Erreur HTML isolée sur « Prospection continue ». |
| 16/12 21:43–21:54 | Création des 17 modèles, désactivés, et des scénarios de notification. |
| 16/12 21:56–22:37 | Tests du point du matin : erreurs 403 scopes, validation et fonction « or », corrigées. |
| 17/12 08:40–08:52 | Tests du tri, de la facturation (échec `montant_ttc`, corrigé) et des devis brouillon. |
| 17/12 10:20–10:38 | Tests des devis, relances, pièces manquantes, compte rendu, facturation fournisseurs et point du matin. Succès. |
| 17/12 10:58–11:00 | Tests de prise de rendez-vous : 4 échecs sur date. |
| 17/12 11:03 | Tests avis Google et rappel de rendez-vous : succès. |
| 17/12 11:05 | Run du tri (35 ops). |
| 17/12 11:45–11:57 | Dernières modifications des 17 modèles, puis état désactivé. |
| 17/12 12:39–13:09 | Tests notification questionnaire et mise en service : succès. |
| 17/12 14:17–16:13 | Tests du scénario Journal : succès. |
| 17/12 | Commits sur le site et `CLAUDE.md` (voir section 4). |
| 17/12 soir | Règle de copie sur le Mac ajoutée dans `CLAUDE.md`. Contrôle des 42 fichiers de la copie Mac : tous identiques à `main` (e707c1f). Journal copié dans `3 Rapports d'avancement/Journal des tests.md` du dossier Mac. |
| 17/12 nuit | Décisions du propriétaire : blocs pris un à un, remise de 10 % seulement pour les 4 blocs ensemble (CGV alignées, PDF régénéré) ; Outlook retiré du formulaire ; garantie « résultat en 60 jours ou installation remboursée » sur le bloc Devis et relances (formulation proposée, à valider). `calculer_devis` (Supabase) corrigé avec l'accord du propriétaire : 10 % seulement pour 4 blocs (testé : 1 bloc → 0 %, 4 blocs → 10 %). Garantie validée. |

---

## 4. Site et dépôt

- Site : https://timeofischerpro-ops.github.io/site-offre-ia/ (URL GitHub Pages par défaut, non vérifiée via l'API).
- Derniers commits de la branche `claude/epic-ramanujan-zm1tl1` :
  - `c523069` Devis prospects : calcul après l'appel 1, validation avant tout envoi
  - `615cfba` CGV : remise de 10 % sur chaque bloc, PDF généré
  - `603db03` Formulaire : fiche prospect enregistrée à la réservation de l'appel 1
  - `ab77110` CLAUDE.md : exception devis, virement signalé par le propriétaire
  - `33fc1fc` Admin : devis calculé à partir des blocs choisis

---

## 5. Prochaines actions

1. Corriger le format de date de la prise de rendez-vous (anomalie 1) avant toute activation.
2. Confirmer l'origine des runs du tri (anomalie 2).
3. Réduire le volume d'ops du tri (anomalie 3).
4. Purger les données de test (F-2026-003, client de test) avant le premier client.
5. Vérifier que GitHub Pages est bien activé sur le dépôt (non vérifiable via l'API).

---

*Ce journal ne contient que ce qui est vérifiable dans Make et dans git. Les tests faits hors Make (mail reçu, rendu du site) n'y figurent que s'ils sont notés par le propriétaire.*
