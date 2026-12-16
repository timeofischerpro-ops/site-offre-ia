(function () {
  'use strict';

  // Mêmes valeurs publiques que js/espace-client.js (clé anon : les règles de sécurité limitent l'accès).
  var SUPABASE_URL = 'https://bfjpvconvhwrcrbvfcfn.supabase.co';
  var SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJmanB2Y29udmh3cmNyYnZmY2ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDM2NDIsImV4cCI6MjExMzAxOTY0Mn0.3kOsMnbYO01WZGfuEMCkdDkhtIvq_tH6N42q-Jb6nx8';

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
  function empty(ul, text) { ul.appendChild(el('li', null, text)); }
  function fail(msg) { var e = $('admin-error'); e.textContent = msg; e.hidden = false; }
  function badge(list) { return el('span', 'status ' + list[0], list[1]); }

  Array.prototype.forEach.call(document.querySelectorAll('[data-admin-only]'), function (n) { n.hidden = true; });

  $('login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target, btn = f.querySelector('button');
    $('login-msg').textContent = '';
    btn.disabled = true;
    db.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value }).then(function (r) {
      btn.disabled = false;
      if (r.error || !r.data || !r.data.user) { $('login-msg').textContent = 'Email ou mot de passe incorrect.'; return; }
      f.password.value = '';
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
    db.from('admins').select('user_id').eq('user_id', user.id).maybeSingle().then(function (r) {
      if (r.error) return fail('Impossible de vérifier vos droits pour le moment.');
      if (!r.data) {
        $('admin-head').hidden = true;
        return fail('Ce compte n\'a pas accès à la vue admin.');
      }
      $('admin-head').hidden = false;
      $('admin-grid').hidden = false;
      loadClients();
    });
  }

  function loadClients() {
    Promise.all([
      db.from('clients').select('id,nom_entreprise').order('nom_entreprise'),
      db.from('automatisations').select('client_id,statut,dernier_passage')
    ]).then(function (r) {
      if (r[0].error || r[1].error) return fail('Impossible de charger les clients.');
      var clients = r[0].data || [];
      var autos = r[1].data || [];
      var body = $('clients-body');
      body.textContent = '';
      $('clients-count').textContent = clients.length + ' client(s)';
      if (!clients.length) {
        var tr0 = el('tr'); var td0 = el('td', null, 'Aucun client pour le moment.'); td0.colSpan = 4; tr0.appendChild(td0); body.appendChild(tr0);
        return;
      }
      clients.forEach(function (c) {
        var mine = autos.filter(function (a) { return a.client_id === c.id; });
        var errors = mine.filter(function (a) { return a.statut === 'erreur'; }).length;
        var last = mine.reduce(function (acc, a) {
          return a.dernier_passage && (!acc || a.dernier_passage > acc) ? a.dernier_passage : acc;
        }, null);
        var tr = el('tr');
        tr.appendChild(el('td', null, c.nom_entreprise));
        var tdA = el('td');
        tdA.appendChild(el('span', null, mine.length + ' au total'));
        tdA.appendChild(document.createTextNode(' · '));
        tdA.appendChild(el('span', errors ? 'status warn' : 'status ok', errors ? errors + ' en erreur' : 'tout va bien'));
        tr.appendChild(tdA);
        tr.appendChild(el('td', null, last ? fmtMoment.format(new Date(last)) : 'Aucun passage'));
        var tdB = el('td', 'num');
        var btn = el('button', 'btn btn-small', 'Voir le dossier');
        btn.type = 'button';
        btn.addEventListener('click', function () { loadDetail(c); });
        tdB.appendChild(btn);
        tr.appendChild(tdB);
        body.appendChild(tr);
      });
    });
  }

  function loadDetail(c) {
    var id = c.id;
    $('detail').hidden = false;
    $('t-detail').textContent = 'Dossier : ' + c.nom_entreprise;
    $('detail-sub').textContent = 'Affichage admin, en lecture seule';
    Promise.all([
      db.from('automatisations').select('nom,statut,dernier_passage,derniere_erreur').eq('client_id', id).order('nom'),
      db.from('emails_tries').select('semaine_debut,nombre').eq('client_id', id).order('semaine_debut', { ascending: false }).limit(8),
      db.from('factures').select('numero,montant_ttc,statut,date_emission').eq('client_id', id).order('date_emission', { ascending: false }).limit(20),
      db.from('documents').select('nom,date_doc,url').eq('client_id', id).order('date_doc', { ascending: false }).limit(20),
      db.from('activite').select('date_evt,texte').eq('client_id', id).order('date_evt', { ascending: false }).limit(10)
    ]).then(function (r) {
      if (r.some(function (x) { return x.error; })) return fail('Impossible de charger ce dossier.');
      var ul;

      ul = $('d-auto'); ul.textContent = '';
      if (!r[0].data.length) empty(ul, 'Aucune automatisation.');
      r[0].data.forEach(function (a) {
        var li = el('li');
        li.appendChild(el('span', null, a.nom));
        li.appendChild(badge(AUTO[a.statut] || ['', a.statut]));
        li.appendChild(el('span', 'muted', a.statut === 'erreur' && a.derniere_erreur ? a.derniere_erreur : (a.dernier_passage ? 'Dernier passage : ' + fmtMoment.format(new Date(a.dernier_passage)) : 'Pas encore de passage')));
        ul.appendChild(li);
      });

      ul = $('d-emails'); ul.textContent = '';
      if (!r[1].data.length) empty(ul, 'Aucune donnée.');
      r[1].data.slice().reverse().forEach(function (e2) {
        var li = el('li');
        li.appendChild(el('span', null, 'Semaine du ' + fmtDay.format(new Date(e2.semaine_debut))));
        li.appendChild(el('span', null, e2.nombre + ' emails'));
        ul.appendChild(li);
      });

      ul = $('d-bill'); ul.textContent = '';
      if (!r[2].data.length) empty(ul, 'Aucune facture.');
      r[2].data.forEach(function (f) {
        var li = el('li');
        li.appendChild(el('span', null, 'Facture ' + f.numero + ' · ' + fmtDay.format(new Date(f.date_emission))));
        li.appendChild(el('span', null, fmtEur.format(Number(f.montant_ttc))));
        li.appendChild(badge(FACT[f.statut] || ['', f.statut]));
        ul.appendChild(li);
      });

      ul = $('d-docs'); ul.textContent = '';
      if (!r[3].data.length) empty(ul, 'Aucun document.');
      r[3].data.forEach(function (d) {
        var li = el('li');
        if (d.url && /^https:\/\//.test(d.url)) {
          var a = el('a', null, d.nom); a.href = d.url; a.target = '_blank'; a.rel = 'noopener';
          li.appendChild(a);
        } else {
          li.appendChild(el('span', null, d.nom));
        }
        li.appendChild(el('span', 'muted', fmtDay.format(new Date(d.date_doc))));
        ul.appendChild(li);
      });

      ul = $('d-activity'); ul.textContent = '';
      if (!r[4].data.length) empty(ul, 'Aucune activité.');
      r[4].data.forEach(function (a) {
        var li = el('li');
        li.appendChild(el('time', null, fmtMoment.format(new Date(a.date_evt))));
        li.appendChild(el('span', null, a.texte));
        ul.appendChild(li);
      });

      $('detail').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  document.title = 'Vue admin | fischer.';
  db.auth.getSession().then(function (r) {
    if (r.data && r.data.session) enter(r.data.session.user);
    else $('login').hidden = false;
  });
})();
