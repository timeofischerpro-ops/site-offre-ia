# Consignes pour Claude — site-offre-ia

Site vitrine statique (HTML/CSS/JS, GitHub Pages). Pas de backend.

## Activité (résumé)

- **Métier** : automatisation IA sur mesure pour artisans et TPE, en micro-entreprise. Le propriétaire installe et documente, le client garde ses outils habituels.
- **Cible** : artisans et petites entreprises. Un métier d'entrée reste à choisir (non décidé à ce jour).
- **Offres** (textes du site, à reprendre tels quels) : emails et demandes, devis et relances, suivi et dossiers clients, facturation en brouillon, offre sur mesure. Le point du matin et le rapport hebdomadaire sont inclus dans l'abonnement.
- **Parcours** : diagnostic offert (appel et rapport écrit) → devis clair avant tout démarrage (installation et abonnement) → virement → invitation à l'espace client → questionnaire → mise en service (formation d'une heure incluse à l'installation) → suivi (point du matin, rapport hebdomadaire, bilan mensuel chiffré).
- **Principe commercial** : aucun tarif affiché sur le site, tous les montants viennent des devis (table privée `tarifs`). Règle du 21/12/2026 : un abonnement par nombre de blocs (1, 2, 3 ou 4), 2 boîtes mail branchées comprises, supplément par boîte en plus (installation et abonnement), devis sur mesure au-delà de 5 boîtes ; remise de 10 % sur l'installation des blocs seulement si les 4 sont pris. Les étapes sensibles restent validées par le propriétaire.
- **Prospection** : deux scénarios Make actifs, à ne jamais modifier.
- **Stade** : pilote, pas encore de client réel. Avant le premier client, voir la checklist.

**Business plan complet** (marché, chiffres, objectifs, financement) : non présent dans le dépôt, car `CLAUDE.md` et `README.md` sont publics sur GitHub Pages. Il est rangé hors dépôt (dossier Mac « 1 Business plan »). Ne jamais y mettre de chiffres financiers ni de données personnelles.

## Copie sur le Mac (dossier Claude)

Le propriétaire garde une copie du site sur son Mac : `Documents/Claude/Projet intelligence artificielle/2 Site internet/`. Ce n'est pas un dépôt git. Claude la met à jour en copiant les fichiers, à la demande du propriétaire, sans passer par git.

**Quand** : après chaque modification d'un fichier de la table ci-dessous, une fois le commit poussé sur `main`. Le propriétaire a demandé cette mise à jour automatique, il n'y a pas besoin de le redemander.

**Comment** :
1. Copier le fichier tel qu'il est dans `main`, sous le nom Mac indiqué.
2. Vérifier par somme md5 que la copie est identique à celle de `main`.
3. Si un fichier est ajouté ou retiré de la table, mettre à jour le `LISEZMOI.md` du dossier Mac.

