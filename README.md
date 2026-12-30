# site-offre-ia

Site vitrine et espace client de l'offre d'automatisation IA pour les entreprises (fischer. automate).
HTML/CSS/JS statique, sans framework, publié par GitHub Pages. Aucun cookie de suivi, polices auto-hébergées.
Les données de l'espace client sont dans Supabase (règles de sécurité par client) ; les automatisations tournent dans Make.

Le site affiche une seule mention de prix, sur l'accueil : une fourchette par mois. Tous les autres montants viennent des devis.

## Pages

```
index.html                 Accueil : démonstration, ce qui est vendu, comprendre le prix, méthode,
                           garde-fous, FAQ, formulaire de demande
espace-client.html         Espace client : connexion, invitation, mot de passe oublié, questionnaire de démarrage,
                           tableau de bord, onglets devis, facture, devis signé, rendez-vous, dossier, compte rendu
                           et fiche de paie, envoi automatique, « Mes données » (export, demande de sortie)
admin.html                 Vue admin (non liée depuis le site) : clients, invitations, blocs, devis, mise en service, journal
conditions-generales.html  Conditions générales de prestation (source du PDF documents/conditions-generales-de-prestation.pdf)
mentions-legales.html      Mentions légales (à compléter à la création de l'entreprise)
confidentialite.html       Politique de confidentialité
documents-legaux.html      Les trois documents réunis, à joindre aux devis (doit rester identique aux trois pages)
404.html                   Page introuvable
hors-ligne.html            Page affichée par les applis installées sans connexion
```

## Scripts et styles

```
js/main.js                 Menu, démonstration, configurateur, formulaire (Formspree) et réservation de l'appel 1 (Calendly)
js/espace-client.js        Espace client branché sur Supabase (clé publique « anon » seulement)
js/admin.js                Vue admin
js/dashboard.js            Graphiques de l'aperçu de l'espace client
js/chatbot.js              Chatbot de l'accueil et de l'espace client (fonction Edge « chatbot »)
js/fiche-paie.js, js/paie-calcul.js, js/paie-pdf.js  Onglet « Fiche de paie »
js/bureau-3d.js            Vue 3D du bureau (espace client)
js/ville-3d.js             Vue 3D de la ville des clients (vue admin)
js/appli.js, sw-appli.js   Installation de l'espace client et de la vue admin comme applis
js/vendor/                 Supabase, three.js, moteur de paie de l'Urssaf, jsPDF (licences à côté des fichiers)
css/                       style.css (site), une feuille par écran ou outil
fonts/                     Funnel Display, Funnel Sans, Caveat (licence OFL)
img/                       Icônes, image de partage, GIF du mail de mise en service (ne pas renommer)
```

## Fiches de paie

Le calcul se fait dans le navigateur (`js/paie-calcul.js`), avec le moteur officiel de l'Urssaf (`modele-social`, licence MIT) regroupé dans `js/vendor/paie-moteur.min.js`. Outils et tests : `outils/paie/` (`npm ci`, `npm test`, `npm run construire`).

## Supabase

