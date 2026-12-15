(function () {
  'use strict';

  /* ------------------------------------------------------------------
     Configuration
     - endpoint : URL qui reçoit la demande en JSON (webhook Make, Formspree,
                  etc.). Laisser vide = ouverture de la messagerie.
     - contactEmail : adresse de secours affichée et utilisée pour le mailto.
     ------------------------------------------------------------------ */
  var CONFIG = {
    endpoint: '',
    contactEmail: 'contact@exemple.fr'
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

  function onScroll() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 8);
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
     Journal du matin : les tâches se font seules, la dernière attend
     la validation du visiteur.
     ------------------------------------------------------------------ */
  var journal = document.getElementById('journal');
  if (journal) {
    var steps = Array.prototype.slice.call(journal.querySelectorAll('.j-item'));
    var waitItem = journal.querySelector('.j-item--wait');
    var waitText = journal.querySelector('.j-wait-text');
    var validateBtn = journal.querySelector('.j-validate');
    var timers = [];

    var later = function (fn, ms) {
      timers.push(window.setTimeout(fn, ms));
    };

    var resetJournal = function () {
      timers.forEach(window.clearTimeout);
      timers = [];
      steps.forEach(function (item) {
        item.classList.remove('is-running', 'is-done', 'is-waiting');
        item.classList.add('is-hidden');
      });
      waitText.textContent = 'Attend votre validation';
    };

    var showFinal = function () {
      steps.forEach(function (item) {
        item.classList.remove('is-hidden', 'is-running');
        if (item !== waitItem) item.classList.add('is-done');
      });
      waitItem.classList.add('is-waiting');
    };

    var play = function () {
      resetJournal();
      var t = 500;
      steps.forEach(function (item) {
        later(function () {
          item.classList.remove('is-hidden');
          item.classList.add('is-running');
        }, t);
        if (item === waitItem) {
          later(function () {
            item.classList.remove('is-running');
            item.classList.add('is-waiting');
          }, t + 1100);
        } else {
          later(function () {
            item.classList.remove('is-running');
            item.classList.add('is-done');
          }, t + 1100);
        }
        t += 1500;
      });
    };

    validateBtn.addEventListener('click', function () {
      waitItem.classList.remove('is-waiting');
      waitItem.classList.add('is-done');
      waitText.textContent = 'Validée par vous, saisie enregistrée';
      if (!reduceMotion) later(play, 6000);
    });

    if (reduceMotion) {
      showFinal();
    } else {
      steps.forEach(function (item) { item.classList.add('is-hidden'); });
      later(play, 300);
    }
  }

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
     ligne de la méthode.
     ------------------------------------------------------------------ */
  var inView = Array.prototype.slice.call(document.querySelectorAll('#quote-doc, #steps'));
  if (reduceMotion || !('IntersectionObserver' in window)) {
    inView.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.45 });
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
      'Email : ' + (data.email || ''),
      'Entreprise : ' + (data.entreprise || '-'),
      'Téléphone : ' + (data.telephone || '-'),
      'Budget : ' + (data.budget || ''),
      'Délai : ' + (data.delai || ''),
      '',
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

  async function sendToEndpoint(data) {
    var payload = {
      nom: data.nom,
      email: data.email,
      entreprise: data.entreprise || '',
      telephone: data.telephone || '',
      besoin: data.besoin,
      budget: data.budget,
      delai: data.delai,
      offre: data.offre || '',
      source: 'site-vitrine',
      date: new Date().toISOString()
    };

    var response = await fetch(CONFIG.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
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