| Fichier du dépôt | Nom dans le dossier Mac (`2 Site internet/`) |
|---|---|
| `index.html`, `admin.html`, `espace-client.html`, `conditions-generales.html`, `confidentialite.html`, `documents-legaux.html`, `mentions-legales.html`, `robots.txt`, `sitemap.xml`, `site.webmanifest` | même nom |
| `404.html` | `Page introuvable (404).html` |
| `espace-client.webmanifest`, `admin.webmanifest`, `sw-appli.js`, `hors-ligne.html` | même nom (applis installables, voir `js/appli.js`) |
| `css/appli.css` | `Mise en forme (css)/Mise en forme du bandeau d'installation.css` |
| `js/appli.js` | `Scripts du site (js)/Appli installable (appli).js` |
| `css/style.css` | `Mise en forme (css)/Mise en forme du site.css` |
| `css/dashboard.css` | `Mise en forme (css)/Mise en forme du tableau de bord.css` |
| `css/admin.css` | `Mise en forme (css)/Mise en forme de la vue admin.css` |
| `css/espace-client.css` | `Mise en forme (css)/Mise en forme de l'espace client.css` |
| `fonts/caveat-600.woff2`, `fonts/funnel-display.woff2`, `fonts/funnel-sans.woff2`, `fonts/OFL.txt`, `fonts/OFL-caveat.txt` | `Polices/` (même nom) |
| `img/*` | `Images du site/` (même nom ; ne pas renommer `mise-en-service.gif` ; inclut les icônes `appli-*.png`) |
| `videos/offre-marc-et-claude.mp4`, `videos/offre-marc-et-claude.vtt` | `Vidéos du site/` (même nom ; vidéo « L'offre en 2 minutes » de l'accueil et ses sous-titres) |
| `documents/conditions-generales-de-prestation.pdf` | `Documents PDF (CGV)/conditions-generales-de-prestation.pdf` |
| `css/liquid-glass.css` | `Mise en forme (css)/Mise en forme liquid glass (espace client et admin).css` |
| `js/ville-3d.js` | `Scripts du site (js)/Vue 3D ville des clients (ville-3d).js` |
| `css/ville-3d.css` | `Mise en forme (css)/Mise en forme de la ville des clients (admin).css` |
| `js/bureau-3d.js` | `Scripts du site (js)/Vue 3D du bureau (bureau-3d).js` |
| `css/bureau-3d.css` | `Mise en forme (css)/Mise en forme de la vue 3D du bureau.css` |
| `js/vendor/three-bureau.min.js`, `js/vendor/LICENSE-three.txt` | `Scripts du site (js)/Bibliothèque externe/Bibliothèque three.js (vue 3D).js` et `Licence de la bibliothèque three.js.txt` |
| `js/main.js` | `Scripts du site (js)/Formulaire et réservation (main).js` |
| `js/espace-client.js` | `Scripts du site (js)/Espace client (espace-client).js` |
| `js/dashboard.js` | `Scripts du site (js)/Tableau de bord (dashboard).js` |
| `js/admin.js` | `Scripts du site (js)/Tableau de bord admin (admin).js` |
| `js/vendor/supabase.js`, `js/vendor/LICENSE-supabase.txt` | `Scripts du site (js)/Bibliothèque externe/Bibliothèque Supabase.js` et `Licence de la bibliothèque Supabase.txt` |
| `supabase/schema.sql` | `Base de données (supabase)/Structure des tables.sql` |
| `supabase/automatisations-make.sql` | `Base de données (supabase)/Fonctions SQL - automatisations Make.sql` |
| `supabase/devis-prospects.sql` | `Base de données (supabase)/Fonctions SQL - devis prospects.sql` |
| `supabase/bilan-et-standard.sql` | `Base de données (supabase)/Fonctions SQL - bilan mensuel et standard.sql` |
| `supabase/rappels-entretien.sql` | `Base de données (supabase)/Fonctions SQL - rappels d'entretien.sql` |
| `supabase/tresorerie-candidatures-marches-avis.sql` | `Base de données (supabase)/Fonctions SQL - trésorerie, candidatures, marchés publics et avis.sql` |
| `supabase/alerte-mauvais-payeurs.sql` | `Base de données (supabase)/Fonctions SQL - alerte mauvais payeurs.sql` |
| `supabase/devis-hors-systeme.sql` | `Base de données (supabase)/Fonctions SQL - devis hors système.sql` |
| `supabase/arret-relances-reponse.sql` | `Base de données (supabase)/Fonctions SQL - arrêt des relances.sql` |
| `supabase/signalement-devis-illisible.sql` | `Base de données (supabase)/Fonctions SQL - signalement des devis illisibles.sql` |
| `supabase/suppressions-admin.sql` | `Base de données (supabase)/Fonctions SQL - suppressions depuis la vue admin.sql` |
| `supabase/liens-acces.sql` | `Base de données (supabase)/Fonctions SQL - liens d'accès à l'espace client.sql` |
| `supabase/functions/lien-acces/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Lien d'accès/index.ts` |
| `supabase/functions/creneaux-visio/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Créneaux de visio/index.ts` |
| `supabase/functions/inviter-client/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Inviter un client/index.ts` |
| `supabase/functions/reserver-visio/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Réserver une visio/index.ts` |
| `.claude/journal-tests.md` | `3 Rapports d'avancement/Journal des tests.md` (dossier Claude, à côté du dossier « 2 Site internet ») |

**Non copiés** : `CLAUDE.md`, `README.md`, `apps-script/`, `.claude/skills/`, `_logos-prototypes/`.

**Jamais dans la copie** : clés d'accès, mots de passe, adresses de webhook (même règle que le `LISEZMOI.md` du dossier Mac).

## Applis installables (PWA)

