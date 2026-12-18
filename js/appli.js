/* Appli installable (PWA) : chargé seulement par espace-client.html et admin.html, jamais par le site public.
   1. Enregistre le service worker pour la page en cours uniquement (périmètre limité à cette page).
   2. Affiche un bandeau discret « Installer l'appli » : bouton natif sur Android et ordinateur (Chrome, Edge),
      mode d'emploi en une ligne sur iPhone et iPad. Masqué une fois installé ou fermé. */
(function () {
  'use strict';

  var chemin = window.location.pathname;
  var page = /admin(\.html)?$/.test(chemin) ? 'admin.html'
    : /espace-client(\.html)?$/.test(chemin) ? 'espace-client.html' : null;
  if (!page) return;

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw-appli.js', { scope: page }).catch(function () {});
    });
  }

  var CLE = 'appli-installation-masquee';
  var installee = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (installee) return;
  try { if (window.localStorage.getItem(CLE)) return; } catch (e) { /* stockage indisponible : on continue */ }

  var invite = null;
  var bandeau = null;

  function masquer(definitif) {
    if (bandeau) { bandeau.remove(); bandeau = null; document.body.classList.remove('avec-bandeau-appli'); }
    if (definitif) { try { window.localStorage.setItem(CLE, '1'); } catch (e) { /* rien */ } }
  }

  function afficher(mode) {
    if (bandeau) return;
    bandeau = document.createElement('div');
    bandeau.className = 'appli-bandeau';
    bandeau.setAttribute('role', 'region');
    bandeau.setAttribute('aria-label', "Installer l'appli");

    var texte = document.createElement('p');
    if (mode === 'ios') {
      texte.innerHTML = "Installer l'appli : touchez <strong>Partager</strong> puis <strong>« Sur l'écran d'accueil »</strong>.";
    } else {
      texte.textContent = page === 'admin.html' ? "Ouvrez la vue admin comme une appli." : "Ouvrez votre espace comme une appli.";
    }
    bandeau.appendChild(texte);

    if (mode === 'natif') {
      var ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'appli-installer';
      ok.textContent = "Installer l'appli";
      ok.addEventListener('click', function () {
        if (!invite) return;
        invite.prompt();
        invite.userChoice.then(function (choix) {
          invite = null;
          masquer(choix && choix.outcome === 'accepted');
        });
      });
      bandeau.appendChild(ok);
    }

    var fermer = document.createElement('button');
    fermer.type = 'button';
    fermer.className = 'appli-fermer';
    fermer.setAttribute('aria-label', 'Fermer, ne plus proposer');
    fermer.textContent = '×';
    fermer.addEventListener('click', function () { masquer(true); });
    bandeau.appendChild(fermer);

    document.body.appendChild(bandeau);
    document.body.classList.add('avec-bandeau-appli');
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    invite = e;
    afficher('natif');
  });
  window.addEventListener('appinstalled', function () { masquer(true); });

  var ua = window.navigator.userAgent;
  var ios = /iPhone|iPad|iPod/.test(ua) || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  if (ios) {
    var lancer = function () { afficher('ios'); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lancer); else lancer();
  }
})();
