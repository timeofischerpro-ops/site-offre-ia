# Journal de bord – automatisations et site

Fichier lu par Claude au début de chaque session (référencé dans `CLAUDE.md`).
À mettre à jour après chaque test, changement d'état de scénario, incident ou décision importante.
Heures en UTC (Paris = UTC+1 en hiver).

---

## 1. État Make (relevé du 17/12/2026, vers 11 h 05 UTC ; recontrôlé le 18/12 vers 0 h UTC)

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

---

## 2. Anomalies ouvertes

Les anomalies 1 à 3 et 5 du 17/12 sont closes : date de la prise de rendez-vous corrigée (fonction `horodatage_depuis_texte`, 12 correctifs SQL appliqués le 18/12) ; runs du tri expliqués (tests lancés pendant la session, accusés tous vers la boîte du propriétaire) ; filtres du tri vérifiés (noreply et réponses automatiques exclus) ; facture de test corrigée.

Points restants, relevés pendant la vérification de nuit du 18/12 :

1. **Webhooks Make sans authentification.** Quiconque connaît l'adresse d'un webhook peut déclencher le scénario. Le scénario générique « Notification – client mis en service » relaie n'importe quel mail depuis la boîte Gmail du propriétaire. À protéger (clé d'API Make sur les webhooks) avant le premier client.
2. **`reserver-visio` sans limite de débit.** Un robot peut créer des rendez-vous Calendly en boucle. Ajouter une limite (par IP ou par adresse) avant d'ouvrir largement le formulaire.
3. **Protection des mots de passe divulgués désactivée** (Supabase Auth). À activer dans le tableau de bord.
4. **URL de redirection** : `espace-client.html` absent de la liste autorisée de Supabase Auth (les liens de réinitialisation du 17/12 vers 23 h renvoyaient à l'accueil, rattrapés par la redirection de `index.html`). À ajouter dans le tableau de bord.
5. **Droits par défaut trop larges** : `anon` et `authenticated` ont TRUNCATE, TRIGGER et REFERENCES sur les tables publiques. Inaccessibles par l'API, mais à retirer par prudence.
6. **Dépôt en retard sur la production** : la base compte 20 tables et 90 fonctions ; `supabase/*.sql` n'en décrit que 6 et une dizaine. Le dépôt n'est donc pas une sauvegarde. Le dépôt étant public, un export complet (qui contient la grille de tarifs) doit rester hors dépôt ou être validé par le propriétaire.
7. **Données de test du client fictif** (28 devis, 30 factures, 19 dossiers) : à purger avec le client de test avant le premier vrai client (checklist).
8. Mineur : nom accessible du lien du logo différent du texte visible (axe `label-content-name-mismatch`).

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
| 17/12 22:00–23:20 | Campagne de tests Make/Supabase : 12 bugs SQL trouvés, corrigés et validés (206/206), migration `correctifs_tests_make_1` appliquée ; rejeu réel des 17 modèles, tous OK ; point du matin : RDV annulés filtrés. Modèles laissés inactifs. |
| 18/12 nuit | Vérification complète à la demande du propriétaire. Site : 8 pages en bureau et mobile, liens, doublons d'id, console, axe, formulaire (7 scénarios), configurateur (10 % seulement avec 4 blocs), aucun prix affiché hors les 40 € légaux des CGV. Espace client et admin : connexion, invitation, réinitialisation, questionnaire, brouillon, erreurs serveur. Supabase : test d'intrusion RLS (client B ne voit ni ne modifie rien de A, aucune fonction admin accessible), 14 fonctions SECURITY DEFINER contrôlées, simulation des tâches pg_cron (relance une seule fois, sortie à J+7), Edge déployées = dépôt. Matrice SQL rejouée sur un client neuf : 206/206, tout annulé, 0 opération Make. |
| 18/12 nuit | Corrections publiées (commit `3e7f11e`) : durée de l'appel 30 → 20 min sur l'accueil ; formulaire utilisable si les créneaux ne chargent pas, message clair si l'envoi échoue après la réservation ; contraste du lien du pied de page ; carrousel des exemples accessible au clavier ; écran « nouveau mot de passe » sur lien de réinitialisation (le tableau de bord s'affichait derrière) et lien expiré signalé ; erreurs du « mot de passe oublié » affichées (limite d'envoi notamment) ; `documents-legaux.html` aligné sur les CGV et la politique de confidentialité ; README réécrit. Supabase : `admin_definir_briques` remet en pause les blocs décochés d'un client en service (migration `admin_definir_briques_pause_blocs_retires`, testée avant). |
| 18/12 06:00–06:30 | Bilan mensuel et standard téléphonique (demande du propriétaire). Supabase : migration `bilan_mensuel_et_standard` (dates `devis.signe_le` / `factures.payee_le` posées par déclencheur, tables `appels_manques` et `demandes_appel` avec RLS, fonctions `bilan_mensuel`, `enregistrer_appel_manque`, `enregistrer_demande_appel`, exports RGPD mis à jour), testée avant dans une transaction annulée (74 cas, 3 écarts de format de test et 1 correction appliquée), puis vérifiée après application. Make : 2 nouveaux modèles créés **inactifs** : « [Modèle] Bilan mensuel chiffré » (9269770, le 1er du mois à 08:20) et « [Modèle] Standard – appel manqué, SMS, demande triée et alerte » (9269780, webhook). 0 opération consommée, aucun SMS ni mail envoyé. |
| 18/12 06:30–06:45 | Décision du propriétaire : le standard téléphonique est intégré au bloc « Emails et demandes » (pas de 5e bloc). Texte du bloc mis à jour sur le site (configurateur et données structurées). Message d'excuse réglable ajouté : colonne `clients.message_absence` reprise dans le SMS (migration `standard_message_absence`, testée avant dans une transaction annulée), et `MESSAGE_EXCUSE` dans le formulaire Google. Aucun envoi. |
| 18/12 07:30–07:45 | Demande du propriétaire : pas de formulaire obligatoire, le SMS dit « Désolé, je ne suis pas disponible. Quelle est votre demande ? » et l'appelant répond par SMS. Migration `standard_reponse_sms` (testée avant en transaction annulée) : nouvelle fonction `enregistrer_reponse_sms`, lien du formulaire devenu facultatif, lignes vides masquées dans l'alerte. Modèle 9269780 : 3e chemin « réponse SMS » (tri Claude → enregistrement → alerte), reste inactif. Test de bout en bout via un scénario temporaire à la demande (copie des mêmes modules, client de test, numéros fictifs 06 00 00 00 0x), supprimé ensuite : SMS d'excuse correct ; réponse « fuite » → URGENT + mail ; 2e SMS → ajouté à la même demande sans mail ; SMS d'un numéro jamais appelé → ignoré ; formulaire devis → « Demande de devis » + mail ; rappel dans les 2 h → pas de 2e SMS. 2 mails reçus, uniquement dans la boîte du propriétaire. 18 opérations Make. Lignes de test laissées sur le client de test (remise à zéro en fin de pilote). |
| 18/12 07:35 | Décision du propriétaire : standard téléphonique sur Android uniquement (pas d'iPhone, pas de numéro virtuel). Mentions iPhone retirées de CLAUDE.md, du script et des commentaires SQL (le site n'en parlait pas). |
| 18/12 07:50 | Mise à jour des documents à la demande du propriétaire : README (bilan mensuel, standard Android avec réponse par SMS, formation 1 h, liste des fichiers SQL corrigée), CLAUDE.md (parcours), audit et formation (docs partagés et copies), rapport de tests, mode d'emploi et proposition du standard. Aucun scénario Make touché. |
| 18/12 08:00–08:20 | Demande du propriétaire : ajouter le rappel d'entretien annuel et de contrats ; vérifier l'avis Google et la relance des impayés. Vérifié : avis Google (modèle 9252075, `liste_avis_a_demander` : dossier clos depuis 1 jour, lien d'avis réglé, brouillon) et impayés (9242260, `marquer_factures_en_retard` puis `liste_impayes_a_relancer` : 3 relances graduées espacées de 7 jours, brouillons) existent et figurent sur le site. Ajouté : migration `rappels_entretien_et_contrats` (+ correctif de texte), modèle Make 9271522, texte du bloc Suivi sur le site. Tests : transaction annulée (8 cas : à venir, sans email, dépassée, déjà faite, lointaine, arrêtée, ligne vide, sans date) puis un passage réel (activé, lancé, désactivé, accord du propriétaire du 17/12) : 5 lignes lues, 2 brouillons vers ses alias +test (supprimés ensuite), récapitulatif dans sa boîte, 12 opérations ; 2e passage sans nouveau rappel. Lignes de test restées sur le client de test. |
| 18/12 17:05–17:10 | Remarque du propriétaire : un devis ou une facture est toujours un PDF joint, jamais du texte dans le mail. `devis_prospect_mail` renvoie maintenant `html_devis` (document) et un mail court ; Make 9282648 (Drive → PDF → mail avec devis + CGV joints → document temporaire supprimé) remplace 9282538 (désactivé, à supprimer). Migration `devis_prospect_pdf_joint`. 2e devis test envoyé à l'adresse du propriétaire (prospect de test remis en « à valider » avant). À vérifier : le corps des brouillons de devis et de factures des modèles clients reprend aussi le devis en HTML en plus du PDF. |
| 18/12 16:35–17:05 | Test du parcours prospect demandé par le propriétaire (prospect fictif « Btp » rempli via le formulaire, `donnees.test = true`). Diagnostic simulé : compte rendu [TEST], statut `appel_fait`. Trous relevés puis corrigés avec son accord : tarifs d'abonnement de la base mis à jour (valeurs privées, hors dépôt) ; devis sans engagement par défaut, option 12 mois dont 1 offert calculée à part (`calculer_devis(…, p_engagement)`) ; vue admin sans prospects → section « Prospects » (compte rendu, préparer le devis, « Valider et envoyer », accepté → formulaire d'invitation prérempli, perdu) ; aucun envoi du devis → scénario Make 9282538 (webhook dans `reglages_internes.webhook_devis_prospect`), `devis_prospect_mail` ne renvoie rien sans validation ni après envoi. Migration `devis_prospect_envoi_sans_engagement`. Devis test validé puis envoyé à l'adresse du propriétaire (objet « [TEST] … », PDF des CGV joint), statut `devis_envoye`. Rendez-vous Calendly de test (18/12 20 h) annulé à sa demande. Reste : mention de TVA (micro-entreprise) absente du devis, à revoir avec la relecture comptable ; le compte rendu n'est pas encore envoyé au prospect par le site. |
| 18/12 08:30–08:45 | Décisions du propriétaire : délai de rappel laissé à 30 jours ; lien de la feuille d'échéances ajouté au questionnaire (champ facultatif, migrations `feuille_echeances_et_bilan_rappels` et `questionnaire_feuille_echeances`) ; rappels préparés comptés dans le bilan mensuel. Tests en transaction annulée : lien refusé hors Google Sheets, brouillon et envoi du questionnaire OK, bilan de décembre du client de test = 3 rappels. Rendu de `espace-client.html` et `admin.html` sans erreur. |
| 18/12 15:30–16:00 | Demande du propriétaire (idée 7 de la 2e liste) : alerte « mauvais payeurs », rattachée au bloc Facturation en brouillon, prix inchangés. Migration `alerte_mauvais_payeurs` (colonne `clients.tolerance_retard_jours`, table `payeurs_signales` avec RLS et exports, fonctions `nom_normalise`, `profils_payeurs`, `preparer_alerte_payeurs`), testée avant dans une transaction annulée : client avec 2 retards sur 3 et un devis ouvert → signalé avec « pensez à l'acompte » ; client sans email (nom écrit de 2 façons) → regroupé, avis 2/5 sous le même nom mentionné ; 2e passage → rien (une fois par client) ; correctif : lignes vides « () » et avis vide masqués. Make : modèle 9279695 créé inactif (lundi 07:15). L'alerte ne va qu'à l'artisan, jamais au client final, aucune décision automatique. Test réel (accord du propriétaire sur la carte) : activé, lancé, désactivé, 3 opérations ; 1 client de test signalé (SCI Les Tilleuls, 4 retards sur 5), mail reçu dans la boîte du propriétaire seulement. Ligne `payeurs_signales` gardée sur le client de test. Retrait des droits `revoke` à faire avec les précédents. |
| 18/12 15:05 | Décision du propriétaire : les 4 ajouts sont inclus dans les prix actuels, un bloc chacun. Veille BOAMP → Devis et relances ; candidatures → Emails et demandes ; trésorerie à 30 jours → Facturation en brouillon (migration `tresorerie_bloc_facturation` : le point du matin ne l'affiche que si `clients.briques` contient ce bloc) ; réponse aux avis → Suivi et dossiers clients. Site : trésorerie retirée de la mention « inclus dans chaque abonnement », ajoutée au bloc Facturation. `calculer_devis` et abonnement inchangés. |
| 18/12 14:00–15:30 | Tests réels via Make (choix du propriétaire), environ 23 opérations. Scénario de test 9278766 (à la demande, inactif, à supprimer) : charges fixes (3 gardées, 1 ignorée), trésorerie 30 j (entrées 2 372, sorties 9 200,50, impayés 374 à part, écart négatif signalé), candidature (1re → réponse automatique, 2e → « Déjà répondu »), avis Google (note 2, HTML échappé, alerte avis négatif). Corrigés en cours de test : `reponse_candidature` (`email_ok` renvoie un texte, pas un booléen ; double « Bien cordialement » retiré, `mail_client` ajoute déjà la signature). Veille 9278399 : module HTTP complété (timeout, cookies, redirections, compression) après un 1er passage en échec qui a envoyé un mail d'alerte au propriétaire ; 2e passage OK en 5 opérations, 1 avis BOAMP gardé (faux positif « sanitaire » : nettoyage de sanitaires), résumé reçu dans la boîte du propriétaire. Migration `veille_marches_descripteurs` : les mots-clés sont aussi cherchés dans les descripteurs BOAMP. Client de test réglé : départements 71, 21 ; mots-clés chauffage, plomberie, sanitaire, chaudière. Lignes de test gardées. Modèles remis inactifs. |
| 18/12 13:30–14:00 | Décision du propriétaire : idées 3, 4, 5 et 7 retenues. Migration `tresorerie_candidatures_marches_avis` appliquée (version sans suppression : charges fixes désactivées au lieu d'être effacées, garde `service_role` en tête de chaque fonction ; le retrait des droits `revoke` reste à faire quand le propriétaire pourra valider la confirmation Supabase). Make : tri 9242291 modifié (catégorie « Candidature », route d'accusé de réception automatique, fiche client non créée pour une candidature), modèles 9278399 et 9278411 créés inactifs. 0 opération Make dépensée. Tests SQL en transaction annulée bloqués : la confirmation Supabase (déclenchée par les `update` du test) n'atteint pas le propriétaire. La copie simulation 9272069 n'a pas la catégorie Candidature. |
| 18/12 08:35 | À la demande du propriétaire, les 12 correctifs SQL de la campagne de tests (migration `correctifs_tests_make_1`) sont reportés dans `supabase/automatisations-make.sql`. Correctif Make du point du matin (RDV annulés filtrés, module d'agrégation de 9242275) : dans Make seulement. |
| 22/12 11:40–11:58 UTC | Demande du propriétaire : installation du bloc relances pour le client « test programme ». Copies Make créées et laissées inactives : 9350820 (détection de l'envoi, copie de 9242292) et 9350821 (relances J+3, J+7 et J+14, copie de 9242255), identifiant du client dans « Client concerné », Gmail du client relié (6 modules, adresse vérifiée avant). Modèles d'origine et autres scénarios non modifiés. Premier passage réel réussi : devis fictif TEST-001 passé de « brouillon » à « envoyé » après un vrai mail du client (4 ops) ; TEST-002, envoyé 3 jours plus tôt, relancé par un brouillon dans le Gmail du client (6 ops), une seule fois. Aucune alerte d'erreur. Non testés en réel sur ces copies : J+7, J+14 et l'alerte d'erreur. Alertes d'erreur : voir la ligne suivante. |
| 22/12 11:59–12:01 UTC | Accord du propriétaire : dans les copies 9350820 (module 7) et 9350821 (modules 13, 15 et 16), le mail d'alerte d'erreur part maintenant du Gmail du propriétaire, plus de celui du client. Les modèles 9242292 et 9242255 utilisaient déjà le Gmail du propriétaire pour l'alerte : non modifiés. Règle pour chaque nouvelle copie : brancher le Gmail du client sur la surveillance et les brouillons seulement, jamais sur les modules « Alerte : envoyer le message d'erreur ». Limites : l'alerte va à l'adresse du client, pas au propriétaire ; la surveillance de la boîte (module 1 de la détection) n'a pas d'alerte propre si elle échoue. Copies toujours inactives, alerte non testée en réel. |
| 22/12 11:29–11:30 UTC | Essai réel de l'invitation par le propriétaire (client « test programme ») : mail reçu, lien ouvert, mot de passe créé, connexion à l'espace client, lien fermé ensuite. Réussi. Questionnaire : valeurs factices acceptées (SIREN 000 000 000, IBAN FR00 suivi de 23 zéros), vérifié en transaction annulée. |
| 22/12 11:16–11:40 UTC | Incident signalé par le propriétaire : client de test invité, le lien du mail arrive sur l'accueil du site, sans création de mot de passe. Relevé Supabase : lien ouvert 16 s après l'envoi, puis chargement de l'accueil ; compte jamais confirmé. Cause exacte du refus non établie (le compte de test a été supprimé entre-temps). Vérifié : `espace-client.html` est bien une URL de redirection autorisée ; l'accueil ignorait les liens refusés (`#error=…`) et la page de connexion ne disait rien. Correction : liens d'accès maison (migration `liens_acces_client`, fonctions Edge `lien-acces` créée et `inviter-client` v6), mail en français par Make, messages clairs si le lien n'est plus valable. Testé : SQL en transaction annulée (envoi, jeton faux, renvoi, limite d'envoi, admin refusé), page en iPhone 13 émulé avec Supabase simulé (invitation, oubli, lien expiré, panne). Reste à faire : essai réel avec une vraie boîte mail. |
| 22/12 12:05–12:20 | Demande du propriétaire : supprimer des clients et des prospects depuis la vue admin. Migration `suppressions_admin` : nouvelle fonction `supprimer_prospect`, `supprimer_client` ajoute une ligne au journal. Testé en transaction annulée (fiches fictives) : non-administrateur refusé, compte administrateur refusé, mauvais nom refusé, client et prospect supprimés sans reste, devis en cours d'envoi refusé. Page testée en ordinateur et iPhone 13 émulé avec des données simulées. Aucune vraie fiche supprimée, aucun scénario Make touché. |
| 21/12 21:55–22:20 | Décision du propriétaire : nouvelle grille. Un abonnement par nombre de blocs (4 niveaux au lieu de 2), 2 boîtes mail branchées comprises, supplément par boîte en plus (installation et abonnement), devis sur mesure au-delà de 5 boîtes ; installation des blocs inchangée. Montants uniquement dans la table privée `tarifs`. Migrations `grille_abonnement_et_boites_mail` et `devis_remise_sans_decimales` : `calculer_devis` et `preparer_devis_prospect` prennent `p_boites` (2 par défaut, donc compatibles avec l'ancienne page), la remise des 4 blocs ne porte pas sur les boîtes en plus, un devis de plus de 5 boîtes est refusé avec le montant minimum. `devis_prospect_mail` affiche le nombre de blocs et de boîtes. Vue admin : champ « Boîtes mail branchées » (fiche client et prospect). CGV art. 2 et 5 précisées, PDF régénéré ; accueil : 2 critères ajoutés à « Ce qui fait varier le montant », sans aucun prix. Testé : 32 combinaisons blocs × boîtes, préparation et document d'un prospect fictif dans une transaction annulée, vue admin en Chromium avec une base simulée. Aucun mail envoyé, scénario Make 9282648 non relancé. `supabase/devis-prospects.sql` réaligné sur la base (marges du PDF). |
| 17/12 nuit | Décisions du propriétaire : blocs pris un à un, remise de 10 % seulement pour les 4 blocs ensemble (CGV alignées, PDF régénéré) ; Outlook retiré du formulaire ; garantie « résultat en 60 jours ou installation remboursée » sur le bloc Devis et relances (formulation proposée, à valider). `calculer_devis` (Supabase) corrigé avec l'accord du propriétaire : 10 % seulement pour 4 blocs (testé : 1 bloc → 0 %, 4 blocs → 10 %). Garantie validée. |

---

## 4. Site et dépôt

- Site : https://timeofischerpro-ops.github.io/site-offre-ia/ (GitHub Pages publie depuis la branche `claude/epic-ramanujan-zm1tl1`, alignée sur `main`).
- Dernier commit de la vérification de nuit : `3e7f11e`.
- 18/12/2026 : vue admin (`admin.html`) redessinée dans le style de la vidéo de référence envoyée par le propriétaire (verre dépoli sur fond bleu-vert, barre latérale, graphique d'activité, anneau des automatisations). Nouvelle feuille `css/admin.css`, propre à la vue admin. Même adresse, mêmes fonctions et mêmes règles d'accès ; l'espace client n'est pas modifié.
- 18/12/2026 (décision du propriétaire) : l'espace client prend le même style que la vue admin. Nouvelle feuille `css/espace-client.css`, chargée en dernier : seule l'apparence change (connexion, questionnaire, tableau de bord), aucune fonction ni donnée.
- 18/12/2026 (demande du propriétaire, d'après des vidéos TikTok de « CRM 3D ») : vue 3D du bureau dans l'espace client (section « Votre bureau, vu d'en haut »). Une pièce par famille d'automatisations (mails, devis, factures, pilotage, rendez-vous, standard SMS, dossiers, entretien), dépôt et maisons des clients autour, mascotte cube vert (l'IA) qui visite les pièces où une action récente figure dans `activite`. Compteurs et états tirés des vraies données du client (lignes `archive = false`, plus `appels_manques`, `demandes_appel`, `echeances_entretien` lus sous les règles de sécurité du client), aucun montant. three.js r187 en sous-ensemble local (`js/vendor/three-bureau.min.js`, 140 Ko compressé), chargé seulement quand la section est visible ; plan en boutons si WebGL manque. Enseigne = nom de l'entreprise du client (jamais de nom fictif). Testé en Chromium (ordinateur, Pixel 7 émulé, sans WebGL, automatisation en erreur) ; pas encore sur un vrai téléphone.
- 18/12/2026 11 h 20 (demande du propriétaire) : mascotte de la vue 3D en orange Claude (#d97757) ; au clic sur une pièce (ou sur la mascotte), une fiche « Ce qui a été fait » s'ouvre sur la scène (chiffres de la pièce, dernières actions de `activite`), et la mascotte va dans la pièce.
- 18/12/2026 11 h 30 (demande du propriétaire : « plus de liquid glass ») : nouvelle feuille `css/liquid-glass.css`, chargée en dernier par `espace-client.html` et `admin.html`. Halos de couleur fixes derrière le verre, cartes plus transparentes (flou 26 px, saturation 190 %), bords en dégradé « reflet », lueurs internes, pilules de verre. Apparence seulement ; repli opaque si le navigateur ne gère pas `backdrop-filter`. Testé en Chromium (ordinateur, iPhone 13 émulé), pas sur un vrai iPhone.
- 18/12/2026 11 h 45 (demande du propriétaire) : vue admin, section « Vos clients, vus du ciel » (`js/ville-3d.js`, `css/ville-3d.css`, même bibliothèque three.js). Ville type New York : une tour par client (hauteur et fenêtres éclairées selon les automatisations actives, enseigne verte/jaune/grise selon le statut, balise rouge si « à vérifier »), grues sur les places libres jusqu'à l'objectif de 3 pilotes, immeubles de décor sans étiquette, parc, fleuve, taxis. Un clic sur une tour ouvre la fiche du client (`loadDetail`). Données déjà chargées par `admin.js`, aucune requête en plus. Testé en Chromium (ordinateur, iPhone 13 émulé, 3 clients simulés), pas sur un vrai iPhone.
- Derniers commits de la branche `claude/epic-ramanujan-zm1tl1` :
  - `c523069` Devis prospects : calcul après l'appel 1, validation avant tout envoi
  - `615cfba` CGV : remise de 10 % sur chaque bloc, PDF généré
  - `603db03` Formulaire : fiche prospect enregistrée à la réservation de l'appel 1
  - `ab77110` CLAUDE.md : exception devis, virement signalé par le propriétaire
  - `33fc1fc` Admin : devis calculé à partir des blocs choisis

---

## 5. Prochaines actions

1. Propriétaire, tableau de bord Supabase : activer la protection des mots de passe divulgués.
2. Avant le premier client : clé d'API sur les webhooks Make, limite de débit sur `reserver-visio`, purge des données et du compte de test (checklist).
3. Décider où ranger l'export complet de la base (hors dépôt public de préférence).
4. Supprimer les 2 événements d'agenda de test du 17/12.

---

*Ce journal ne contient que ce qui est vérifiable dans Make et dans git. Les tests faits hors Make (mail reçu, rendu du site) n'y figurent que s'ils sont notés par le propriétaire.*
