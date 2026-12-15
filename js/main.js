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
     Configurateur d'offre
     ------------------------------------------------------------------ */
  function getSelection() {
    var items = [];
    cards.forEach(function (card) {
      var check = card.querySelector('.service-check');
      if (!check.checked) return;
      var select = card.querySelector('.service-level');
      var option = select.options[select.selectedIndex];
      items.push({
        title: card.querySelector('.service-title').textContent.trim(),
        level: option.getAttribute('data-label'),
        price: Number(select.value)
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
      return;
    }

    items.forEach(function (item) {
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.textContent = item.title;
      var level = document.createElement('span');
      level.className = 'level';
      level.textContent = item.level;
      name.appendChild(level);
      var price = document.createElement('span');
      price.className = 'price';
      price.textContent = 'dès ' + euro.format(item.price);
      li.appendChild(name);
      li.appendChild(price);
      recapList.appendChild(li);
    });

    recapTotal.textContent = 'dès ' + euro.format(total);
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
      return item.title + ' (' + item.level + ', dès ' + euro.format(item.price) + ')';
    }).join(' ; ');

    if (items.length) {
      summary += ' — Total indicatif dès ' + euro.format(total);
      formSelection.textContent = summary;
    } else {
      formSelection.textContent = 'Aucune. Vous pouvez aussi décrire votre besoin ci-dessus.';
    }
    offerField.value = summary;
  }

  cards.forEach(function (card) {
    card.querySelector('.service-check').addEventListener('change', updateOffer);
    card.querySelector('.service-level').addEventListener('change', updateOffer);
  });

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
