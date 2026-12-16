(function () {
  'use strict';

  /* ------------------------------------------------------------------
     Configuration
     - endpoint : URL qui reçoit la demande en JSON. Par défaut FormSubmit
                  (envoie un email au propriétaire, sans serveur). Peut être
                  remplacé par une application web Google Apps Script
                  (apps-script/prospects.gs) ou un webhook. Vide = ouverture
                  de la messagerie.
     - contactEmail : adresse de secours affichée et utilisée pour le mailto.
     ------------------------------------------------------------------ */
  var CONFIG = {
    endpoint: 'https://formsubmit.co/ajax/timeo.fischer.pro@gmail.com',
    contactEmail: 'timeo.fischer.pro@gmail.com'
  };

  var root = document.documentElement;
  root.classList.add('js');

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ------------------------------------------------------------------
     En-tête : fond au défilement, menu mobile, lien de section actif
     ------------------------------------------------------------------ */
  var header = document.getElementById('site-header');
  var toggle = header && header.querySelector('.menu-toggle');
  var nav = document.getElementById('main-nav');

  var darkZones = Array.prototype.slice.call(document.querySelectorAll('.hero, .section--night, .site-footer--night'));

  function onScroll() {
    if (!header) return;
    var y = window.scrollY;
    var mid = header.offsetHeight / 2;
    var overDark = darkZones.some(function (zone) {
      var r = zone.getBoundingClientRect();
      return r.top <= mid && r.bottom >= mid;
    });
    header.classList.toggle('is-scrolled', y > 8);
    header.classList.toggle('is-top', y <= 8);
    header.classList.toggle('is-dark', overDark);
  }
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  function setMenu(open) {
    if (!toggle) return;
    header.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.querySelector('.sr-only').textContent = open ? 'Fermer le menu' : 'Ouvrir le menu';
  }

  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      setMenu(!header.classList.contains('is-open'));
    });
    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) setMenu(false);
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && header.classList.contains('is-open')) {
        setMenu(false);
        toggle.focus();
      }
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 900) setMenu(false);
    });
  }

  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.main-nav a[href^="#"]'));
  if (navLinks.length && 'IntersectionObserver' in window) {
    var byId = {};
    navLinks.forEach(function (link) {
      byId[link.getAttribute('href').slice(1)] = link;
    });
    var spy = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        var link = byId[entry.target.id];
        if (!link) return;
        if (entry.isIntersecting) {
          navLinks.forEach(function (l) { l.classList.remove('is-current'); });
          link.classList.add('is-current');
        } else {
          link.classList.remove('is-current');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(byId).forEach(function (id) {
      var section = document.getElementById(id);
      if (section) spy.observe(section);
    });
  }

  /* ------------------------------------------------------------------
     Console de démonstration : les tâches se font seules, la dernière
     attend la validation du visiteur.
     ------------------------------------------------------------------ */
  var consoleEl = document.getElementById('console');
  if (consoleEl) {
    var steps = Array.prototype.slice.call(consoleEl.querySelectorAll('.j-item'));
    var waitItem = consoleEl.querySelector('.j-item--wait');
    var waitText = consoleEl.querySelector('.j-wait-text');
    var approve = document.getElementById('approve');
    var validateBtns = Array.prototype.slice.call(consoleEl.querySelectorAll('.j-validate'));
    var timers = [];

    var later = function (fn, ms) {
      timers.push(window.setTimeout(fn, ms));
    };

    var setWaiting = function () {
      waitItem.classList.remove('is-running');
      waitItem.classList.add('is-waiting');
      approve.classList.add('is-waiting');
    };

    var resetConsole = function () {
      timers.forEach(window.clearTimeout);
      timers = [];
      steps.forEach(function (item) {
        item.classList.remove('is-running', 'is-done', 'is-waiting');
        item.classList.add('is-hidden');
      });
      approve.classList.remove('is-waiting', 'is-approved');
      waitText.textContent = 'Attend votre validation';
    };

    var play = function () {
      resetConsole();
      var t = 400;
      steps.forEach(function (item) {
        later(function () {
          item.classList.remove('is-hidden');
          item.classList.add('is-running');
        }, t);
        later(item === waitItem ? setWaiting : function () {
          item.classList.remove('is-running');
          item.classList.add('is-done');
        }, t + 1000);
        t += 1300;
      });
    };

    validateBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!waitItem.classList.contains('is-waiting')) return;
        waitItem.classList.remove('is-waiting');
        waitItem.classList.add('is-done');
        approve.classList.remove('is-waiting');
        approve.classList.add('is-approved');
        waitText.textContent = 'Validée par vous, saisie enregistrée';
        if (!reduceMotion) later(play, 6000);
      });
    });

    if (reduceMotion) {
      steps.forEach(function (item) {
        if (item !== waitItem) item.classList.add('is-done');
      });
      setWaiting();
    } else {
      steps.forEach(function (item) { item.classList.add('is-hidden'); });
      later(play, 900);
    }
  }

  /* ------------------------------------------------------------------
     Défilement : la console se redresse, la méthode se remplit.
     ------------------------------------------------------------------ */
  var stepsList = document.getElementById('steps');
  var stepItems = stepsList ? Array.prototype.slice.call(stepsList.querySelectorAll('.step')) : [];
  var ticking = false;

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function onFrame() {
    ticking = false;
    var vh = window.innerHeight;

    if (consoleEl && !reduceMotion) {
      var p = clamp(window.scrollY / (vh * 0.55), 0, 1);
      consoleEl.style.setProperty('--tilt', (16 * (1 - p)).toFixed(2) + 'deg');
      consoleEl.style.setProperty('--sc', (0.93 + 0.07 * p).toFixed(3));
    }

    if (stepsList) {
      var rect = stepsList.getBoundingClientRect();
      var line = vh * 0.62;
      var progress = clamp((line - rect.top) / rect.height, 0, 1);
      stepsList.style.setProperty('--progress', reduceMotion ? 1 : progress.toFixed(3));
      var last = stepItems[stepItems.length - 1];
      if (last) {
        var numHalf = last.querySelector('.step-num').offsetHeight / 2;
        stepsList.style.setProperty('--line-end', (stepsList.offsetHeight - last.offsetTop - numHalf) + 'px');
      }
      stepItems.forEach(function (step) {
        var top = step.getBoundingClientRect().top;
        step.classList.toggle('is-active', reduceMotion || top + 28 < line);
      });
    }
  }

  function requestFrame() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(onFrame);
    }
  }

  window.addEventListener('scroll', requestFrame, { passive: true });
  window.addEventListener('resize', requestFrame);
  onFrame();

  /* ------------------------------------------------------------------
     Bento : lumière qui suit le pointeur, vignettes animées à l'écran
     ------------------------------------------------------------------ */
  var tiles = Array.prototype.slice.call(document.querySelectorAll('.tile'));
  tiles.forEach(function (tile) {
    tile.addEventListener('pointermove', function (event) {
      var r = tile.getBoundingClientRect();
      tile.style.setProperty('--mx', (event.clientX - r.left) + 'px');
      tile.style.setProperty('--my', (event.clientY - r.top) + 'px');
    });
  });

  /* ------------------------------------------------------------------
     Configurateur d'offre : briques sélectionnées, chiffrage sur devis
     ------------------------------------------------------------------ */
  var cards = Array.prototype.slice.call(document.querySelectorAll('.service'));
  var recapList = document.getElementById('recap-list');
  var recapTotal = document.getElementById('recap-total');
  var recapCount = document.getElementById('recap-count');
  var formSelection = document.getElementById('form-selection');
  var offerField = document.getElementById('offre-field');

  function getSelection() {
    return cards.filter(function (card) {
      return card.querySelector('.service-check').checked;
    }).map(function (card) {
      return card.querySelector('.service-title').textContent.trim();
    });
  }

  function updateOffer(animate) {
    if (!recapList) return;
    var items = getSelection();

    cards.forEach(function (card) {
      card.classList.toggle('is-selected', card.querySelector('.service-check').checked);
    });

    recapList.textContent = '';
    if (!items.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = "Aucune brique pour l'instant. Cochez celles qui vous intéressent.";
      recapList.appendChild(empty);
    } else {
      items.forEach(function (title) {
        var li = document.createElement('li');
        li.textContent = title;
        recapList.appendChild(li);
      });
    }

    recapTotal.textContent = 'Sur devis';
    recapCount.textContent = items.length + (items.length > 1 ? ' briques' : ' brique');
    if (animate && !reduceMotion) {
      recapCount.classList.remove('is-bump');
      void recapCount.offsetWidth;
      recapCount.classList.add('is-bump');
    }

    var summary = items.join(' ; ');
    if (items.length) {
      summary += ' — Chiffrage sur devis';
      formSelection.textContent = summary;
    } else {
      formSelection.textContent = 'Aucune. Vous pouvez aussi décrire votre besoin ci-dessus.';
    }
    offerField.value = summary;
  }

  cards.forEach(function (card) {
    card.querySelector('.service-check').addEventListener('change', function () {
      updateOffer(true);
    });
  });

  /* ------------------------------------------------------------------
     Animations déclenchées à l'arrivée à l'écran : tampon du devis,
     vignettes du bento (en pause hors de l'écran).
     ------------------------------------------------------------------ */
  var inView = Array.prototype.slice.call(document.querySelectorAll('#quote-doc, .tile'));
  if (reduceMotion || !('IntersectionObserver' in window)) {
    inView.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.target.classList.contains('tile')) {
          entry.target.classList.toggle('is-in', entry.isIntersecting);
        } else if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.35 });
    inView.forEach(function (el) { io.observe(el); });
  }

  /* ------------------------------------------------------------------
     Formulaire de devis
     ------------------------------------------------------------------ */
  var form = document.getElementById('quote-form');
  if (!form) return;
  var status = document.getElementById('form-status');
  var submitBtn = document.getElementById('submit-btn');

  function setStatus(message, type) {
    status.textContent = message;
    status.className = 'form-status' + (type ? ' is-' + type : '');
  }

  function setBusy(busy) {
    submitBtn.disabled = busy;
    submitBtn.textContent = busy ? 'Envoi en cours…' : 'Envoyer ma demande';
  }

  function openMailto(data) {
    var subject = 'Demande de devis' + (data.entreprise ? ' - ' + data.entreprise : '');
    var body = [
      'Nom : ' + (data.nom || ''),
      'Fonction : ' + (data.fonction || '-'),
      'Email : ' + (data.email || ''),
      'Téléphone : ' + (data.telephone || '-'),
      '',
      'Entreprise : ' + (data.entreprise || ''),
      'Ville : ' + (data.ville || ''),
      'Activité : ' + (data.activite || ''),
      'Équipe : ' + (data.taille || '-'),
      'Messagerie : ' + (data.messagerie || '-'),
      'Autres outils : ' + (data.logiciels || '-'),
      '',
      'Priorité : ' + (data.priorite || '-'),
      'Devis par semaine : ' + (data.volume || '-'),
      'Délai : ' + (data.delai || ''),
      'Premier échange : ' + (data.contact_prefere || ''),
      'Briques sélectionnées : ' + (data.offre || 'aucune'),
      '',
      'Besoin :',
      data.besoin || ''
    ].join('\n');

    window.location.href = 'mailto:' + CONFIG.contactEmail +
      '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body);

    setStatus("Votre messagerie s'ouvre avec votre demande pré-remplie. Si rien ne se passe, écrivez à " + CONFIG.contactEmail + '.', 'success');
  }

  // Les noms de champs correspondent aux colonnes du Google Sheet des prospects.
  async function sendToEndpoint(data) {
    var payload = {
      nom: data.nom,
      fonction: data.fonction || '',
      email: data.email,
      telephone: data.telephone || '',
      entreprise: data.entreprise,
      ville: data.ville,
      cible: data.activite,
      taille: data.taille || '',
      messagerie: data.messagerie || '',
      logiciels: data.logiciels || '',
      besoin: data.besoin,
      priorite: data.priorite || '',
      volume_devis: data.volume || '',
      delai: data.delai,
      premier_echange: data.contact_prefere || '',
      offre: data.offre || '',
      canal: 'Site web',
      statut: 'Nouveau',
      date: new Date().toISOString()
    };

    // FormSubmit : objet et présentation de l'email reçu par le propriétaire.
    var isFormSubmit = /^https:\/\/formsubmit\.co\//.test(CONFIG.endpoint);
    if (isFormSubmit) {
      payload._subject = 'Nouvelle demande de devis - ' + payload.entreprise;
      payload._template = 'table';
      payload._captcha = 'false';
    }

    // Google Apps Script (text/plain : pas de requête de pré-vérification CORS) ou JSON.
    var isGoogle = /^https:\/\/script\.google(usercontent)?\.com\//.test(CONFIG.endpoint);
    var response = await fetch(CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': isGoogle ? 'text/plain;charset=utf-8' : 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }

    if (isGoogle || isFormSubmit) {
      var result = await response.json();
      var accepted = isGoogle ? result && result.ok : result && String(result.success) === 'true';
      if (!accepted) {
        throw new Error('Refusé');
      }
    }
  }

  form.addEventListener('submit', async function (event) {
    event.preventDefault();

    if (!form.reportValidity()) return;

    var data = {};
    new FormData(form).forEach(function (value, key) {
      data[key] = typeof value === 'string' ? value.trim() : value;
    });

    // Champ piège : un robot l'a rempli, on simule un envoi réussi.
    if (data.website) {
      form.reset();
      updateOffer(false);
      setStatus('Merci, votre demande a bien été envoyée.', 'success');
      return;
    }

    if (!CONFIG.endpoint) {
      openMailto(data);
      return;
    }

    setBusy(true);
    setStatus('', '');

    try {
      await sendToEndpoint(data);
      form.reset();
      cards.forEach(function (card) { card.querySelector('.service-check').checked = false; });
      updateOffer(false);
      setStatus('Merci, votre demande a bien été envoyée. Je reviens vers vous rapidement.', 'success');
    } catch (error) {
      setStatus("L'envoi a échoué. Réessayez ou écrivez directement à " + CONFIG.contactEmail + '.', 'error');
    } finally {
      setBusy(false);
    }
  });

  updateOffer(false);
})();
