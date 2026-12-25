# Journal de bord – automatisations et site

À lire avant de toucher aux automatisations ou au site. Le détail est rangé par sujet : ouvrir seulement le fichier utile.
Après chaque test, changement d'état de scénario, incident ou décision : ajouter une entrée datée, en haut du fichier du sujet, et mettre à jour ci-dessous l'état ou les anomalies s'ils changent. Heures en UTC (Paris = UTC+1 en hiver).

| Sujet | Fichier dans `.claude/journal/` |
|---|---|
| Scénarios et modèles Make : numéros, déclencheurs, relevés | `modeles-make.md` |
| Devis, factures, relances | `devis-et-relances.md` |
| Onglets de l'espace client, envoi automatique, chatbots | `espace-client-et-chatbots.md` |
| Fiches de paie | `fiches-de-paie.md` |
| Emails, standard, entretien, trésorerie, impayés, marchés publics, avis | `emails-suivi-facturation.md` |
| Outlook, Orange et autres boîtes | `messageries.md` |
| Prospects, invitations, suppressions, vue admin | `prospects-clients-admin.md` |
| Offre et prix | `offre-et-prix.md` |
| Site public et apparence | `site.md` |
| Vérifications générales, sécurité, débuts | `verifications-et-securite.md` |

## État Make

**Environnement** : zone `eu1`, organisation « My Organization ». Tous les scénarios sont dans l'espace privé « timeo's space » (id équipe `4006899`). L'équipe « My Team » (`4006898`) n'a aucun scénario.

**Relevé du 25/12/2026, vers 11 h 40 UTC** : 10 scénarios actifs : 9282648, 9257627, 9254839, 9254541 et les six copies « test programme » des onglets de l'espace client (9358160, 9358957, 9358958, 9358959, 9358961, 9358962). Tout le reste est éteint, y compris les deux scénarios de prospection, en pause à la demande du propriétaire jusqu'au 04/01/2027.

## Anomalies ouvertes

1. **Webhooks Make sans authentification.** Quiconque connaît l'adresse d'un webhook peut déclencher le scénario. Le scénario générique « Notification – client mis en service » relaie n'importe quel mail depuis la boîte Gmail du propriétaire. À protéger (clé d'API Make sur les webhooks) avant le premier client.
2. **Protection des mots de passe divulgués désactivée** (Supabase Auth). À activer dans le tableau de bord. (À faire par le propriétaire.)
3. **Dépôt en retard sur la production** : la base compte 20 tables et 90 fonctions ; `supabase/*.sql` n'en décrit que 6 et une dizaine. Le dépôt n'est donc pas une sauvegarde. Le dépôt étant public, un export complet (qui contient la grille de tarifs) doit rester hors dépôt ou être validé par le propriétaire.
4. **Données de test du client fictif** (28 devis, 30 factures, 19 dossiers) : à purger avec le client de test avant le premier vrai client (checklist).
5. Mineur : nom accessible du lien du logo différent du texte visible (axe `label-content-name-mismatch`).
6. Supprimer les 2 événements d'agenda de test du 17/12.
7. **Copie Make remplacée** : l'onglet du client garde l'adresse de l'ancienne copie. Correctif prêt et testé, à appliquer après confirmation du propriétaire (`verifications-et-securite.md`, 25/12). D'ici là, ne pas remplacer une copie reliée à un onglet.

*Ce journal ne contient que ce qui est vérifiable dans Make et dans git. Les tests faits hors Make (mail reçu, rendu du site) n'y figurent que s'ils sont notés par le propriétaire.*
