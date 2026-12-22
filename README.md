# site-offre-ia

Site vitrine et espace client de l'offre d'automatisation IA pour artisans et TPE (fischer. automate).
HTML/CSS/JS statique, sans framework, publié par GitHub Pages. Aucun cookie de suivi, polices auto-hébergées.
Les données de l'espace client sont dans Supabase (règles de sécurité par client) ; les automatisations tournent dans Make.

Aucun tarif n'est affiché sur le site : tous les montants viennent des devis.

## Pages

```
index.html                 Accueil : démonstration, blocs, configurateur, comprendre le prix, méthode,
                           garde-fous (dont la garantie du bloc Devis et relances), FAQ, formulaire de demande
espace-client.html         Espace client : connexion, invitation, mot de passe oublié, questionnaire de démarrage,
                           tableau de bord, « Mes données » (export, demande de sortie)
admin.html                 Vue admin (non liée depuis le site) : clients, invitations, blocs, devis, mise en service, journal
conditions-generales.html  Conditions générales de prestation (source du PDF documents/conditions-generales-de-prestation.pdf)
mentions-legales.html      Mentions légales (à compléter à la création de l'entreprise)
confidentialite.html       Politique de confidentialité
documents-legaux.html      Les trois documents réunis, à joindre aux devis (doit rester identique aux trois pages)
404.html                   Page introuvable
```

## Scripts et styles

```
js/main.js                 Menu, démonstration, configurateur, formulaire (Formspree) et réservation de l'appel 1 (Calendly)
js/espace-client.js        Espace client branché sur Supabase (clé publique « anon » seulement)
js/admin.js                Vue admin
js/dashboard.js            Graphiques de l'aperçu de l'espace client
js/vendor/                 Bibliothèque Supabase (licence MIT)
css/style.css, css/dashboard.css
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
supabase/rappels-entretien.sql         Rappels d'entretien annuel et d'échéances de contrats (bloc Suivi)
supabase/tresorerie-candidatures-marches-avis.sql  Trésorerie à 30 jours, réponse aux candidatures, veille BOAMP, réponse aux avis Google
supabase/alerte-mauvais-payeurs.sql    Alerte « mauvais payeurs » à l'artisan (bloc Facturation)
supabase/formulaire-devis.sql          Onglet « Devis » de l'espace client
supabase/formulaires-espace-client.sql Onglets facture, devis signé, rendez-vous, dossier, compte rendu
supabase/suivi-espace-client.sql       Boutons : facture payée, pièce reçue, dossier terminé
supabase/fiches-de-paie.sql            Onglet « Fiche de paie » : salariés et fiches, lisibles du client seul
supabase/functions/                    Fonctions Edge : creneaux-visio, reserver-visio, inviter-client
```

Ces fichiers ne contiennent qu'une partie des fonctions en production : la base fait foi. Ils ne contiennent ni clé, ni adresse de webhook, ni donnée.
Les adresses de webhook et l'adresse d'administration sont dans la table privée `reglages_internes`, jamais dans le dépôt.

## Automatisations (Make)

Modèles « [Modèle] … », tous inactifs tant qu'il n'y a pas de vrai client : tri des mails, devis et relances, factures, dossiers clients, rendez-vous, point du matin, rapport hebdomadaire, bilan mensuel chiffré (le 1er du mois), standard téléphonique, veille des marchés publics (BOAMP, le lundi), alerte sur les clients qui paient souvent en retard (le lundi, à l'artisan seul) et brouillon de réponse aux avis Google. Le point du matin inclut la trésorerie à 30 jours et les candidatures reçues (accusé de réception automatique, jamais d'entretien fixé sans le client).

Standard téléphonique (inclus dans le bloc « Emails et demandes », téléphone Android uniquement) : après un appel manqué, l'appli MacroDroid envoie depuis le numéro de l'artisan le SMS « Désolé, je ne suis pas disponible. Quelle est votre demande ? ». L'appelant répond par SMS, Claude classe la demande (urgent, devis, à rappeler) et l'artisan reçoit une alerte par mail. Le formulaire Google `apps-script/standard-telephonique.gs` est facultatif.

Chaque installation comprend une formation d'une heure (prise en main, exercices, fiche mémo).

## Lancer en local

```bash
python3 -m http.server 8000
```

Puis ouvrir http://localhost:8000/. Le formulaire, les créneaux et l'espace client appellent les services en ligne.

## Publication

GitHub Pages publie la branche `claude/epic-ramanujan-zm1tl1`. `main` et cette branche avancent ensemble en fast-forward (voir `CLAUDE.md`).

## Suivi

`.claude/journal-tests.md` garde l'état des automatisations, les tests, les anomalies et les décisions.

## Conformité couverte

- Mentions légales (LCEN), politique de confidentialité (RGPD, art. 13), conditions générales (art. L. 441-1 du Code de commerce).
- Cases de consentement non cochées par défaut, champ anti-robots invisible, sans captcha tiers.
- Aucun cookie de suivi ni outil de mesure d'audience : seule la session de connexion à l'espace client est enregistrée.
- Pages légales et espace client en `noindex`.
