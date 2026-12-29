# Pages privées : applis installables, sécurité, limites

## Applis installables (PWA)

Seuls `espace-client.html` et `admin.html` sont installables (manifestes `espace-client.webmanifest` et `admin.webmanifest`, `scope` limité à la page). Le site public n'a ni manifeste ni service worker. `sw-appli.js` ne met en cache que `hors-ligne.html` : jamais de données Supabase, de scripts ni de pages de connexion. `js/appli.js` enregistre le service worker et affiche le bandeau « Installer l'appli ».

## Sécurité des pages privées

`espace-client.html` et `admin.html` portent une politique de sécurité (CSP, balise `meta`) : scripts du site seulement, connexions vers Supabase seulement. Donc aucun script ni gestionnaire `onclick=` écrit dans le HTML, et tout nouveau service externe s'ajoute à la balise.

**Base et abus** (23/12, `supabase/limites-usage.sql`, `supabase/droits-minimaux.sql`) :
- Droits : le visiteur n'a aucun droit sur les tables ; le client connecté lit seulement, sauf `paie_*`. Une nouvelle table lue par le site doit donner son droit (`grant select … to authenticated`) en plus de ses règles RLS.
- Limites par jour (`compter_usage`, table `usages_jour`, empreintes seulement) : réservation de visio 2 par email, 4 par connexion, 12 au total ; demande de sortie 3 et questionnaire 6 par client. Si le compteur tombe en panne, la réservation passe.
- Tout texte envoyé à une feuille Google passe par `texte_feuille` (jamais lu comme une formule).

## Adresse du site

`https://fischer-automate.fr/` depuis le 29/12/2026 (OVH, renouvellement annuel). `www` et l'ancienne adresse `timeofischerpro-ops.github.io/site-offre-ia/` redirigent vers elle, grâce au fichier `CNAME` à la racine : ne jamais le retirer. Zone DNS chez OVH : quatre `A` et le `CNAME` `www` vers GitHub ; les `MX` et le `TXT` SPF servent à la boîte mail Zimbra.
- Une nouvelle fonction Edge appelée par le site reprend `ORIGINES` et `avecOrigine` des fonctions existantes.
- Un lien ou une image dans un mail part de `https://fischer-automate.fr/`, jamais de l'adresse GitHub.

## Numéro de version des fichiers

Les navigateurs gardent CSS et JS environ 10 minutes. À chaque changement d'un fichier de `css/` ou `js/`, changer `?v=…` dans toutes les pages HTML, privées comprises (hors `js/vendor/`). `js/fiche-paie.js` transmet son numéro aux fichiers qu'il charge.
