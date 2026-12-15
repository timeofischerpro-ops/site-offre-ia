# site-offre-ia

Site vitrine de mon offre d'automatisation IA. HTML/CSS/JS statique, sans framework, sans cookie, sans ressource externe.

## Structure

```
index.html            Accueil, configurateur d'offre (6 briques), méthode, FAQ, formulaire de devis
mentions-legales.html Mentions légales
confidentialite.html  Politique de confidentialité (RGPD)
css/style.css         Styles
js/main.js            Configurateur, récapitulatif, envoi du formulaire
```

## Lancer en local

Ouvrir `index.html` dans le navigateur, ou :

```bash
python3 -m http.server 8000
```

## À faire avant mise en ligne

1. **Remplacer les placeholders** (`Votre Marque`, `contact@exemple.fr`, blocs entre crochets `[ ... ]`) dans :
   - `index.html` : nom de marque, email de secours du formulaire (`action="mailto:..."`)
   - `mentions-legales.html` : éditeur, SIREN/SIRET, hébergeur, directeur de publication, médiateur
   - `confidentialite.html` : responsable du traitement, liste des outils destinataires, email de contact
   - `js/main.js` : `CONFIG.contactEmail`
2. **Ajuster les prix mensuels** : chaque brique a un prix fixe dans l'attribut `data-price` de sa carte (`index.html`, en euros par mois). Ce sont des exemples, à valider.
3. **Relier le formulaire à un outil de réception** : renseigner `CONFIG.endpoint` dans `js/main.js` avec l'URL d'un webhook (Make, Formspree, Netlify Forms, Brevo…). Tant que `endpoint` est vide, le formulaire ouvre la messagerie avec la demande pré-remplie.
4. **Vérifier les mentions légales** avec un professionnel du droit si besoin, puis publier sur un hébergement en HTTPS.

## Points de conformité couverts

- Mentions légales (LCEN) et politique de confidentialité (RGPD, art. 13).
- Case de consentement non cochée par défaut et obligatoire pour envoyer la demande.
- Champ anti-spam invisible (honeypot), sans captcha tiers.
- Aucun cookie, aucun script tiers, polices système : pas de bandeau cookies nécessaire tant que ça reste vrai. Si vous ajoutez Google Analytics, Meta Pixel ou une police web externe, il faudra un bandeau et une mise à jour de la politique.
- Pages légales en `noindex`.
