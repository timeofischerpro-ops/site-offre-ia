(function () {
  'use strict';

  // Mêmes valeurs publiques que js/espace-client.js. Les règles de sécurité limitent l'accès à l'administrateur.
  var SUPABASE_URL = 'https://bfjpvconvhwrcrbvfcfn.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJmanB2Y29udmh3cmNyYnZmY2ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDM2NDIsImV4cCI6MjExMzAxOTY0Mn0.3kOsMnbYO01WZGfuEMCkdDkhtIvq_tH6N42q-Jb6nx8';

  var QUATRE_JOURS = 4 * 24 * 3600 * 1000;
  // Seul le point du matin passe chaque jour ouvré. Les autres automatisations réagissent à des événements (mail, devis, facture) : pas de passage ne veut pas dire panne.
  var A_SURVEILLER = ['Point du matin'];
  var $ = function (id) { return document.getElementById(id); };
  // Bibliothèque de connexion pas arrivée (réseau coupé) : le dire, au lieu d'une page vide.
  if (!window.supabase) {
    $('attente').textContent = 'Impossible d\'ouvrir la vue admin : la connexion internet semble coupée. Vérifiez-la, puis rechargez la page.';
    return;
  }
  var db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  var fmtEur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  var fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  var fmtMoment = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  var AUTO = { actif: ['ok', 'Active'], pause: ['', 'En pause'], erreur: ['warn', 'Attention'] };
  var FACT = { brouillon: ['', 'Brouillon'], payee: ['ok', 'Payée'], en_attente: ['', 'En attente'], retard: ['warn', 'En retard'] };
  var DEVIS = { brouillon: ['', 'Brouillon'], envoye: ['', 'Envoyé'], signe: ['ok', 'Signé'], refuse: ['warn', 'Refusé'], en_attente: ['', 'En attente'] };
  var DOSSIER = { ouvert: ['', 'Ouvert'], en_cours: ['', 'En cours'], clos: ['ok', 'Clos'] };
  // Trois blocs vendus ; les heures sont mesurées par famille d'automatisations (emails et dossiers = un seul bloc).
  var BLOCS = [[['devis'], 'Devis et relances'], [['emails', 'dossiers'], 'Emails et suivi'], [['facturation'], 'Facturation en brouillon'], [['matin'], 'Point du matin']];

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function badge(list) { return el('span', 'status ' + list[0], list[1]); }
  function empty(ul, text) { ul.appendChild(el('li', null, text)); }
  function fail(msg) { var e = $('admin-error'); e.textContent = msg; e.hidden = false; }
  function moment(iso) { return iso ? fmtMoment.format(new Date(iso)) : 'Jamais'; }

  // Un client est « à vérifier » si : pas d'automatisation, une en erreur, ou une active sans passage depuis 4 jours.
  function diagnostic(autos, client) {
    if (client && client.onboarding_statut === 'recu') return { alerte: true, raison: 'Questionnaire reçu : à mettre en service' };
    if (client && client.onboarding_statut === 'a_remplir') {
      var jours = Math.floor((Date.now() - new Date(client.created_at).getTime()) / 86400000);
      if (jours >= 3) return { alerte: true, raison: 'Questionnaire non rempli depuis ' + jours + ' jours' };
      return { alerte: false, raison: 'En attente du questionnaire du client' };
    }
    if (!autos.length) return { alerte: true, raison: 'Aucune automatisation enregistrée' };
    var erreurs = autos.filter(function (a) { return a.statut === 'erreur'; });
    if (erreurs.length) return { alerte: true, raison: erreurs.length + ' automatisation(s) en erreur' };
    var anciennes = autos.filter(function (a) {
      return a.statut === 'actif' && A_SURVEILLER.indexOf(a.nom) !== -1 && (!a.dernier_passage || Date.now() - new Date(a.dernier_passage).getTime() > QUATRE_JOURS);
    });
    if (anciennes.length) return { alerte: true, raison: anciennes.length + ' sans passage depuis 4 jours' };
    return { alerte: false, raison: 'Tout tourne normalement' };
  }

  // Dire la vraie raison d'un refus : une coupure réseau n'est pas un mauvais mot de passe.
  function refusConnexion(err) {
    var code = err && err.status;
    if (code === 429) return 'Trop d\'essais en peu de temps. Attendez quelques minutes, puis réessayez.';
    if (err && (!code || code >= 500)) return 'Connexion impossible pour le moment. Vérifiez votre connexion internet, puis réessayez.';
    return 'Email ou mot de passe incorrect.';
  }

  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('button');
    $('login-msg').textContent = '';
    btn.disabled = true;
    db.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value }).then(function (r) {
      btn.disabled = false;
      if (r.error || !r.data || !r.data.user) { $('login-msg').textContent = refusConnexion(r.error); return; }
      f.password.value = '';
      enter(r.data.user);
    });
  });

  // Mot de passe oublié : lien envoyé par email, qui ramène ici sur l'écran « Nouveau mot de passe ».
  var recuperation = /type=recovery/.test(window.location.hash);

  $('forgot').addEventListener('click', function () {
    var email = document.querySelector('#login-form input[name=email]').value.trim();
    if (!email) {
      $('login-msg').textContent = 'Saisissez d\'abord votre email.';
      return;
    }
    $('login-msg').textContent = 'Envoi en cours…';
    db.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://timeofischerpro-ops.github.io/site-offre-ia/admin.html'
    }).then(function (r) {
      if (r.error && (r.error.status === 429 || /rate limit|security purposes/i.test(r.error.message || ''))) {
        $('login-msg').textContent = 'Trop de demandes en peu de temps. Réessayez dans une heure, ou utilisez le dernier mail déjà reçu.';
      } else if (r.error) {
        $('login-msg').textContent = 'L\'envoi a échoué. Réessayez dans quelques minutes.';
      } else {
        $('login-msg').textContent = 'Si un compte existe pour cet email, un lien de réinitialisation vient d\'être envoyé. Utilisez le dernier mail reçu.';
      }
    });
  });

  function showReset() {
    $('attente').hidden = true;
    $('login').hidden = true;
    $('reset').hidden = false;
  }

  db.auth.onAuthStateChange(function (event) {
    if (event === 'PASSWORD_RECOVERY') showReset();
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
      if (window.history.replaceState) window.history.replaceState(null, '', window.location.pathname);
      enter(r.data.user);
    });
  });

  $('logout').addEventListener('click', function (e) {
    e.preventDefault();
    db.auth.signOut().then(function () { window.location.reload(); });
  });

  function enter(user) {
    monCompte = user.id;
    $('attente').hidden = true;
    $('login').hidden = true;
    $('reset').hidden = true;
    $('shell').hidden = false;
    $('logout').hidden = false;
    db.from('admins').select('user_id').eq('user_id', user.id).maybeSingle().then(function (r) {
      if (r.error) return fail('Impossible de vérifier vos droits pour le moment.');
      if (!r.data) {
        return fail('Ce compte n\'a pas accès à la vue admin.');
      }
      $('admin-head').hidden = false;
      $('admin-grid').hidden = false;
      saluer();
      loadClients();
      loadEnvois();
      loadProspects();
      loadActivite();
    });
  }

  // Envois automatiques : le client signe un accord dans son espace, rien ne part seul avant la validation donnée ici.
  function loadEnvois() {
    db.rpc('admin_envois').then(function (r) {
      if (r.error || !r.data || !r.data.ok) return;
      var lignes = r.data.lignes, box = $('envois-liste'), clients = [];
      lignes.forEach(function (l) { if (clients.indexOf(l.client_id) < 0) clients.push(l.client_id); });
      $('envois').hidden = !lignes.length;
      box.textContent = '';
      clients.forEach(function (id) {
        var siennes = lignes.filter(function (l) { return l.client_id === id; });
        [['demande', ['warn', 'À valider']], ['actif', ['ok', 'En service']]].forEach(function (g) {
          var groupe = siennes.filter(function (l) { return l.statut === g[0]; });
          if (!groupe.length) return;
          var f = el('fieldset', 'envois-groupe'), titre = el('legend', null, groupe[0].nom + ' ');
          titre.appendChild(badge(g[1]));
          f.appendChild(titre);
          var cases = groupe.map(function (l) {
            var lab = el('label', 'bloc-choix'), c = document.createElement('input');
            c.type = 'checkbox';
            c.value = l.type;
            c.checked = g[0] === 'demande';
            lab.appendChild(c);
            lab.appendChild(document.createTextNode(' ' + l.libelle.charAt(0).toUpperCase() + l.libelle.slice(1)
              + (l.type === 'devis' || l.type === 'facture' ? ' (jusqu\'à ' + eur(l.plafond) + ')' : '')));
            f.appendChild(lab);
            return c;
          });
          // L'accord signé, à lire avant de valider (un client peut en avoir signé plusieurs).
          var vus = {};
          groupe.forEach(function (l) {
            if (vus[l.accord.id]) return;
            vus[l.accord.id] = true;
            var d = el('details', 'envois-accord');
            d.appendChild(el('summary', null, 'Accord signé par ' + l.accord.nom + ' le ' + moment(l.accord.signe_le)));
            d.appendChild(el('div', 'envois-texte', l.accord.texte + '\n\nCompte : ' + (l.accord.email || '') + '\nEmpreinte du texte : ' + l.accord.empreinte));
            f.appendChild(d);
          });
          var act = el('div', 'tbl-actions');
          (g[0] === 'demande' ? [['Accepter', true], ['Refuser', false]] : [['Arrêter', false]]).forEach(function (b) {
            var btn = el('button', 'btn btn-small', b[0]);
            btn.type = 'button';
            btn.setAttribute('aria-label', b[0] + ' les mails cochés : ' + groupe[0].nom);
            btn.addEventListener('click', function () {
              var types = cases.filter(function (c) { return c.checked; }).map(function (c) { return c.value; });
              if (!types.length) { $('envois-msg').textContent = 'Cochez au moins un mail.'; return; }
              btn.disabled = true;
              db.rpc('admin_valider_envoi', { p_client: id, p_types: types, p_accord: b[1] }).then(function (x) {
                btn.disabled = false;
                var ok = !x.error && x.data && x.data.ok;
                $('envois-msg').textContent = ok ? (b[1] ? 'Accepté. Ces mails partent maintenant seuls, et le client est prévenu.' : 'C\'est noté. Ces mails restent en brouillon.')
                  : (x.data && x.data.erreur) || 'Enregistrement impossible. Réessayez.';
                loadEnvois();
                loadJournal();
              });
            });
            act.appendChild(btn);
          });
          f.appendChild(act);
          box.appendChild(f);
        });
      });
    });
  }

  function loadClients() {
    Promise.all([
      db.from('clients').select('id,nom_entreprise,onboarding_statut,created_at').order('nom_entreprise'),
      db.from('automatisations').select('client_id,nom,statut,dernier_passage')
    ]).then(function (r) {
      loadJournal();
      loadQuestions();
      if (r[0].error || r[1].error) return fail('Impossible de charger les clients.');
      var clients = r[0].data || [];
      var autos = r[1].data || [];

      var lignes = clients.map(function (c) {
        var mes = autos.filter(function (a) { return a.client_id === c.id; });
        var dernier = mes.reduce(function (acc, a) { return a.dernier_passage && (!acc || a.dernier_passage > acc) ? a.dernier_passage : acc; }, null);
        return { client: c, autos: mes, dernier: dernier, diag: diagnostic(mes, c) };
      });

      var alertes = lignes.filter(function (l) { return l.diag.alerte; }).length;
      var dernierGlobal = autos.reduce(function (acc, a) { return a.dernier_passage && (!acc || a.dernier_passage > acc) ? a.dernier_passage : acc; }, null);
      var enService = clients.filter(function (c) { return c.onboarding_statut === 'en_service'; }).length;
      var recus = clients.filter(function (c) { return c.onboarding_statut === 'recu'; }).length;
      var aRemplir = clients.filter(function (c) { return c.onboarding_statut === 'a_remplir'; }).length;
      $('b-clients').textContent = clients.length;
      $('b-clients-d').textContent = aRemplir ? aRemplir + ' questionnaire(s) en attente' : 'Comptes créés';
      $('b-alertes').textContent = alertes;
      $('b-alertes-d').textContent = alertes ? 'À regarder en premier' : 'Rien à corriger';
      $('b-alertes-tag').hidden = !alertes;
      $('b-service').textContent = enService;
      $('b-autos-d').textContent = recus ? recus + ' à mettre en service' : 'Clients en service';
      $('b-dernier').textContent = dernierGlobal ? fmtMoment.format(new Date(dernierGlobal)) : '—';
      $('nav-clients').textContent = clients.length;
      $('goal-txt').textContent = Math.min(enService, OBJECTIF_PILOTES) + ' sur ' + OBJECTIF_PILOTES;
      $('goal-bar').style.width = Math.min(100, Math.round(enService / OBJECTIF_PILOTES * 100)) + '%';
      dessinerAnneau(autos);
      villeDonnees(lignes);

      var body = $('clients-body');
      body.textContent = '';
      if (!lignes.length) {
        var tr0 = el('tr'); var td0 = el('td', null, 'Aucun client pour le moment.'); td0.colSpan = 5; tr0.appendChild(td0); body.appendChild(tr0);
        return;
      }
      // Les clients à vérifier apparaissent en premier
      lignes.sort(function (a, b) { return (b.diag.alerte ? 1 : 0) - (a.diag.alerte ? 1 : 0); });
      lignes.forEach(function (l) {
        var tr = el('tr');
        var tdN = el('td');
        var cell = el('span', 'client-cell');
        cell.appendChild(el('span', 'mini-av', initiales(l.client.nom_entreprise)));
        cell.appendChild(el('span', null, l.client.nom_entreprise));
        tdN.appendChild(cell);
        tr.appendChild(tdN);
        var tdE = el('td');
        tdE.appendChild(l.diag.alerte ? badge(['warn', 'À vérifier']) : badge(['ok', 'OK']));
        tr.appendChild(tdE);
        tr.appendChild(el('td', null, l.diag.raison));
        tr.appendChild(el('td', null, moment(l.dernier)));
        var tdB = el('td');
        var btn = el('button', 'btn btn-small', 'Ouvrir');
        btn.type = 'button';
        btn.addEventListener('click', function () { loadDetail(l.client); });
        var act = el('div', 'tbl-actions');
        act.appendChild(btn);
        if (l.client.id === monCompte) act.appendChild(el('span', 'muted', 'Votre compte'));
        else act.appendChild(boutonSupprimer(l.client.nom_entreprise, function () { demanderSuppressionClient(l.client); }));
        tdB.appendChild(act);
        tr.appendChild(tdB);
        body.appendChild(tr);
      });
      filtrer();
    });
  }

  // Vue 3D « ville » (js/ville-3d.js) : une tour par client, un clic ouvre sa fiche.
  var clientsParId = {};
  function villeDonnees(lignes) {
    clientsParId = {};
    window.__villeData = {
      objectif: OBJECTIF_PILOTES,
      clients: lignes.map(function (l) {
        clientsParId[l.client.id] = l.client;
        return {
          id: l.client.id, nom: l.client.nom_entreprise, statut: l.client.onboarding_statut || 'en_service',
          total: l.autos.length, actives: l.autos.filter(function (a) { return a.statut === 'actif'; }).length,
          dernier: l.dernier, alerte: !!l.diag.alerte, raison: l.diag.raison || ''
        };
      })
    };
    window.dispatchEvent(new Event('ville:donnees'));
  }
  window.__adminOuvrirClient = function (id) {
    var c = clientsParId[id];
    if (!c) return;
    loadDetail(c);
    $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Journal des actions (table journal_admin, lecture réservée à l'administrateur).
  function loadJournal() {
    db.rpc('admin_lien_feuille').then(function (r) {
      if (!r.error && r.data) {
        $('journal-feuille').href = r.data;
        $('journal-feuille').hidden = false;
      }
    });
    db.from('journal_admin').select('cree_le,categorie,nom_client,detail').order('cree_le', { ascending: false }).limit(100).then(function (r) {
      var body = $('journal-body');
      body.textContent = '';
      var tr = el('tr');
      var td = el('td');
      td.colSpan = 4;
      if (r.error) {
        td.textContent = 'Journal indisponible pour le moment.';
        tr.appendChild(td); body.appendChild(tr);
        return;
      }
      if (!r.data.length) {
        td.textContent = 'Aucune action pour le moment.';
        tr.appendChild(td); body.appendChild(tr);
        return;
      }
      r.data.forEach(function (j) {
        var ligne = el('tr');
        ligne.appendChild(el('td', null, fmtMoment.format(new Date(j.cree_le))));
        var tdC = el('td');
        tdC.appendChild(el('span', 'cat', j.categorie));
        ligne.appendChild(tdC);
        ligne.appendChild(el('td', null, j.nom_client || '—'));
        ligne.appendChild(el('td', null, j.detail));
        body.appendChild(ligne);
      });
      filtrer();
    });
  }

  // Questions posées aux chatbots (table chatbot_messages, lecture réservée à l'administrateur, 90 jours).
  function loadQuestions() {
    db.from('chatbot_messages').select('cree_le,espace,question,reponse,clients(nom_entreprise)').order('cree_le', { ascending: false }).limit(200).then(function (r) {
      var body = $('questions-body');
      body.textContent = '';
      if (r.error || !r.data.length) {
        var vide = el('tr');
        var td = el('td', null, r.error ? 'Questions indisponibles pour le moment.' : 'Aucune question pour le moment.');
        td.colSpan = 4;
        vide.appendChild(td); body.appendChild(vide);
        return;
      }
      r.data.forEach(function (m) {
        var ligne = el('tr');
        ligne.appendChild(el('td', null, fmtMoment.format(new Date(m.cree_le))));
        var qui = el('td');
        qui.appendChild(el('span', 'cat', m.espace === 'site' ? 'Visiteur du site' : (m.clients && m.clients.nom_entreprise) || 'Client'));
        ligne.appendChild(qui);
        ligne.appendChild(el('td', null, m.question));
        ligne.appendChild(el('td', null, m.reponse || 'Pas de réponse (panne)'));
        body.appendChild(ligne);
      });
      filtrer();
    });
  }

  // Invitation : la fonction Supabase vérifie la session admin, envoie le mail d'accès et crée la fiche.
  $('invite-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('button'), msg = $('invite-msg');
    var nom = f.nom.value.trim(), email = f.email.value.trim();
    if (!nom || !email) { msg.textContent = 'Renseignez le nom et l\'email du client.'; return; }
    btn.disabled = true;
    msg.textContent = 'Invitation en cours…';
    db.auth.getSession().then(function (s) {
      var jeton = s.data.session ? s.data.session.access_token : '';
      return fetch(SUPABASE_URL + '/functions/v1/inviter-client', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY, 'Authorization': 'Bearer ' + jeton },
        body: JSON.stringify({ nom: nom, email: email })
      });
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; });
    }).then(function (res) {
      btn.disabled = false;
      if (!res.ok || !res.j.ok) { msg.textContent = res.j.erreur || 'Invitation impossible. Réessayez.'; return; }
      msg.textContent = res.j.renvoi
        ? 'Ce client était déjà invité : un nouveau lien vient de partir à ' + res.j.email + '.'
        : 'Invitation envoyée à ' + res.j.email + '. Sa fiche est créée.';
      f.reset();
      loadClients();
    }).catch(function () {
      btn.disabled = false;
      msg.textContent = 'Connexion impossible. Réessayez.';
    });
  });

  var ONB = { a_remplir: ['', 'Questionnaire à remplir'], recu: ['warn', 'Questionnaire reçu'], en_service: ['ok', 'En service'] };
  var ONB_CHAMPS = [['nom_entreprise', 'Entreprise'], ['email_contact', 'Email de contact'], ['telephone', 'Téléphone'], ['adresse', 'Adresse'], ['siren', 'SIREN / SIRET'], ['mention_tva', 'Mention de TVA'], ['delai_paiement_jours', 'Délai de paiement (jours)'], ['iban', 'IBAN'], ['email_comptable', 'Email du comptable'], ['delai_reponse', 'Délai de réponse'], ['signature', 'Signature'], ['faq', 'Informations pour les clients'], ['avis_google_url', 'Lien d\'avis Google'], ['email_alertes', 'Adresse des alertes'], ['feuille_echeances_url', 'Feuille des échéances'], ['fournisseur_mail', 'Messagerie']];

  function eur(n) {
    return Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  }

  // Champ « boîtes mail branchées » d'un devis (1 comprise, supplément au-delà, sur mesure après 5).
  function champBoites(valeur) {
    var lab = el('label', 'bloc-choix', 'Boîtes mail branchées ');
    var n = document.createElement('input');
    n.type = 'number'; n.min = '1'; n.max = '200'; n.step = '1';
    n.value = String(valeur || 1);
    n.style.width = '5em';
    lab.appendChild(n);
    return { label: lab, lire: function () {
      var v = Number(n.value);
      return Number.isInteger(v) && v >= 1 && v <= 200 ? v : null;
    } };
  }

  // Volume par mois : il multiplie le prix des automatisations et des blocs. Aucun choix par défaut, pour ne pas l'oublier.
  // Seuils et coefficients sont dans la table privée « tarifs » (paliers_volume).
  var paliers = null;
  function champVolume(valeur) {
    var lab = el('label', 'bloc-choix', 'Volume par mois ');
    var s = document.createElement('select');
    [['', 'À choisir'], ['petit', 'Petit'], ['moyen', 'Moyen'], ['gros', 'Gros (sur mesure)']].forEach(function (o) {
      var opt = el('option', null, o[1]);
      opt.value = o[0];
      s.appendChild(opt);
    });
    s.value = valeur || '';
    lab.appendChild(s);
    if (!paliers) paliers = db.rpc('paliers_volume');
    paliers.then(function (x) {
      if (x.error || !x.data) { paliers = null; return; }
      var v = x.data, n = function (k) { return Number(v[k]).toLocaleString('fr-FR'); };
      s.options[1].textContent = 'Petit : jusqu’à ' + n('volume_petit_emails') + ' emails et ' + n('volume_petit_documents') + ' devis ou factures';
      s.options[2].textContent = 'Moyen : jusqu’à ' + n('volume_moyen_emails') + ' emails et ' + n('volume_moyen_documents') + ' devis ou factures';
      s.options[3].textContent = 'Gros : au-delà (sur mesure)';
    });
    return { label: lab, lire: function () { return s.value; } };
  }

  // Ce qui se vend : trois blocs complets, ou n'importe quelle automatisation seule. Une automatisation est déjà comprise
  // dans son bloc, donc cocher l'un décoche l'autre. Le prix est calculé par la base (calculer_devis).
  // Mêmes noms que outils_seuls() dans supabase/tarifs-par-bloc.sql : changer les deux ensemble.
  var OUTILS = {
    'Devis et relances': ['Devis rédigés', 'Relances de devis', 'Marchés publics'],
    'Emails et suivi': ['Tri des mails', 'Réponses aux mails préparées', 'Accusé de réception et fiche client', 'Réponses aux candidatures', 'Appels manqués', 'Rendez-vous et rappels', 'Comptes rendus', 'Dossiers clients et pièces manquantes', 'Avis Google', 'Rappels d\'entretien et de contrat'],
    'Facturation en brouillon': ['Factures clients en brouillon', 'Relances d\'impayés', 'Factures fournisseurs et export comptable', 'Trésorerie et alerte mauvais payeurs', 'Fiches de paie']
  };
  var ANCIENS_NOMS = { 'Emails et demandes': 'Emails et suivi', 'Suivi et dossiers clients': 'Emails et suivi',
    'Relances de devis seules': 'Relances de devis', 'Tri des mails seul': 'Tri des mails', 'Relances d\'impayés seules': 'Relances d\'impayés' };
  function choixFormule(valeurs) {
    var actuels = (valeurs || []).map(function (v) { return ANCIENS_NOMS[v] || v; });
    var box = el('div'), cases = [];
    function ajouter(parent, nom, bloc) {
      var label = el('label', 'bloc-choix'), cb = document.createElement('input');
      cb.type = 'checkbox'; cb.value = nom; cb.checked = actuels.indexOf(nom) !== -1;
      cb.addEventListener('change', function () {
        if (cb.checked) cases.forEach(function (x) { if (x.bloc === bloc && (nom === bloc) !== (x.cb.value === bloc)) x.cb.checked = false; });
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(' ' + nom));
      parent.appendChild(label);
      cases.push({ cb: cb, bloc: bloc });
    }
    box.appendChild(el('p', 'muted', 'Blocs complets'));
    Object.keys(OUTILS).forEach(function (bloc) { ajouter(box, bloc, bloc); });
    box.appendChild(el('p', 'muted', 'Automatisations seules (dès que c’est moins cher, le devis passe au bloc complet)'));
    Object.keys(OUTILS).forEach(function (bloc) {
      var d = el('details'), liste = el('div');
      d.appendChild(el('summary', null, bloc));
      OUTILS[bloc].forEach(function (nom) { ajouter(liste, nom, bloc); });
      d.appendChild(liste);
      d.open = OUTILS[bloc].some(function (nom) { return actuels.indexOf(nom) !== -1; });
      box.appendChild(d);
    });
    function lire() { return cases.filter(function (x) { return x.cb.checked; }).map(function (x) { return x.cb.value; }); }
    return { box: box, lire: lire };
  }

  // Affiche le devis renvoyé par calculer_devis (texte seulement, jamais de HTML venu de la base).
  function afficherDevis(out, d) {
    if (d.sur_mesure) {
      out.appendChild(el('p', null, 'Devis sur mesure (' + (d.sur_mesure_motif || d.boites + ' boîtes mail') + ') : à établir à la main. Les montants ci-dessous sont un minimum.'));
    }
    if (d.passe_au_bloc && d.passe_au_bloc.length) {
      out.appendChild(el('p', null, 'Passé au bloc complet, au même prix ou moins cher que les automatisations choisies : ' + d.passe_au_bloc.join(', ') + '.'));
    }
    var dl = el('dl');
    d.lignes.forEach(function (l) {
      dl.appendChild(el('dt', null, l.libelle));
      dl.appendChild(el('dd', null, eur(l.montant) + ' par mois'));
    });
    dl.appendChild(el('dt', null, 'Abonnement par mois, installation comprise'));
    dl.appendChild(el('dd', null, eur(d.maintenance_mensuelle)));
    if (Number(d.installation_nette) > 0) {
      dl.appendChild(el('dt', null, 'Branchement des boîtes en plus, une fois'));
      dl.appendChild(el('dd', null, eur(d.installation_nette)));
    }
    if (d.boites) {
      dl.appendChild(el('dt', null, 'Boîtes mail branchées'));
      dl.appendChild(el('dd', null, d.boites_en_plus > 0
        ? d.boites + ', dont ' + d.boites_en_plus + ' en plus (' + eur(d.boites_abonnement) + ' par mois compris ci-dessus)'
        : d.boites + ' (comprise)'));
    }
    if (d.volume) {
      dl.appendChild(el('dt', null, 'Volume'));
      dl.appendChild(el('dd', null, (d.volume_texte || 'Gros volume, à fixer avec le client') + ' (coefficient ' + Number(d.coefficient).toLocaleString('fr-FR') + ' compris ci-dessus)'));
    }
    if (d.formule === 'engagement') {
      dl.appendChild(el('dt', null, 'Engagement ' + d.engagement_mois + ' mois'));
      dl.appendChild(el('dd', null, d.mois_factures + ' mois facturés, ' + d.mois_offerts + ' offert(s)'));
      dl.appendChild(el('dt', null, 'Total sur l’engagement'));
      dl.appendChild(el('dd', null, eur(d.total_engagement)));
    } else {
      dl.appendChild(el('dt', null, 'Formule'));
      dl.appendChild(el('dd', null, 'Sans engagement'));
      if (d.option_engagement) {
        dl.appendChild(el('dt', null, 'Option proposée'));
        dl.appendChild(el('dd', null, d.option_engagement.mois + ' mois dont ' + d.option_engagement.mois_offerts + ' offert(s) : ' + eur(d.option_engagement.total) + ' au total'));
      }
    }
    dl.appendChild(el('dt', null, 'Paiement'));
    dl.appendChild(el('dd', null, eur(d.paiement.a_la_commande) + ' à la commande (premier mois compris), puis ' + eur(d.paiement.par_mois) + ' par mois'));
    dl.appendChild(el('dt', null, 'Point du matin'));
    dl.appendChild(el('dd', null, d.point_du_matin));
    out.appendChild(dl);
  }

  function loadOnboarding(c) {
    var box = $('d-onb');
    box.textContent = '';
    Promise.all([
      db.from('clients').select('*').eq('id', c.id).maybeSingle(),
      db.from('onboarding_reponses').select('reponses,soumis_le,cgv_acceptees_le,nb_envois').eq('client_id', c.id).maybeSingle()
    ]).then(function (r) {
      if (r[0].error || !r[0].data) return fail('Impossible de charger le questionnaire.');
      var cl = r[0].data, rep = r[1].data;
      var head = el('p');
      head.appendChild(badge(ONB[cl.onboarding_statut] || ['', cl.onboarding_statut]));
      if (rep) head.appendChild(el('span', 'muted', ' Reçu le ' + moment(rep.soumis_le) + ' · conditions acceptées le ' + moment(rep.cgv_acceptees_le) + ' · ' + rep.nb_envois + ' envoi(s)'));
      box.appendChild(head);
      if (rep) {
        var dl = el('dl');
        ONB_CHAMPS.forEach(function (k) {
          var v = cl[k[0]];
          if (k[0] === 'iban' && v) v = '…' + String(v).slice(-4) + ' (renseigné)';
          dl.appendChild(el('dt', null, k[1]));
          dl.appendChild(el('dd', null, v === null || v === undefined || v === '' ? '—' : String(v)));
        });
        var m = cl.mentions;
        dl.appendChild(el('dt', null, 'Mentions des devis et factures'));
        dl.appendChild(el('dd', null, !m ? 'À remplir par le client (onglet Devis)'
          : (m.assurance === 'oui' ? 'Assurance : ' + m.assureur : 'Sans assurance obligatoire') + ' · ' + (m.mediateur ? 'médiateur indiqué' : 'médiateur manquant')));
        dl.appendChild(el('dt', null, 'Accès à autoriser'));
        dl.appendChild(el('dd', null, (rep.reponses && rep.reponses.acces) || '—'));
        dl.appendChild(el('dt', null, 'Message du client'));
        dl.appendChild(el('dd', null, (rep.reponses && rep.reponses.message) || '—'));
        var wrap = el('div', 'onb-bloc');
        wrap.appendChild(dl);
        box.appendChild(wrap);
      }
      // Ce que le client a acheté. Allumer ou éteindre se fait dans la section « Automatisations ».
      var devisBoites = champBoites(cl.abonnement && cl.abonnement.boites);
      var devisVolume = champVolume(cl.abonnement && cl.abonnement.volume);
      var choix = choixFormule(cl.formule || cl.briques);
      var blocsBox = el('div', 'onb-bloc');
      blocsBox.appendChild(el('p', 'muted', 'Ce que le client a acheté. Pour allumer ou éteindre, utilisez les interrupteurs de la section Automatisations.'));
      blocsBox.appendChild(choix.box);
      var enregistrer = el('button', 'btn btn-small', 'Enregistrer ce choix');
      enregistrer.type = 'button';
      var blocMsg = el('span', 'muted', '');
      enregistrer.addEventListener('click', function () {
        enregistrer.disabled = true;
        db.rpc('admin_definir_briques', { p_client: c.id, p_briques: choix.lire() }).then(function (x) {
          enregistrer.disabled = false;
          if (x.error || !x.data || !x.data.ok) { blocMsg.textContent = ' Échec de l’enregistrement.'; return; }
          blocMsg.textContent = ' Enregistré.';
        });
      });
      blocsBox.appendChild(enregistrer);
      blocsBox.appendChild(blocMsg);
      box.appendChild(blocsBox);

      // Devis : calculé à partir du choix ci-dessus.
      var devisBox = el('div', 'onb-bloc');
      devisBox.appendChild(el('p', 'muted', 'Devis à partir du choix ci-dessus : prix par bloc ou par automatisation seule, multipliés par le coefficient de volume, installation comprise, une boîte mail comprise (supplément au-delà, sur mesure après 5), premier mois à la commande, sans engagement (option 12 mois dont 1 offert affichée à part).'));
      devisBox.appendChild(devisVolume.label);
      devisBox.appendChild(devisBoites.label);
      var devisBtn = el('button', 'btn btn-small', 'Calculer le devis');
      devisBtn.type = 'button';
      var devisOut = el('div');
      devisBtn.addEventListener('click', function () {
        devisOut.textContent = '';
        var nbBoites = devisBoites.lire();
        if (!nbBoites) { devisOut.appendChild(el('p', 'muted', 'Indiquez un nombre de boîtes mail valide.')); return; }
        var volume = devisVolume.lire();
        if (!volume) { devisOut.appendChild(el('p', 'muted', 'Choisissez le volume par mois.')); return; }
        db.rpc('calculer_devis', { p_briques: choix.lire(), p_client: c.id, p_engagement: false, p_boites: nbBoites, p_volume: volume }).then(function (x) {
          if (x.error || !x.data) { devisOut.appendChild(el('p', 'muted', 'Calcul impossible.')); return; }
          if (!x.data.ok) { devisOut.appendChild(el('p', 'muted', x.data.erreur || 'Calcul impossible.')); return; }
          afficherDevis(devisOut, x.data);
          if (!x.data.sur_mesure) proposerAbonnement(nbBoites, volume);
        });
      });
      // Ce que paie le client : le chatbot de son espace s'appuie sur ce montant.
      function proposerAbonnement(nbBoites, volume) {
        devisOut.appendChild(el('p', 'muted', 'Une fois le devis signé, enregistrez l’abonnement : le chatbot de l’espace client pourra répondre dessus. Calculé avec le choix enregistré.'));
        var labEng = el('label', 'bloc-choix');
        var engagement = document.createElement('input');
        engagement.type = 'checkbox';
        labEng.appendChild(engagement);
        labEng.appendChild(document.createTextNode(' Engagement 12 mois'));
        var garder = el('button', 'btn btn-small', 'Enregistrer comme abonnement du client');
        garder.type = 'button';
        var msg = el('p', 'muted');
        msg.setAttribute('role', 'status');
        garder.addEventListener('click', function () {
          garder.disabled = true;
          db.rpc('admin_enregistrer_abonnement', { p_client: c.id, p_boites: nbBoites, p_engagement: engagement.checked, p_volume: volume }).then(function (y) {
            garder.disabled = false;
            msg.textContent = !y.error && y.data && y.data.ok ? 'Abonnement enregistré.' : (y.data && y.data.erreur) || 'Échec de l’enregistrement.';
            if (!y.error && y.data && y.data.ok) loadJournal();
          });
        });
        [labEng, garder, msg].forEach(function (n) { devisOut.appendChild(n); });
      }
      devisBox.appendChild(devisBtn);
      devisBox.appendChild(devisOut);
      box.appendChild(devisBox);

      var actions = el('div', 'onb-actions');
      function bouton(label, statut) {
        var b = el('button', 'btn btn-small', label);
        b.type = 'button';
        b.addEventListener('click', function () {
          b.disabled = true;
          db.rpc('admin_statut_onboarding', { p_client: c.id, p_statut: statut }).then(function (x) {
            if (x.error || !x.data || !x.data.ok) { b.disabled = false; return fail('Le changement de statut a échoué.'); }
            loadClients();
            loadOnboarding(c);
          });
        });
        actions.appendChild(b);
      }
      if (cl.onboarding_statut === 'recu') bouton('Passer en service', 'en_service');
      if (cl.onboarding_statut === 'en_service') bouton('Rouvrir le questionnaire', 'a_remplir');
      if (actions.childNodes.length) box.appendChild(actions);
    });
  }

  // Prospects : compte rendu de l'appel 1, devis, validation (l'envoi part de Make après le clic).
  var ETAPES = {
    appel_prevu: ['', 'Appel 1 prévu'],
    appel_fait: ['warn', 'Appel fait : devis à préparer'],
    devis_a_envoyer: ['warn', 'Devis à valider'],
    devis_envoye: ['ok', 'Devis envoyé'],
    accepte: ['ok', 'Accepté'],
    perdu: ['', 'Perdu']
  };
  var prospectOuvert = null;
  var monCompte = null;   // compte administrateur connecté : jamais supprimable (la base le refuse aussi)
  var clientOuvert = null;

  function loadProspects() {
    db.from('prospects').select('*').order('created_at', { ascending: false }).limit(100).then(function (r) {
      var body = $('prospects-body');
      body.textContent = '';
      if (r.error) {
        var tr = el('tr'), td = el('td', null, 'Prospects indisponibles pour le moment.');
        td.colSpan = 4; tr.appendChild(td); body.appendChild(tr);
        return;
      }
      var ouverts = r.data.filter(function (p) { return p.statut !== 'perdu' && p.statut !== 'accepte'; });
      $('nav-prospects').textContent = String(ouverts.length);
      if (!r.data.length) {
        var tr0 = el('tr'), td0 = el('td', null, 'Aucune demande pour le moment.');
        td0.colSpan = 4; tr0.appendChild(td0); body.appendChild(tr0);
        return;
      }
      r.data.forEach(function (p) {
        var tr = el('tr');
        var tdN = el('td');
        tdN.appendChild(el('strong', null, p.entreprise || p.nom || 'Sans nom'));
        if (p.donnees && p.donnees.test) tdN.appendChild(el('span', 'status', ' Test'));
        tdN.appendChild(el('div', 'muted', (p.nom || '') + ' · ' + (p.email || '')));
        tr.appendChild(tdN);
        var tdE = el('td');
        var etape = ETAPES[p.statut] || ['', p.statut];
        if (p.statut === 'devis_a_envoyer' && p.devis_valide_le) etape = ['ok', 'Validé, envoi en cours'];
        tdE.appendChild(badge(etape));
        tr.appendChild(tdE);
        tr.appendChild(el('td', null, p.creneau_appel ? moment(p.creneau_appel) : '—'));
        var tdA = el('td');
        var b = el('button', 'pill pill-light', 'Ouvrir');
        b.type = 'button';
        b.addEventListener('click', function () { ouvrirProspect(p); });
        var act = el('div', 'tbl-actions');
        act.appendChild(b);
        act.appendChild(boutonSupprimer(p.entreprise || p.nom || 'ce prospect', function () { demanderSuppressionProspect(p); }));
        tdA.appendChild(act);
        tr.appendChild(tdA);
        body.appendChild(tr);
        if (prospectOuvert === p.id) ouvrirProspect(p);
      });
    });
  }

  function ouvrirProspect(p) {
    prospectOuvert = p.id;
    var box = $('prospect-fiche');
    box.textContent = '';
    box.hidden = false;
    var titre = el('h3', null, (p.entreprise || p.nom || 'Prospect') + (p.donnees && p.donnees.test ? ' (test)' : ''));
    box.appendChild(titre);
    var dn = p.donnees || {};
    var dl = el('dl');
    [['Contact', p.nom], ['Email', p.email], ['Téléphone', p.telephone], ['Ville', dn.ville], ['Activité', dn.activite],
     ['Besoin', dn.besoin], ['Au devis', (p.blocs || []).join(', ')], ['Délai', dn.delai],
     ['Appel 1', p.creneau_appel ? moment(p.creneau_appel) : '—']].forEach(function (k) {
      dl.appendChild(el('dt', null, k[0]));
      dl.appendChild(el('dd', null, k[1] ? String(k[1]) : '—'));
    });
    box.appendChild(dl);

    var msg = el('p', 'muted', '');
    msg.setAttribute('role', 'status');
    var clos = ['devis_envoye', 'accepte', 'perdu'].indexOf(p.statut) !== -1;
    var valide = !!p.devis_valide_le;

    // 1. Compte rendu de l'appel 1.
    var cr = el('div', 'onb-bloc');
    cr.appendChild(el('p', null, '1. Compte rendu de l’appel 1'));
    var ta = document.createElement('textarea');
    ta.rows = 8; ta.maxLength = 20000; ta.value = p.compte_rendu || '';
    ta.setAttribute('aria-label', 'Compte rendu de l’appel 1');
    ta.style.width = '100%';
    ta.disabled = clos || valide;
    cr.appendChild(ta);
    if (!clos && !valide) {
      var bCr = el('button', 'btn btn-small', 'Enregistrer le compte rendu');
      bCr.type = 'button';
      bCr.addEventListener('click', function () {
        bCr.disabled = true;
        db.rpc('admin_compte_rendu_prospect', { p_prospect: p.id, p_texte: ta.value }).then(function (x) {
          bCr.disabled = false;
          if (x.error || !x.data || !x.data.ok) { msg.textContent = (x.data && x.data.erreur) || 'Enregistrement impossible.'; return; }
          msg.textContent = 'Compte rendu enregistré.';
          loadProspects();
        });
      });
      cr.appendChild(bCr);
    }
    box.appendChild(cr);

    // 2. Devis : sans engagement par défaut.
    var dv = el('div', 'onb-bloc');
    dv.appendChild(el('p', null, '2. Devis'));
    var out = el('div');
    if (p.devis) {
      if (p.devis_numero) dv.appendChild(el('p', 'muted', 'Devis n° ' + p.devis_numero));
      afficherDevis(out, p.devis);
    }
    if (!clos && !valide) {
      var lab = el('label', 'bloc-choix');
      var cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !!p.engagement;
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(' Le prospect choisit l’option engagement 12 mois (1 mois offert)'));
      dv.appendChild(lab);
      var boites = champBoites(p.devis && p.devis.boites);
      var volume = champVolume(p.devis && p.devis.volume);
      var pris = choixFormule(p.blocs);
      dv.appendChild(pris.box);
      dv.appendChild(volume.label);
      dv.appendChild(boites.label);
      var bDv = el('button', 'btn btn-small', p.devis ? 'Recalculer le devis' : 'Préparer le devis');
      bDv.type = 'button';
      bDv.addEventListener('click', function () {
        if (!p.compte_rendu && !ta.value.trim()) { msg.textContent = 'Enregistrez d’abord le compte rendu de l’appel 1.'; return; }
        var nbBoites = boites.lire();
        if (!pris.lire().length) { msg.textContent = 'Cochez ce que le prospect prend : un bloc ou une automatisation.'; return; }
        if (!nbBoites) { msg.textContent = 'Indiquez un nombre de boîtes mail valide.'; return; }
        if (!volume.lire()) { msg.textContent = 'Choisissez le volume par mois.'; return; }
        bDv.disabled = true;
        db.rpc('preparer_devis_prospect', { p_prospect: p.id, p_engagement: cb.checked, p_boites: nbBoites, p_briques: pris.lire(), p_volume: volume.lire() }).then(function (x) {
          bDv.disabled = false;
          if (x.error || !x.data || !x.data.ok) { msg.textContent = (x.data && x.data.erreur) || 'Calcul impossible.'; return; }
          msg.textContent = 'Devis prêt. Relisez-le puis validez.';
          loadProspects();
        });
      });
      dv.appendChild(bDv);
    }
    dv.appendChild(out);
    box.appendChild(dv);

    // 3. Validation, puis suite.
    var act = el('div', 'onb-actions');
    if (p.statut === 'devis_a_envoyer' && !valide) {
      var bV = el('button', 'pill pill-dark', 'Valider et envoyer le devis');
      bV.type = 'button';
      bV.addEventListener('click', function () {
        if (!window.confirm('Envoyer ce devis à ' + p.email + ' avec les conditions générales ?')) return;
        bV.disabled = true;
        db.rpc('valider_devis_prospect', { p_prospect: p.id }).then(function (x) {
          if (x.error || !x.data || !x.data.ok) { bV.disabled = false; msg.textContent = (x.data && x.data.erreur) || 'Validation impossible.'; return; }
          msg.textContent = x.data.envoi_demande ? 'Validé. Le devis part dans quelques secondes.' : 'Validé, mais l’envoi n’a pas pu être demandé : vérifiez le scénario Make.';
          window.setTimeout(loadProspects, 8000);
          loadProspects();
        });
      });
      act.appendChild(bV);
    }
    if (p.statut === 'devis_a_envoyer' && valide) {
      act.appendChild(el('span', 'muted', 'Validé le ' + moment(p.devis_valide_le) + ', envoi en cours.'));
    }
    if (p.statut === 'devis_envoye') {
      act.appendChild(el('span', 'muted', 'Envoyé le ' + moment(p.devis_envoye_le) + '. '));
      var bA = el('button', 'pill pill-dark', 'Accepté : virement reçu, inviter');
      bA.type = 'button';
      bA.addEventListener('click', function () {
        bA.disabled = true;
        db.rpc('admin_statut_prospect', { p_prospect: p.id, p_statut: 'accepte' }).then(function (x) {
          bA.disabled = false;
          if (x.error || !x.data || !x.data.ok) { msg.textContent = 'Changement impossible.'; return; }
          var f = $('invite-form');
          f.elements.nom.value = p.entreprise || p.nom || '';
          f.elements.email.value = p.email || '';
          $('invite-msg').textContent = 'Formulaire prérempli depuis le prospect : vérifiez puis envoyez l’invitation.';
          $('invite').scrollIntoView({ behavior: 'smooth' });
          loadProspects();
        });
      });
      act.appendChild(bA);
    }
    if (p.statut !== 'perdu' && p.statut !== 'accepte') {
      var bP = el('button', 'pill pill-light', 'Marquer perdu');
      bP.type = 'button';
      bP.addEventListener('click', function () {
        db.rpc('admin_statut_prospect', { p_prospect: p.id, p_statut: 'perdu' }).then(function (x) {
          if (x.error || !x.data || !x.data.ok) { msg.textContent = 'Changement impossible.'; return; }
          loadProspects();
        });
      });
      act.appendChild(bP);
    }
    act.appendChild(boutonSupprimer(p.entreprise || p.nom || 'ce prospect', function () { demanderSuppressionProspect(p); }));
    box.appendChild(act);
    box.appendChild(msg);
  }

  // ---------- Suppression définitive (client ou prospect), toujours après confirmation ----------

  function boutonSupprimer(nom, action) {
    var b = el('button', 'pill pill-danger-light pill-sm', 'Supprimer');
    b.type = 'button';
    b.setAttribute('aria-label', 'Supprimer ' + nom);
    b.addEventListener('click', action);
    return b;
  }

  // o : titre, texte, points[], nomExact (à recopier, facultatif), executer() → requête, fini()
  function confirmerSuppression(o) {
    var dlg = $('dlg-suppr'), input = $('suppr-nom'), go = $('suppr-ok'), msg = $('suppr-msg');
    var enCours = false;
    $('t-suppr').textContent = o.titre;
    $('suppr-texte').textContent = o.texte;
    var ul = $('suppr-points');
    ul.textContent = '';
    o.points.forEach(function (t) { ul.appendChild(el('li', null, t)); });
    $('suppr-champ').hidden = !o.nomExact;
    $('suppr-attendu').textContent = o.nomExact || '';
    input.value = '';
    msg.textContent = '';

    function valide() { return !o.nomExact || input.value.trim() === o.nomExact.trim(); }
    function etat() { go.disabled = enCours || !valide(); $('suppr-non').disabled = enCours; }
    input.oninput = etat;
    dlg.oncancel = function (e) { if (enCours) e.preventDefault(); };
    $('suppr-non').onclick = function () { dlg.close(); };
    $('suppr-form').onsubmit = function (e) {
      e.preventDefault();
      if (enCours || !valide()) return;
      enCours = true; etat();
      msg.textContent = 'Suppression en cours…';
      Promise.resolve(o.executer()).then(function (r) {
        enCours = false; etat();
        if (r.error || !r.data || !r.data.ok) { msg.textContent = (r.data && r.data.erreur) || 'Suppression impossible. Réessayez.'; return; }
        dlg.close();
        o.fini();
      }, function () {
        enCours = false; etat();
        msg.textContent = 'Connexion impossible. Réessayez.';
      });
    };
    etat();
    dlg.showModal();
    (o.nomExact ? input : $('suppr-non')).focus();
  }

  function demanderSuppressionClient(c) {
    confirmerSuppression({
      titre: 'Supprimer « ' + c.nom_entreprise + ' » ?',
      texte: 'C’est définitif : rien ne pourra être récupéré.',
      points: [
        'Toutes ses données sont effacées : questionnaire, devis, factures, dossiers, documents, activité.',
        'Son accès à l’espace client est supprimé. Aucun mail ne lui est envoyé.',
        'Ses scénarios Make ne s’arrêtent pas seuls : éteignez d’abord ses automatisations dans sa fiche.',
        'Pour garder une copie, exportez ses données depuis sa fiche avant de supprimer.'
      ],
      nomExact: c.nom_entreprise,
      executer: function () { return db.rpc('supprimer_client', { p_client: c.id, p_confirmation: c.nom_entreprise }); },
      fini: function () {
        if (clientOuvert === c.id) {
          clientOuvert = null;
          $('detail').hidden = true;
          $('nav-detail').hidden = true;
        }
        $('clients-msg').textContent = 'Client « ' + c.nom_entreprise + ' » supprimé.';
        $('t-clients').scrollIntoView({ block: 'start' });
        loadClients();
        loadActivite();
      }
    });
  }

  function demanderSuppressionProspect(p) {
    var nom = p.entreprise || p.nom || 'Sans nom';
    var points = ['Sa fiche est effacée : coordonnées, demande, compte rendu, devis.'];
    if (p.creneau_appel && new Date(p.creneau_appel).getTime() > Date.now()) {
      points.push('Son appel du ' + moment(p.creneau_appel) + ' reste dans votre agenda : annulez-le à part.');
    }
    if (p.statut === 'devis_envoye') points.push('Le devis déjà envoyé reste dans sa boîte mail.');
    if (p.statut !== 'perdu' && p.statut !== 'accepte') points.push('Pour garder une trace d’un refus, utilisez plutôt « Marquer perdu ».');
    confirmerSuppression({
      titre: 'Supprimer le prospect « ' + nom + ' » ?',
      texte: (p.email ? p.email + '. ' : '') + 'C’est définitif : rien ne pourra être récupéré.',
      points: points,
      executer: function () { return db.rpc('supprimer_prospect', { p_prospect: p.id }); },
      fini: function () {
        if (prospectOuvert === p.id) {
          prospectOuvert = null;
          $('prospect-fiche').hidden = true;
          $('prospect-fiche').textContent = '';
        }
        $('prospects-msg').textContent = 'Prospect « ' + nom + ' » supprimé.';
        loadProspects();
        loadJournal();
        loadActivite();
      }
    });
  }

  // Sortie de client : export des données (portabilité) et suppression (effacement).
  function renderRgpd(c) {
    var box = $('d-rgpd');
    box.textContent = '';
    var exp = el('button', 'btn btn-small', 'Exporter ses données (JSON)');
    exp.type = 'button';
    exp.addEventListener('click', function () {
      exp.disabled = true;
      db.rpc('exporter_client', { p_client: c.id }).then(function (r) {
        exp.disabled = false;
        if (r.error || !r.data || !r.data.ok) return fail('Export impossible.');
        var blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'export-' + c.id + '.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      });
    });
    box.appendChild(exp);

    if (c.id === monCompte) box.appendChild(el('span', 'muted', 'Votre compte administrateur : suppression impossible, vous perdriez l’accès à cette page.'));
    else box.appendChild(boutonSupprimer(c.nom_entreprise, function () { demanderSuppressionClient(c); }));
  }

  // Interrupteurs : chaque bouton allume ou éteint le vrai scénario Make du client, par la fonction Edge « automatisations ».
  var autosConnues = [];
  function appelerAutomatisations(corps) {
    return db.functions.invoke('automatisations', { body: corps }).then(function (r) {
      if (r.error || !r.data) return { ok: false, erreur: 'Make est injoignable pour le moment. Réessayez.' };
      return r.data;
    }, function () { return { ok: false, erreur: 'Make est injoignable pour le moment. Réessayez.' }; });
  }

  function loadInterrupteurs(c) {
    var box = $('d-auto'), msg = $('d-auto-msg');
    box.textContent = '';
    box.appendChild(el('p', 'muted', 'Lecture de l’état réel dans Make…'));
    msg.textContent = '';
    msg.className = 'muted';
    box.setAttribute('aria-busy', 'true');
    appelerAutomatisations({ action: 'lire', client: c.id }).then(function (r) {
      if (clientOuvert !== c.id) return;
      box.removeAttribute('aria-busy');
      if (r.ok) return dessinerInterrupteurs(c, r.lignes);
      // Sans Make, l'état affiché serait une supposition : on montre seulement les derniers passages, sans bouton.
      dire(r.erreur, true);
      box.textContent = '';
      var ul = el('ul', 'billing');
      autosConnues.forEach(function (a) {
        var li = el('li');
        li.appendChild(el('span', null, a.nom));
        li.appendChild(el('span', 'muted', 'Dernier passage : ' + moment(a.dernier_passage)));
        ul.appendChild(li);
      });
      box.appendChild(ul);
      box.appendChild(boutonAuto('Réessayer', function () { loadInterrupteurs(c); }));
    });
  }

  function dire(texte, erreur) {
    var msg = $('d-auto-msg');
    msg.textContent = texte;
    msg.className = erreur ? 'auto-erreur' : 'muted';
  }
  function boutonAuto(texte, action) {
    var b = el('button', 'btn btn-small', texte);
    b.type = 'button';
    b.addEventListener('click', action);
    return b;
  }

  function dessinerInterrupteurs(c, lignes, erreurs) {
    var box = $('d-auto');
    erreurs = erreurs || {};
    box.textContent = '';

    function regler(voulues, allumer, bouton) {
      var codes = voulues.map(function (l) { return l.code; });
      box.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      box.setAttribute('aria-busy', 'true');
      dire(allumer ? 'Allumage dans Make…' : 'Extinction dans Make…');
      appelerAutomatisations({ action: 'regler', client: c.id, codes: codes, allumer: allumer }).then(function (r) {
        if (clientOuvert !== c.id) return;
        box.removeAttribute('aria-busy');
        if (!r.ok) {
          box.querySelectorAll('button').forEach(function (b) { b.disabled = b.hasAttribute('data-absente'); });
          return dire(r.erreur, true);
        }
        var repere = bouton.getAttribute('data-repere');
        dessinerInterrupteurs(c, r.lignes, r.erreurs);
        var rates = Object.keys(r.erreurs || {}).length, faits = codes.length - rates;
        var mot = allumer ? 'allumée' : 'éteinte', nom = voulues[0].libelle;
        if (rates) dire(codes.length === 1 ? '« ' + nom + ' » : ' + r.erreurs[codes[0]] : faits + ' sur ' + codes.length + ' ' + mot + 's. Le problème est écrit sous chaque ligne restante.', true);
        else dire(codes.length === 1 ? '« ' + nom + ' » est ' + mot + '.' : faits + ' automatisations ' + mot + 's.');
        var suivant = box.querySelector('[data-repere="' + repere + '"]');
        if (suivant) suivant.focus();
        loadJournal();
      });
    }

    var blocs = [];
    lignes.forEach(function (l) { if (blocs.indexOf(l.bloc) < 0) blocs.push(l.bloc); });
    blocs.forEach(function (nom) {
      var siennes = lignes.filter(function (l) { return l.bloc === nom; });
      var installees = siennes.filter(function (l) { return l.etat !== 'absente'; });
      var allumees = installees.filter(function (l) { return l.etat === 'allumee'; });
      var groupe = el('div', 'auto-bloc');
      var tete = el('div', 'auto-tete');
      tete.appendChild(el('h4', null, nom));
      tete.appendChild(el('span', 'muted', allumees.length + ' allumée' + (allumees.length > 1 ? 's' : '') + ' sur ' + siennes.length));
      if (installees.length > 1) {
        var allumer = allumees.length < installees.length;
        var tout = boutonAuto(allumer ? 'Tout allumer' : 'Tout éteindre', function () {
          regler(allumer ? installees.filter(function (l) { return l.etat !== 'allumee'; }) : allumees, allumer, tout);
        });
        tout.setAttribute('aria-label', tout.textContent + ' : ' + nom);
        tout.setAttribute('data-repere', 'bloc-' + blocs.indexOf(nom));
        tete.appendChild(tout);
      }
      groupe.appendChild(tete);
      siennes.forEach(function (l) {
        var absente = l.etat === 'absente', allumee = l.etat === 'allumee';
        var rangee = el('div', 'auto-ligne' + (absente ? ' auto-absente' : ''));
        var texte = el('div', 'auto-texte');
        var titre = el('span', 'auto-nom', l.libelle);
        titre.id = 'auto-' + l.code;
        texte.appendChild(titre);
        texte.appendChild(el('span', 'muted', l.detail));
        var infos = [];
        if (!absente && l.dernier_passage) infos.push('Dernier passage : ' + moment(l.dernier_passage) + '.');
        if (l.partage) infos.push('Scénario partagé avec ' + l.partage + '.');
        if (infos.length) texte.appendChild(el('span', 'muted', infos.join(' ')));
        var souci = erreurs[l.code] || (allumee && l.erreur ? 'Erreur au dernier passage : ' + l.erreur : '')
          || (!absente && l.invalide ? 'Un module est à compléter dans Make.' : '');
        if (souci) texte.appendChild(el('span', 'auto-erreur', souci));
        rangee.appendChild(texte);
        var b = el('button', 'interrupteur');
        b.type = 'button';
        b.setAttribute('role', 'switch');
        b.setAttribute('aria-checked', allumee ? 'true' : 'false');
        b.setAttribute('aria-labelledby', titre.id);
        b.setAttribute('data-repere', l.code);
        b.appendChild(el('span', 'interrupteur-mot', absente ? 'À installer' : allumee ? 'Allumée' : 'Éteinte'));
        b.appendChild(el('span', 'interrupteur-rail'));
        if (absente) { b.disabled = true; b.setAttribute('data-absente', ''); }
        b.addEventListener('click', function () { regler([l], !allumee, b); });
        rangee.appendChild(b);
        groupe.appendChild(rangee);
      });
      box.appendChild(groupe);
    });
  }

  function loadDetail(c) {
    var id = c.id;
    clientOuvert = id;
    var now = new Date();
    var prefix = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
    var mois = prefix + '-01';
    $('detail').hidden = false;
    $('nav-detail').hidden = false;
    $('t-detail').textContent = 'Dossier : ' + c.nom_entreprise;
    loadOnboarding(c);
    renderRgpd(c);
    loadInterrupteurs(c);
    Promise.all([
      db.from('automatisations').select('nom,statut,dernier_passage,derniere_erreur').eq('client_id', id).order('nom'),
      db.from('emails_tries').select('semaine_debut,nombre').eq('client_id', id).order('semaine_debut', { ascending: false }).limit(8),
      db.from('devis').select('numero,destinataire,montant_ttc,statut,date_envoi,nb_relances,derniere_relance,reponse_le').eq('client_id', id).order('date_envoi', { ascending: false }).limit(20),
      db.from('dossiers_clients').select('nom,statut,derniere_action,prochaine_etape').eq('client_id', id).order('date_action', { ascending: false }).limit(20),
      db.from('heures_bloc').select('bloc,heures,mois').eq('client_id', id).eq('mois', mois),
      db.from('point_du_matin').select('date_envoi,elements_a_valider').eq('client_id', id).order('date_envoi', { ascending: false }).limit(7),
      db.from('factures').select('numero,type,montant_ttc,statut,date_emission').eq('client_id', id).order('date_emission', { ascending: false }).limit(20),
      db.from('documents').select('nom,date_doc,url').eq('client_id', id).order('date_doc', { ascending: false }).limit(20),
      db.from('activite').select('date_evt,texte').eq('client_id', id).order('date_evt', { ascending: false }).limit(10)
    ]).then(function (r) {
      if (r.some(function (x) { return x.error; })) return fail('Impossible de charger ce dossier.');
      var d = r.map(function (x) { return x.data || []; });
      var ul;

      autosConnues = d[0];
      loadMontants(id, mois, now);

      ul = $('d-emails'); ul.textContent = '';
      if (!d[1].length) empty(ul, 'Aucune donnée pour le moment.');
      d[1].slice().reverse().forEach(function (e2) {
        var li = el('li');
        li.appendChild(el('span', null, 'Semaine du ' + fmtDay.format(new Date(e2.semaine_debut))));
        li.appendChild(el('span', null, e2.nombre + ' emails'));
        ul.appendChild(li);
      });

      ul = $('d-devis'); ul.textContent = '';
      if (!d[2].length) empty(ul, 'Aucun devis suivi.');
      d[2].forEach(function (x) {
        var li = el('li');
        li.appendChild(el('span', null, x.numero + ' · ' + x.destinataire));
        li.appendChild(el('span', null, x.montant_ttc !== null ? fmtEur.format(Number(x.montant_ttc)) : '—'));
        li.appendChild(badge(DEVIS[x.statut] || ['', x.statut]));
        li.appendChild(el('span', 'muted', 'Relances : ' + x.nb_relances + (x.statut === 'envoye' && x.reponse_le ? ', arrêtées' : '')));
        ul.appendChild(li);
      });

      ul = $('d-dossiers'); ul.textContent = '';
      if (!d[3].length) empty(ul, 'Aucun dossier suivi.');
      d[3].forEach(function (x) {
        var li = el('li');
        li.appendChild(el('span', null, x.nom));
        li.appendChild(badge(DOSSIER[x.statut] || ['', x.statut]));
        li.appendChild(el('span', 'muted', x.prochaine_etape ? 'Prochaine étape : ' + x.prochaine_etape : (x.derniere_action || '')));
        ul.appendChild(li);
      });

      ul = $('d-heures'); ul.textContent = '';
      var heuresBloc = function (b) {
        return d[4].filter(function (h) { return b[0].indexOf(h.bloc) !== -1; }).reduce(function (t, h) { return t + Number(h.heures); }, 0);
      };
      var max = Math.max.apply(null, BLOCS.map(heuresBloc)) || 1;
      BLOCS.forEach(function (b) {
        var h = heuresBloc(b);
        var li = el('li');
        li.appendChild(el('span', null, b[1]));
        var bar = el('div', 'hbar'); var i = el('i'); i.style.width = Math.round((h / max) * 100) + '%';
        bar.appendChild(i); li.appendChild(bar);
        li.appendChild(el('b', null, h.toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' h'));
        ul.appendChild(li);
      });

      ul = $('d-matin'); ul.textContent = '';
      if (!d[5].length) empty(ul, 'Aucun point du matin envoyé.');
      d[5].forEach(function (m) {
        var li = el('li');
        li.appendChild(el('time', null, fmtDay.format(new Date(m.date_envoi))));
        li.appendChild(el('span', null, m.elements_a_valider + ' élément(s) à valider'));
        ul.appendChild(li);
      });

      ul = $('d-bill'); ul.textContent = '';
      if (!d[6].length) empty(ul, 'Aucune facture.');
      d[6].forEach(function (f) {
        var li = el('li');
        li.appendChild(el('span', null, (f.type === 'fournisseur' ? 'Facture fournisseur ' : 'Facture ') + f.numero + ' · ' + fmtDay.format(new Date(f.date_emission))));
        li.appendChild(el('span', null, fmtEur.format(Number(f.montant_ttc))));
        li.appendChild(badge(FACT[f.statut] || ['', f.statut]));
        ul.appendChild(li);
      });

      ul = $('d-docs'); ul.textContent = '';
      if (!d[7].length) empty(ul, 'Aucun document.');
      d[7].forEach(function (x) {
        var li = el('li');
        if (x.url && /^https:\/\//.test(x.url)) {
          var a = el('a', null, x.nom); a.href = x.url; a.target = '_blank'; a.rel = 'noopener';
          li.appendChild(a);
        } else {
          li.appendChild(el('span', null, x.nom));
        }
        li.appendChild(el('span', 'muted', fmtDay.format(new Date(x.date_doc))));
        ul.appendChild(li);
      });

      ul = $('d-activity'); ul.textContent = '';
      if (!d[8].length) empty(ul, 'Aucune activité.');
      d[8].forEach(function (a) {
        var li = el('li');
        li.appendChild(el('time', null, fmtMoment.format(new Date(a.date_evt))));
        li.appendChild(el('span', null, a.texte));
        ul.appendChild(li);
      });

      $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // Mêmes totaux que dans l'espace client et les rapports (fonction SQL totaux_euros).
  function loadMontants(id, mois, now) {
    var ul = $('d-montants');
    ul.textContent = '';
    var fin = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    db.rpc('totaux_euros', { p_client: id, p_debut: mois, p_fin: fin }).then(function (r) {
      if (clientOuvert !== id) return;
      ul.textContent = '';
      var t = r.data;
      if (r.error || !t) return empty(ul, 'Montants indisponibles pour le moment.');
      [
        ['Devis envoyés', t.devis_envoyes, t.devis_envoyes_nb],
        ['Devis signés', t.devis_signes, t.devis_signes_nb],
        ['Total facturé', t.facture, t.facture_nb],
        ['Encaissé', t.encaisse, t.encaisse_nb],
        ['Devis en attente de réponse, aujourd\'hui', t.devis_attente, t.devis_attente_nb],
        ['Reste à encaisser, aujourd\'hui', t.a_encaisser, t.a_encaisser_nb],
        ['dont en retard', t.retard, t.retard_nb]
      ].forEach(function (x) {
        var li = el('li');
        li.appendChild(el('span', null, x[0] + ' (' + x[2] + ')'));
        li.appendChild(el('b', null, fmtEur.format(Number(x[1]))));
        ul.appendChild(li);
      });
    });
  }

  // ---------- Habillage du tableau de bord (graphiques, recherche, navigation) ----------

  var OBJECTIF_PILOTES = 3;
  var semaines = 8;
  var datesJournal = [];
  var fmtSemaine = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
  var fmtJour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

  function initiales(nom) {
    var mots = String(nom || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/);
    return ((mots[0] || '?').charAt(0) + (mots[1] ? mots[1].charAt(0) : '')).toUpperCase();
  }

  function saluer() {
    var h = new Date().getHours();
    $('greeting').textContent = h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour';
    var j = fmtJour.format(new Date());
    $('today').textContent = j.charAt(0).toUpperCase() + j.slice(1) + ' · vos clients et leurs automatisations';
  }

  // Anneau : automatisations par état (données réelles, tous clients).
  function dessinerAnneau(autos) {
    var parts = [
      ['actif', 'Actives', '#1fb6e8'],
      ['pause', 'En pause', '#f2a627'],
      ['erreur', 'En erreur', '#e0533d']
    ];
    var autres = autos.filter(function (a) { return ['actif', 'pause', 'erreur'].indexOf(a.statut) === -1; }).length;
    if (autres) parts.push(['autre', 'Autres', '#8aa1ae']);
    var total = autos.length;
    var svg = $('donut');
    var NS = 'http://www.w3.org/2000/svg';
    svg.textContent = '';
    var fond = document.createElementNS(NS, 'circle');
    fond.setAttribute('cx', 21); fond.setAttribute('cy', 21); fond.setAttribute('r', 15.9155);
    fond.setAttribute('stroke', 'rgba(14,27,38,.08)');
    svg.appendChild(fond);
    var legend = $('legend');
    legend.textContent = '';
    var offset = 0;
    parts.forEach(function (p) {
      var n = p[0] === 'autre' ? autres : autos.filter(function (a) { return a.statut === p[0]; }).length;
      if (total && n) {
        var pct = n / total * 100;
        var c = document.createElementNS(NS, 'circle');
        c.setAttribute('cx', 21); c.setAttribute('cy', 21); c.setAttribute('r', 15.9155);
        c.setAttribute('stroke', p[2]);
        c.setAttribute('stroke-dasharray', Math.max(pct - 1.2, 0.5) + ' ' + (100 - Math.max(pct - 1.2, 0.5)));
        c.setAttribute('stroke-dashoffset', String(-offset));
        c.setAttribute('stroke-linecap', 'round');
        svg.appendChild(c);
        offset += pct;
      }
      var li = el('li');
      var dot = el('i'); dot.style.background = p[2];
      li.appendChild(dot);
      li.appendChild(el('span', null, p[1]));
      li.appendChild(el('b', null, String(n)));
      legend.appendChild(li);
    });
    $('b-autos').textContent = total;
  }

  // Barres : actions du journal par semaine (lundi → dimanche).
  function loadActivite() {
    var depuis = new Date(Date.now() - 12 * 7 * 86400000).toISOString();
    db.from('journal_admin').select('cree_le').gte('cree_le', depuis).order('cree_le', { ascending: false }).limit(2000).then(function (r) {
      datesJournal = r.error ? null : (r.data || []).map(function (x) { return new Date(x.cree_le); });
      dessinerBarres();
    });
  }

  function lundi(d) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  }

  function dessinerBarres() {
    var box = $('bars');
    box.textContent = '';
    if (datesJournal === null) { box.appendChild(el('p', 'bars-empty', 'Activité indisponible pour le moment.')); return; }
    var debut = lundi(new Date());
    var cols = [];
    for (var i = semaines - 1; i >= 0; i--) {
      var s = new Date(debut); s.setDate(s.getDate() - i * 7);
      var e = new Date(s); e.setDate(e.getDate() + 7);
      cols.push({ s: s, n: datesJournal.filter(function (d) { return d >= s && d < e; }).length });
    }
    var max = Math.max.apply(null, cols.map(function (c) { return c.n; }));
    var haut = Math.max(4, Math.ceil(max / 4) * 4);
    var axe = el('div', 'bars-y');
    [haut, haut * 3 / 4, haut / 2, haut / 4, 0].forEach(function (v) { axe.appendChild(el('span', null, String(Math.round(v)))); });
    box.appendChild(axe);
    var total = 0;
    cols.forEach(function (c, idx) {
      total += c.n;
      var b = el('div', 'bar' + (idx === cols.length - 1 ? ' is-last' : ''));
      var i2 = el('i'); i2.style.height = '0%';
      b.appendChild(el('b', null, c.n ? String(c.n) : ''));
      b.appendChild(i2);
      b.appendChild(el('span', null, fmtSemaine.format(c.s)));
      b.title = c.n + ' action(s), semaine du ' + fmtSemaine.format(c.s);
      box.appendChild(b);
      requestAnimationFrame(function () { requestAnimationFrame(function () { i2.style.height = (c.n / haut * 100) + '%'; }); });
    });
    $('chart-sub').textContent = total + ' action(s) du journal sur ' + semaines + ' semaines';
    box.setAttribute('aria-label', total + ' actions du journal sur ' + semaines + ' semaines');
  }

  Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (b) {
    b.addEventListener('click', function () {
      Array.prototype.forEach.call(document.querySelectorAll('.seg button'), function (x) { x.classList.toggle('is-on', x === b); });
      semaines = Number(b.getAttribute('data-weeks')) || 8;
      dessinerBarres();
    });
  });

  // Recherche : filtre les lignes des clients, du journal et des questions (dans la page, rien n'est envoyé).
  function filtrer() {
    var q = $('search').value.trim().toLowerCase();
    ['clients-body', 'journal-body', 'questions-body'].forEach(function (id) {
      Array.prototype.forEach.call($(id).rows, function (tr) {
        if (tr.cells.length < 2) return;
        tr.hidden = !!q && tr.textContent.toLowerCase().indexOf(q) === -1;
      });
    });
  }
  $('search').addEventListener('input', filtrer);
  document.addEventListener('keydown', function (e) {
    var t = e.target.tagName;
    if (e.key === '/' && t !== 'INPUT' && t !== 'TEXTAREA' && !$('shell').hidden) { e.preventDefault(); $('search').focus(); }
  });

  $('refresh').addEventListener('click', function () {
    var b = $('refresh');
    b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    $('admin-error').hidden = true;
    loadClients();
    loadEnvois();
    loadActivite();
  });

  $('detail-close').addEventListener('click', function () {
    $('detail').hidden = true;
    $('nav-detail').hidden = true;
    $('t-clients').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Barre latérale : met en avant la section visible.
  var liens = Array.prototype.slice.call(document.querySelectorAll('.nav-link[href^="#"]'));
  liens.forEach(function (a) {
    a.addEventListener('click', function () {
      liens.forEach(function (x) { x.classList.toggle('is-active', x === a); });
    });
  });

  document.title = 'Vue admin | fischer.';
  db.auth.getSession().then(function (r) {
    if (recuperation && r.data && r.data.session) showReset();
    else if (r.data && r.data.session) enter(r.data.session.user);
    else { $('attente').hidden = true; $('login').hidden = false; }
  });
})();
