(function () {
  'use strict';

  /* ------------------------------------------------------------------
     Configuration
     - endpoint : URL qui reçoit la demande en JSON (Formspree par défaut).
                  Vide = ouverture de la messagerie.
     - contactEmail : adresse de secours affichée et utilisée pour le mailto.
     ------------------------------------------------------------------ */
  var CONFIG = {
    endpoint: 'https://formspree.io/f/xbgykyvd',
    contactEmail: 'timeo.fischer.pro@gmail.com',
    // Visio 1 : créneaux libres et réservation (fonctions Edge Supabase, sans clé dans le site).
    visioSlotsUrl: 'https://bfjpvconvhwrcrbvfcfn.supabase.co/functions/v1/creneaux-visio',
    visioBookUrl: 'https://bfjpvconvhwrcrbvfcfn.supabase.co/functions/v1/reserver-visio'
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

  /* Barre d'action mobile : visible après l'accueil, masquée dès le formulaire */
  var mobileCta = document.getElementById('mobile-cta');
  var heroZone = document.querySelector('.hero');
  var devisZone = document.getElementById('devis');
  var ctaShown = false;
  function onScrollCta() {
    if (!mobileCta || !heroZone || !devisZone) return;
    var show = heroZone.getBoundingClientRect().bottom < 0 &&
      devisZone.getBoundingClientRect().top > window.innerHeight * 0.85 &&
      !header.classList.contains('is-open');
    if (show === ctaShown) return;
    ctaShown = show;
    mobileCta.classList.toggle('is-visible', show);
    mobileCta.setAttribute('aria-hidden', show ? 'false' : 'true');
    Array.prototype.forEach.call(mobileCta.querySelectorAll('a'), function (a) {
      if (show) a.removeAttribute('tabindex'); else a.setAttribute('tabindex', '-1');
    });
  }
  onScrollCta();
  window.addEventListener('scroll', onScrollCta, { passive: true });
  window.addEventListener('resize', onScrollCta);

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
     Configurateur d'offre : blocs sélectionnés, chiffrage sur devis
     ------------------------------------------------------------------ */
  var cards = Array.prototype.slice.call(document.querySelectorAll('.service'));

  // Téléphone : texte des blocs replié, bouton « Lire la suite » (sans cocher le bloc)
  cards.forEach(function (card) {
    var desc = card.querySelector('.service-desc');
    if (!desc) return;
    var more = document.createElement('button');
    more.type = 'button';
    more.className = 'service-more';
    more.textContent = 'Lire la suite';
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      var open = card.classList.toggle('is-open');
      more.textContent = open ? 'Réduire' : 'Lire la suite';
      more.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    desc.insertAdjacentElement('afterend', more);
  });
  var recapList = document.getElementById('recap-list');
  var recapTotal = document.getElementById('recap-total');
  var recapCount = document.getElementById('recap-count');
  var formSelection = document.getElementById('form-selection');
  var offerField = document.getElementById('offre-field');
  var recapOffer = document.getElementById('recap-offer');
  var NB = '\u00a0';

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
      empty.textContent = "Aucun bloc pour l'instant. Cochez ceux qui vous intéressent.";
      recapList.appendChild(empty);
    } else {
      items.forEach(function (title) {
        var li = document.createElement('li');
        li.textContent = title;
        recapList.appendChild(li);
      });
    }

    recapTotal.textContent = 'Sur devis';
    recapCount.textContent = items.length + (items.length > 1 ? ' blocs' : ' bloc');
    if (animate && !reduceMotion) {
      recapCount.classList.remove('is-bump');
      void recapCount.offsetWidth;
      recapCount.classList.add('is-bump');
    }

    /* Offre commerciale : 10 % sur l'installation si les 4 blocs sont pris */
    var blocs = items.filter(function (t) { return t !== 'Offre sur mesure'; }).length;
    var fullOffer = blocs === 4;
    if (recapOffer) {
      if (fullOffer) {
        recapOffer.textContent = 'Offre commerciale appliquée' + NB + ': 10' + NB + "% de remise sur l'installation.";
      } else if (blocs > 0) {
        var reste = 4 - blocs;
        recapOffer.textContent = 'Avec les 4 blocs' + NB + ': 10' + NB + "% de remise sur l'installation (encore " + reste + (reste > 1 ? ' blocs' : ' bloc') + ').';
      }
      recapOffer.hidden = blocs === 0;
      recapOffer.classList.toggle('is-on', fullOffer);
    }

    var summary = items.join(' ; ');
    if (items.length) {
      summary += fullOffer ? ' — Offre 4 blocs' + NB + ': 10' + NB + "% de remise sur l'installation" : ' — Chiffrage sur devis';
      formSelection.textContent = summary;
    } else {
      formSelection.textContent = 'Aucun. Vous pouvez aussi décrire votre besoin ci-dessus.';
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
  /* ------------------------------------------------------------------
     Calculateur de gain : volumes -> heures et valeur du temps par mois.
     Hypothèses prudentes (minutes gagnées par unité) dans data-minutes,
     affichées en clair dans la section. Aucun prix de l'offre ici.
     ------------------------------------------------------------------ */
  (function () {
    var gainForm = document.getElementById('gain-form');
    if (!gainForm) return;

    var SEMAINES_PAR_MOIS = 4.33;
    var JOURS_PAR_SEMAINE = 5;
    var NBSP = '\u00a0';
    var champs = [
      { id: 'g-devis', out: 'o-devis', nom: 'Devis et relances', court: 'devis/semaine' },
      { id: 'g-mails', out: 'o-mails', nom: 'Emails et demandes', court: 'emails/jour' },
      { id: 'g-factures', out: 'o-factures', nom: 'Facturation en brouillon', court: 'factures/mois' },
      { id: 'g-rdv', out: 'o-rdv', nom: 'Suivi et dossiers clients', court: 'rendez-vous/semaine' }
    ].map(function (c) {
      c.input = document.getElementById(c.id);
      c.output = document.getElementById(c.out);
      return c;
    }).filter(function (c) { return c.input; });

    var taux = document.getElementById('g-taux');
    var rHeures = document.getElementById('r-heures');
    var rUnite = document.getElementById('r-heures-unite');
    var rEuros = document.getElementById('r-euros');
    var rJours = document.getElementById('r-jours');
    var rDetail = document.getElementById('r-detail');
    var estimationField = document.getElementById('estimation-field');
    var touche = false;

    function nombre(v, max) {
      var n = parseFloat(String(v).replace(',', '.'));
      if (!isFinite(n) || n < 0) return 0;
      return Math.min(n, max);
    }

    function minutesParMois(c) {
      var v = nombre(c.input.value, Number(c.input.max) || 1000);
      var m = Number(c.input.dataset.minutes) || 0;
      var par = c.input.dataset.par;
      if (par === 'jour') return v * m * JOURS_PAR_SEMAINE * SEMAINES_PAR_MOIS;
      if (par === 'semaine') return v * m * SEMAINES_PAR_MOIS;
      return v * m;
    }

    function fmt(n) {
      return Math.round(n).toLocaleString('fr-FR').replace(/\s/g, NBSP);
    }

    function calculer() {
      var total = 0;
      var parBloc = champs.map(function (c) {
        if (c.output) c.output.textContent = c.input.value;
        var min = minutesParMois(c);
        total += min;
        return { nom: c.nom, heures: min / 60 };
      });

      var heures = total / 60;
      var valeurHeure = nombre(taux ? taux.value : 0, 300);
      var euros = Math.round(heures * valeurHeure / 10) * 10;
      var jours = Math.floor(heures * 12 / 8);
      var heuresAffichees = heures < 10 ? Math.round(heures * 2) / 2 : Math.round(heures);

      rHeures.textContent = heuresAffichees.toLocaleString('fr-FR');
      rUnite.textContent = heuresAffichees > 1 ? 'heures' : 'heure';
      rEuros.textContent = fmt(euros) + NBSP + '€';
      rJours.textContent = fmt(jours);

      rDetail.textContent = '';
      var max = parBloc.reduce(function (m, b) { return Math.max(m, b.heures); }, 0) || 1;
      parBloc.forEach(function (b) {
        var li = document.createElement('li');
        var nom = document.createElement('span');
        nom.className = 'gain-detail-nom';
        nom.textContent = b.nom;
        var val = document.createElement('span');
        val.className = 'gain-detail-val';
        var h = Math.round(b.heures * 2) / 2;
        val.textContent = h.toLocaleString('fr-FR') + NBSP + 'h';
        var barre = document.createElement('i');
        barre.setAttribute('aria-hidden', 'true');
        barre.style.width = Math.max(2, b.heures / max * 100) + '%';
        li.appendChild(nom);
        li.appendChild(val);
        li.appendChild(barre);
        rDetail.appendChild(li);
      });

      // L'estimation ne part avec la demande que si le visiteur a utilisé le calculateur.
      if (touche && estimationField) {
        estimationField.value = champs.map(function (c) {
          return c.input.value + ' ' + c.court;
        }).join(', ') + ' -> environ ' + heuresAffichees.toLocaleString('fr-FR') + ' h/mois (taux ' + fmt(valeurHeure) + ' €/h)';
      }
    }

    gainForm.addEventListener('input', function () { touche = true; calculer(); });
    gainForm.addEventListener('submit', function (e) { e.preventDefault(); });
    calculer();
  })();

  var form = document.getElementById('quote-form');
  if (!form) return;
  var status = document.getElementById('form-status');
  var submitBtn = document.getElementById('submit-btn');
  var visioSelect = document.getElementById('visio-select');

  // Heure affichée en heure de Paris, quel que soit le fuseau du visiteur.
  function heureParis(iso) {
    return new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
  }

  function jourParis(iso) {
    return new Date(iso).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' });
  }

  // Créneaux indisponibles (Calendly en panne ou agenda complet) : la demande part quand même,
  // sans réservation, pour ne perdre aucun prospect. Le créneau sera fixé par retour de mail.
  var creneauxIndisponibles = false;

  async function loadSlots() {
    if (!visioSelect || !CONFIG.visioSlotsUrl) return;
    try {
      var reponse = await fetch(CONFIG.visioSlotsUrl);
      var donnees = await reponse.json();
      if (!donnees.ok || !donnees.creneaux || !donnees.creneaux.length) throw new Error('aucun créneau');
      visioSelect.innerHTML = '';
      var placeholder = document.createElement('option');
      placeholder.value = '';
      placeholder.textContent = 'Choisissez un créneau';
      visioSelect.appendChild(placeholder);
      var groupe = null;
      var jourCourant = '';
      donnees.creneaux.forEach(function (iso) {
        var jour = jourParis(iso);
        if (jour !== jourCourant) {
          groupe = document.createElement('optgroup');
          groupe.label = jour;
          visioSelect.appendChild(groupe);
          jourCourant = jour;
        }
        var option = document.createElement('option');
        option.value = iso;
        option.textContent = heureParis(iso);
        groupe.appendChild(option);
      });
      creneauxIndisponibles = false;
      visioSelect.required = true;
    } catch (erreur) {
      visioSelect.innerHTML = '';
      var indisponible = document.createElement('option');
      indisponible.value = '';
      indisponible.textContent = 'Aucun créneau en ligne : je vous propose un horaire par mail';
      visioSelect.appendChild(indisponible);
      creneauxIndisponibles = true;
      visioSelect.required = false;
    }
  }

  if (visioSelect) loadSlots();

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
      'Blocs sélectionnés : ' + (data.offre || 'aucun'),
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
  function construirePayload(data) {
    return {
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
      estimation_gain: data.estimation_gain || '',
      canal: 'Site web',
      statut: 'Nouveau',
      date: new Date().toISOString()
    };
  }

  async function sendToEndpoint(data) {
    var payload = construirePayload(data);

    // Formspree : l'email reçu porte cet objet et permet de répondre directement au client.
    var isFormspree = /^https:\/\/formspree\.io\//.test(CONFIG.endpoint);
    if (isFormspree) {
      payload._subject = 'Nouvelle demande de devis - ' + payload.entreprise;
      payload._replyto = payload.email;
    }

    // Google Apps Script (text/plain : pas de requête de pré-vérification CORS) ou JSON.
    var isGoogle = /^https:\/\/script\.google(usercontent)?\.com\//.test(CONFIG.endpoint);
    var response = await fetch(CONFIG.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': isGoogle ? 'text/plain;charset=utf-8' : 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error('HTTP ' + response.status);
    }

    if (isGoogle) {
      var result = await response.json();
      if (!result || !result.ok) {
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
      setStatus('Merci, votre demande est bien reçue. Je vous réponds sous 24 h ouvrées.', 'success');
      return;
    }

    if (!CONFIG.endpoint) {
      openMailto(data);
      return;
    }

    // Appel 1 : le créneau choisi est réservé dans Calendly avant l'envoi de la demande.
    var creneau = visioSelect ? visioSelect.value : '';
    if (visioSelect && !creneau && !creneauxIndisponibles) {
      visioSelect.focus();
      setStatus('Choisissez un créneau pour votre appel de 20 minutes.', 'error');
      return;
    }
    if (!creneau) data.contact_prefere = 'Appel 1 : créneau à convenir par mail';
    if (creneau) {
      setBusy(true);
      setStatus('Réservation de votre créneau…', '');
      try {
        var reponseVisio = await fetch(CONFIG.visioBookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            creneau: creneau,
            nom: data.nom,
            email: data.email,
            telephone: data.telephone || '',
            besoin: data.besoin,
            website: data.website || '',
            // Fiche prospect enregistrée côté serveur, pour préparer l'appel.
            prospect: construirePayload(data)
          })
        });
        var resultatVisio = await reponseVisio.json().catch(function () { return {}; });
        if (!reponseVisio.ok || !resultatVisio.ok) {
          if (reponseVisio.status === 409) loadSlots();
          setStatus(resultatVisio.erreur || "La réservation n'a pas abouti. Réessayez ou écrivez directement à " + CONFIG.contactEmail + '.', 'error');
          setBusy(false);
          return;
        }
        data.contact_prefere = 'Appel 1 : ' + jourParis(creneau) + ' à ' + heureParis(creneau);
      } catch (erreur) {
        setStatus("La réservation n'a pas abouti. Réessayez ou écrivez directement à " + CONFIG.contactEmail + '.', 'error');
        setBusy(false);
        return;
      }
    }

    setBusy(true);
    setStatus('', '');

    function terminer(message) {
      form.reset();
      loadSlots();
      cards.forEach(function (card) { card.querySelector('.service-check').checked = false; });
      updateOffer(false);
      setStatus(message, 'success');
    }

    try {
      await sendToEndpoint(data);
      terminer('Merci, votre demande est bien reçue. Je vous réponds sous 24 h ouvrées.');
    } catch (error) {
      if (creneau) {
        // Le créneau est déjà réservé et la fiche enregistrée : un nouvel essai échouerait (créneau pris).
        terminer('Votre appel est réservé : ' + data.contact_prefere.replace('Appel 1 : ', '') + '. Vous recevez la confirmation par mail.');
      } else {
        setStatus("L'envoi a échoué. Réessayez ou écrivez directement à " + CONFIG.contactEmail + '.', 'error');
      }
    } finally {
      setBusy(false);
    }
  });

  updateOffer(false);
})();
