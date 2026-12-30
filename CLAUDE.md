# Consignes pour Claude — site-offre-ia

Site HTML/CSS/JS sans framework, publié par GitHub Pages sur https://fischer-automate.fr (domaine chez OVH ; ne jamais retirer le fichier `CNAME`). L'espace client et la vue admin lisent Supabase ; les automatisations tournent dans Make.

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

- **Métier** : automatisation IA sur mesure pour les entreprises, en micro-entreprise. Le propriétaire installe et documente, le client garde ses outils habituels.
- **Cible** : toutes les entreprises. Sur le site public, dire « entreprises », jamais « artisans et TPE » (demande du propriétaire du 26/12). Un métier d'entrée pour la prospection reste à choisir (non décidé à ce jour).
- **Offres** (3 blocs depuis le 24/12, textes du site à reprendre tels quels) : « Devis et relances », « Emails et suivi » (emails, demandes, rendez-vous et dossiers clients réunis), « Facturation en brouillon » (fiches de paie comprises) ; ou une seule automatisation, au choix parmi toutes ; et l'offre sur mesure. Le point du matin et le rapport hebdomadaire sont inclus dans l'abonnement.
- **Parcours** : diagnostic offert (appel et rapport écrit) → devis clair avant tout démarrage (abonnement, installation comprise) → virement du premier mois → invitation à l'espace client → questionnaire → mise en service (formation d'une heure incluse à l'installation) → suivi (point du matin, rapport hebdomadaire, bilan mensuel chiffré).
- **Principe commercial** : aucun montant public hors la fourchette (« Règles de contenu ») ; les montants viennent des devis (table privée `tarifs`, jamais dans ce dépôt public). Installation comprise, premier mois payé à la commande, **sans engagement**, **aucune garantie de résultat ni remboursement**, 30 jours de corrections. Une adresse mail comprise. Barème complet : `.claude/consignes/interrupteurs-et-tarifs.md`.
- **Prospection** : les deux scénarios Make de candidature du propriétaire (« Prospection continue » 9199952 et « Prospection – réponses puis relances 7j » 9200166) et 9199377 ne sont jamais modifiés, allumés ni éteints sans son accord. Ils sont en pause à sa demande jusqu'au 04/01/2027 : ce n'est pas une panne.
- **Stade** : pilote, pas encore de client réel. Avant le premier client, voir la checklist.

**Business plan complet** (marché, chiffres, objectifs, financement) : non présent dans le dépôt, car `CLAUDE.md` et `README.md` sont publics sur GitHub Pages. Il est rangé hors dépôt (dossier Mac « 1 Business plan »). Ne jamais y mettre de chiffres financiers ni de données personnelles.

## Règles de contenu

- Ne jamais afficher de tarif, de montant ou de prix fictif sur le site public, sauf la fourchette « À partir de 79 € par mois et jusqu'à 2 000 € selon vos besoins. » demandée par le propriétaire (aussi connue du chatbot : changer les deux ensemble). Les montants viennent des devis.
- Les placeholders (`contact@exemple.fr`, champs entre crochets des mentions légales) ne sont remplacés qu'à la demande explicite du propriétaire.
- Les textes des offres doivent rester identiques à ceux fournis par le propriétaire.
- L'espace client (`espace-client.html`) est branché sur Supabase (connexion réelle, règles de sécurité par client). La page ne contient plus aucune donnée fictive (retirées le 25/12) : ne pas en remettre. Ne jamais afficher de nom ou de chiffre fictif à un client connecté ni avant sa connexion.

## Automatisations : règles communes

Rien de secret ici : aucune clé, aucun mot de passe, aucune URL de webhook (elles restent dans Make et Supabase).

- **Architecture** : Supabase génère tous les documents (devis, factures, mails) via des fonctions SQL réservées à `service_role`. Les scénarios Make sont minces : déclencheur → appel de la fonction → brouillon ou envoi Gmail → enregistrement du passage. Seul l'identifiant du client change d'une copie à l'autre (module « Client concerné »), plus les connexions Gmail, Agenda et Drive.
- **Les modèles « [Modèle] … » restent désactivés tant qu'il n'y a pas de vrai client.** Ne jamais en activer un sur la boîte du propriétaire.
- **Validation humaine** : tout mail destiné aux clients d'un client arrive d'abord dans ses brouillons, **accusé de réception et réponse aux candidatures compris**, sans délai au bout duquel cela changerait (décision du propriétaire du 30/12). Seule exception chez eux : le SMS qui suit un appel manqué. Partent seuls vers le client lui-même : le point du matin, le rapport hebdomadaire, le bilan mensuel, les alertes, et deux mails transactionnels : « Questionnaire bien reçu » (déclenché par l'envoi du client lui-même, trigger `questionnaire_recu_mail`) et « Vos automatisations sont en service » (uniquement après clic « Passer en service » du propriétaire). L'envoi automatique reste une option éteinte : le propriétaire en parle lui-même pendant ses appels, le client signe, le propriétaire valide (`.claude/consignes/espace-client-onglets.md`). La relance du questionnaire est décrite dans `parcours-client.md`.
- **Secrets** : ne jamais envoyer la clé `service_role`, le mot de passe de la base ni celui du compte de test. Ne jamais supprimer les vrais brouillons Gmail du propriétaire (candidatures), seulement mes propres brouillons de test par identifiant.
- **Skills `founder-*`** : ils écrivent prix, coûts et marges dans `founder/`, ignoré par git car le dépôt est public. Ne jamais le committer ; garder les résultats hors dépôt.
- **Avant le premier vrai client** : micro-entreprise et mentions légales du site, relecture comptable des mentions de facture, suppression du client et du compte de test, Supabase Pro, chaque client autorise lui-même Gmail, Agenda et Drive. Le détail est dans la checklist d'installation.
- **Fin du pilote** : remettre les données de test à zéro et l'adresse du client fictif (`email_contact`) à une valeur factice.

## Pages privées

`espace-client.html` et `admin.html` portent une politique de sécurité (CSP, balise `meta`) : scripts du site seulement, connexions vers Supabase seulement. Donc aucun script ni gestionnaire `onclick=` écrit dans le HTML, et tout nouveau service externe s'ajoute à la balise.

## Copie sur le Mac

Après chaque modification poussée sur `main`, copier sur le Mac, sans attendre une demande, les fichiers concernés. Dossier, noms et méthode : `.claude/consignes/copie-mac.md`.

## Journal de bord

Le fichier `.claude/journal-tests.md` garde l'état des automatisations Make, les anomalies ouvertes et l'index des entrées.

- Avant de toucher aux automatisations ou au site : le lire (il est court), puis ouvrir dans `.claude/journal/` le seul fichier du sujet.
- Ajouter dans ce fichier une entrée datée après chaque test, changement d'état de scénario, incident ou décision importante.
- Relever l'état Make (`scenario_list`, `scenario_execution_list`) avant de mettre à jour « État Make ».

## Publication automatique

Après chaque modification demandée par le propriétaire :

1. Vérifier le rendu (page concernée, console sans erreur).
2. Committer avec un message en français et les lignes d'attribution demandées.
3. Pousser la branche de travail : `git push -u origin claude/epic-ramanujan-zm1tl1`.
4. Fusionner dans `main` en fast-forward : `git fetch origin main`, puis `git merge-base --is-ancestor origin/main HEAD`, puis `git push origin HEAD:main`. Ne jamais forcer.
5. Vérifier avec `git ls-remote` que `main` et la branche pointent sur le même commit.

Si la fusion fast-forward n'est pas possible, ne pas forcer : signaler le conflit au propriétaire.
