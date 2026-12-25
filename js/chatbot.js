// Chatbot : général sur l'accueil, personnalisé dans l'espace client (data-espace="client" sur la balise script).
// Il répond, c'est tout : la page n'envoie que la question, la fonction Supabase « chatbot » ne donne aucun outil au modèle.
// Rien n'est gardé dans le navigateur : la conversation disparaît à la fermeture de la page.
(function () {
  'use strict';

  var URL_CHATBOT = 'https://bfjpvconvhwrcrbvfcfn.supabase.co/functions/v1/chatbot';
  // Clé publique « anon », la même que dans espace-client.js : elle ne donne accès à aucune donnée.
  var CLE_PUBLIQUE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJmanB2Y29udmh3cmNyYnZmY2ZuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc0NDM2NDIsImV4cCI6MjExMzAxOTY0Mn0.3kOsMnbYO01WZGfuEMCkdDkhtIvq_tH6N42q-Jb6nx8';
  var CLIENT = document.currentScript.getAttribute('data-espace') === 'client';
  if (CLIENT && !window.__db) return; // espace client non ouvert (réseau coupé)
  var ATTENTE_MAX = 60000;

  var ACCUEIL = CLIENT
    ? 'Bonjour. Je réponds à vos questions sur votre espace : abonnement, devis, factures, dossiers, automatisations.'
    : 'Bonjour. Je réponds à vos questions sur les automatisations, le déroulement et les conditions.';
  var EXEMPLES = CLIENT
    ? ['Quel est mon abonnement ?', 'Quelles factures sont en retard ?', 'Qu\'est-ce qui est en service chez moi ?']
    : ['Que pouvez-vous automatiser chez moi ?', 'Comment ça se passe au départ ?', 'Est-ce que des mails partent sans mon accord ?'];
  var ERREURS = {
    connexion: 'Votre connexion a expiré. Rechargez la page et reconnectez-vous.',
    limite: 'Le nombre de questions du jour est atteint. Écrivez à timeo.fischer.pro@gmail.com ou appelez le 07 69 26 00 33.',
    panne: 'Je n\'arrive pas à répondre pour le moment. Réessayez, ou écrivez à timeo.fischer.pro@gmail.com.'
  };

  var echanges = [];      // questions répondues et réponses, dans l'ordre
  var conversation = nouvelId();
  var tour = 0;           // augmente à chaque remise à zéro : une réponse en retard est alors ignorée
  var enCours = false;

  function nouvelId() {
    if (window.crypto.randomUUID) return window.crypto.randomUUID();
    var o = window.crypto.getRandomValues(new Uint8Array(16));
    o[6] = (o[6] & 15) | 64;
    o[8] = (o[8] & 63) | 128;
    var h = Array.prototype.map.call(o, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  }

  var boite = el('div', 'chatbot');

  var ouvrir = el('button', 'chatbot-ouvrir', 'Une question ?');
  ouvrir.type = 'button';
  ouvrir.setAttribute('aria-expanded', 'false');
  ouvrir.setAttribute('aria-controls', 'chatbot-panneau');

  var panneau = el('section', 'chatbot-panneau');
  panneau.id = 'chatbot-panneau';
  panneau.setAttribute('role', 'dialog');
  panneau.setAttribute('aria-labelledby', 'chatbot-titre');
  panneau.hidden = true;

  var tete = el('header', 'chatbot-tete');
  var titre = el('h2', null, CLIENT ? 'Votre assistant' : 'Une question ?');
  titre.id = 'chatbot-titre';
  var fermer = el('button', 'chatbot-fermer', '×');
  fermer.type = 'button';
  fermer.setAttribute('aria-label', 'Fermer');
  tete.appendChild(titre);
  tete.appendChild(fermer);

  var fil = el('div', 'chatbot-fil');
  fil.setAttribute('role', 'log');
  fil.setAttribute('aria-live', 'polite');
  fil.tabIndex = 0;
  fil.setAttribute('aria-label', 'Conversation');

  var form = el('form', 'chatbot-form');
  var champ = el('textarea');
  champ.rows = 1;
  champ.maxLength = 500;
  champ.required = true;
  champ.placeholder = 'Votre question';
  champ.setAttribute('aria-label', 'Votre question');
  var envoyer = el('button', null, 'Envoyer');
  envoyer.type = 'submit';
  form.appendChild(champ);
  form.appendChild(envoyer);

  var note = el('p', 'chatbot-note', 'Assistant IA : il peut se tromper. Questions gardées 90 jours et lues par Timéo. ');
  var lien = el('a', null, 'Confidentialité');
  lien.href = 'confidentialite.html';
  note.appendChild(lien);

  [tete, fil, form, note].forEach(function (n) { panneau.appendChild(n); });
  boite.appendChild(panneau);
  boite.appendChild(ouvrir);
  document.body.appendChild(boite);

  function bulle(cls, texte) {
    var b = el('p', 'chatbot-bulle ' + cls, texte);
    fil.appendChild(b);
    fil.scrollTop = fil.scrollHeight;
    return b;
  }

  function remettreAZero() {
    tour += 1;
    enCours = false;
    envoyer.disabled = false;
    echanges = [];
    conversation = nouvelId();
    champ.value = '';
    fil.textContent = '';
    bulle('est-ia', ACCUEIL);
    var choix = el('div', 'chatbot-exemples');
    EXEMPLES.forEach(function (q) {
      var b = el('button', null, q);
      b.type = 'button';
      b.addEventListener('click', function () { poser(q); });
      choix.appendChild(b);
    });
    fil.appendChild(choix);
  }

  function jeton() {
    if (!CLIENT) return Promise.resolve(CLE_PUBLIQUE);
    return window.__db.auth.getSession().then(function (s) {
      return s.data.session ? s.data.session.access_token : null;
    });
  }

  function demander(messages) {
    return jeton().then(function (j) {
      if (!j) return { ok: false, raison: 'connexion' };
      var arret = new AbortController();
      var minuteur = setTimeout(function () { arret.abort(); }, ATTENTE_MAX);
      return fetch(URL_CHATBOT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'apikey': CLE_PUBLIQUE, 'Authorization': 'Bearer ' + j },
        body: JSON.stringify({ espace: CLIENT ? 'client' : 'site', conversation: conversation, messages: messages }),
        signal: arret.signal
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (corps) {
          // Session refusée avant même d'atteindre la fonction : même message.
          if (r.status === 401 && !corps.raison) corps.raison = CLIENT ? 'connexion' : 'panne';
          return corps;
        });
      }).finally(function () { clearTimeout(minuteur); });
    }).catch(function () { return { ok: false, raison: 'panne' }; });
  }

  function poser(question) {
    if (enCours || !question) return;
    enCours = true;
    envoyer.disabled = true;
    var exemples = fil.querySelector('.chatbot-exemples');
    if (exemples) exemples.remove();
    bulle('est-moi', question);
    var attente = bulle('est-ia est-attente', 'Je cherche…');
    var monTour = tour;
    var q = { role: 'user', content: question };
    demander(echanges.slice(-8).concat(q)).then(function (r) {
      if (monTour !== tour) return;
      attente.remove();
      enCours = false;
      envoyer.disabled = false;
      if (r.ok && r.reponse) {
        echanges.push(q, { role: 'assistant', content: r.reponse });
        bulle('est-ia', r.reponse);
        return;
      }
      bulle('est-ia est-erreur', ERREURS[r.raison] || ERREURS.panne);
      if (!champ.value) champ.value = question;
    });
  }

  function basculer(ouvert) {
    panneau.hidden = !ouvert;
    boite.classList.toggle('est-ouvert', ouvert);
    ouvrir.setAttribute('aria-expanded', String(ouvert));
    (ouvert ? champ : ouvrir).focus();
    if (ouvert) fil.scrollTop = fil.scrollHeight;
  }

  ouvrir.addEventListener('click', function () { basculer(true); });
  fermer.addEventListener('click', function () { basculer(false); });
  panneau.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { e.stopPropagation(); basculer(false); }
  });
  champ.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); }
  });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var question = champ.value.trim();
    if (enCours || !question) return;
    champ.value = '';
    poser(question);
  });

  // Espace client : à la déconnexion ou au changement de compte, la conversation est effacée.
  if (CLIENT) {
    var compte = null;
    window.__db.auth.onAuthStateChange(function (evenement, session) {
      var id = session ? session.user.id : null;
      if (id === compte) return;
      compte = id;
      remettreAZero();
      panneau.hidden = true;
      boite.classList.remove('est-ouvert');
      ouvrir.setAttribute('aria-expanded', 'false');
    });
  }

  remettreAZero();
})();
