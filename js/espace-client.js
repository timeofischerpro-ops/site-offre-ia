(function () {
  'use strict';

  // Renseigner ces deux valeurs une fois le projet Supabase créé (région UE).
  // La clé « anon » est publique : elle ne donne accès qu'aux lignes autorisées par les règles de sécurité (supabase/schema.sql).
  var SUPABASE_URL = 'https://bfjpvconvhwrcrbvfcfn.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJmanB2Y29udmh3cmNyYnZmY2ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDM2NDIsImV4cCI6MjExMzAxOTY0Mn0.3kOsMnbYO01WZGfuEMCkdDkhtIvq_tH6N42q-Jb6nx8';

  // Tant que ces valeurs sont vides, la page reste l'aperçu avec données fictives.
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !window.supabase) return;

  var $ = function (id) { return document.getElementById(id); };
  var db = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  var fmtEur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
  var fmtDay = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  var fmtMoment = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  var AUTO = { actif: ['ok', 'Active'], pause: ['', 'En pause'], erreur: ['warn', 'Attention'] };
  var FACT = { payee: ['ok', 'Payée'], en_attente: ['', 'En attente'], retard: ['warn', 'En retard'] };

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
    db.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://timeofischerpro-ops.github.io/site-offre-ia/espace-client.html'
    });
    $('login-msg').textContent = 'Si un compte existe pour cet email, un lien de réinitialisation vient d\'être envoyé.';
  });

  db.auth.onAuthStateChange(function (event, session) {
    if (event === 'PASSWORD_RECOVERY') {
      $('login').hidden = true;
      $('reset').hidden = false;
    }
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
    Promise.all([
      db.from('clients').select('nom_entreprise').eq('id', id).maybeSingle(),
      db.from('emails_tries').select('semaine_debut,nombre').eq('client_id', id).order('semaine_debut', { ascending: false }).limit(8),
      db.from('automatisations').select('nom,statut,dernier_passage,derniere_erreur').eq('client_id', id).order('nom'),
      db.from('documents').select('nom,date_doc,url').eq('client_id', id).order('date_doc', { ascending: false }).limit(20),
      db.from('factures').select('numero,montant_ttc,statut,date_emission').eq('client_id', id).order('date_emission', { ascending: false }).limit(20),
      db.from('activite').select('date_evt,texte').eq('client_id', id).order('date_evt', { ascending: false }).limit(10)
    ]).then(function (r) {
      if (r.some(function (x) { return x.error; })) {
        fail('Impossible de charger vos données pour le moment. Réessayez dans quelques minutes.');
      }
      renderClient(r[0].data);
      renderBars(r[1].data || []);
      renderAutos(r[2].data || []);
      renderDocs(r[3].data || []);
      renderBills(r[4].data || []);
      renderActivity(r[5].data || []);
    });
  }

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
      li.appendChild(el('span', null, 'Facture ' + f.numero + ' · ' + fmtDay.format(new Date(f.date_emission))));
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

  // Session existante ?
  db.auth.getSession().then(function (r) {
    if (r.data && r.data.session) {
      enter(r.data.session.user);
    } else {
      $('login').hidden = false;
    }
  });
})();