Seuls `espace-client.html` et `admin.html` sont installables (manifestes `espace-client.webmanifest` et `admin.webmanifest`, `scope` limité à la page). Le site public n'a ni manifeste ni service worker. `sw-appli.js` ne met en cache que `hors-ligne.html` : jamais de données Supabase, de scripts ni de pages de connexion. `js/appli.js` enregistre le service worker et affiche le bandeau « Installer l'appli ».

## Journal de bord

Le fichier `.claude/journal-tests.md` garde l'état des automatisations Make, les tests, les anomalies et les décisions.

- Le lire au début de chaque session qui touche aux automatisations ou au site.
- Y ajouter une entrée datée après chaque test, changement d'état de scénario, incident ou décision importante.
- Relever l'état Make (`scenario_list`, `scenario_execution_list`) avant de mettre à jour la section 1.

## Publication automatique

Après chaque modification demandée par le propriétaire :

1. Vérifier le rendu (page concernée, console sans erreur).
2. Committer avec un message en français et les lignes d'attribution demandées.
3. Pousser la branche de travail : `git push -u origin claude/epic-ramanujan-zm1tl1`.
4. Fusionner dans `main` en fast-forward : `git fetch origin main`, puis `git merge-base --is-ancestor origin/main HEAD`, puis `git push origin HEAD:main`. Ne jamais forcer.
5. Vérifier avec `git ls-remote` que `main` et la branche pointent sur le même commit.

Si la fusion fast-forward n'est pas possible, ne pas forcer : signaler le conflit au propriétaire.

## Règles de contenu

- Ne jamais afficher de tarif, de montant ou de prix fictif sur le site public. Les montants viennent des devis.
- Les placeholders (`contact@exemple.fr`, champs entre crochets des mentions légales) ne sont remplacés qu'à la demande explicite du propriétaire.
- Les textes des offres doivent rester identiques à ceux fournis par le propriétaire.
- L'espace client (`espace-client.html`) est branché sur Supabase (connexion réelle, règles de sécurité par client). Les données fictives ne s'affichent que si Supabase n'est pas configuré. Ne jamais afficher de nom ou de chiffre fictif à un client connecté ni avant sa connexion.

## Automatisations (Supabase + Make) — état et règles

Rien de secret ici : aucune clé, aucun mot de passe, aucune URL de webhook (elles restent dans Make et Supabase).

