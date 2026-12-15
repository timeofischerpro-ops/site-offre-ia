# site-offre-ia

Site vitrine de mon offre d'automatisation IA. HTML/CSS/JS statique, sans framework, sans cookie, sans ressource externe (polices auto-hébergées).

## Structure

```
index.html                 Accueil : console animée, grille bento, configurateur (7 briques), prix, méthode, garde-fous, FAQ, devis
espace-client.html         Maquette de l'espace client (données fictives, noindex)
mentions-legales.html      Mentions légales
confidentialite.html       Politique de confidentialité (RGPD)
conditions-generales.html  Conditions générales de prestation (modèle à compléter)
404.html                   Page introuvable (GitHub Pages)
css/style.css              Styles du site
css/dashboard.css          Styles de l'espace client
js/main.js                 Menu, démo animée, configurateur, formulaire
js/dashboard.js            Graphiques et calculateur de l'espace client
fonts/                     Funnel Display et Funnel Sans (licence OFL)
img/                       Favicon, icônes, image de partage (og-image.png)
site.webmanifest, robots.txt, sitemap.xml
```

## Lancer en local

Ouvrir `index.html` dans le navigateur, ou :

```bash
python3 -m http.server 8000
```

## À faire avant mise en ligne

1. **Remplacer les placeholders** (`Votre Marque`, `contact@exemple.fr`, blocs entre crochets `[ ... ]`) dans :
   - `index.html` : nom de marque, email de secours du formulaire (`action="mailto:..."`)
   - `mentions-legales.html` : éditeur, SIREN/SIRET, hébergeur (GitHub Pages : GitHub, Inc.), directeur de publication, médiateur
   - `confidentialite.html` : responsable du traitement, liste des outils destinataires, email de contact
   - `js/main.js` : `CONFIG.contactEmail`
2. **Compléter les conditions générales** (`conditions-generales.html`) : durée de validité des devis, modalités de paiement, engagement et préavis de l'abonnement, propriété des livrables. À faire valider.
3. **Relier le formulaire à un outil de réception** : renseigner `CONFIG.endpoint` dans `js/main.js` avec l'URL d'un webhook (Make, Formspree, Netlify Forms, Brevo…). Tant que `endpoint` est vide, le formulaire ouvre la messagerie avec la demande pré-remplie.
4. **Vérifier les mentions légales** avec un professionnel du droit si besoin, puis publier sur un hébergement en HTTPS.

## Points de conformité couverts

- Mentions légales (LCEN) et politique de confidentialité (RGPD, art. 13).
- Case de consentement non cochée par défaut et obligatoire pour envoyer la demande.
- Champ anti-spam invisible (honeypot), sans captcha tiers.
- Aucun cookie, aucun script tiers, polices hébergées sur le site : pas de bandeau cookies nécessaire tant que ça reste vrai. Si vous ajoutez Google Analytics, Meta Pixel ou une police web externe, il faudra un bandeau et une mise à jour de la politique.
- Conditions générales de prestation communicables aux clients professionnels (art. L. 441-1 du Code de commerce).
- Pages légales en `noindex`.
