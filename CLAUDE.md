# Consignes pour Claude — site-offre-ia

Site HTML/CSS/JS sans framework, publié par GitHub Pages. L'espace client et la vue admin lisent Supabase ; les automatisations tournent dans Make.

Ce fichier garde les règles valables partout. Le détail de chaque sujet est dans `.claude/consignes/` : **avant de modifier un sujet du tableau, lire son fichier.**

| Avant de toucher à… | Lire |
|---|---|
| Devis : détection de l'envoi, lecture des PDF, relances, versions, refus | `.claude/consignes/devis.md` |
| Onglets de l'espace client, lignes et mentions des devis et factures, envoi automatique | `.claude/consignes/espace-client-onglets.md` |
| Tri des mails, standard téléphonique, entretien, trésorerie, candidatures, marchés publics, avis, impayés, mauvais payeurs, bilan mensuel | `.claude/consignes/emails-suivi-facturation.md` |
| Prospects et envoi du devis, invitation, questionnaire, mails au client, journal des actions, sortie, suppression | `.claude/consignes/parcours-client.md` |
| Interrupteurs de la vue admin, noms des copies Make, blocs vendus, barème | `.claude/consignes/interrupteurs-et-tarifs.md` |
| Outlook, Orange et autres boîtes ; textes qui parlent de Gmail | `.claude/consignes/messageries.md` |
| Fiches de paie | `.claude/consignes/fiches-de-paie.md` |
| Chatbots | `.claude/consignes/chatbots.md` |
| Scénarios Make, alertes d'erreur, fonctions et fichiers SQL | `.claude/consignes/make-et-sql.md` |
| Droits de la base, limites d'usage, applis installables | `.claude/consignes/pages-privees.md` |
| Copie sur le Mac | `.claude/consignes/copie-mac.md` |

Une nouvelle règle propre à un sujet va dans son fichier, pas ici. Remplacer l'ancienne règle au lieu d'ajouter une correction à la suite.

## Activité (résumé)

- **Métier** : automatisation IA sur mesure pour artisans et TPE, en micro-entreprise. Le propriétaire installe et documente, le client garde ses outils habituels.
- **Cible** : artisans et petites entreprises. Un métier d'entrée reste à choisir (non décidé à ce jour).
- **Offres** (3 blocs depuis le 24/12, textes du site à reprendre tels quels) : « Devis et relances », « Emails et suivi » (emails, demandes, rendez-vous et dossiers clients réunis), « Facturation en brouillon » (fiches de paie comprises) ; ou une seule automatisation, au choix parmi toutes (précision du propriétaire du 24/12, 16 h 08) ; et l'offre sur mesure. Le point du matin et le rapport hebdomadaire sont inclus dans l'abonnement.
- **Parcours** : diagnostic offert (appel et rapport écrit) → devis clair avant tout démarrage (abonnement, installation comprise) → virement du premier mois → invitation à l'espace client → questionnaire → mise en service (formation d'une heure incluse à l'installation) → suivi (point du matin, rapport hebdomadaire, bilan mensuel chiffré).
- **Principe commercial** (décisions du propriétaire du 24/12/2026) : aucun tarif affiché sur le site, sauf une mention en petit (sous les trois blocs) : « À partir de 79 € par mois et jusqu'à 2 000 € selon vos besoins. » (sa demande du 24/12, 15 h 59), rien à y sélectionner, tous les montants viennent des devis (table privée `tarifs`, jamais dans ce dépôt public). Barème : (outils + blocs) × coefficient de volume, puis un supplément par adresse mail au-delà de la première, sans coefficient. Trois blocs au même prix, ou une ou plusieurs automatisations seules, au choix parmi toutes ; si celles d'un même bloc coûtent autant ou plus que lui, le devis passe au bloc complet. Trois volumes par mois (petit, moyen, gros), mesurés en emails reçus et en devis et factures ; gros = sur mesure, avec un minimum. Installation comprise (seul le branchement des adresses en plus se paie, une fois), premier mois payé à la commande, **sans engagement** (option 12 mois dont 1 offert), **aucune garantie de résultat ni remboursement** ; les 30 jours de corrections restent. 1 boîte mail comprise, supplément par boîte en plus (branchement et abonnement), sur mesure au-delà de 5. Les étapes sensibles restent validées par le propriétaire.
- **Prospection** : les deux scénarios Make de candidature du propriétaire (« Prospection continue » 9199952 et « Prospection – réponses puis relances 7j » 9200166) et 9199377 ne sont jamais modifiés, allumés ni éteints sans son accord. Ils sont en pause à sa demande jusqu'au 04/01/2027 : ce n'est pas une panne.
- **Stade** : pilote, pas encore de client réel. Avant le premier client, voir la checklist.