- **Architecture** : Supabase génère tous les documents (devis, factures, mails) via des fonctions SQL réservées à `service_role`. Les scénarios Make sont minces : déclencheur → appel de la fonction → brouillon ou envoi Gmail → enregistrement du passage. Seul l'identifiant du client change d'une copie à l'autre (module « Client concerné »), plus les connexions Gmail, Agenda et Drive.
- **Modèles « [Modèle] … »** dans Make (17 d'origine, plus « Bilan mensuel chiffré » 9269770 et « Standard – appel manqué » 9269780 créés le 18/12, et « Suivi – rappels d'entretien et de contrats » 9271522 créé le 18/12) : tri des mails, devis (brouillon, détection de l'envoi, relances, remerciement), factures (brouillon, impayés, fournisseurs, export comptable), dossiers (nouveau dossier avec dossier Drive, pièces manquantes, compte rendu, demande d'avis, rappels d'entretien et de contrats), rendez-vous (prise et rappel), point du matin, rapport hebdomadaire.
- **Les 17 modèles restent désactivés tant qu'il n'y a pas de vrai client.** Ne jamais en activer un sur la boîte du propriétaire. Les deux scénarios de prospection du propriétaire (« Prospection continue » et « Prospection – réponses puis relances 7j ») restent actifs et ne sont jamais modifiés.
- **Validation humaine** : les clients ne reçoivent que des brouillons à valider, sauf l'accusé de réception, le point du matin, le rapport hebdomadaire, et deux mails transactionnels : « Questionnaire bien reçu » (déclenché par l'envoi du client lui-même, trigger `questionnaire_recu_mail`) et « Vos automatisations sont en service » (uniquement après clic « Passer en service » du propriétaire).
- **Exception « devis »** (autorisée par le propriétaire) : le devis est préparé après l'appel 1, une fois le compte rendu prêt, puis **soumis à la validation du propriétaire**. Il ne part au prospect qu'après son clic de validation, avec le PDF des CGV (`documents/conditions-generales-de-prestation.pdf`, généré depuis `conditions-generales.html`). Sans validation, rien ne part. Dans `admin.html`, section « Prospects » : compte rendu, « Préparer le devis » (nombre de boîtes mail branchées à saisir, 2 par défaut ; plus de 5 = refusé avec le montant minimum, à établir à la main ; sans engagement par défaut, option 12 mois dont 1 offert cochable), « Valider et envoyer » → `valider_devis_prospect` appelle le scénario Make « Prospect – envoi du devis validé » (9282648, actif, webhook dans `reglages_internes.webhook_devis_prospect`) qui lit `devis_prospect_mail`, fabrique le PDF du devis (Drive → PDF), envoie un mail court avec le devis et les CGV **en PDF joints** (un devis ou une facture est toujours un fichier PDF joint, jamais du texte dans le mail) puis appelle `noter_devis_prospect_envoye` (`supabase/devis-prospects.sql`). Un prospect avec `donnees.test = true` reçoit un objet « [TEST] ».
- **Alertes d'erreur** : chaque modèle envoie un mail en français (automatisation, étape, cause probable, que faire) via `alerte_erreur`, une fois par automatisation et par 30 minutes. Destinataire : `clients.email_alertes`, sinon `clients.email_contact`. Jamais les messages d'erreur bruts de Make.
- **Secrets** : ne jamais envoyer la clé `service_role`, le mot de passe de la base ni celui du compte de test. Ne jamais supprimer les vrais brouillons Gmail du propriétaire (candidatures), seulement mes propres brouillons de test par identifiant.
- **Make** : « Too Many Requests » → attendre environ 70 secondes puis réessayer. Les relevés mesurés : une surveillance sans résultat coûte 0 opération ; un mail trié ≈ 9 ; environ 3 000 à 3 500 opérations par mois pour un client moyen (≈ 3 clients par plan Core).
- **Avant le premier vrai client** : micro-entreprise et mentions légales du site, relecture comptable des mentions de facture, suppression du client et du compte de test, Supabase Pro, chaque client autorise lui-même Gmail, Agenda et Drive. Le détail est dans la checklist d'installation.
- **Fin du pilote** : remettre les données de test à zéro et l'adresse du client fictif (`email_contact`) à une valeur factice.
- **Parcours d'un nouveau client** : devis + conditions générales → paiement par virement → le propriétaire signale le virement reçu (message à Claude ou saisie dans `admin.html`, « Inviter un nouveau client ») : la fonction Edge `inviter-client` (`supabase/functions/inviter-client/index.ts`, déployée sur Supabase) vérifie la session admin, crée le compte, appelle `initialiser_client` (fiche en statut `a_remplir`, 5 automatisations en pause) et envoie l'invitation (lien vers `espace-client.html`). La clé `service_role` reste dans l'environnement Supabase, jamais dans le dépôt ni dans le chat. À sa première connexion, l'espace client affiche le questionnaire (acceptation des conditions générales incluse) au lieu du tableau de bord. L'envoi appelle `soumettre_questionnaire`, qui valide via `configurer_client`, enregistre les réponses (`onboarding_reponses`), passe le client en `recu` et prévient le propriétaire par mail. Le propriétaire met ensuite les automatisations en place dans Make, puis clique « Passer en service » dans `admin.html` (`admin_statut_onboarding`, statut `en_service`). Le client peut corriger ses réponses tant que le statut n'est pas `en_service`.
- **Mails client (transactionnels)** : `mail_client_envoye(client, objet, html)` appelle le scénario Make générique « Notification – client mis en service » via `webhook_mail_client` (table `reglages_internes`). Il est utilisé par le trigger « Questionnaire bien reçu » et par `admin_statut_onboarding(client, 'en_service')` (une seule fois). Le mail de mise en service affiche le GIF animé `img/mise-en-service.gif`, hébergé sur le site : ne pas le renommer ni le supprimer. Envoi best effort : un échec ne bloque jamais l'enregistrement.
- **Invitation et mot de passe oublié** (22/12, `supabase/liens-acces.sql`) : les mails ne passent plus par Supabase (son service intégré est réservé à l'équipe du projet et limité en nombre). `inviter-client` crée le compte puis `envoyer_lien_acces` envoie le mail par `envoyer_mail` (Make), avec un lien `espace-client.html#acces=<jeton>` valable 7 jours (1 heure pour « mot de passe oublié »), réutilisable jusqu'au choix du mot de passe. La page échange le jeton auprès de la fonction Edge `lien-acces`, puis affiche « Créez votre mot de passe ». Inviter à nouveau la même adresse avant sa première connexion renvoie un lien neuf. La vue admin garde la réinitialisation de Supabase (compte du propriétaire).
- **Brouillon** : le questionnaire s'enregistre automatiquement (`sauver_brouillon_questionnaire`, table `onboarding_brouillons`) et se reprend à la reconnexion ; il est effacé à l'envoi.
- **Relance** : tâche `pg_cron` « relance-questionnaire » (tous les jours à 8 h UTC) appelle `relances_questionnaire()` : un client toujours en `a_remplir` 3 jours après son invitation reçoit un mail de relance, une seule fois (`clients.relance_envoyee_le`). C'est une exception aux brouillons, comme les mails transactionnels. La relance devis sera portée par la copie Make du client (délai 3 jours).
- **Journal des actions** : table `journal_admin` (lecture admin seule), alimentée par `journaliser(categorie, client, détail)`. Sources : fiche créée et statut client (trigger `journal_client`), documents (`journal_document`), mails transactionnels envoyés au client (`mail_client_envoye`), relance questionnaire, invitation (fonction Edge). Chaque ligne est aussi envoyée à la feuille Google « fischer. automate – Journal » via le scénario Make « Journal – nouvelle ligne dans la feuille » (webhook dans `reglages_internes.webhook_journal`, texte nettoyé des guillemets et antislash). Le lien de la feuille n'est affiché qu'à l'administrateur (`admin_lien_feuille`). Les conversations Gmail triées par les modèles Make ne sont pas encore journalisées.
- **Sortie de client** : le client demande sa sortie dans « Mes données » (espace client) : `demander_sortie()` enregistre `clients.sortie_demandee_le`, envoie un mail de confirmation avec la date, journalise et prévient le propriétaire. Il peut exporter (`exporter_mes_donnees()`, JSON) et annuler (`annuler_sortie()`) pendant 7 jours. La tâche `pg_cron` « sorties-clients » (tous les jours à 8 h 15 UTC) appelle `executer_sorties()` : 7 jours après la demande, mail de confirmation puis suppression des données et du compte (`auth.users`). Les scénarios Make du client restent à désactiver à la main tant que les copies ne sont pas automatisées ; le journal le rappelle. Le propriétaire peut toujours exporter ou supprimer depuis la fiche de `admin.html` (`exporter_client`, `supprimer_client`, confirmation par le nom exact).
- **Suppression depuis la vue admin** (demande du propriétaire du 22/12, `supabase/suppressions-admin.sql`) : bouton « Supprimer » sur chaque ligne et dans chaque fiche, client ou prospect, toujours avec une fenêtre de confirmation. Client : nom exact à recopier (`supprimer_client`). Prospect : confirmation simple (`supprimer_prospect`), refusée 10 minutes après la validation du devis (envoi en cours). Le compte administrateur n'est jamais supprimable (page et base) : ses droits partiraient avec. Le journal garde une ligne, sans nom ni email pour un prospect. Les scénarios Make et l'agenda ne sont pas touchés.
- **Notification « questionnaire reçu »** : Supabase appelle un webhook Make via `pg_net` (adresse et destinataire dans la table privée `reglages_internes`, jamais dans le dépôt). Le scénario « Notification – questionnaire client reçu » est un scénario du propriétaire, il reste actif (0 opération sans questionnaire, 2 par questionnaire). Ce n'est pas un des 17 modèles.
- **Bilan mensuel** : `bilan_mensuel(client, mois)` (mois précédent par défaut) prépare un mail chiffré : temps gagné (`heures_bloc`), devis relancés et signés après relance (`devis.signe_le`), montants encaissés après relance (`factures.payee_le`), impayés en cours, appels manqués rattrapés, rappels d'entretien et de contrats préparés. Envoyé seul au client comme le rapport hebdomadaire. Modèle Make 9269770, inactif.
- **Standard téléphonique** (décision du propriétaire du 18/12 : inclus dans le bloc « Emails et demandes », pas de bloc à part ; texte du bloc mis à jour sur le site) : Android uniquement (décision du 18/12 : pas d'iPhone) : appel manqué → MacroDroid → `enregistrer_appel_manque` renvoie le texte du SMS → SMS depuis le numéro de l'artisan : « Désolé, je ne suis pas disponible. Quelle est votre demande ? Répondez simplement à ce SMS… » (excuse réglable : `clients.message_absence`) → l'appelant répond par SMS, MacroDroid transmet (type=sms) → Make : Claude classe (urgent, devis, normal), `enregistrer_reponse_sms` accepte seulement les numéros qui ont reçu le SMS dans les 48 h (les autres SMS sont ignorés), un 2e SMS dans les 2 h complète la même demande sans nouvelle alerte, mail à l'artisan. Formulaire Google facultatif (`apps-script/standard-telephonique.gs`, `MESSAGE_EXCUSE` en haut, lien dans `clients.lien_demande_appel`, ajouté au SMS s'il est réglé) → `enregistrer_demande_appel`. Urgent si Claude ou l'appelant dit urgent. Le SMS part sans validation (réponse immédiate à un appel, comme l'accusé de réception). Webhook et clé partagée jamais dans le dépôt. Modèle Make 9269780, inactif.
- **Rappels d'entretien et de contrats** (demande du propriétaire du 18/12 : ajouté au bloc « Suivi et dossiers clients », sans installation facturée à part) : l'artisan tient ses échéances dans une feuille Google « Échéances » (A Client, B Email, C Téléphone, D Objet, E Type Entretien/Contrat, F Prochaine échéance, G Périodicité en mois, H Dernier entretien fait le, I Actif). Chaque matin de semaine, Make lit la feuille → `synchroniser_echeances` (lignes absentes = inactives, jamais supprimées ; échéance suivante = max(F, H + G)) → `preparer_rappels_entretien` : brouillon Gmail au client final (à valider) `clients.rappel_entretien_jours` (30 par défaut) avant l'échéance, un seul par échéance (`noter_rappel_entretien`), et récapitulatif à l'artisan (brouillons prêts, clients sans email à appeler, échéances dépassées de moins de 90 jours, chacune signalée une fois). Table `echeances_entretien`, incluse dans les exports. Le questionnaire demande le lien de la feuille (champ facultatif `clients.feuille_echeances_url`, lien Google Sheets en https uniquement, repris dans le mail « questionnaire reçu ») : le propriétaire le recopie dans le module « Lire la feuille » de la copie Make. Le bilan mensuel compte les rappels préparés dans le mois (`rappels_entretien`, décision du 18/12). Modèle Make 9271522, inactif ; feuille de test « TEST – Échéances d'entretien (client fictif) » dans le Drive du propriétaire.
- **Trésorerie, candidatures, marchés publics, avis** (décision du propriétaire du 18/12, `supabase/tresorerie-candidatures-marches-avis.sql`, sans installation facturée à part) :
  - *Trésorerie à 30 jours* (bloc Facturation en brouillon, affichée dans le point du matin seulement si `clients.briques` contient ce bloc) : `tresorerie_30j` = factures clients en attente dont l'échéance tombe dans 30 jours (encaissements), factures fournisseurs à payer (`clients.delai_fournisseurs_jours`, 30 par défaut) et charges fixes (`charges_recurrentes`, saisies à l'installation via `definir_charges_recurrentes`) ; impayés en retard affichés à part, jamais comptés. Hors solde bancaire.
  - *Réponse aux candidatures* (bloc Emails et demandes) : le tri classe « Candidature » (modèle 9242291, route dédiée) → `reponse_candidature` → accusé de réception automatique (exception aux brouillons, comme l'accusé de réception), une fois par candidat et par 30 jours, mention « réponse automatique ». **Jamais d'entretien proposé ni d'événement Agenda sans le client.** Candidatures listées dans le point du matin.
  - *Veille des marchés publics* (bloc Devis et relances) : modèle 9278399, inactif, chaque lundi 07:00 : `veille_marches_requete` (départements `clients.veille_marches_departements` et mots-clés `clients.veille_marches_mots_cles`, réglés à l'installation) → API ouverte BOAMP (Opendatasoft, sans clé) → `preparer_veille_marches` (nouveaux avis encore ouverts, hors résultats, mémorisés dans `marches_vus`) → résumé envoyé à l'artisan seul.
  - *Réponse aux avis Google* (bloc Suivi et dossiers clients, la demande d'avis 9252075 existait déjà) : modèle 9278411, inactif, déclencheur Google Business Profile (connexion du client à ajouter, « à partir de maintenant ») → `nouvel_avis_google` → Claude rédige → `preparer_reponse_avis` → mail à l'artisan avec la réponse proposée. Rien n'est publié automatiquement.
- **Alerte « mauvais payeurs »** (décision du propriétaire du 18/12, bloc Facturation en brouillon, sans changement de prix, `supabase/alerte-mauvais-payeurs.sql`) : modèle Make 9279695, inactif, chaque lundi 07:15 → `preparer_alerte_payeurs` → mail à l'artisan seul (`email_alertes`, sinon `email_contact`). `profils_payeurs` regroupe les factures clients des 24 derniers mois par client final (email, sinon nom normalisé `nom_normalise`) ; retard = payée ou toujours impayée plus de `clients.tolerance_retard_jours` (7 par défaut) après l'échéance (`delai_paiement_jours`). Signalé si au moins 2 retards et au moins la moitié de ses factures ; devis encore ouverts listés (« pensez à l'acompte ») ; avis Google de 1 ou 2 étoiles sous le même nom mentionné (à vérifier). Une fois par client final (table `payeurs_signales`, incluse dans les exports), de nouveau seulement après un nouveau retard et au plus une fois par mois. **Jamais de message au client final, aucun blocage ni modification de devis : l'artisan décide.**
- **Devis faits hors du système** (accord du propriétaire du 22/12, `supabase/devis-hors-systeme.sql`) : la détection de l'envoi (modèle 9242292, copie 9350820) lit aussi les PDF des mails envoyés → Claude → `enregistrer_devis_pdf` crée le devis en « envoyé », relancé via `liste_devis_a_relancer_pdf` (modèle 9242255, copie 9350821). Un devis établi par une autre entreprise n'est jamais suivi. Dans une copie, le Gmail du client va sur les modules 1 et 10 ; les alertes (7, 15, 18, 20, 33, 35) restent sur celui du propriétaire.
- **Devis mal lus et autres formats** (demande du propriétaire du 22/12, `supabase/signalement-devis-illisible.sql`, modèle 9242292, copie 9350820) : `enregistrer_devis_pdf_signale` prévient l'artisan par mail si le montant ou le nom du client est illisible (jamais deviné) et complète le montant si le devis est renvoyé lisible. Word, Excel, LibreOffice, PowerPoint, RTF, texte, CSV et HTML passent par une conversion Drive (copie temporaire supprimée ; modules 24, 27, 29 et 36 du modèle, sur le Drive du propriétaire) ; PDF, PNG, JPG, WebP et GIF sont lus directement. Tout autre fichier (HEIC, zip…), abîmé ou protégé → `signaler_fichier`, un mail à l'artisan. Vidéos, sons, agendas et cartes de visite ignorés.
- **Arrêt des relances** (demande du propriétaire du 22/12, `supabase/arret-relances-reponse.sql`, modèles 9242292 et 9242255, copies 9350820 et 9350821) : avant chaque relance, Make cherche dans le Gmail du client (modules 17 et 18 des relances, à passer sur le Gmail du client dans chaque copie, comme le module 4) un mail du destinataire reçu après l'envoi (`devis.envoye_le`), un mail d'une autre adresse avec le numéro du devis en objet, l'étiquette Gmail « Stop relance » (posée par l'artisan sur un mail envoyé à ce client : réponse par téléphone, SMS, papier) ou un mail rejeté. Un seul signe arrête les relances du devis pour de bon (`decider_relance`, `devis.reponse_le`) et l'écrit dans l'activité. Les réponses automatiques d'absence ne comptent pas. En cas d'erreur de recherche, aucune relance ce jour-là. À l'installation, créer l'étiquette « Stop relance » dans le Gmail du client. Écart minimum entre deux relances d'un même devis : `p_ecart` jours (4, module 2 du modèle 9242255 et de la copie 9350821).
- **Règles de la page questionnaire** : aucun prix ni montant dans les textes, aucune donnée fictive, jamais de secret dans `espace-client.js` (seule la clé publique « anon » y figure).
