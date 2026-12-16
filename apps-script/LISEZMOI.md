# Réception des demandes du site dans un Google Sheet

> Voie non utilisée pour l'instant : le formulaire envoie les demandes à Formspree, par email. Cette application web est une alternative pour recevoir les demandes directement dans le Google Sheet.

Le site est statique : le formulaire envoie ses données à une application web Google Apps Script,
qui ajoute une ligne dans le Google Sheet « Fichier prospects » et prévient par email.
Aucun service tiers (pas de Make), aucune limite de file d'attente.

## Mise en place (5 minutes)

1. Créer un Google Sheet vide nommé « Fichier prospects ».
2. **Extensions > Apps Script**, supprimer le code d'exemple, coller le contenu de `prospects.gs`, enregistrer.
3. Choisir la fonction **autoriser** dans la barre du haut, cliquer **Exécuter**, accepter les autorisations.
   (La fonction **installer** ne sert que pour un classeur vide : elle crée colonnes, listes et Bilan.)
4. **Déployer > Nouveau déploiement > Application Web** :
   - Exécuter en tant que : **moi**
   - Qui a accès : **tout le monde**
5. Copier l'URL qui se termine par `/exec` et la communiquer pour la mettre dans `js/main.js` (`CONFIG.endpoint`).
6. Test : ouvrir l'URL `/exec` dans le navigateur, elle doit afficher `"ok":true`.

## Après une modification du script

**Déployer > Gérer les déploiements > modifier > Nouvelle version.** L'URL reste la même.

## Colonnes

Entreprise, Métier, Ville, Salariés, Cible, Canal, Bloc visé, Statut, Premier contact, Relance,
Douleur identifiée, Notes, Contact, Email, Téléphone. Le statut initial est « Nouveau » et la relance
est fixée au jour ouvré suivant.

## Protections

Champ piège anti-robot, email vérifié, textes tronqués, formules neutralisées, doublons ignorés
pendant 10 minutes.
