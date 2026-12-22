(function () {
  'use strict';

  // Renseigner ces deux valeurs une fois le projet Supabase créé (région UE).
  // La clé « anon » est publique : elle ne donne accès qu'aux lignes autorisées par les règles de sécurité (supabase/schema.sql).
  var SUPABASE_URL = 'https://bfjpvconvhwrcrbvfcfn.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJmanB2Y29udmh3cmNyYnZmY2ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDM2NDIsImV4cCI6MjExMzAxOTY0Mn0.3kOsMnbYO01WZGfuEMCkdDkhtIvq_tH6N42q-Jb6nx8';

  // Tant que ces valeurs sont vides, la page reste l'aperçu avec données fictives.
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.supabase) return;

  var $ = function (id) { return document.getElementById(id); };
  // Lien d'invitation (type=invite) : le client doit d'abord choisir son mot de passe.
  var invitation = /type=invite/.test(window.location.hash);
  // Lien « mot de passe oublié » (type=recovery) : seul l'écran « Nouveau mot de passe » s'affiche,
  // sans le tableau de bord derrière, jusqu'à l'enregistrement du nouveau mot de passe.
  var recuperation = /type=recovery/.test(window.location.hash);
  // Lien de nos mails (#acces=…) : invitation ou mot de passe oublié, voir supabase/liens-acces.sql.
  var acces = (/[#&]acces=([^&]*)/.exec(window.location.hash) || [])[1];
  // Ancien lien Supabase refusé (#error=…) : à expliquer, au lieu d'afficher une connexion sans un mot.
  var lienRefuse = /[#&]error(_code)?=/.test(window.location.hash);
  // Le jeton ne reste ni dans la barre d'adresse ni dans l'historique.
  if ((acces !== undefined || lienRefuse) && window.history.replaceState) {
    window.history.replaceState(null, '', window.location.pathname);
  }
  var LIEN_EXPIRE = 'Ce lien n\'est plus valable : il a expiré ou a déjà servi. Si vous avez déjà choisi votre mot de passe, connectez-vous. Sinon, saisissez votre email puis cliquez sur « Mot de passe oublié ? » pour recevoir un nouveau lien.';
  var db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  var fmtEur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  var fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  var fmtMoment = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  var AUTO = { actif: ['ok', 'Active'], pause: ['', 'En pause'], erreur: ['warn', 'Attention'] };
  var FACT = { brouillon: ['', 'Brouillon'], payee: ['ok', 'Payée'], en_attente: ['', 'En attente'], retard: ['warn', 'En retard'] };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function status(list) {
    var s = el('span', 'status ' + list[0], list[1]);
    return s;
  }
  function emptyItem(ul, text) {
    ul.appendChild(el('li', null, text));
  }
  function fail(msg) {
    var e = $('live-error');
    e.textContent = msg;
    e.hidden = false;
  }

  // Passage en mode réel
  document.body.classList.add('is-live');
  document.title = 'Espace client | fischer.';
  // Le calcul de rentabilité repart vide : aucune valeur fictive en mode réel.
  if ($('roi-hours')) { $('roi-hours').value = ''; $('roi-hours').dispatchEvent(new Event('input')); }
  Array.prototype.forEach.call(document.querySelectorAll('[data-live]'), function (n) { n.hidden = false; });

  // Connexion
  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target;
    var btn = f.querySelector('button');
    $('login-msg').textContent = '';
    btn.disabled = true;
    db.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value }).then(function (r) {
      btn.disabled = false;
      if (r.error || !r.data || !r.data.user) {
        $('login-msg').textContent = 'Email ou mot de passe incorrect.';
        return;
      }
      f.password.value = '';
      enter(r.data.user);
    });
  });

  // Mot de passe oublié : lien envoyé par email, puis nouveau mot de passe.
  $('forgot').addEventListener('click', function () {
    var email = document.querySelector('#login-form input[name=email]').value.trim();
    if (!email) {
      $('login-msg').textContent = 'Saisissez d\'abord votre email.';
      return;
    }
    $('login-msg').textContent = 'Envoi en cours…';
    lienAcces({ action: 'oubli', email: email }).then(function (j) {
      $('login-msg').textContent = j.ok
        ? 'Si un compte existe pour cet email, un lien vient d\'être envoyé. Il est valable 1 heure. Utilisez le dernier mail reçu.'
        : 'L\'envoi a échoué. Réessayez dans quelques minutes.';
    });
  });

  // Fonction Supabase « lien-acces ». Répond toujours un objet : { ok: false } si le réseau ou le serveur échoue.
  function lienAcces(corps) {
    return fetch(SUPABASE_URL + '/functions/v1/lien-acces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + SUPABASE_ANON_KEY },
      body: JSON.stringify(corps)
    }).then(function (r) { return r.json(); }).catch(function () { return { ok: false }; });
  }

  // Ouvre la session à partir du lien du mail, puis affiche le choix du mot de passe.
  function ouvrirAcces() {
    $('login').hidden = false;
    $('login-form').hidden = true;
    $('forgot').hidden = true;
    var intro = document.querySelector('#login .login-card > p');
    var texte = intro.textContent;
    intro.textContent = 'Ouverture de votre lien…';
    function retour(msg) {
      intro.textContent = texte;
      $('login-form').hidden = false;
      $('forgot').hidden = false;
      $('login').hidden = false;
      $('login-msg').textContent = msg;
    }
    var PANNE = 'Impossible d\'ouvrir votre lien pour le moment. Vérifiez votre connexion, puis rouvrez-le depuis le mail.';
    lienAcces({ action: 'ouvrir', jeton: acces }).then(function (j) {
      if (!j.ok) { retour(j.expire ? LIEN_EXPIRE : PANNE); return; }
      return db.auth.verifyOtp({ type: 'recovery', token_hash: j.code }).then(function (r) {
        if (r.error || !r.data || !r.data.session) { retour(PANNE); return; }
        invitation = j.motif === 'invitation';
        showReset();
      });
    }).catch(function () { retour(PANNE); });
  }

  function showReset() {
    $('login').hidden = true;
    if (invitation) {
      $('t-reset').textContent = 'Créez votre mot de passe';
      $('reset-intro').textContent = 'Bienvenue. Choisissez un mot de passe d\'au moins 8 caractères pour accéder à votre espace.';
    }
    $('reset').hidden = false;
  }

  db.auth.onAuthStateChange(function (event) {
    if ((event === 'PASSWORD_RECOVERY' && acces === undefined) || ((invitation || recuperation) && event === 'SIGNED_IN')) showReset();
  });

  $('reset-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('button');
    $('reset-msg').textContent = '';
    if (f.password.value.length < 8) {
      $('reset-msg').textContent = 'Le mot de passe doit contenir au moins 8 caractères.';
      return;
    }
    btn.disabled = true;
    db.auth.updateUser({ password: f.password.value }).then(function (r) {
      btn.disabled = false;
      if (r.error || !r.data || !r.data.user) {
        $('reset-msg').textContent = 'Lien expiré ou mot de passe refusé. Refaites une demande de réinitialisation.';
        return;
      }
      f.password.value = '';
      $('reset').hidden = true;
      // Le lien du mail ne sert plus. Best effort : il expire de toute façon.
      db.rpc('fermer_mes_liens_acces').then(function () {}, function () {});
      enter(r.data.user);
    });
  });

  $('logout').addEventListener('click', function (e) {
    e.preventDefault();
    db.auth.signOut().then(function () { window.location.reload(); });
  });

  function enter(user) {
    $('login').hidden = true;
    $('logout').hidden = false;
    document.body.classList.add('is-in');
    load(user);
  }

  function load(user) {
    var id = user.id;
    utilisateur = user;
    $('onb-form')._uid = id;
    var now = new Date();
    var prefix = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    var mois = prefix + '-01';
    // Les lignes archivées (données de tests d'avant la mise en service) ne sont jamais montrées.
    Promise.all([
      db.from('clients').select('nom_entreprise,adresse,siren,telephone,email_contact,mention_tva,delai_paiement_jours,iban,email_comptable,signature,delai_reponse,faq,avis_google_url,email_alertes,feuille_echeances_url,onboarding_statut,sortie_demandee_le').eq('id', id).maybeSingle(),
      db.from('emails_tries').select('semaine_debut,nombre').eq('client_id', id).eq('archive', false).order('semaine_debut', { ascending: false }).limit(8),
      db.from('automatisations').select('nom,statut,dernier_passage,derniere_erreur').eq('client_id', id).order('nom'),
      db.from('documents').select('nom,date_doc,url').eq('client_id', id).eq('archive', false).order('date_doc', { ascending: false }).limit(20),
      db.from('factures').select('numero,type,montant_ttc,statut,date_emission').eq('client_id', id).eq('archive', false).order('date_emission', { ascending: false }).limit(50),
      db.from('activite').select('date_evt,texte').eq('client_id', id).eq('archive', false).order('date_evt', { ascending: false }).limit(60),
      db.from('devis').select('numero,destinataire,montant_ttc,statut,date_envoi,nb_relances,derniere_relance').eq('client_id', id).eq('archive', false).order('date_envoi', { ascending: false }).limit(20),
      db.from('dossiers_clients').select('nom,statut,derniere_action,prochaine_etape').eq('client_id', id).eq('archive', false).order('date_action', { ascending: false }).limit(20),
      db.from('heures_bloc').select('bloc,heures,mois').eq('client_id', id).eq('archive', false),
      db.from('point_du_matin').select('date_envoi,elements_a_valider').eq('client_id', id).eq('archive', false).order('date_envoi', { ascending: false }).limit(7)
    ]).then(function (r) {
      if (r.some(function (x) { return x.error; })) {
        fail('Impossible de charger vos données pour le moment. Réessayez dans quelques minutes.');
      }
      var d = r.map(function (x) { return x.data || []; });
      renderClient(r[0].data);
      preparerDevis(r[0].data);
      applyOnboarding(r[0].data);
      renderDonnees(r[0].data);
      renderKpis(d, prefix, mois);
      renderBars(d[1]);
      renderAutos(d[2]);
      renderDocs(d[3]);
      renderBills(d[4]);
      renderActivity(d[5].slice(0, 10));
      renderDevis(d[6]);
      renderDossiers(d[7]);
      renderHeures(d[8], mois);
      renderMatin(d[9]);
      bureau3d(id, r[0].data, d, prefix, mois);
    });
  }

  // Vue 3D du bureau (js/bureau-3d.js) : reçoit les données déjà chargées, plus le standard et les échéances.
  // Ces trois tables n'ont pas de colonne « archive » ; un échec de lecture laisse simplement la pièce vide.
  function bureau3d(id, c, d, prefix, mois) {
    var depuis = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
    Promise.all([
      db.from('appels_manques').select('appele_le,sms_envoye').eq('client_id', id).gte('appele_le', depuis).order('appele_le', { ascending: false }).limit(200),
      db.from('demandes_appel').select('recue_le,priorite,traitee').eq('client_id', id).gte('recue_le', depuis).order('recue_le', { ascending: false }).limit(200),
      db.from('echeances_entretien').select('actif,prochaine,rappel_le').eq('client_id', id).limit(500)
    ]).then(function (x) {
      window.__bureauData = {
        entreprise: (c && c.nom_entreprise) || '', prefix: prefix, mois: mois,
        emails: d[1], autos: d[2], factures: d[4], activite: d[5], devis: d[6], dossiers: d[7], heures: d[8], matin: d[9],
        appels: x[0].data || [], demandes: x[1].data || [], echeances: x[2].data || []
      };
      window.dispatchEvent(new Event('bureau:donnees'));
    });
  }


  // Mes données : export, demande de sortie (effective 7 jours plus tard), annulation.
  var utilisateur = null;
  var SEPT_JOURS = 7 * 24 * 3600 * 1000;
  var fmtJour = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

  function donneesMsg(texte) { $('donnees-msg').textContent = texte; }

  function renderDonnees(c) {
    $('donnees').hidden = false;
    var demande = c && c.sortie_demandee_le;
    $('demander-sortie').hidden = !!demande;
    $('annuler-sortie').hidden = !demande;
    if (demande) {
      var fin = new Date(new Date(demande).getTime() + SEPT_JOURS);
      donneesMsg('Suppression demandée. Elle aura lieu le ' + fmtJour.format(fin) + ', sauf si vous annulez.');
    } else {
      donneesMsg('');
    }
  }

  $('export-donnees').addEventListener('click', function () {
    donneesMsg('Préparation de votre export…');
    db.rpc('exporter_mes_donnees').then(function (r) {
      if (r.error || !r.data || r.data.ok === false) return donneesMsg('Export impossible pour le moment. Réessayez plus tard.');
      var blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
      var lien = document.createElement('a');
      lien.href = URL.createObjectURL(blob);
      lien.download = 'mes-donnees-fischer-automate.json';
      document.body.appendChild(lien);
      lien.click();
      lien.remove();
      donneesMsg('Export téléchargé.');
    });
  });

  $('demander-sortie').addEventListener('click', function () {
    if (!window.confirm('Demander la suppression de vos données et de votre accès ? Elle aura lieu dans 7 jours. Vous pouvez annuler d\'ici là.')) return;
    donneesMsg('Demande en cours…');
    db.rpc('demander_sortie').then(function (r) {
      if (r.error || !r.data || r.data.ok === false) return donneesMsg('Demande impossible pour le moment. Réessayez plus tard.');
      if (utilisateur) load(utilisateur);
    });
  });

  $('annuler-sortie').addEventListener('click', function () {
    donneesMsg('Annulation en cours…');
    db.rpc('annuler_sortie').then(function (r) {
      if (r.error || !r.data || r.data.ok === false) return donneesMsg('Annulation impossible pour le moment. Réessayez plus tard.');
      if (utilisateur) load(utilisateur);
    });
  });

  // Questionnaire de démarrage : affiché à la première connexion, puis modifiable jusqu'à la mise en service.
  var CHAMPS = ['nom_entreprise', 'adresse', 'siren', 'telephone', 'email_contact', 'mention_tva', 'delai_paiement_jours', 'iban', 'email_comptable', 'signature', 'delai_reponse', 'faq', 'avis_google_url', 'email_alertes', 'feuille_echeances_url'];
  var LIBELLES = { nom_entreprise: 'Nom de l\'entreprise', adresse: 'Adresse', siren: 'SIREN ou SIRET', telephone: 'Téléphone', email_contact: 'Email de contact', mention_tva: 'Mention de TVA', delai_paiement_jours: 'Délai de paiement', iban: 'IBAN', email_comptable: 'Email du comptable', signature: 'Signature', delai_reponse: 'Délai de réponse', faq: 'Informations pour vos clients', avis_google_url: 'Lien d\'avis Google', email_alertes: 'Adresse des alertes', feuille_echeances_url: 'Lien de la feuille d\'échéances' };
  var saveTimer = null;

  function applyOnboarding(c) {
    var statut = (c && c.onboarding_statut) || 'en_service';
    $('onb-recu').hidden = statut !== 'recu';
    if (statut === 'a_remplir') showOnboarding(c, true);
    else if (statut === 'recu') $('onb-edit').onclick = function () { showOnboarding(c, false); };
  }

  function showOnboarding(c, brouillon) {
    var form = $('onb-form');
    form._brouillon = brouillon;
    CHAMPS.forEach(function (k) {
      var f = form.elements[k];
      if (f && c && c[k] !== null && c[k] !== undefined && !f.value) f.value = c[k];
    });
    $('onboarding').hidden = false;
    document.body.classList.add('is-onboarding');
    window.scrollTo(0, 0);
    if (brouillon) {
      // Une saisie inachevée reprend là où elle s'est arrêtée.
      db.rpc('lire_brouillon_questionnaire').then(function (r) {
        var b = r.data;
        if (r.error || !b) return;
        Object.keys(b).forEach(function (k) {
          var f = form.elements[k];
          if (!f || k === 'acces') return;
          f.value = b[k];
        });
        if (b.acces) {
          Array.prototype.forEach.call(form.querySelectorAll('input[name=acces]'), function (n) {
            n.checked = b.acces.indexOf(n.value) !== -1;
          });
        }
        if (b.message) form.elements.message.value = b.message;
        if (form.elements.nom_entreprise.value === 'Nouveau client') form.elements.nom_entreprise.value = '';
        $('onb-save').textContent = 'Votre saisie précédente a été retrouvée.';
      });
    }
  }

  function collecter(form) {
    var rep = {}, acces = [];
    CHAMPS.concat(['message']).forEach(function (k) {
      var f = form.elements[k];
      if (f) rep[k] = f.value.trim();
    });
    Array.prototype.forEach.call(form.querySelectorAll('input[name=acces]:checked'), function (n) { acces.push(n.value); });
    rep.acces = acces.join(', ');
    return rep;
  }

  function showErrors(items, lead) {
    var box = $('onb-errors');
    box.textContent = '';
    box.appendChild(el('strong', null, lead));
    if (items.length) {
      var ul = el('ul');
      items.forEach(function (t) { ul.appendChild(el('li', null, t)); });
      box.appendChild(ul);
    }
    box.hidden = false;
    box.scrollIntoView({ block: 'center' });
  }

  // Sauvegarde automatique du brouillon, 1,2 s après la dernière saisie.
  ['input', 'change'].forEach(function (type) {
    $('onb-form').addEventListener(type, function (e) {
      var form = e.currentTarget;
      if (!form._brouillon) return;
      clearTimeout(saveTimer);
      $('onb-save').textContent = 'Enregistrement…';
      saveTimer = setTimeout(function () {
        db.rpc('sauver_brouillon_questionnaire', { p_reponses: collecter(form) }).then(function (r) {
          $('onb-save').textContent = (r.error || !r.data || !r.data.ok) ? '' : 'Brouillon enregistré.';
        });
      }, 1200);
    });
  });

  $('onb-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var form = e.target, btn = form.querySelector('.onb-submit');
    var problemes = [];
    Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (n) { n.removeAttribute('aria-invalid'); });
    var rep = collecter(form);
    rep.cgv = form.elements.cgv.checked ? 'true' : 'false';
    // Contrôle rapide côté page ; le serveur revalide tout.
    Array.prototype.forEach.call(form.querySelectorAll('[required]'), function (n) {
      if (!n.value.trim()) { n.setAttribute('aria-invalid', 'true'); problemes.push(LIBELLES[n.name] + ' : à compléter'); }
    });
    if (rep.cgv !== 'true') problemes.push('Acceptez les conditions générales pour continuer');
    if (problemes.length) return showErrors(problemes, 'Quelques informations manquent :');
    $('onb-errors').hidden = true;
    btn.disabled = true;
    clearTimeout(saveTimer);
    db.rpc('soumettre_questionnaire', { p_reponses: rep }).then(function (r) {
      btn.disabled = false;
      var res = r.data;
      if (r.error || !res) return showErrors([], 'L\'envoi a échoué. Vérifiez votre connexion et réessayez dans un instant.');
      if (!res.ok) {
        var liste = [];
        (res.manquants || []).forEach(function (k) {
          var f = form.elements[k]; if (f) f.setAttribute('aria-invalid', 'true');
          liste.push((LIBELLES[k] || k) + ' : à compléter');
        });
        (res.ignores || []).forEach(function (x) {
          var f = form.elements[x.champ]; if (f) f.setAttribute('aria-invalid', 'true');
          liste.push((LIBELLES[x.champ] || x.champ) + ' : ' + x.raison);
        });
        return showErrors(liste, res.erreur || 'Certaines réponses sont à corriger.');
      }
      form._brouillon = false;
      $('onboarding').hidden = true;
      document.body.classList.remove('is-onboarding');
      window.scrollTo(0, 0);
      load({ id: form._uid });
    });
  });

  var DEVIS = { brouillon: ['', 'Brouillon'], envoye: ['', 'Envoyé'], signe: ['ok', 'Signé'], refuse: ['warn', 'Refusé'], en_attente: ['', 'En attente'] };
  var DOSSIER = { ouvert: ['', 'Ouvert'], en_cours: ['', 'En cours'], clos: ['ok', 'Clos'] };
  var BLOCS = [['emails', 'Emails et demandes'], ['devis', 'Devis et relances'], ['dossiers', 'Suivi et dossiers clients'], ['facturation', 'Facturation en brouillon'], ['matin', 'Point du matin']];

  function renderKpis(d, prefix, mois) {
    var heures = d[8].filter(function (h) { return h.mois === mois; }).reduce(function (t, h) { return t + Number(h.heures); }, 0);
    var emails = d[1].filter(function (e) { return e.semaine_debut.indexOf(prefix) === 0; }).reduce(function (t, e) { return t + e.nombre; }, 0);
    var factures = d[4].filter(function (f) { return f.date_emission.indexOf(prefix) === 0; }).length;
    var relances = d[6].filter(function (x) { return x.derniere_relance && x.derniere_relance.indexOf(prefix) === 0; }).reduce(function (t, x) { return t + x.nb_relances; }, 0);
    $('k-heures').textContent = heures.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' h';
    $('k-emails').textContent = emails;
    $('k-factures').textContent = factures;
    $('k-relances').textContent = relances;
    $('k-emails-d').textContent = d[1].length ? 'Sur les dernières semaines' : 'Pas encore de données';
    $('k-factures-d').textContent = factures ? 'Saisies par les automatisations' : 'Pas encore de factures ce mois';
    $('k-relances-d').textContent = relances ? 'Relances de devis' : 'Aucune relance ce mois';
  }

  function renderDevis(rows) {
    var ul = $('l-devis');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucun devis suivi pour le moment.');
    rows.forEach(function (x) {
      var li = el('li', null);
      li.appendChild(el('span', null, x.numero + ' · ' + x.destinataire));
      li.appendChild(el('span', null, x.montant_ttc !== null ? fmtEur.format(Number(x.montant_ttc)) : '—'));
      li.appendChild(status(DEVIS[x.statut] || ['', x.statut]));
      li.appendChild(el('span', 'muted', 'Relances : ' + x.nb_relances + (x.derniere_relance ? ' (dernière le ' + fmtDay.format(new Date(x.derniere_relance)) + ')' : '')));
      ul.appendChild(li);
    });
  }

  function renderDossiers(rows) {
    var ul = $('l-dossiers');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucun dossier pour le moment.');
    rows.forEach(function (x) {
      var li = el('li', null);
      li.appendChild(el('span', null, x.nom));
      li.appendChild(status(DOSSIER[x.statut] || ['', x.statut]));
      li.appendChild(el('span', 'muted', x.prochaine_etape ? 'Prochaine étape : ' + x.prochaine_etape : (x.derniere_action || '')));
      ul.appendChild(li);
    });
  }

  function renderHeures(rows, mois) {
    var ul = $('l-heures');
    ul.textContent = '';
    var valeurs = BLOCS.map(function (b) {
      var row = rows.filter(function (h) { return h.bloc === b[0] && h.mois === mois; })[0];
      return { label: b[1], h: row ? Number(row.heures) : 0 };
    });
    var max = Math.max.apply(null, valeurs.map(function (v) { return v.h; })) || 1;
    valeurs.forEach(function (v) {
      var li = el('li');
      li.appendChild(el('span', null, v.label));
      var bar = el('div', 'hbar');
      var i = el('i');
      i.style.width = Math.round((v.h / max) * 100) + '%';
      bar.appendChild(i);
      li.appendChild(bar);
      li.appendChild(el('b', null, v.h.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' h'));
      ul.appendChild(li);
    });
  }

  function renderMatin(rows) {
    var ul = $('l-matin');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucun point du matin envoyé pour le moment.');
    rows.forEach(function (m) {
      var li = el('li');
      li.appendChild(el('time', null, fmtDay.format(new Date(m.date_envoi))));
      li.appendChild(el('span', null, m.elements_a_valider + ' élément(s) à valider'));
      ul.appendChild(li);
    });
  }

  // Onglets « Tableau de bord » et « Créer un devis » (adresse directe : espace-client.html#devis).
  var ONGLETS = ['tableau', 'devis'];
  function ouvrirOnglet(nom, focus) {
    ONGLETS.forEach(function (n) {
      var actif = n === nom, o = $('o-' + n);
      o.setAttribute('aria-selected', actif ? 'true' : 'false');
      o.tabIndex = actif ? 0 : -1;
      $('vue-' + n).hidden = !actif;
      if (actif && focus) o.focus();
    });
    if (window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + (nom === 'devis' ? '#devis' : ''));
  }
  $('vue-tableau').setAttribute('role', 'tabpanel');
  $('vue-tableau').setAttribute('aria-labelledby', 'o-tableau');
  ONGLETS.forEach(function (n, i) {
    $('o-' + n).addEventListener('click', function () { ouvrirOnglet(n); });
    $('o-' + n).addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') ouvrirOnglet(ONGLETS[1 - i], true);
    });
  });
  if (window.location.hash === '#devis') ouvrirOnglet('devis');

  // Création d'un devis : la page envoie les 5 réponses, Make prépare le PDF et le brouillon Gmail.
  // Le prix et la TVA viennent toujours de l'artisan : rien n'est proposé ni calculé à sa place, sauf le total.
  var devisForm = $('devis-form');
  var devisCle = null;   // une clé par devis : toucher deux fois le bouton ne crée pas deux devis
  var devisSuivi = null;

  function preparerDevis(c) {
    var franchise = /non applicable|293/i.test((c && c.mention_tva) || '');
    var liste = devisForm.elements.taux_tva, choisi = liste.value;
    liste.textContent = '';
    (franchise ? [['0', 'Sans TVA (art. 293 B)']] : [['', 'À choisir'], ['20', '20 %'], ['10', '10 %'], ['5.5', '5,5 %']]).forEach(function (x) {
      var o = el('option', null, x[1]);
      o.value = x[0];
      liste.appendChild(o);
    });
    if (choisi) liste.value = choisi;
    totalDevis();
    db.rpc('formulaire_devis_branche').then(function (r) {
      var ferme = r.data === false;
      $('devis-ferme').hidden = !ferme;
      if (ferme) $('devis-intro').hidden = true;
      if (ferme) devisForm.hidden = true;
      else if ($('devis-suite').hidden) devisForm.hidden = false;
    });
  }

  // « 1 250,50 », « 1250.5 » ou « 1.250 » → nombre ; tout le reste → null.
  function lirePrix(t) {
    t = t.replace(/[\s\u00a0\u202f€]/g, '');
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '');
    t = t.replace(',', '.');
    return /^\d{1,7}(\.\d{1,2})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
  }

  function totalDevis() {
    var prix = lirePrix(devisForm.elements.montant_ht.value), taux = devisForm.elements.taux_tva.value;
    $('devis-total').textContent = prix === null || taux === '' ? ''
      : taux === '0' ? 'Total du devis : ' + fmtEur.format(prix) + ', sans TVA'
      : 'Total du devis : ' + fmtEur.format(Math.round(prix * (100 + Number(taux)) + 1e-6) / 100) + ' TTC';
  }
  devisForm.addEventListener('input', function (e) {
    totalDevis();
    e.target.removeAttribute('aria-invalid');
    $('devis-erreur').hidden = true;
  });
  devisForm.addEventListener('change', totalDevis);

  function erreurDevis(texte, champ) {
    $('devis-erreur').textContent = texte;
    $('devis-erreur').hidden = false;
    var f = champ && devisForm.elements[champ];
    if (f) { f.setAttribute('aria-invalid', 'true'); f.focus(); }
  }

  function suiteDevis(titre, texte, fini) {
    devisForm.hidden = true;
    $('devis-intro').hidden = true;
    $('devis-suite').hidden = false;
    $('devis-suite-titre').textContent = titre;
    $('devis-suite-texte').textContent = texte;
    $('devis-gmail').hidden = fini !== 'pret';
    $('devis-autre').hidden = !fini;
    $('vue-devis').scrollIntoView({ block: 'nearest' });
  }

  function montrerFormulaire() {
    $('devis-suite').hidden = true;
    $('devis-intro').hidden = false;
    devisForm.hidden = false;
  }

  function suivreDevis(id, nom, debut) {
    db.from('demandes_devis').select('statut,numero').eq('id', id).maybeSingle().then(function (r) {
      var d = r.data;
      if (d && d.statut === 'prete') {
        devisCle = null;
        suiteDevis('Devis ' + d.numero + ' prêt', 'Il est dans vos brouillons Gmail, avec le PDF joint, adressé à ' + nom + '. Relisez-le, puis cliquez sur «\u00a0Envoyer\u00a0».', 'pret');
        if (utilisateur) load(utilisateur);
        return;
      }
      if (d && d.statut === 'erreur') {
        // La clé est gardée : le nouvel essai reprend le même numéro de devis.
        montrerFormulaire();
        erreurDevis('Le devis n\'a pas pu être préparé. Rien n\'est parti chez votre client. Vos réponses sont gardées : réessayez dans quelques minutes.');
        return;
      }
      if (Date.now() - debut > 90000) {
        devisCle = null;
        suiteDevis('Votre demande est enregistrée', 'La préparation prend plus de temps que prévu. Le devis arrivera dans vos brouillons Gmail : inutile de le refaire. S\'il n\'y est pas dans une heure, écrivez-nous.', 'attente');
        return;
      }
      devisSuivi = setTimeout(function () { suivreDevis(id, nom, debut); }, 3000);
    });
  }

  devisForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = devisForm.elements, btn = devisForm.querySelector('.onb-submit');
    $('devis-erreur').hidden = true;
    Array.prototype.forEach.call(devisForm.querySelectorAll('[aria-invalid]'), function (n) { n.removeAttribute('aria-invalid'); });
    var prix = lirePrix(f.montant_ht.value), nom = f.destinataire.value.trim();
    if (!nom) return erreurDevis('Indiquez le nom de votre client.', 'destinataire');
    if (!f.email.value.trim() || !f.email.checkValidity()) return erreurDevis('L\'adresse email de votre client n\'est pas valable.', 'email');
    if (!f.designation.value.trim()) return erreurDevis('Décrivez le travail à faire.', 'designation');
    if (prix === null) return erreurDevis('Indiquez votre prix hors taxes, par exemple 1250 ou 1250,50.', 'montant_ht');
    if (f.taux_tva.value === '') return erreurDevis('Choisissez le taux de TVA.', 'taux_tva');
    devisCle = devisCle || window.crypto.randomUUID();
    btn.disabled = true;
    db.rpc('demander_devis', { p_demande: {
      cle: devisCle, destinataire: nom, email: f.email.value.trim(), designation: f.designation.value.trim(),
      montant_ht: prix.toFixed(2), taux_tva: f.taux_tva.value
    } }).then(function (r) {
      btn.disabled = false;
      if (r.error || !r.data) return erreurDevis('L\'envoi a échoué. Vérifiez votre connexion et réessayez.');
      if (!r.data.ok) return erreurDevis(r.data.erreur, r.data.champ);
      suiteDevis('Préparation du devis…', 'Comptez une dizaine de secondes.', '');
      suivreDevis(r.data.id, nom, Date.now());
    });
  });

  $('devis-autre').addEventListener('click', function () {
    clearTimeout(devisSuivi);
    devisCle = null;
    devisForm.reset();
    totalDevis();
    montrerFormulaire();
    devisForm.elements.destinataire.focus();
  });

  function renderClient(c) {
    var name = (c && c.nom_entreprise) || 'votre entreprise';
    $('greet').textContent = 'Bonjour, ' + name + '.';
    $('who-name').textContent = name;
    $('avatar').textContent = name.split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase();
  }

  function renderBars(rows) {
    var box = $('l-bars');
    box.textContent = '';
    if (!rows.length) {
      $('l-bars-note').textContent = 'Pas encore d\'emails triés cette période.';
      return;
    }
    rows = rows.slice().reverse();
    var max = Math.max.apply(null, rows.map(function (r) { return r.nombre; })) || 1;
    rows.forEach(function (r) {
      var s = document.createElement('span');
      s.setAttribute('role', 'presentation');
      s.title = 'Semaine du ' + fmtDay.format(new Date(r.semaine_debut)) + ' : ' + r.nombre + ' emails';
      s.style.height = Math.max(4, Math.round((r.nombre / max) * 100)) + '%';
      box.appendChild(s);
    });
  }

  function renderAutos(rows) {
    var ul = $('l-auto');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucune automatisation enregistrée.');
    rows.forEach(function (a) {
      var li = el('li', null);
      li.appendChild(el('span', null, a.nom));
      li.appendChild(status(AUTO[a.statut] || ['', a.statut]));
      var detail = a.statut === 'erreur' && a.derniere_erreur
        ? a.derniere_erreur
        : (a.dernier_passage ? 'Dernier passage : ' + fmtMoment.format(new Date(a.dernier_passage)) : 'Pas encore de passage');
      li.appendChild(el('span', 'muted', detail));
      ul.appendChild(li);
    });
  }

  function renderDocs(rows) {
    var ul = $('l-docs');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucun document pour le moment.');
    rows.forEach(function (d) {
      var li = el('li', null);
      if (d.url && /^https:\/\//.test(d.url)) {
        var a = el('a', null, d.nom);
        a.href = d.url;
        a.target = '_blank';
        a.rel = 'noopener';
        li.appendChild(a);
      } else {
        li.appendChild(el('span', null, d.nom));
      }
      li.appendChild(el('span', 'muted', fmtDay.format(new Date(d.date_doc))));
      ul.appendChild(li);
    });
  }

  function renderBills(rows) {
    var ul = $('l-bill');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucune facture pour le moment.');
    rows.forEach(function (f) {
      var li = el('li', null);
      li.appendChild(el('span', null, (f.type === 'fournisseur' ? 'Facture fournisseur ' : 'Facture ') + f.numero + ' · ' + fmtDay.format(new Date(f.date_emission))));
      li.appendChild(el('span', null, fmtEur.format(Number(f.montant_ttc))));
      li.appendChild(status(FACT[f.statut] || ['', f.statut]));
      ul.appendChild(li);
    });
  }

  function renderActivity(rows) {
    var ul = $('l-activity');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucune activité récente.');
    rows.forEach(function (a) {
      var li = el('li', null);
      li.appendChild(el('time', null, fmtMoment.format(new Date(a.date_evt))));
      li.appendChild(el('span', null, a.texte));
      ul.appendChild(li);
    });
  }

  if (acces !== undefined) { ouvrirAcces(); return; }

  // Session existante ?
  db.auth.getSession().then(function (r) {
    var session = r.data && r.data.session;
    if (invitation) {
      if (session) showReset();
      else {
        $('login').hidden = false;
        $('login-msg').textContent = 'Ce lien d\'invitation a expiré. Utilisez « Mot de passe oublié » pour en recevoir un nouveau.';
      }
      return;
    }
    if (recuperation) {
      if (session) showReset();
      else {
        $('login').hidden = false;
        $('login-msg').textContent = 'Ce lien de réinitialisation a expiré. Utilisez « Mot de passe oublié » pour en recevoir un nouveau.';
      }
      return;
    }
    if (session) { enter(session.user); return; }
    $('login').hidden = false;
    if (lienRefuse) $('login-msg').textContent = LIEN_EXPIRE;
  });
})();
