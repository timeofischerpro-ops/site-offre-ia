# Consignes pour Claude — site-offre-ia

Site vitrine statique (HTML/CSS/JS, GitHub Pages). Pas de backend.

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
- Les placeholders (« Votre Marque », `contact@exemple.fr`, champs entre crochets des mentions légales) ne sont remplacés qu'à la demande explicite du propriétaire.
- Les textes des offres doivent rester identiques à ceux fournis par le propriétaire.
- L'espace client (`espace-client.html`) reste une maquette à données fictives tant qu'aucun service de connexion n'est en place. Ne pas la présenter comme un espace réel.
