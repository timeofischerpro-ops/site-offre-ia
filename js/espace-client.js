(function () {
  'use strict';

  // Renseigner ces deux valeurs une fois le projet Supabase créé (région UE).
  // La clé « anon » est publique : elle ne donne accès qu'aux lignes autorisées par les règles de sécurité (supabase/schema.sql).
  var SUPABASE_URL = 'https://bfjpvconvhwrcrbvfcfn.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJmanB2Y29udmh3cmNyYnZmY2ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDM2NDIsImV4cCI6MjExMzAxOTY0Mn0.3kOsMnbYO01WZGfuEMCkdDkhtIvq_tH6N42q-Jb6nx8';

  var $ = function (id) { return document.getElementById(id); };
  // Bibliothèque de connexion pas arrivée (réseau coupé) : le dire, au lieu d'une page vide.
  if (!window.supabase) {
    $('attente').textContent = 'Impossible d\'ouvrir votre espace : la connexion internet semble coupée. Vérifiez-la, puis rechargez la page.';
    return;
  }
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
  window.__db = db; // même session pour js/chatbot.js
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

  // Dire la vraie raison d'un refus : une coupure réseau n'est pas un mauvais mot de passe.
  function refusConnexion(err) {
    var code = err && err.status;
    if (code === 429) return 'Trop d\'essais en peu de temps. Attendez quelques minutes, puis réessayez.';
    if (err && (!code || code >= 500)) return 'Connexion impossible pour le moment. Vérifiez votre connexion internet, puis réessayez.';
    return 'Email ou mot de passe incorrect.';
  }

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
        $('login-msg').textContent = refusConnexion(r.error);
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
    montrerConnexion();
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

  function montrerConnexion() {
    $('attente').hidden = true;
    $('login').hidden = false;
  }

  function showReset() {
    $('attente').hidden = true;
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
    $('attente').hidden = true;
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
      db.from('clients').select('nom_entreprise,adresse,siren,telephone,email_contact,mention_tva,delai_paiement_jours,iban,email_comptable,signature,delai_reponse,faq,avis_google_url,email_alertes,feuille_echeances_url,fournisseur_mail,messagerie,boite_mail,mentions,onboarding_statut,sortie_demandee_le').eq('id', id).maybeSingle(),
      db.from('emails_tries').select('semaine_debut,nombre').eq('client_id', id).eq('archive', false).order('semaine_debut', { ascending: false }).limit(8),
      db.from('automatisations').select('nom,statut,dernier_passage,derniere_erreur').eq('client_id', id).order('nom'),
      db.from('documents').select('nom,date_doc,url').eq('client_id', id).eq('archive', false).order('date_doc', { ascending: false }).limit(20),
      db.from('factures').select('numero,type,montant_ttc,statut,date_emission').eq('client_id', id).eq('archive', false).order('date_emission', { ascending: false }).limit(50),
      db.from('activite').select('date_evt,texte').eq('client_id', id).eq('archive', false).order('date_evt', { ascending: false }).limit(60),
      db.from('devis').select('numero,destinataire,montant_ttc,statut,date_envoi,nb_relances,derniere_relance,reponse_le').eq('client_id', id).eq('archive', false).order('date_envoi', { ascending: false }).limit(20),
      db.from('dossiers_clients').select('nom,statut,derniere_action,prochaine_etape').eq('client_id', id).eq('archive', false).order('date_action', { ascending: false }).limit(20),
      db.from('heures_bloc').select('bloc,heures,mois').eq('client_id', id).eq('archive', false),
      db.from('point_du_matin').select('date_envoi,elements_a_valider').eq('client_id', id).eq('archive', false).order('date_envoi', { ascending: false }).limit(7)
    ]).then(function (r) {
      $('live-error').hidden = true;
      // Des données manquent : le dire, sans afficher « 0 » ou « aucun devis » à leur place.
      if (r.some(function (x) { return x.error; })) {
        return fail('Impossible de charger vos données pour le moment. Vérifiez votre connexion internet, puis rechargez la page.');
      }
      var d = r.map(function (x) { return x.data || []; });
      renderClient(r[0].data);
      reglerMessagerie(r[0].data);
      preparerDevis(r[0].data);
      preparerFormulaires(id, r[0].data);
      preparerEnvoi(id);
      // Onglet « Fiche de paie » : js/fiche-paie.js s'occupe du reste.
      window.dispatchEvent(new CustomEvent('espace:pret', { detail: Object.assign({ id: id }, r[0].data) }));
      applyOnboarding(r[0].data);
      renderDonnees(r[0].data);
      renderKpis(d, prefix, mois);
      chargerMontants(id, mois);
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

  // Messagerie du client : les textes de la page sont écrits pour Gmail, puis adaptés ici.
  var MESSAGERIE = 'gmail';
  function boite(t) {
    return MESSAGERIE === 'gmail' ? t : t.replace(/brouillons Gmail/g, MESSAGERIE === 'outlook' ? 'brouillons Outlook' : 'brouillons');
  }
  function reglerMessagerie(c) {
    MESSAGERIE = (c && c.messagerie) || 'gmail';
    var perso = /@(outlook|hotmail|live|msn)\./i.test((c && (c.boite_mail || c.email_contact)) || '');
    Array.prototype.forEach.call(document.querySelectorAll('.devis-intro'), function (p) {
      p._gmail = p._gmail || p.textContent;
      p.textContent = boite(p._gmail);
      if (p._texte) p._texte = p.textContent;
    });
    // Hors Gmail et Outlook, chaque messagerie a sa propre adresse : le bouton n'est pas proposé (voir suite).
    Array.prototype.forEach.call(document.querySelectorAll('#devis-gmail, [data-r="gmail"]'), function (a) {
      a.href = MESSAGERIE === 'outlook' ? (perso ? 'https://outlook.live.com/mail/0/drafts' : 'https://outlook.office.com/mail/drafts') : 'https://mail.google.com/mail/#drafts';
      a.textContent = boite('Ouvrir mes brouillons Gmail');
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
  var CHAMPS = ['nom_entreprise', 'adresse', 'siren', 'telephone', 'email_contact', 'mention_tva', 'delai_paiement_jours', 'iban', 'email_comptable', 'signature', 'delai_reponse', 'faq', 'avis_google_url', 'email_alertes', 'feuille_echeances_url', 'fournisseur_mail'];
  var LIBELLES = { nom_entreprise: 'Nom de l\'entreprise', adresse: 'Adresse', siren: 'SIREN ou SIRET', telephone: 'Téléphone', email_contact: 'Email de contact', mention_tva: 'Mention de TVA', delai_paiement_jours: 'Délai de paiement', iban: 'IBAN', email_comptable: 'Email du comptable', signature: 'Signature', delai_reponse: 'Délai de réponse', faq: 'Informations pour vos clients', avis_google_url: 'Lien d\'avis Google', email_alertes: 'Adresse des alertes', feuille_echeances_url: 'Lien de la feuille d\'échéances', fournisseur_mail: 'Votre messagerie' };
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
  // Trois blocs vendus ; les heures sont mesurées par famille d'automatisations (emails et dossiers = un seul bloc).
  var BLOCS = [[['devis'], 'Devis et relances'], [['emails', 'dossiers'], 'Emails et suivi'], [['facturation'], 'Facturation en brouillon'], [['matin'], 'Point du matin']];
  var NOMS_AUTO = { 'Emails et demandes': 'Emails et suivi : demandes', 'Suivi et dossiers clients': 'Emails et suivi : dossiers' };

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

  function dateIso(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // Totaux calculés par la base sur tous les devis et factures (les listes de la page sont limitées aux plus récents).
  function chargerMontants(id, mois) {
    db.rpc('totaux_euros', { p_client: id, p_debut: mois, p_fin: dateIso(new Date()) }).then(function (r) {
      var t = r.data;
      var ids = ['devis', 'signes', 'facture', 'encaisse'];
      if (r.error || !t) {
        ids.forEach(function (k) { $('m-' + k).textContent = '—'; $('m-' + k + '-d').textContent = 'Montant indisponible pour le moment'; });
        return;
      }
      var eur = function (n) { return fmtEur.format(Number(n)); };
      var nb = function (n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); };
      $('m-devis').textContent = eur(t.devis_envoyes);
      $('m-devis-d').textContent = nb(t.devis_envoyes_nb, 'devis envoyé', 'devis envoyés')
        + (t.devis_attente_nb ? '. En attente de réponse : ' + eur(t.devis_attente) : '');
      $('m-signes').textContent = eur(t.devis_signes);
      $('m-signes-d').textContent = nb(t.devis_signes_nb, 'devis signé', 'devis signés');
      $('m-facture').textContent = eur(t.facture);
      $('m-facture-d').textContent = nb(t.facture_nb, 'facture émise', 'factures émises');
      $('m-encaisse').textContent = eur(t.encaisse);
      $('m-encaisse-d').textContent = t.a_encaisser_nb
        ? 'Reste à encaisser : ' + eur(t.a_encaisser) + (t.retard_nb ? ', dont ' + eur(t.retard) + ' en retard' : '')
        : nb(t.encaisse_nb, 'facture payée', 'factures payées');
    });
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
      li.appendChild(el('span', 'muted', 'Relances : ' + x.nb_relances + (x.derniere_relance ? ' (dernière le ' + fmtDay.format(new Date(x.derniere_relance)) + ')' : '') + (x.statut === 'envoye' && x.reponse_le ? ', arrêtées' : '')));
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
      var h = rows.filter(function (x) { return b[0].indexOf(x.bloc) !== -1 && x.mois === mois; }).reduce(function (t, x) { return t + Number(x.heures); }, 0);
      return { label: b[1], h: h };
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

  // Onglets de l'espace client (adresse directe : espace-client.html#devis, #facture, #rendez-vous…).
  var ONGLETS = ['tableau', 'devis', 'facture', 'signature', 'rendez-vous', 'dossier', 'compte-rendu', 'fiche-paie'];
  function ouvrirOnglet(nom, focus) {
    ONGLETS.forEach(function (n) {
      var actif = n === nom, o = $('o-' + n);
      o.setAttribute('aria-selected', actif ? 'true' : 'false');
      o.tabIndex = actif ? 0 : -1;
      $('vue-' + n).hidden = !actif;
      if (actif && focus) o.focus();
    });
    if (window.history.replaceState) window.history.replaceState(null, '', window.location.pathname + (nom === 'tableau' ? '' : '#' + nom));
  }
  $('vue-tableau').setAttribute('role', 'tabpanel');
  $('vue-tableau').setAttribute('aria-labelledby', 'o-tableau');
  ONGLETS.forEach(function (n, i) {
    $('o-' + n).addEventListener('click', function () { ouvrirOnglet(n); });
    $('o-' + n).addEventListener('keydown', function (e) {
      var pas = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (pas) ouvrirOnglet(ONGLETS[(i + pas + ONGLETS.length) % ONGLETS.length], true);
    });
  });
  if (ONGLETS.indexOf(window.location.hash.slice(1)) > 0) ouvrirOnglet(window.location.hash.slice(1));

  // Envoi automatique (supabase/envoi-automatique.sql). Éteint par défaut. L'artisan choisit ses mails et signe un accord, nous validons ;
  // la base revérifie tout juste avant chaque envoi et garde le brouillon au moindre doute.
  var ENVOI = { types: {}, plafond: null };   // types : « eteint », « demande » (à valider) ou « actif »
  var aSigner = [];   // mails cochés, pas encore demandés : l'accord reste à signer
  function part(t) { return ENVOI.types[t] === 'actif'; }
  var COPIE = 'Vous le retrouvez dans vos messages envoyés.';
  var TYPES_ENVOI = [
    ['devis', 'Devis', 'Dès que vous le créez, avec le PDF.'],
    ['relance_devis', 'Relances de devis', '3, 7 et 14 jours après l\'envoi. Elles s\'arrêtent si votre client répond.'],
    ['signature', 'Remerciement après signature', 'Dès que vous notez un devis signé.'],
    ['rendez_vous', 'Confirmation de rendez-vous', 'Dès que vous enregistrez le rendez-vous.'],
    ['rappel_rdv', 'Rappel de rendez-vous', 'La veille, en fin de journée.'],
    ['facture', 'Factures', 'Dès que vous la créez, avec le PDF.'],
    ['impaye', 'Relances de factures impayées', 'Les 2 premiers rappels. Notez bien vos factures payées, sinon votre client reçoit un rappel pour rien.'],
    ['dossier', 'Mail de bienvenue', 'Dès que vous ouvrez un dossier.'],
    ['pieces', 'Relance des pièces manquantes', 'Tous les 5 jours, tant qu\'il manque une pièce.'],
    ['avis', 'Demande d\'avis Google', 'Le lendemain, si vous l\'avez cochée en terminant le dossier.'],
    ['accuse', 'Accusé de réception d\'une demande', 'Dès qu\'une demande de devis ou une urgence arrive.'],
    ['candidature', 'Réponse d\'attente aux candidatures', 'Dès qu\'une candidature arrive, une fois tous les 30 jours au plus par candidat.']
  ];
  var FORM_ENVOI = {
    devis: ['ce devis part chez votre client dès qu\'il est prêt', 'Préparer et envoyer le devis'],
    facture: ['cette facture part chez votre client dès qu\'elle est prête', 'Préparer et envoyer la facture'],
    signature: ['le remerciement part tout seul chez votre client', null],
    rendez_vous: ['la confirmation part toute seule chez votre client', null],
    dossier: ['le mail de bienvenue part tout seul chez votre client', null]
  };

  function pasParti(e, sinon) {
    if (!e) return sinon;
    return ' ' + (e.statut === 'garde' ? 'Nous ne l\'avons pas envoyé tout seul : ' + e.raison + '. Vérifiez-le, puis cliquez sur «\u00a0Envoyer\u00a0».'
      : e.statut === 'echec' ? 'L\'envoi automatique a échoué : envoyez-le vous-même depuis vos brouillons.'
        : 'L\'envoi est encore en cours : regardez vos messages envoyés dans une minute avant de l\'envoyer vous-même.');
  }

  // Attend le résultat de l'envoi (20 secondes au plus). Type éteint : réponse immédiate, le mail est en brouillon.
  function resultatEnvoi(type, id, suite) {
    if (!type || !part(type)) return suite(null);
    var debut = Date.now();
    (function voir() {
      db.from('envois').select('statut,raison').eq('reference', id).limit(1).then(function (r) {
        var e = r.data && r.data[0];
        if (e && e.statut !== 'en_cours') return suite(e);
        if (Date.now() - debut > 20000) return suite({ statut: 'en_cours' });
        setTimeout(voir, 2000);
      });
    })();
  }

  function preparerEnvoi(id) {
    db.rpc('reglages_envoi').then(function (r) {
      if (r.error || !r.data) return;
      ENVOI = r.data;
      afficherEnvoi();
    });
    db.from('envois').select('libelle,statut,raison,cree_le').eq('client_id', id).order('cree_le', { ascending: false }).limit(5).then(function (r) {
      var rows = r.data || [], ul = $('envoi-liste');
      $('envoi-suite').hidden = !rows.length;
      ul.textContent = '';
      rows.forEach(function (e) {
        ligneSuivi(ul, e.libelle, fmtMoment.format(new Date(e.cree_le)) + (e.raison ? ', ' + e.raison : ''),
          e.statut === 'envoye' ? ['ok', 'Envoyé'] : e.statut === 'en_cours' ? ['', 'En cours'] : ['warn', 'À relire']);
      });
    });
    db.from('accords_envoi').select('nom,signe_le,texte').eq('client_id', id).order('signe_le', { ascending: false }).then(function (r) {
      var rows = r.data || [], box = $('accords-liste');
      $('envoi-accords').hidden = !rows.length;
      box.textContent = '';
      rows.forEach(function (a) {
        var d = el('details', 'envoi-signe');
        d.appendChild(el('summary', null, 'Signé par ' + a.nom + ' le ' + fmtMoment.format(new Date(a.signe_le))));
        d.appendChild(el('div', 'envoi-texte', a.texte));
        box.appendChild(d);
      });
    });
  }

  function afficherEnvoi() {
    var ul = $('envoi-types'), enService = TYPES_ENVOI.filter(function (t) { return t[0] in ENVOI.types; });
    $('envoi').hidden = false;
    ul.textContent = '';
    TYPES_ENVOI.forEach(function (t) {
      var pret = t[0] in ENVOI.types, li = el('li'), lab = el('label', 'envoi-ligne'), txt = el('span'), c = document.createElement('input');
      txt.appendChild(el('strong', null, t[1]));
      txt.appendChild(el('span', 'hint', pret ? t[2] : 'Pas encore en service pour votre entreprise.'));
      c.type = 'checkbox';
      c.setAttribute('role', 'switch');
      c.id = 'envoi-' + t[0];
      var signature = aSigner.indexOf(t[0]) >= 0;
      c.checked = pret && (signature || ENVOI.types[t[0]] !== 'eteint');
      c.disabled = !pret;
      c.addEventListener('change', function () { reglerEnvoi(t[0], c); });
      if (c.checked) txt.appendChild(status(part(t[0]) ? ['ok', 'En service'] : ['warn', signature ? 'Accord à signer' : 'Demandé, à valider par nous']));
      lab.appendChild(txt);
      lab.appendChild(c);
      li.appendChild(lab);
      ul.appendChild(li);
    });
    $('envoi-tout').disabled = !enService.length;
    $('envoi-tout').checked = enService.length > 0 && enService.every(function (t) { return ENVOI.types[t[0]] !== 'eteint' || aSigner.indexOf(t[0]) >= 0; });
    $('envoi-tout-aide').textContent = enService.length ? 'Tous les mails de la liste.' : 'Pas encore en service pour votre entreprise.';
    if (document.activeElement !== $('envoi-montant')) $('envoi-montant').value = String(ENVOI.plafond).replace('.', ',');
    // Chaque formulaire dit, avant le clic, si le mail partira tout seul.
    Object.keys(FORM_ENVOI).forEach(function (t) {
      var actif = part(t), F = FORMULAIRES[t], note = F ? F.r('auto') : $('devis-auto'), intro = F ? F.r('intro') : $('devis-intro');
      var bouton = (F ? F.form : devisForm).querySelector('.onb-submit');
      note.hidden = !actif;
      note.textContent = 'Envoi automatique activé : ' + FORM_ENVOI[t][0] + ', sans relecture.'
        + (t === 'devis' || t === 'facture' ? ' Au-dessus de ' + fmtEur.format(Number(ENVOI.plafond)) + ', il reste en brouillon.' : '');
      if (t === 'facture') note.textContent = note.textContent.replace('il reste', 'elle reste');
      if (!intro._texte) { intro._texte = intro.textContent; bouton._texte = bouton.textContent; }
      intro.textContent = !actif ? intro._texte : t === 'devis' || t === 'facture' ? 'Remplissez ces cases, puis vérifiez-les : le document part sans autre relecture.'
        : intro._texte.replace(boite('arrive dans vos brouillons Gmail'), 'part tout seul').replace('La confirmation pour votre client part tout seul', 'La confirmation part toute seule chez votre client');
      if (FORM_ENVOI[t][1]) bouton.textContent = actif ? FORM_ENVOI[t][1] : bouton._texte;
    });
  }

  // Arrêt : immédiat. Demande : rien ne part à la base avant la signature de l'accord.
  function reglerEnvoi(type, caseCochee) {
    var oui = caseCochee.checked, foyer = caseCochee.id;
    var vises = Object.keys(ENVOI.types).filter(function (t) { return type === 'tout' || t === type; });
    $('envoi-erreur').hidden = true;
    $('envoi-msg').textContent = '';
    aSigner = aSigner.filter(function (t) { return vises.indexOf(t) < 0; });
    if (oui) {
      aSigner = aSigner.concat(vises.filter(function (t) { return ENVOI.types[t] === 'eteint'; }));
      return lireAccord(foyer);
    }
    if (vises.every(function (t) { return ENVOI.types[t] === 'eteint'; })) return lireAccord(foyer);
    caseCochee.disabled = true;
    db.rpc('regler_envoi', { p_type: type, p_valeur: 'non' }).then(function (r) {
      caseCochee.disabled = false;
      if (r.error || !r.data || !r.data.ok) {
        caseCochee.checked = true;
        $('envoi-erreur').textContent = (r.data && r.data.erreur) || 'Le réglage n\'a pas été enregistré. Vérifiez votre connexion et réessayez.';
        $('envoi-erreur').hidden = false;
        return;
      }
      vises.forEach(function (t) { ENVOI.types[t] = 'eteint'; });
      lireAccord(foyer, boite('Arrêté. Vos prochains mails vous attendront dans vos brouillons Gmail.'));
    });
  }
  $('envoi-tout').addEventListener('change', function () { reglerEnvoi('tout', this); });

  // Accord à signer pour les mails cochés. Le texte est écrit par la base ; toute nouvelle liste demande une nouvelle lecture.
  var accordForm = $('envoi-accord'), accordEmpreinte = null, accordTour = 0;
  function lireAccord(foyer, message) {
    var tour = ++accordTour;
    accordEmpreinte = null;
    accordForm.elements.accepte.checked = false;
    $('accord-erreur').hidden = true;
    accordForm.hidden = true;
    afficherEnvoi();
    if (foyer) $(foyer).focus();
    if (message) $('envoi-msg').textContent = message;
    if (!aSigner.length) return;
    db.rpc('accord_envoi', { p_types: aSigner }).then(function (r) {
      if (tour !== accordTour) return;
      if (r.error || !r.data || !r.data.ok) {
        aSigner = [];
        afficherEnvoi();
        $('envoi-erreur').textContent = (r.data && r.data.erreur) || 'L\'accord ne s\'est pas affiché. Vérifiez votre connexion et réessayez.';
        $('envoi-erreur').hidden = false;
        return;
      }
      accordEmpreinte = r.data.empreinte;
      $('accord-texte').textContent = r.data.texte;
      $('accord-texte').scrollTop = 0;
      accordForm.hidden = false;
      $('envoi-msg').textContent = (message ? message + ' ' : '') + 'Lisez et signez l\'accord ci-dessus pour envoyer votre demande.';
    });
  }
  $('accord-annuler').addEventListener('click', function () {
    aSigner = [];
    lireAccord('envoi-tout');
    $('envoi-msg').textContent = 'Annulé. Rien n\'a été demandé.';
  });
  accordForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var bouton = accordForm.querySelector('[type="submit"]');
    if (!accordEmpreinte || bouton.disabled) return;
    $('accord-erreur').hidden = true;
    bouton.disabled = true;
    db.rpc('signer_accord_envoi', { p_types: aSigner, p_nom: accordForm.elements.nom.value, p_accepte: accordForm.elements.accepte.checked, p_empreinte: accordEmpreinte }).then(function (r) {
      bouton.disabled = false;
      if (r.error || !r.data || !r.data.ok) {
        $('accord-erreur').textContent = (r.data && r.data.erreur) || 'La signature n\'a pas été enregistrée. Vérifiez votre connexion et réessayez.';
        $('accord-erreur').hidden = false;
        var champ = r.data && r.data.champ && accordForm.elements[r.data.champ];
        if (champ) champ.focus();
        return;
      }
      aSigner.forEach(function (t) { ENVOI.types[t] = 'demande'; });
      aSigner = [];
      accordForm.elements.nom.value = '';
      lireAccord('envoi-tout');
      $('envoi-msg').textContent = 'Accord signé, demande envoyée. Une copie arrive par mail. Nous validons, puis nous vous prévenons. D\'ici là, vos mails restent en brouillon.';
      if (utilisateur) preparerEnvoi(utilisateur.id);
    });
  });

  $('envoi-plafond').addEventListener('submit', function (e) {
    e.preventDefault();
    var champ = $('envoi-montant');
    $('envoi-erreur').hidden = true;
    db.rpc('regler_envoi', { p_type: 'plafond', p_valeur: champ.value.trim() }).then(function (r) {
      if (r.error || !r.data || !r.data.ok) {
        $('envoi-erreur').textContent = (r.data && r.data.erreur) || 'Le montant n\'a pas été enregistré. Vérifiez votre connexion et réessayez.';
        $('envoi-erreur').hidden = false;
        champ.focus();
        return;
      }
      // Montant relevé : l'accord signé ne le couvre plus. Un accord déjà affiché est relu avec le nouveau montant.
      var refaire = r.data.a_signer || [];
      refaire.forEach(function (t) { ENVOI.types[t] = 'eteint'; });
      aSigner = aSigner.concat(refaire.filter(function (t) { return aSigner.indexOf(t) < 0; }));
      db.rpc('reglages_envoi').then(function (x) {
        if (!x.error && x.data) ENVOI = x.data;
        lireAccord('envoi-montant', 'Montant enregistré.' + (refaire.length ? ' Il est plus élevé que dans votre accord : d\'ici le nouvel accord, vos devis et factures restent en brouillon.' : ''));
      });
    });
  });

  // Création d'un devis : la page envoie les réponses, Make prépare le PDF et le brouillon.
  // Les prix et la TVA viennent toujours de l'artisan : rien n'est proposé ni calculé à sa place, sauf les totaux.
  var devisForm = $('devis-form');
  var devisCle = null;   // une clé par devis : toucher deux fois le bouton ne crée pas deux devis
  var devisSuivi = null;
  var FRANCHISE = false; // entreprise sans TVA : aucun taux n'est demandé
  var MENTIONS = null;   // mentions de l'entreprise (assurance, statut…), saisies une fois

  function option(valeur, texte) {
    var o = el('option', null, texte);
    o.value = valeur;
    return o;
  }

  // Lignes d'un devis ou d'une facture : travail, quantité, unité, prix unitaire et TVA.
  var UNITES = [['u', 'Unité'], ['forfait', 'Forfait'], ['h', 'Heure'], ['jour', 'Jour'], ['m²', 'm²'], ['ml', 'Mètre (ml)'], ['m³', 'm³'], ['kg', 'kg'], ['t', 'Tonne'], ['l', 'Litre'], ['km', 'km'], ['lot', 'Lot']];
  var TAUX = [['', 'À choisir'], ['20', '20 %'], ['10', '10 %'], ['5.5', '5,5 %']];
  var LIGNES_MAX = 40;

  function creerLignes(form, zone, bouton, change) {
    function v(f, n) { return f.querySelector('[name="' + n + '"]'); }

    function ajouter(l) {
      var f = el('fieldset', 'ligne'), avant = zone.lastElementChild;
      f.appendChild(el('legend'));
      function champ(parent, texte, balise, nom, attrs, choix) {
        var lab = el('label', null, texte + ' '), c = document.createElement(balise);
        c.name = nom;
        c.autocomplete = 'off';
        Object.keys(attrs || {}).forEach(function (k) { c.setAttribute(k, attrs[k]); });
        (choix || []).forEach(function (x) { c.appendChild(option(x[0], x[1])); });
        lab.appendChild(c);
        parent.appendChild(lab);
        return c;
      }
      champ(f, 'Travail ou fourniture', 'textarea', 'designation', { rows: 2, maxlength: 1000 });
      var prix = el('div', 'ligne-prix');
      champ(prix, 'Quantité', 'input', 'quantite', { inputmode: 'decimal', maxlength: 9 }).value = '1';
      champ(prix, 'Unité', 'select', 'unite', {}, UNITES);
      champ(prix, 'Prix unitaire, en €', 'input', 'prix', { inputmode: 'decimal', maxlength: 15 });
      champ(prix, 'TVA', 'select', 'taux_tva', {}, TAUX).parentNode.className = 'ligne-tva';
      f.appendChild(prix);
      var pied = el('div', 'ligne-pied'), oter = el('button', 'link-btn', 'Retirer cette ligne');
      oter.type = 'button';
      oter.addEventListener('click', function () { f.remove(); maj(); bouton.focus(); });
      pied.appendChild(oter);
      pied.appendChild(el('strong', 'ligne-total'));
      f.appendChild(pied);
      // Une nouvelle ligne reprend l'unité et la TVA choisies sur la précédente.
      if (avant) ['unite', 'taux_tva'].forEach(function (n) { v(f, n).value = v(avant, n).value; });
      if (l) {
        v(f, 'designation').value = l.designation || '';
        if (l.quantite) v(f, 'quantite').value = String(l.quantite).replace('.', ',');
        if (l.prix) v(f, 'prix').value = String(l.prix).replace('.', ',');
        if (l.unite) {
          if (!UNITES.some(function (x) { return x[0] === l.unite; })) v(f, 'unite').appendChild(option(l.unite, l.unite));
          v(f, 'unite').value = l.unite;
        }
        if (l.taux_tva !== null && l.taux_tva !== undefined) v(f, 'taux_tva').value = String(Number(l.taux_tva));
        if (v(f, 'taux_tva').selectedIndex < 0) v(f, 'taux_tva').value = '';
      }
      zone.appendChild(f);
      maj();
      return v(f, 'designation');
    }

    function lire() {
      return Array.prototype.map.call(zone.children, function (f) {
        return { designation: v(f, 'designation').value.trim(), q: lireQuantite(v(f, 'quantite').value), unite: v(f, 'unite').value,
          p: lirePrix(v(f, 'prix').value), taux: FRANCHISE ? '0' : v(f, 'taux_tva').value };
      });
    }

    function centimes(l) { return Math.round(l.q * l.p * 100 + 1e-6); }

    // Total comme dans la base : la TVA est calculée par taux, sur la somme des lignes de ce taux.
    function total() {
      var lignes = lire(), bases = {}, ht = 0;
      if (!lignes.length || lignes.some(function (l) { return l.q === null || l.p === null || l.taux === ''; })) return null;
      lignes.forEach(function (l) { ht += centimes(l); bases[l.taux] = (bases[l.taux] || 0) + centimes(l); });
      var tva = Object.keys(bases).reduce(function (s, t) { return s + Math.round(bases[t] * Number(t) / 100 + 1e-6); }, 0);
      return { ht: ht / 100, ttc: (ht + tva) / 100 };
    }

    function maj() {
      var lignes = lire(), t = total();
      Array.prototype.forEach.call(zone.children, function (f, i) {
        var l = lignes[i];
        f.querySelector('legend').textContent = 'Ligne ' + (i + 1);
        f.querySelector('.link-btn').hidden = lignes.length === 1;
        f.querySelector('.ligne-tva').hidden = FRANCHISE;
        v(f, 'prix').parentNode.firstChild.data = 'Prix unitaire' + (FRANCHISE ? '' : ' HT') + ', en € ';
        f.querySelector('.ligne-total').textContent = l.q !== null && l.p !== null ? fmtEur.format(centimes(l) / 100) + (FRANCHISE ? '' : ' HT') : '';
      });
      bouton.hidden = lignes.length >= LIGNES_MAX;
      form.querySelector('[data-reduit]').hidden = !lignes.some(function (l) { return l.taux === '10' || l.taux === '5.5'; });
      change(!t ? '' : FRANCHISE ? fmtEur.format(t.ht) + ', sans TVA' : fmtEur.format(t.ht) + ' HT, ' + fmtEur.format(t.ttc) + ' TTC');
    }

    // Première erreur de saisie : [texte, champ], sinon null.
    function faute() {
      var lignes = lire();
      for (var i = 0; i < lignes.length; i++) {
        var l = lignes[i], f = zone.children[i], t = 'Ligne ' + (i + 1) + ' : ';
        if (!l.designation) return [t + 'décrivez le travail.', v(f, 'designation')];
        if (l.q === null) return [t + 'indiquez la quantité, par exemple 1 ou 2,5.', v(f, 'quantite')];
        if (l.p === null) return [t + 'indiquez votre prix hors taxes, par exemple 1250 ou 1250,50.', v(f, 'prix')];
        if (l.taux === '') return [t + 'choisissez le taux de TVA.', v(f, 'taux_tva')];
      }
      return null;
    }

    form.addEventListener('input', maj);
    form.addEventListener('change', maj);
    bouton.addEventListener('click', function () { ajouter().focus(); });
    return {
      maj: maj, faute: faute,
      remplir: function (liste) { zone.textContent = ''; (liste && liste.length ? liste : [null]).forEach(ajouter); },
      // Virgule obligatoire : la base lirait « 2.125 » comme 2 125.
      envoyer: function () {
        return lire().map(function (l) { return { designation: l.designation, quantite: String(l.q).replace('.', ','), unite: l.unite, prix: l.p.toFixed(2), taux_tva: l.taux }; });
      }
    };
  }

  function lireQuantite(t) {
    t = t.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
    return /^\d{1,6}(\.\d{1,3})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
  }

  // Champ nommé par la base. Pour une ligne, « Ligne 2 : … » donne la bonne ligne.
  function champDe(form, nom, texte) {
    var n = /^Ligne (\d+)/.exec(texte || ''), liste = nom ? form.querySelectorAll('[name="' + nom + '"]') : [];
    return liste[n ? n[1] - 1 : 0];
  }

  var devisLignes = creerLignes(devisForm, $('devis-lignes'), $('devis-ajouter'), function (t) {
    $('devis-total').textContent = t && 'Total du devis : ' + t;
  });
  devisLignes.remplir();

  // Questions qui dépendent d'une autre réponse.
  function montrerQuestions() {
    var f = devisForm.elements, pro = f.pro.value;
    function voir(sel, oui) { devisForm.querySelector(sel).hidden = !oui; }
    voir('[data-si="oui"]', pro === 'oui');
    voir('[data-si="non"]', pro === 'non');
    voir('[data-note="distance"]', pro === 'non' && f.signature.value === 'distance');
    voir('[data-particulier]', pro === 'non');
    voir('[data-btp]', !!MENTIONS && MENTIONS.assurance === 'oui');
    voir('[data-si-dechets]', f.dechets.value === 'oui');
    voir('[data-si-payant]', f.payant.value === 'oui');
  }
  devisForm.addEventListener('change', montrerQuestions);

  // Mentions de l'entreprise : ouvertes tant qu'elles manquent, repliées ensuite.
  var mentionsForm = $('mentions-form');
  function montrerMentions() {
    var f = mentionsForm.elements;
    mentionsForm.querySelector('[data-si="societe"]').hidden = f.statut.value !== 'societe';
    mentionsForm.querySelector('[data-si="oui"]').hidden = f.assurance.value !== 'oui';
  }
  mentionsForm.addEventListener('change', montrerMentions);
  mentionsForm.addEventListener('input', function (e) {
    e.target.removeAttribute('aria-invalid');
    $('mentions-erreur').hidden = true;
  });
  function preparerMentions(m) {
    MENTIONS = m;
    Array.prototype.forEach.call(mentionsForm.elements, function (c) { if (c.name) c.value = (m && m[c.name]) || ''; });
    $('mentions-titre').textContent = m ? 'Mentions de votre entreprise : les modifier' : 'À remplir d\'abord : les mentions de votre entreprise';
    $('mentions').open = !m;
    montrerMentions();
    montrerQuestions();
  }
  mentionsForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var envoi = {}, btn = mentionsForm.querySelector('.onb-submit');
    function erreur(texte, champ) {
      $('mentions-erreur').textContent = texte;
      $('mentions-erreur').hidden = false;
      var c = champ && mentionsForm.elements[champ];
      if (c) { c.setAttribute('aria-invalid', 'true'); c.focus(); }
    }
    Array.prototype.forEach.call(mentionsForm.elements, function (c) { if (c.name) envoi[c.name] = c.value.trim(); });
    btn.disabled = true;
    db.rpc('enregistrer_mentions', { p: envoi }).then(function (r) {
      btn.disabled = false;
      if (r.error || !r.data) return erreur('Les mentions n\'ont pas été enregistrées. Vérifiez votre connexion et réessayez.');
      if (!r.data.ok) return erreur(r.data.erreur, r.data.champ);
      preparerMentions(r.data.mentions);
      $('mentions-ok').textContent = 'Mentions enregistrées. Elles seront sur vos prochains devis et factures.'
        + (r.data.mentions.mediateur ? '' : ' Il manque votre médiateur de la consommation : il est obligatoire si vous vendez à des particuliers.');
      $('mentions-ok').hidden = false;
      $('devis-erreur').hidden = true;
      $('mentions-ok').scrollIntoView({ block: 'center' });
    });
  });

  function preparerDevis(c) {
    FRANCHISE = /non applicable|293/i.test((c && c.mention_tva) || '');
    devisLignes.maj();
    // Un rechargement des données n'efface pas des mentions en cours de saisie.
    if (!mentionsForm.contains(document.activeElement)) preparerMentions((c && c.mentions) || null);
    db.rpc('formulaire_devis_branche').then(function (r) {
      var ferme = r.data === false;
      $('devis-ferme').hidden = !ferme;
      $('mentions').hidden = false;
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

  devisForm.addEventListener('input', function (e) {
    e.target.removeAttribute('aria-invalid');
    $('devis-erreur').hidden = true;
  });

  function erreurDevis(texte, champ) {
    $('devis-erreur').textContent = texte;
    $('devis-erreur').hidden = false;
    if (champ === 'mentions') {
      $('mentions').open = true;
      $('mentions').scrollIntoView({ block: 'start' });
      $('mentions-erreur').textContent = texte;
      $('mentions-erreur').hidden = false;
      return;
    }
    var f = champ && champ.focus ? champ : champDe(devisForm, champ, texte);
    if (f) { f.setAttribute('aria-invalid', 'true'); f.focus(); }
  }

  function suiteDevis(titre, texte, fini) {
    devisForm.hidden = true;
    $('devis-intro').hidden = true;
    $('devis-suite').hidden = false;
    $('devis-suite-titre').textContent = titre;
    $('devis-suite-texte').textContent = boite(texte);
    $('devis-gmail').hidden = fini !== 'pret' || MESSAGERIE === 'imap';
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
        resultatEnvoi('devis', id, function (e) {
          if (e && e.statut === 'envoye') suiteDevis('Devis ' + d.numero + ' envoyé', 'Il est parti chez ' + nom + ', avec le PDF joint. ' + COPIE, 'envoye');
          else suiteDevis('Devis ' + d.numero + ' prêt', 'Il est dans vos brouillons Gmail, avec le PDF joint, adressé à ' + nom + '. ' + pasParti(e, 'Relisez-le, puis cliquez sur «\u00a0Envoyer\u00a0».'), 'pret');
          if (utilisateur) load(utilisateur);
        });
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
    var nom = f.destinataire.value.trim(), faute;
    if (!nom) return erreurDevis('Indiquez le nom de votre client.', 'destinataire');
    if (!f.email.value.trim() || !f.email.checkValidity()) return erreurDevis('L\'adresse email de votre client n\'est pas valable.', 'email');
    if (!f.adresse.value.trim()) return erreurDevis('Indiquez l\'adresse de votre client.', 'adresse');
    if (!f.pro.value) return erreurDevis('Dites si votre client est un particulier ou un professionnel.', 'pro');
    if (f.pro.value === 'non' && !f.signature.value) return erreurDevis('Dites comment votre client va signer.', 'signature');
    if ((faute = devisLignes.faute())) return erreurDevis(faute[0], faute[1]);
    var d = { cle: null, destinataire: nom, lignes: devisLignes.envoyer(), pieces: f.pieces.checked ? 'oui' : '' };
    ['email', 'adresse', 'chantier', 'pro', 'siren', 'signature', 'logement', 'delai', 'validite', 'acompte', 'payant', 'prix_devis', 'dechets', 'dechets_quantite', 'dechets_cout'].forEach(function (n) {
      // Une question cachée n'est pas envoyée : sa réponse ne vaut plus.
      d[n] = f[n].closest('[hidden]') ? '' : f[n].value.trim();
    });
    d.cle = devisCle = devisCle || window.crypto.randomUUID();
    btn.disabled = true;
    db.rpc('demander_devis', { p_demande: d}).then(function (r) {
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
    devisLignes.remplir();
    montrerQuestions();
    montrerFormulaire();
    devisForm.elements.destinataire.focus();
  });

  // Formulaires « Facture », « Devis signé », « Rendez-vous », « Dossier » et « Compte rendu ».
  // Chaque panneau porte data-demande="type". La base vérifie tout ; Make fait l'action et le brouillon.
  var GMAIL = 'Relisez-le, puis cliquez sur «\u00a0Envoyer\u00a0».';
  var FORMULAIRES = {
    facture: {
      attente: 'Préparation de la facture…',
      requis: { nom: 'Indiquez le nom de votre client.', email: 'L\'adresse email de votre client n\'est pas valable.', adresse: 'Indiquez l\'adresse de votre client : elle est obligatoire sur une facture.', pro: 'Indiquez si votre client est un particulier ou un professionnel.', fin_travaux: 'Indiquez la date de fin des travaux.' },
      fini: function (d) { return ['Facture ' + d.reference + ' prête', 'Elle est dans vos brouillons Gmail, avec le PDF joint. Relisez-la, puis cliquez sur «\u00a0Envoyer\u00a0».', true]; }
    },
    signature: {
      attente: 'Enregistrement de la signature…',
      requis: { numero: 'Choisissez le devis signé.' },
      fini: function (d, v) {
        return ['Devis noté comme signé', 'Ses relances sont arrêtées et le dossier du client est ouvert. ' + (v.mail ? 'Le mail de remerciement est dans vos brouillons Gmail. ' + GMAIL : 'Nous n\'avons pas l\'email de ce client : aucun mail n\'est préparé.'), v.mail];
      }
    },
    rendez_vous: {
      attente: 'Enregistrement du rendez-vous…',
      requis: { nom: 'Indiquez le nom de votre client.', jour: 'Indiquez le jour.', heure: 'Indiquez l\'heure.' },
      fini: function (d, v) { return ['Rendez-vous enregistré', 'Il est dans votre agenda Google. ' + (v.email ? 'La confirmation est dans vos brouillons Gmail. ' + GMAIL : ''), !!v.email]; }
    },
    dossier: {
      attente: 'Ouverture du dossier…',
      requis: { nom: 'Indiquez le nom de votre client.' },
      fini: function (d, v) { return ['Dossier ouvert', (d.message ? '' : 'Le dossier Google Drive est créé. ') + (v.email ? 'Le mail de bienvenue est dans vos brouillons Gmail. ' + GMAIL : ''), !!v.email]; }
    },
    compte_rendu: {
      attente: 'Rédaction du compte rendu…',
      requis: { nom: 'Indiquez le client ou le chantier.', notes: 'Écrivez vos notes.' },
      fini: function (d, v) { return ['Compte rendu prêt', (v.email ? 'Le compte rendu et le mail de suivi sont dans vos brouillons Gmail.' : 'Il est dans vos brouillons Gmail.') + ' Vérifiez chaque point avant de l\'envoyer.', true]; }
    }
  };
  // Envoi automatique : ce qui s'affiche à la place quand le mail est vraiment parti (table envois).
  var PARTI = {
    facture: function (d) { return ['Facture ' + d.reference + ' envoyée', 'Elle est partie chez votre client, avec le PDF joint. ' + COPIE]; },
    signature: function () { return ['Devis noté comme signé', 'Ses relances sont arrêtées et le dossier du client est ouvert. Le mail de remerciement est parti. ' + COPIE]; },
    rendez_vous: function () { return ['Rendez-vous enregistré', 'Il est dans votre agenda Google et la confirmation est partie chez votre client. ' + COPIE]; },
    dossier: function (d) { return ['Dossier ouvert', (d.message ? '' : 'Le dossier Google Drive est créé. ') + 'Le mail de bienvenue est parti. ' + COPIE]; }
  };
  var listeDevis = [], listeDossiers = [];

  Array.prototype.forEach.call(document.querySelectorAll('[data-demande]'), function (vue) {
    var type = vue.getAttribute('data-demande'), F = FORMULAIRES[type];
    var form = vue.querySelector('form'), bouton = form.querySelector('.onb-submit');
    var cle = null, suivi = null;   // une clé par demande : toucher deux fois le bouton ne la fait pas deux fois
    F.form = form;
    F.r = function (nom) { return vue.querySelector('[data-r="' + nom + '"]'); };

    F.ouvrir = function (enService) {
      F.r('ferme').hidden = enService;
      var montrer = enService && F.r('suite').hidden;
      form.hidden = !montrer;
      F.r('intro').hidden = !montrer;
    };

    function erreur(texte, champ) {
      F.r('erreur').textContent = texte;
      F.r('erreur').hidden = false;
      if (champ && champ.setAttribute) { champ.setAttribute('aria-invalid', 'true'); champ.focus(); }
    }

    function suite(titre, texte, gmail, fini) {
      form.hidden = true;
      F.r('intro').hidden = true;
      F.r('suite').hidden = false;
      F.r('titre').textContent = titre;
      F.r('texte').textContent = boite(texte);
      F.r('gmail').hidden = !gmail || MESSAGERIE === 'imap';
      F.r('autre').hidden = !fini;
      vue.scrollIntoView({ block: 'nearest' });
    }

    function retour() {
      F.r('suite').hidden = true;
      F.r('intro').hidden = false;
      form.hidden = false;
    }

    function suivre(id, v, debut) {
      db.from('demandes').select('statut,reference,message').eq('id', id).maybeSingle().then(function (r) {
        var d = r.data;
        if (d && d.statut === 'prete') {
          cle = null;
          var x = F.fini(d, v);
          // Un message de la base signale une étape manquante : il remplace la phrase sur le mail quand le mail manque.
          var sansMail = d.message && /^Le mail/.test(d.message);
          resultatEnvoi(x[2] && !sansMail && PARTI[type] ? type : null, id, function (e) {
            if (e && e.statut === 'envoye') {
              x = PARTI[type](d);
              suite(x[0], x[1] + (d.message ? ' ' + d.message : ''), false, true);
            } else {
              suite(x[0], sansMail ? d.message : x[1] + (d.message ? ' ' + d.message : '') + pasParti(e, ''), x[2] && !sansMail, true);
            }
            if (utilisateur) load(utilisateur);
          });
          return;
        }
        if (d && d.statut === 'erreur') {
          // La clé est gardée : le nouvel essai reprend la même demande.
          retour();
          erreur(d.message || 'Cela n\'a pas marché. Rien n\'est parti chez votre client. Vos réponses sont gardées : réessayez dans quelques minutes.');
          return;
        }
        if (Date.now() - debut > 90000) {
          cle = null;
          suite('Votre demande est enregistrée', 'La préparation prend plus de temps que prévu : inutile de recommencer. Si rien n\'est arrivé dans une heure, écrivez-nous.', false, true);
          return;
        }
        suivi = setTimeout(function () { suivre(id, v, debut); }, 3000);
      });
    }

    form.addEventListener('input', function (e) {
      e.target.removeAttribute('aria-invalid');
      F.r('erreur').hidden = true;
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      F.r('erreur').hidden = true;
      Array.prototype.forEach.call(form.querySelectorAll('[aria-invalid]'), function (n) { n.removeAttribute('aria-invalid'); });
      var v = {}, champs = form.elements, faute = null;
      ['nom', 'email', 'adresse', 'pro', 'siren', 'fin_travaux', 'chantier', 'devis', 'logement', 'numero', 'jour', 'heure', 'duree', 'lieu', 'objet', 'pieces', 'etape', 'notes'].forEach(function (n) {
        var c = champs[n];
        if (!c) return;
        v[n] = c.value.trim();
        if (faute) return;
        if ((F.requis[n] && !v[n]) || (n === 'email' && v[n] && !c.checkValidity())) faute = [F.requis[n] || 'L\'adresse email de votre client n\'est pas valable.', c];
      });
      if (faute) return erreur(faute[0], faute[1]);
      if (type === 'facture') {
        if (!MENTIONS) return erreur('Remplissez d\'abord les mentions de votre entreprise, en haut de l\'onglet « Devis » : votre assurance et votre statut sont obligatoires sur une facture.');
        if (v.pro !== 'oui') v.siren = '';
        if (champs.logement.closest('[hidden]')) v.logement = 'non';
        if ((faute = factureLignes.faute())) return erreur(faute[0], faute[1]);
        v.lignes = factureLignes.envoyer();
      }
      if (type === 'signature') {
        var choisi = listeDevis.filter(function (x) { return x.numero === v.numero; })[0];
        v.mail = !!(choisi && choisi.email_destinataire);
      }
      v.cle = cle = cle || window.crypto.randomUUID();
      bouton.disabled = true;
      db.rpc('demander_automatisation', { p_type: type, p_demande: v }).then(function (r) {
        bouton.disabled = false;
        if (r.error || !r.data) return erreur('L\'envoi a échoué. Vérifiez votre connexion et réessayez.');
        if (!r.data.ok) return erreur(r.data.erreur, champDe(form, r.data.champ, r.data.erreur));
        suite(F.attente, 'Comptez une dizaine de secondes.', false, false);
        suivre(r.data.id, v, Date.now());
      });
    });

    F.r('autre').addEventListener('click', function () {
      clearTimeout(suivi);
      cle = null;
      form.reset();
      if (type === 'facture') { factureLignes.remplir(); montrerSiren(); }
      retour();
      form.elements[0].focus();
    });
  });

  // Facture : lignes, total et reprise d'un devis.
  var factureForm = FORMULAIRES.facture.form, factureR = FORMULAIRES.facture.r;

  var factureLignes = creerLignes(factureForm, factureR('lignes'), factureR('ajouter'), function (t) {
    factureR('total').textContent = t && 'Total de la facture : ' + t;
  });
  factureLignes.remplir();
  function montrerSiren() { factureR('siren').hidden = factureForm.elements.pro.value !== 'oui'; }
  factureForm.elements.pro.addEventListener('change', montrerSiren);

  factureForm.elements.devis.addEventListener('change', function () {
    var num = this.value, d = listeDevis.filter(function (x) { return x.numero === num; })[0], f = factureForm.elements;
    if (!d) return;
    // Devis modifié ensuite (autre total) ou fait ailleurs : son détail ne vaut plus, une seule ligne est reprise.
    var x = d.details && Number(d.details.montant_ttc) === Number(d.montant_ttc) ? d.details : null;
    f.nom.value = d.destinataire || '';
    f.email.value = d.email_destinataire || '';
    if (x && x.adresse) {
      f.adresse.value = x.adresse;
      f.chantier.value = x.chantier || '';
      f.pro.value = x.pro ? 'oui' : 'non';
      f.siren.value = x.siren || '';
      f.logement.value = x.logement || '';
    }
    factureLignes.remplir(x ? x.lignes : [{ designation: d.designation, prix: d.montant_ht, unite: 'forfait', taux_tva: d.montant_ht ? d.taux_tva : null }]);
    montrerSiren();
  });

  // Compte rendu : un dossier choisi dans la liste apporte l'email du client.
  FORMULAIRES.compte_rendu.form.elements.nom.addEventListener('change', function () {
    var nom = this.value.trim(), d = listeDossiers.filter(function (x) { return x.nom === nom; })[0];
    var mail = FORMULAIRES.compte_rendu.form.elements.email;
    if (d && d.email && !mail.value) mail.value = d.email;
  });

  function nomDevis(d) {
    return d.destinataire + ' – ' + (/^SANS-N-/.test(d.numero) ? 'devis du ' + d.date_envoi.split('-').reverse().join('/') : 'devis ' + d.numero);
  }

  // Suivi : factures à encaisser et dossiers en cours. Tout se fait dans la base (supabase/suivi-espace-client.sql), sans Make.
  // Ce qui vient d'être noté reste affiché 7 jours, avec un bouton pour revenir en arrière.
  function jourLocal(d) {
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }

  function jourFr(j) { return j.split('-').reverse().join('/'); }

  // Envoie l'action. En cas de refus, le message s'affiche dans la boîte donnée.
  function suivre(action, cible, donnees, bouton, boite, ensuite) {
    boite.hidden = true;
    bouton.disabled = true;
    db.rpc('suivre', { p_action: action, p_cible: cible, p_donnees: donnees || {} }).then(function (r) {
      bouton.disabled = false;
      if (r.error || !r.data || !r.data.ok) {
        boite.textContent = (r.data && r.data.erreur) || 'L\'enregistrement a échoué. Vérifiez votre connexion et réessayez.';
        boite.hidden = false;
        return;
      }
      if (ensuite) ensuite();
      if (utilisateur) load(utilisateur);
    });
  }

  function boutonSuivi(texte, nom, clic) {
    var b = el('button', 'btn suivi-btn', texte);
    b.type = 'button';
    b.setAttribute('aria-label', texte + ' : ' + nom);
    b.addEventListener('click', function () { clic(b); });
    return b;
  }

  // Une ligne : titre, détail, statut, puis ses boutons. « boite » reçoit les refus.
  function ligneSuivi(ul, titre, detail, etat) {
    var li = el('li'), tete = el('div', 'suivi-tete'), texte = el('div');
    texte.appendChild(el('strong', null, titre));
    if (detail) texte.appendChild(el('span', 'hint', detail));
    tete.appendChild(texte);
    if (etat) tete.appendChild(status(etat));
    li.appendChild(tete);
    var actions = el('div', 'suivi-actions'), boite = el('p', 'onb-errors');
    boite.hidden = true;
    boite.setAttribute('role', 'alert');
    li.appendChild(actions);
    li.appendChild(boite);
    ul.appendChild(li);
    return { li: li, actions: actions, boite: boite };
  }

  var MOTIFS = { reponse: 'votre client a répondu', demande: 'à votre demande', adresse: 'son adresse email a refusé un mail', remplace: 'ce devis a été remplacé par un autre' };

  // Relances arrêtées : dire pourquoi et proposer de les reprendre. Relances reprises : le dire et pouvoir les arrêter.
  function relancesSuivi(l, type, x, nom, redessiner) {
    var devis = type === 'devis', mot = devis ? 'Relances' : 'Rappels', e = devis ? 'es' : 's', texte;
    var seules = part(devis ? 'relance_devis' : 'impaye');
    if (x.reponse_le) {
      texte = mot + ' arrêt' + (devis ? 'ées' : 'és') + ' le ' + jourFr(jourLocal(new Date(x.reponse_le))) + (MOTIFS[x.arret_motif] ? ' : ' + MOTIFS[x.arret_motif] : '') + '.';
      if (x.arret_motif === 'remplace') return l.li.insertBefore(el('p', 'hint', texte), l.actions);
      if (x.nb_relances >= 3) return l.li.insertBefore(el('p', 'hint', texte + ' Les 3 ' + mot.toLowerCase() + ' sont déjà fait' + e + '.'), l.actions);
      if (x.arret_motif === 'reponse') texte += ' Sa réponse est dans votre boîte mail.';
      l.li.insertBefore(el('p', 'hint', texte), l.actions);
      l.actions.appendChild(boutonSuivi('Reprendre les ' + mot.toLowerCase(), nom, function (b) {
        if (x.arret_motif !== 'adresse') return suivre('relances_reprises', x.numero, { type: type }, b, l.boite);
        b.hidden = true;
        var lab = el('label', null, 'Sa bonne adresse '), mail = document.createElement('input');
        mail.type = 'email';
        mail.maxLength = 200;
        mail.autocomplete = 'off';
        mail.setAttribute('autocapitalize', 'none');
        lab.appendChild(mail);
        l.actions.appendChild(lab);
        l.actions.appendChild(boutonSuivi('Confirmer', nom, function (ok) { suivre('relances_reprises', x.numero, { type: type, email: mail.value }, ok, l.boite); }));
        var non = boutonSuivi('Annuler', nom, redessiner);
        non.className += ' suivi-non';
        l.actions.appendChild(non);
        mail.focus();
      }));
    } else if (x.nb_relances < 3 && (devis || x.relances_reprises_le)) {
      if (x.relances_reprises_le) {
        texte = mot + ' repris' + (devis ? 'es' : '') + ' le ' + jourFr(jourLocal(new Date(x.relances_reprises_le))) + '. ';
        if (seules && (devis || x.nb_relances < 2)) texte += devis ? 'La prochaine part toute seule, un matin de semaine.' : 'Le prochain part tout seul, un matin de semaine.';
        else texte += devis ? 'La prochaine arrive dans vos brouillons Gmail, un matin de semaine.' : 'Le prochain arrive dans vos brouillons Gmail, un matin de semaine.';
        if (devis) texte += ' S\'il y reste une ancienne relance de ce devis, supprimez-la.';
        l.li.insertBefore(el('p', 'hint', boite(texte)), l.actions);
      }
      var arret = boutonSuivi('Arrêter les ' + mot.toLowerCase(), nom, function (b) { suivre('relances_arretees', x.numero, { type: type }, b, l.boite); });
      arret.className += ' suivi-non';
      l.actions.appendChild(arret);
    }
  }

  // Onglet « Devis » : les devis sans réponse (20 d'abord), puis ceux refusés depuis moins de 7 jours.
  function suiviRelances(rows, tous) {
    var ul = $('s-relances'), limite = Date.now() - 7 * 24 * 3600 * 1000;
    ul.textContent = '';
    var attente = rows.filter(function (d) { return d.statut === 'envoye' || d.statut === 'en_attente'; });
    var refuses = rows.filter(function (d) { return d.statut === 'refuse' && d.refuse_le && new Date(d.refuse_le).getTime() > limite; });
    $('relances-devis').hidden = !attente.length && !refuses.length;
    if (!attente.length) emptyItem(ul, 'Aucun devis en attente de réponse.');
    (tous ? attente : attente.slice(0, 20)).forEach(function (d) {
      var nom = nomDevis(d);
      var l = ligneSuivi(ul, nom, d.nb_relances + (d.nb_relances > 1 ? ' relances faites' : ' relance faite') + ' sur 3');
      l.actions.appendChild(boutonSuivi('Refusé', nom, function (b) { suivre('devis_refuse', d.numero, {}, b, l.boite); }));
      if (d.statut === 'envoye') relancesSuivi(l, 'devis', d, nom, function () { suiviRelances(rows, tous); });
    });
    if (!tous && attente.length > 20) {
      var plus = el('li');
      plus.appendChild(boutonSuivi('Voir les ' + (attente.length - 20) + ' autres', 'devis en attente', function () { suiviRelances(rows, true); }));
      ul.appendChild(plus);
    }
    refuses.forEach(function (d) {
      var nom = nomDevis(d);
      var l = ligneSuivi(ul, nom, 'Refusé le ' + jourFr(jourLocal(new Date(d.refuse_le))) + ', plus de relance', DEVIS.refuse);
      if (d.relance_preparee_le) l.li.insertBefore(el('p', 'hint', boite('Une relance attend peut-être encore dans vos brouillons Gmail : supprimez-la.')), l.actions);
      var b = boutonSuivi('Pas refusé, finalement', nom, function (x) { suivre('devis_non_refuse', d.numero, {}, x, l.boite); });
      b.className += ' suivi-non';
      l.actions.appendChild(b);
    });
  }

  function suiviFactures(rows) {
    var ul = $('s-factures'), limite = jourLocal(new Date(Date.now() - 7 * 24 * 3600 * 1000));
    ul.textContent = '';
    var dues = rows.filter(function (f) { return f.statut !== 'payee'; });
    var payees = rows.filter(function (f) { return f.statut === 'payee' && f.payee_le >= limite; });
    if (!dues.length) emptyItem(ul, 'Aucune facture en attente de paiement.');
    dues.forEach(function (f) {
      var nom = (f.tiers || 'Client') + ' – ' + f.numero;
      var l = ligneSuivi(ul, nom, fmtEur.format(Number(f.montant_ttc)) + ', émise le ' + jourFr(f.date_emission), FACT[f.statut]);
      l.actions.appendChild(boutonSuivi('Payée', nom, function (b) {
        b.hidden = true;
        var lab = el('label', null, 'Payée le '), date = document.createElement('input');
        date.type = 'date';
        date.max = date.value = jourLocal(new Date());
        lab.appendChild(date);
        l.actions.appendChild(lab);
        l.actions.appendChild(boutonSuivi('Confirmer', nom, function (ok) { suivre('facture_payee', f.numero, { le: date.value }, ok, l.boite); }));
        var non = boutonSuivi('Annuler', nom, function () { suiviFactures(rows); });
        non.className += ' suivi-non';
        l.actions.appendChild(non);
        date.focus();
      }));
      if (f.statut === 'retard') relancesSuivi(l, 'facture', f, nom, function () { suiviFactures(rows); });
    });
    payees.forEach(function (f) {
      var nom = (f.tiers || 'Client') + ' – ' + f.numero;
      var l = ligneSuivi(ul, nom, fmtEur.format(Number(f.montant_ttc)) + ', payée le ' + jourFr(f.payee_le), FACT.payee);
      var b = boutonSuivi('Pas payée, finalement', nom, function (x) { suivre('facture_non_payee', f.numero, {}, x, l.boite); });
      b.className += ' suivi-non';
      l.actions.appendChild(b);
    });
  }

  function suiviDossiers(rows, c) {
    var ul = $('s-dossiers'), limite = Date.now() - 7 * 24 * 3600 * 1000;
    ul.textContent = '';
    var ouverts = rows.filter(function (d) { return d.statut !== 'clos'; });
    if (!ouverts.length) emptyItem(ul, 'Aucun dossier en cours.');
    ouverts.forEach(function (d) {
      var l = ligneSuivi(ul, d.nom, d.prochaine_etape ? 'Prochaine étape : ' + d.prochaine_etape : '');
      var pieces = (d.pieces_manquantes || '').split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
      if (pieces.length) {
        var liste = el('ul', 'suivi-pieces');
        liste.setAttribute('aria-label', 'Pièces attendues');
        pieces.forEach(function (x) {
          var li = el('li');
          li.appendChild(el('span', null, x));
          li.appendChild(boutonSuivi('Reçue', x, function (b) { suivre('piece_recue', d.nom, { piece: x }, b, l.boite); }));
          liste.appendChild(li);
        });
        l.li.insertBefore(liste, l.actions);
        if (d.nb_relances_pieces >= 3) {
          l.li.insertBefore(el('p', 'hint', 'Les 3 relances sont faites : un appel sera plus efficace. Vous pouvez aussi demander 3 relances de plus.'), l.actions);
          l.actions.appendChild(boutonSuivi('Relancer encore', d.nom, function (b) { suivre('pieces_relancer', d.nom, {}, b, l.boite); }));
        } else if (d.email) {
          l.li.insertBefore(el('p', 'hint', d.nb_relances_pieces + (d.nb_relances_pieces > 1 ? ' relances faites' : ' relance faite') + ' sur 3'), l.actions);
        }
      }
      l.actions.appendChild(boutonSuivi('Dossier terminé', d.nom, function (b) {
        b.hidden = true;
        var possible = d.email && c && c.avis_google_url && !d.avis_demande_le, avis = document.createElement('input');
        avis.type = 'checkbox';
        if (possible) {
          var lab = el('label', 'suivi-avis');
          lab.appendChild(avis);
          lab.appendChild(document.createTextNode(part('avis') ? ' Lui demander un avis Google (le mail part tout seul, à partir de demain)' : ' Lui demander un avis Google (un brouillon à relire, à partir de demain)'));
          l.actions.appendChild(lab);
        } else {
          l.actions.appendChild(el('p', 'hint', d.avis_demande_le ? 'Un avis Google lui a déjà été demandé.'
            : !d.email ? 'Pas de demande d\'avis Google : nous n\'avons pas l\'email de ce client.'
              : 'Pas de demande d\'avis Google : le lien de votre page d\'avis n\'est pas enregistré.'));
        }
        var ok = boutonSuivi('Confirmer', d.nom, function (x) { suivre('dossier_termine', d.nom, { avis: avis.checked ? 'oui' : 'non' }, x, l.boite); });
        l.actions.appendChild(ok);
        var non = boutonSuivi('Annuler', d.nom, function () { suiviDossiers(rows, c); });
        non.className += ' suivi-non';
        l.actions.appendChild(non);
        ok.focus();
      }));
    });
    rows.filter(function (d) { return d.statut === 'clos' && new Date(d.date_action).getTime() > limite; }).forEach(function (d) {
      var l = ligneSuivi(ul, d.nom, 'Terminé le ' + fmtDay.format(new Date(d.date_action)), DOSSIER.clos);
      var b = boutonSuivi('Rouvrir', d.nom, function (x) { suivre('dossier_rouvert', d.nom, {}, x, l.boite); });
      b.className += ' suivi-non';
      l.actions.appendChild(b);
    });
  }

  $('s-ajout').addEventListener('submit', function (e) {
    e.preventDefault();
    var form = this, v = {};
    ['numero', 'nom', 'email', 'montant', 'le'].forEach(function (n) { v[n] = form.elements[n].value.trim(); });
    suivre('facture_ajoutee', null, v, form.querySelector('.onb-submit'), form.querySelector('.onb-errors'), function () {
      form.reset();
      form.parentNode.open = false;
    });
  });

  function preparerFormulaires(id, c) {
    factureLignes.maj();
    db.rpc('formulaires_branches').then(function (r) {
      if (r.error || !Array.isArray(r.data)) return;
      Object.keys(FORMULAIRES).forEach(function (t) { FORMULAIRES[t].ouvrir(r.data.indexOf(t) >= 0); });
    });
    db.from('devis').select('numero,destinataire,email_destinataire,designation,montant_ht,montant_ttc,taux_tva,details,statut,date_envoi,nb_relances,reponse_le,arret_motif,relances_reprises_le,relance_preparee_le,refuse_le').eq('client_id', id).eq('archive', false).order('date_envoi', { ascending: false }).limit(200).then(function (r) {
      listeDevis = r.data || [];
      suiviRelances(listeDevis);
      var signer = listeDevis.filter(function (d) { return d.statut !== 'signe'; });
      remplir(FORMULAIRES.signature.form.elements.numero, signer);
      remplir(factureForm.elements.devis, listeDevis);
      FORMULAIRES.signature.r('vide').hidden = signer.length > 0;
    });
    db.from('factures').select('numero,tiers,montant_ttc,statut,date_emission,payee_le,nb_relances,reponse_le,arret_motif,relances_reprises_le').eq('client_id', id).eq('type', 'client').eq('archive', false).order('date_emission').limit(500).then(function (r) {
      if (!r.error) suiviFactures(r.data || []);
    });
    db.from('dossiers_clients').select('nom,email,statut,prochaine_etape,pieces_manquantes,nb_relances_pieces,avis_demande_le,date_action').eq('client_id', id).eq('archive', false).order('date_action', { ascending: false }).limit(200).then(function (r) {
      if (r.error) return;
      listeDossiers = r.data || [];
      suiviDossiers(listeDossiers, c);
      $('liste-dossiers').textContent = '';
      listeDossiers.filter(function (d) { return d.statut !== 'clos'; }).forEach(function (d) { $('liste-dossiers').appendChild(option(d.nom, '')); });
    });
    // La première entrée (« À choisir », « Non, facture sans devis ») reste, ainsi que le choix en cours.
    function remplir(liste, devis) {
      var choisi = liste.value;
      while (liste.options.length > 1) liste.remove(1);
      devis.forEach(function (d) { liste.appendChild(option(d.numero, nomDevis(d))); });
      liste.value = choisi;
      if (liste.selectedIndex < 0) liste.selectedIndex = 0;
    }
  }

  function renderClient(c) {
    var name = (c && c.nom_entreprise) || 'votre entreprise';
    $('greet').textContent = 'Bonjour, ' + name + '.';
    $('who-name').textContent = name;
    $('avatar').textContent = name.split(/\s+/).slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase();
  }

  // Les 8 dernières semaines, toujours toutes affichées : une semaine sans tri vaut 0.
  function renderBars(rows) {
    var box = $('l-bars');
    box.textContent = '';
    if (!rows.length) {
      box.hidden = true;
      $('l-bars-note').textContent = 'Pas encore d\'emails triés.';
      return;
    }
    box.hidden = false;
    var parSemaine = {};
    rows.forEach(function (r) { parSemaine[r.semaine_debut] = r.nombre; });
    var lundi = new Date();
    lundi.setHours(12, 0, 0, 0);
    lundi.setDate(lundi.getDate() - (lundi.getDay() + 6) % 7);
    var semaines = [];
    for (var i = 7; i >= 0; i--) {
      var j = new Date(lundi);
      j.setDate(j.getDate() - 7 * i);
      semaines.push({ jour: j, nombre: parSemaine[dateIso(j)] || 0 });
    }
    var max = Math.max.apply(null, semaines.map(function (s) { return s.nombre; })) || 1;
    semaines.forEach(function (s) {
      var col = el('div', 'bar' + (s.nombre ? '' : ' is-vide'));
      var zone = el('div', 'bar-zone');
      var barre = el('i');
      barre.style.height = 'calc((100% - 22px) * ' + (s.nombre / max).toFixed(3) + ')'; // 22px : place du nombre
      zone.appendChild(el('b', null, String(s.nombre)));
      zone.appendChild(barre);
      col.appendChild(zone);
      col.appendChild(el('span', null, String(s.jour.getDate()).padStart(2, '0') + '/' + String(s.jour.getMonth() + 1).padStart(2, '0')));
      col.title = 'Semaine du ' + fmtDay.format(s.jour) + ' : ' + s.nombre + (s.nombre > 1 ? ' emails triés' : ' email trié');
      box.appendChild(col);
    });
    box.setAttribute('aria-label', semaines.map(function (s) { return 'semaine du ' + fmtDay.format(s.jour) + ' : ' + s.nombre; }).join(', '));
    $('l-bars-note').textContent = 'Chaque barre est une semaine, datée de son lundi. La dernière est la semaine en cours.';
  }

  function renderAutos(rows) {
    var ul = $('l-auto');
    ul.textContent = '';
    if (!rows.length) return emptyItem(ul, 'Aucune automatisation enregistrée.');
    rows.forEach(function (a) {
      var li = el('li', null);
      li.appendChild(el('span', null, NOMS_AUTO[a.nom] || a.nom));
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
        montrerConnexion();
        $('login-msg').textContent = 'Ce lien d\'invitation a expiré. Utilisez « Mot de passe oublié » pour en recevoir un nouveau.';
      }
      return;
    }
    if (recuperation) {
      if (session) showReset();
      else {
        montrerConnexion();
        $('login-msg').textContent = 'Ce lien de réinitialisation a expiré. Utilisez « Mot de passe oublié » pour en recevoir un nouveau.';
      }
      return;
    }
    if (session) { enter(session.user); return; }
    montrerConnexion();
    if (lienRefuse) $('login-msg').textContent = LIEN_EXPIRE;
  });
})();