**Business plan complet** (marché, chiffres, objectifs, financement) : non présent dans le dépôt, car `CLAUDE.md` et `README.md` sont publics sur GitHub Pages. Il est rangé hors dépôt (dossier Mac « 1 Business plan »). Ne jamais y mettre de chiffres financiers ni de données personnelles.

## Règles de contenu

- Ne jamais afficher de tarif, de montant ou de prix fictif sur le site public, sauf la fourchette « À partir de 79 € par mois et jusqu'à 2 000 € selon vos besoins. » demandée par le propriétaire (aussi connue du chatbot : changer les deux ensemble). Les montants viennent des devis.
- Les placeholders (`contact@exemple.fr`, champs entre crochets des mentions légales) ne sont remplacés qu'à la demande explicite du propriétaire.
- Les textes des offres doivent rester identiques à ceux fournis par le propriétaire.
- L'espace client (`espace-client.html`) est branché sur Supabase (connexion réelle, règles de sécurité par client). Les données fictives ne s'affichent que si Supabase n'est pas configuré. Ne jamais afficher de nom ou de chiffre fictif à un client connecté ni avant sa connexion.

## Automatisations : règles communes

Rien de secret ici : aucune clé, aucun mot de passe, aucune URL de webhook (elles restent dans Make et Supabase).

- **Architecture** : Supabase génère tous les documents (devis, factures, mails) via des fonctions SQL réservées à `service_role`. Les scénarios Make sont minces : déclencheur → appel de la fonction → brouillon ou envoi Gmail → enregistrement du passage. Seul l'identifiant du client change d'une copie à l'autre (module « Client concerné »), plus les connexions Gmail, Agenda et Drive.
- **Les modèles « [Modèle] … » restent désactivés tant qu'il n'y a pas de vrai client.** Ne jamais en activer un sur la boîte du propriétaire.
- **Validation humaine** : les clients ne reçoivent que des brouillons à valider, sauf l'accusé de réception, le point du matin, le rapport hebdomadaire, et deux mails transactionnels : « Questionnaire bien reçu » (déclenché par l'envoi du client lui-même, trigger `questionnaire_recu_mail`) et « Vos automatisations sont en service » (uniquement après clic « Passer en service » du propriétaire). Autre exception, sur demande signée du client et validée par le propriétaire : l'envoi automatique (`.claude/consignes/espace-client-onglets.md`). Les autres exceptions (candidatures, SMS du standard, relance du questionnaire, bilan mensuel) sont dans le fichier de chaque sujet.
- **Secrets** : ne jamais envoyer la clé `service_role`, le mot de passe de la base ni celui du compte de test. Ne jamais supprimer les vrais brouillons Gmail du propriétaire (candidatures), seulement mes propres brouillons de test par identifiant.
- **Avant le premier vrai client** : micro-entreprise et mentions légales du site, relecture comptable des mentions de facture, suppression du client et du compte de test, Supabase Pro, chaque client autorise lui-même Gmail, Agenda et Drive. Le détail est dans la checklist d'installation.
- **Fin du pilote** : remettre les données de test à zéro et l'adresse du client fictif (`email_contact`) à une valeur factice.

## Pages privées

`espace-client.html` et `admin.html` portent une politique de sécurité (CSP, balise `meta`) : scripts du site seulement, connexions vers Supabase seulement. Donc aucun script ni gestionnaire `onclick=` écrit dans le HTML, et tout nouveau service externe s'ajoute à la balise.

## Copie sur le Mac

Après chaque modification poussée sur `main`, copier sur le Mac, sans attendre une demande, les fichiers concernés. Dossier, noms et méthode : `.claude/consignes/copie-mac.md`.

## Journal de bord

Le fichier `.claude/journal-tests.md` garde l'état des automatisations Make, les tests, les anomalies et les décisions.

- Avant de toucher aux automatisations ou au site : lire les sections 1 et 2 et les entrées récentes en haut de la section 3, puis chercher le sujet avec `grep`. Ne pas charger tout le fichier.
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
