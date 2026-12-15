(function () {
  'use strict';

  /* ------------------------------------------------------------------
     Configuration
     - endpoint : URL qui reçoit la demande en JSON (webhook Make, Formspree,
                  Netlify Forms, etc.). Laisser vide = ouverture de la messagerie.
     - contactEmail : adresse de secours affichée et utilisée pour le mailto.
     ------------------------------------------------------------------ */
  var CONFIG = {
    endpoint: '',
    contactEmail: 'contact@exemple.fr'
  };

  var root = document.documentElement;
  root.classList.add('js');

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  var euro = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0
  });

  var cards = Array.prototype.slice.call(document.querySelectorAll('.service-card'));
  var recapList = document.getElementById('recap-list');
  var recapTotal = document.getElementById('recap-total');
  var formSelection = document.getElementById('form-selection');
  var offerField = document.getElementById('offre-field');
  var form = document.getElementById('quote-form');
  var status = document.getElementById('form-status');
  var submitBtn = document.getElementById('submit-btn');

  /* ------------------------------------------------------------------
     Configurateur d'offre : un prix mensuel fixe par bloc
     ------------------------------------------------------------------ */
  function getSelection() {
    var items = [];
    cards.forEach(function (card) {
      if (!card.querySelector('.service-check').checked) return;
      items.push({
        title: card.querySelector('.service-title').textContent.trim(),
        price: Number(card.getAttribute('data-price'))
      });
    });
    return items;
  }

  function renderRecap(items, total) {
    recapList.textContent = '';

    if (!items.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = 'Aucune brique sélectionnée';
      recapList.appendChild(empty);
      recapTotal.textContent = '0 €';
      var zero = document.createElement('small');
      zero.textContent = '/mois';
      recapTotal.appendChild(zero);
      return;
    }

    items.forEach(function (item) {
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.textContent = item.title;
      var price = document.createElement('span');
      price.className = 'price';
      price.textContent = euro.format(item.price) + '/mois';
      li.appendChild(name);
      li.appendChild(price);
      recapList.appendChild(li);
    });

    recapTotal.textContent = euro.format(total);
    var unit = document.createElement('small');
    unit.textContent = '/mois';
    recapTotal.appendChild(unit);
  }

  function updateOffer() {
    var items = getSelection();
    var total = items.reduce(function (sum, item) {
      return sum + item.price;
    }, 0);

    cards.forEach(function (card) {
      card.classList.toggle('is-selected', card.querySelector('.service-check').checked);
    });

    renderRecap(items, total);

    var summary = items.map(function (item) {
      return item.title + ' (' + euro.format(item.price) + '/mois)';
    }).join(' ; ');

    if (items.length) {
      summary += ' — Total mensuel indicatif : ' + euro.format(total) + '/mois';
      formSelection.textContent = summary;
    } else {
      summary = '';
      formSelection.textContent = 'Aucune. Vous pouvez aussi décrire votre besoin ci-dessus.';
    }
    offerField.value = summary;
  }

  cards.forEach(function (card) {
    card.querySelector('.service-check').addEventListener('change', updateOffer);

    if (!finePointer || reduceMotion) return;

    // Reflet lumineux + inclinaison 3D légère, suivent le pointeur
    card.addEventListener('pointermove', function (event) {
      var rect = card.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var y = event.clientY - rect.top;
      card.style.setProperty('--mx', x + 'px');
      card.style.setProperty('--my', y + 'px');
      card.style.setProperty('--ry', ((x / rect.width) - 0.5) * 8 + 'deg');
      card.style.setProperty('--rx', ((y / rect.height) - 0.5) * -8 + 'deg');
    });

    card.addEventListener('pointerleave', function () {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
    });
  });

  /* ------------------------------------------------------------------
     Effets : bouton magnétique, mot qui tourne dans le titre
     ------------------------------------------------------------------ */
  if (finePointer && !reduceMotion) {
    document.querySelectorAll('[data-magnetic]').forEach(function (el) {
      el.addEventListener('pointermove', function (event) {
        var rect = el.getBoundingClientRect();
        var x = event.clientX - (rect.left + rect.width / 2);
        var y = event.clientY - (rect.top + rect.height / 2);
        el.style.transform = 'translate(' + (x * 0.18) + 'px, ' + (y * 0.25) + 'px)';
      });
      el.addEventListener('pointerleave', function () {
        el.style.transform = '';
      });
    });
  }

  var rotator = document.getElementById('rotator');
  if (rotator && !reduceMotion) {
    var words = ['tâches.', 'emails.', 'factures.', 'prospects.', 'relances.'];
    rotator.textContent = '';
    words.forEach(function (word, i) {
      var span = document.createElement('span');
      span.textContent = word;
      if (i === 0) span.className = 'is-active';
      else span.setAttribute('aria-hidden', 'true');
      rotator.appendChild(span);
    });
    var current = 0;
    window.setInterval(function () {
      var items = rotator.children;
      items[current].classList.remove('is-active');
      current = (current + 1) % items.length;
      items[current].classList.add('is-active');
    }, 2600);
  }

  /* ------------------------------------------------------------------
     Apparitions au défilement
     ------------------------------------------------------------------ */
  var revealItems = Array.prototype.slice.call(document.querySelectorAll('.reveal'));

  // Léger décalage en cascade au sein d'une même grille
  document.querySelectorAll('.service-grid, .steps').forEach(function (group) {
    Array.prototype.forEach.call(group.querySelectorAll('.reveal'), function (el, i) {
      el.style.setProperty('--d', (i * 90) + 'ms');
    });
  });

  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealItems.forEach(function (el) {
      el.classList.add('is-in');
    });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

    revealItems.forEach(function (el) {
      io.observe(el);
    });
  }

  /* ------------------------------------------------------------------
     Formulaire de devis
     ------------------------------------------------------------------ */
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

    setStatus('Votre messagerie s\'ouvre avec votre demande pré-remplie. Si rien ne se passe, écrivez-nous à ' + CONFIG.contactEmail + '.', 'success');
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

    // Honeypot : un robot a rempli le champ caché, on fait comme si tout était OK.
    if (data.website) {
      form.reset();
      updateOffer();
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
      updateOffer();
      setStatus('Merci, votre demande a bien été envoyée. Je reviens vers vous rapidement.', 'success');
    } catch (error) {
      setStatus('L\'envoi a échoué. Réessayez ou écrivez-nous directement à ' + CONFIG.contactEmail + '.', 'error');
    } finally {
      setBusy(false);
    }
  });

  // Initialisation
  updateOffer();
})();
