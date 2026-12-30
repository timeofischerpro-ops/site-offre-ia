# Copie sur le Mac

Le propriétaire garde une copie du site sur son Mac : `/Users/timeofischer/Desktop/Claude doc/Projet intelligence artificielle/2 Site internet/`. Ce n'est pas un dépôt git. Claude la met à jour en copiant les fichiers, sans passer par git.

**Quand** : après chaque modification d'un fichier de la table ci-dessous, une fois le commit poussé sur `main`. Le propriétaire a demandé cette mise à jour automatique, il n'y a pas besoin de le redemander.

**Comment** :
1. Copier le fichier tel qu'il est dans `main`, sous le nom Mac indiqué.
2. Vérifier par somme md5 que la copie est identique à celle de `main`.
3. Si un fichier est ajouté ou retiré de la table, mettre à jour le `LISEZMOI.md` du dossier Mac.

| Fichier du dépôt | Nom dans le dossier Mac (`2 Site internet/`) |
|---|---|
| `index.html`, `admin.html`, `espace-client.html`, `conditions-generales.html`, `confidentialite.html`, `documents-legaux.html`, `mentions-legales.html`, `robots.txt`, `sitemap.xml`, `site.webmanifest`, `favicon.ico` | même nom |
| `404.html` | `Page introuvable (404).html` |
| `espace-client.webmanifest`, `admin.webmanifest`, `sw-appli.js`, `hors-ligne.html` | même nom (applis installables, voir `js/appli.js`) |
| `css/appli.css` | `Mise en forme (css)/Mise en forme du bandeau d'installation.css` |
| `js/appli.js` | `Scripts du site (js)/Appli installable (appli).js` |
| `css/chatbot.css` | `Mise en forme (css)/Mise en forme du chatbot.css` |
| `js/chatbot.js` | `Scripts du site (js)/Chatbot (chatbot).js` |
| `css/style.css` | `Mise en forme (css)/Mise en forme du site.css` |
| `css/site-verre.css` | `Mise en forme (css)/Mise en forme verre (site public).css` |
| `css/dashboard.css` | `Mise en forme (css)/Mise en forme du tableau de bord.css` |
| `css/admin.css` | `Mise en forme (css)/Mise en forme de la vue admin.css` |
| `css/espace-client.css` | `Mise en forme (css)/Mise en forme de l'espace client.css` |
| `fonts/caveat-600.woff2`, `fonts/funnel-display.woff2`, `fonts/funnel-sans.woff2`, `fonts/OFL.txt`, `fonts/OFL-caveat.txt` | `Polices/` (même nom) |
| `img/*` | `Images du site/` (même nom ; ne pas renommer `mise-en-service.gif` ; inclut les icônes `appli-*.png` ; `img/petit/` : versions téléphone des images, à refaire en même temps que les grandes) |
| `videos/offre-3d-marc-et-claude.mp4`, `videos/offre-3d-marc-et-claude.vtt` | `Vidéos du site/` (même nom ; vidéo « L'offre en 2 minutes » de l'accueil et ses sous-titres) |
| `videos/offre-marc-et-claude.mp4`, `videos/offre-marc-et-claude.vtt` | `Vidéos du site/` (même nom ; version longue de 3 min 20, en lien sous la vidéo de l'accueil) |
| `documents/conditions-generales-de-prestation.pdf` | `Documents PDF (CGV)/conditions-generales-de-prestation.pdf` |
| `css/liquid-glass.css` | `Mise en forme (css)/Mise en forme liquid glass (espace client et admin).css` |
| `js/ville-3d.js` | `Scripts du site (js)/Vue 3D ville des clients (ville-3d).js` |
| `css/ville-3d.css` | `Mise en forme (css)/Mise en forme de la ville des clients (admin).css` |
| `js/bureau-3d.js` | `Scripts du site (js)/Vue 3D du bureau (bureau-3d).js` |
| `css/bureau-3d.css` | `Mise en forme (css)/Mise en forme de la vue 3D du bureau.css` |
| `js/vendor/three-bureau.min.js`, `js/vendor/LICENSE-three.txt` | `Scripts du site (js)/Bibliothèque externe/Bibliothèque three.js (vue 3D).js` et `Licence de la bibliothèque three.js.txt` |
| `css/fiche-paie.css` | `Mise en forme (css)/Mise en forme des fiches de paie.css` |
| `js/fiche-paie.js` | `Scripts du site (js)/Fiches de paie - questions et corrections (fiche-paie).js` |
| `js/paie-calcul.js` | `Scripts du site (js)/Fiches de paie - calcul (paie-calcul).js` |
| `js/paie-pdf.js` | `Scripts du site (js)/Fiches de paie - PDF (paie-pdf).js` |
| `js/vendor/paie-moteur.min.js`, `js/vendor/LICENSE-paie.txt` | `Scripts du site (js)/Bibliothèque externe/Moteur de paie de l'Urssaf.js` et `Licence du moteur de paie de l'Urssaf.txt` |
| `js/vendor/pdf.min.js`, `js/vendor/LICENSE-pdf.txt` | `Scripts du site (js)/Bibliothèque externe/Bibliothèque jsPDF.js` et `Licence de la bibliothèque jsPDF.txt` |
| `js/main.js` | `Scripts du site (js)/Formulaire et réservation (main).js` |
| `js/espace-client.js` | `Scripts du site (js)/Espace client (espace-client).js` |
| `js/dashboard.js` | `Scripts du site (js)/Tableau de bord (dashboard).js` |
| `js/admin.js` | `Scripts du site (js)/Tableau de bord admin (admin).js` |
| `js/vendor/supabase.js`, `js/vendor/LICENSE-supabase.txt` | `Scripts du site (js)/Bibliothèque externe/Bibliothèque Supabase.js` et `Licence de la bibliothèque Supabase.txt` |
| `supabase/adresse-du-site.sql` | `Base de données (supabase)/Fonctions SQL - adresse du site.sql` |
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
| `supabase/reponses-et-versions-devis.sql` | `Base de données (supabase)/Fonctions SQL - réponses et versions des devis.sql` |
| `supabase/formulaire-devis.sql` | `Base de données (supabase)/Fonctions SQL - formulaire de devis.sql` |
| `supabase/formulaires-espace-client.sql` | `Base de données (supabase)/Fonctions SQL - formulaires de l'espace client.sql` |
| `supabase/suivi-espace-client.sql` | `Base de données (supabase)/Fonctions SQL - boutons de suivi de l'espace client.sql` |
| `supabase/envoi-automatique.sql` | `Base de données (supabase)/Fonctions SQL - envoi automatique.sql` |
| `supabase/brouillons-par-defaut.sql` | `Base de données (supabase)/Fonctions SQL - tout en brouillon par défaut.sql` |
| `supabase/suppressions-admin.sql` | `Base de données (supabase)/Fonctions SQL - suppressions depuis la vue admin.sql` |
| `supabase/fiches-de-paie.sql` | `Base de données (supabase)/Fonctions SQL - fiches de paie.sql` |
| `supabase/correctifs-verification-23-12.sql` | `Base de données (supabase)/Fonctions SQL - correctifs du 23 décembre.sql` |
| `supabase/noreply-et-reponses-impayes.sql` | `Base de données (supabase)/Fonctions SQL - formulaires noreply et réponses aux impayés.sql` |
| `supabase/reprendre-relances.sql` | `Base de données (supabase)/Fonctions SQL - reprise des relances.sql` |
| `supabase/devis-lignes.sql` | `Base de données (supabase)/Fonctions SQL - lignes et mentions des devis et factures.sql` |
| `supabase/devis-refuse-et-alertes-fiables.sql` | `Base de données (supabase)/Fonctions SQL - devis refusé et alertes fiables.sql` |
| `supabase/messageries.sql` | `Base de données (supabase)/Fonctions SQL - autres messageries (Outlook, Orange).sql` |
| `supabase/tarifs-par-bloc.sql` | `Base de données (supabase)/Fonctions SQL - tarifs par bloc.sql` |
| `supabase/devis-identite.sql` | `Base de données (supabase)/Fonctions SQL - identité et mentions du devis.sql` |
| `supabase/liens-acces.sql` | `Base de données (supabase)/Fonctions SQL - liens d'accès à l'espace client.sql` |
| `supabase/functions/lien-acces/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Lien d'accès/index.ts` |
| `supabase/limites-usage.sql` | `Base de données (supabase)/Fonctions SQL - limites d'usage.sql` |
| `supabase/onglets-espace-client.sql` | `Base de données (supabase)/Fonctions SQL - onglets ouverts (vue admin).sql` |
| `supabase/interrupteurs-automatisations.sql` | `Base de données (supabase)/Fonctions SQL - interrupteurs des automatisations (vue admin).sql` |
| `supabase/totaux-en-euros.sql` | `Base de données (supabase)/Fonctions SQL - totaux en euros.sql` |
| `supabase/passage-apres-archivage.sql` | `Base de données (supabase)/Fonctions SQL - heures gagnées après archivage.sql` |
| `supabase/functions/automatisations/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Interrupteurs des automatisations/index.ts` |
| `supabase/droits-minimaux.sql` | `Base de données (supabase)/Droits des tables et fonctions.sql` |
| `supabase/chatbot.sql` | `Base de données (supabase)/Fonctions SQL - chatbot.sql` |
| `supabase/functions/chatbot/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Chatbot/index.ts` |
| `supabase/functions/creneaux-visio/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Créneaux de visio/index.ts` |
| `supabase/functions/inviter-client/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Inviter un client/index.ts` |
| `supabase/functions/reserver-visio/index.ts` | `Base de données (supabase)/Fonctions serveur (Edge)/Réserver une visio/index.ts` |
| `.claude/journal-tests.md` | `3 Rapports d'avancement/Journal des tests.md` (à côté du dossier « 2 Site internet ») |
| `.claude/journal/*.md` | `3 Rapports d'avancement/Journal des tests/` (même nom) |

**Non copiés** : `CNAME`, `CLAUDE.md`, `README.md`, `apps-script/`, `.claude/skills/`, `.claude/consignes/`, `_logos-prototypes/`, `outils/`.

**Jamais dans la copie** : clés d'accès, mots de passe, adresses de webhook (même règle que le `LISEZMOI.md` du dossier Mac).