```
supabase/schema.sql                    Premières tables et règles de lecture (historique)
supabase/automatisations-make.sql      Premières fonctions appelées par Make (historique)
supabase/devis-prospects.sql           Devis des prospects après l'appel 1
supabase/bilan-et-standard.sql         Bilan mensuel chiffré et standard téléphonique (appels manqués)
supabase/rappels-entretien.sql         Rappels d'entretien annuel et d'échéances de contrats (bloc Emails et suivi)
supabase/tresorerie-candidatures-marches-avis.sql  Trésorerie à 30 jours, réponse aux candidatures, veille BOAMP, réponse aux avis Google
supabase/alerte-mauvais-payeurs.sql    Alerte « mauvais payeurs » à l'artisan (bloc Facturation)
supabase/formulaire-devis.sql          Onglet « Devis » de l'espace client
supabase/formulaires-espace-client.sql Onglets facture, devis signé, rendez-vous, dossier, compte rendu
supabase/suivi-espace-client.sql       Boutons : facture payée, pièce reçue, dossier terminé
supabase/fiches-de-paie.sql            Onglet « Fiche de paie » : salariés et fiches, lisibles du client seul
supabase/envoi-automatique.sql         Envoi automatique au choix du client, après accord signé et validation
supabase/brouillons-par-defaut.sql     Tout en brouillon par défaut, accusé de réception et candidatures compris
supabase/devis-hors-systeme.sql        Suivi des devis faits avec un autre logiciel
supabase/signalement-devis-illisible.sql  Mail à l'artisan quand un devis est illisible
supabase/arret-relances-reponse.sql    Arrêt des relances quand le client répond
supabase/reponses-et-versions-devis.sql  Réponses signalées à l'artisan, nouvelles versions d'un devis
supabase/liens-acces.sql               Liens d'invitation et de mot de passe oublié
supabase/suppressions-admin.sql        Suppression d'un client ou d'un prospect depuis la vue admin
supabase/interrupteurs-automatisations.sql  Vue admin : un interrupteur par automatisation, relié à Make
supabase/totaux-en-euros.sql          Totaux en euros du tableau de bord et des trois rapports
supabase/passage-apres-archivage.sql  Heures gagnées et emails triés : repartent de zéro après un archivage
supabase/chatbot.sql                   Limites, contexte et historique des chatbots
supabase/functions/                    Fonctions Edge : creneaux-visio, reserver-visio, inviter-client, lien-acces, chatbot, automatisations
```

Ces fichiers ne contiennent qu'une partie des fonctions en production : la base fait foi. Ils ne contiennent ni clé, ni adresse de webhook, ni donnée.
Les adresses de webhook et l'adresse d'administration sont dans la table privée `reglages_internes`, jamais dans le dépôt.

## Automatisations (Make)

Modèles « [Modèle] … », tous inactifs tant qu'il n'y a pas de vrai client : tri des mails, devis et relances, factures, dossiers clients, rendez-vous, point du matin, rapport hebdomadaire, bilan mensuel chiffré (le 1er du mois), standard téléphonique, veille des marchés publics (BOAMP, le lundi), rappels d'entretien et de contrats, alerte sur les clients qui paient souvent en retard (le lundi, à l'artisan seul) et brouillon de réponse aux avis Google. Le point du matin inclut la trésorerie à 30 jours et les candidatures reçues (accusé de réception en brouillon, jamais d'entretien fixé sans le client).

Standard téléphonique (inclus dans le bloc « Emails et suivi », téléphone Android uniquement) : après un appel manqué, l'appli MacroDroid envoie depuis le numéro de l'artisan le SMS « Désolé, je ne suis pas disponible. Quelle est votre demande ? ». L'appelant répond par SMS, Claude classe la demande (urgent, devis, à rappeler) et l'artisan reçoit une alerte par mail. Le formulaire Google `apps-script/standard-telephonique.gs` est facultatif.

Chaque installation comprend une formation d'une heure (prise en main, exercices, fiche mémo).

## Lancer en local

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000/. Le formulaire, les créneaux et l'espace client appellent les services en ligne.

## Publication

GitHub Pages publie la branche `claude/epic-ramanujan-zm1tl1`. `main` et cette branche avancent ensemble en fast-forward (voir `CLAUDE.md`).

## Suivi

`CLAUDE.md` donne les règles communes et `.claude/consignes/` le détail par sujet. `.claude/journal-tests.md` (détail par sujet dans `.claude/journal/`) garde l'état des automatisations, les tests, les anomalies et les décisions.

## Conformité couverte

- Mentions légales (LCEN), politique de confidentialité (RGPD, art. 13), conditions générales (art. L. 441-1 du Code de commerce).
- Cases de consentement non cochées par défaut, champ anti-robots invisible, sans captcha tiers.
- Aucun cookie de suivi ni outil de mesure d'audience : le site public n'enregistre rien dans le navigateur ; l'espace client garde la session, le choix de masquer le bandeau d'installation et la page hors ligne.
- Pages légales et espace client en `noindex`.
