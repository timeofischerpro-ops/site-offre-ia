/* Onglet « Fiche de paie » de l'espace client.
   Questions -> calcul dans le navigateur (js/paie-calcul.js) -> corrections -> PDF.
   La base garde les fiches (supabase/fiches-de-paie.sql), visibles du client seul.
   Rien n'est envoyé : le client télécharge la fiche et la remet lui-même. */
(function () {
  'use strict';

  var racine = document.getElementById('paie');
  if (!racine) return;
  var P = null, moteur = null, db = null, client = null, ouvert = false, charge = false;
  var entreprise = null, salaries = [], fiches = [];
  var W = null; // fiche en cours : { ent, sal, mois, salarieId, corrections, statut, resultat, etape }
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  // --- Outils -------------------------------------------------------------
  function el(tag, attrs, enfants) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'texte') n.textContent = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] === true) n.setAttribute(k, '');
      else if (attrs[k] !== false && attrs[k] != null) n.setAttribute(k, attrs[k]);
    });
    (Array.isArray(enfants) ? enfants : enfants ? [enfants] : []).forEach(function (e) { if (e) n.appendChild(typeof e === 'string' ? document.createTextNode(e) : e); });
    return n;
  }
  // Même numéro de version que ce fichier (?v=…) : le navigateur ne mélange pas deux versions.
  var VERSION = (document.currentScript.src.match(/\?v=.*$/) || [''])[0];
  function script(src) {
    return new Promise(function (ok, non) {
      var s = document.createElement('script');
      s.src = src; s.onload = ok; s.onerror = function () { s.remove(); non(new Error(src)); };
      document.head.appendChild(s);
    });
  }
  function copie(o) { return JSON.parse(JSON.stringify(o)); }
  function nomMois(m) { var p = m.split('-'); return MOIS[+p[1] - 1] + ' ' + p[0]; }
  function fr(n, d) { return d == null ? P.eur(+n).replace(' €', '') : (+n).toFixed(d).replace('.', ','); }
  function frTaux(n) { return n == null ? '' : String(Math.round(n * 1000) / 1000).replace('.', ',') + ' %'; }
  function btn(texte, classe, f) { return el('button', { type: 'button', class: classe, texte: texte, onclick: f }); }
  function vers(noeud) { var t = noeud.querySelector('h1,h2'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } racine.scrollIntoView({ block: 'start', behavior: 'auto' }); }

  // --- Questions ------------------------------------------------------------
  // t : text (défaut), nombre, date, choix, area ; si : affichée seulement si vrai.
  function estBat(v) { return v.activite === 'batiment'; }
  var Q_ENT = [
    ['Votre entreprise', [
      { n: 'nom', l: 'Nom de l’entreprise', req: 1 },
      { n: 'adresse', l: 'Adresse', t: 'area', req: 1 },
      { n: 'siret', l: 'SIRET', h: '14 chiffres.', req: 1, num: 1, ok: function (v) { return /^\d{14}$/.test(v.replace(/\s/g, '')) || 'Le SIRET a 14 chiffres.'; } },
      { n: 'ape', l: 'Code APE', h: 'Sur votre avis de situation Insee, par exemple 4322A.', req: 1, ok: function (v) { return /^\d{2}\.?\d{2}[A-Za-z]$/.test(v.trim()) || 'Le code APE a 4 chiffres et une lettre.'; } },
      { n: 'activite', l: 'Votre activité', t: 'choix', req: 1, o: [['batiment', 'Bâtiment'], ['autre', 'Autre activité']] },
      { n: 'convention', l: 'Convention collective', h: 'Son nom et son numéro IDCC, comme sur vos contrats.', req: 1, si: function (v) { return v.activite === 'autre'; } },
      { n: 'effectif', l: 'Nombre de salariés', h: 'Effectif moyen de l’année dernière. Passer à 11 ou à 20 salariés ne compte qu’après 5 années de suite au-dessus : d’ici là, gardez la tranche d’avant.', t: 'choix', req: 1, o: [['moins de 11', 'Moins de 11'], ['11 à 19', '11 à 19'], ['20 à 49', '20 à 49'], ['50 ou plus', '50 ou plus']] },
      { n: 'lieu', l: 'Lieu de travail', t: 'choix', req: 1, o: [['metropole', 'Métropole, hors Alsace-Moselle'], ['autre', 'Alsace, Moselle ou outre-mer']] }
    ]],
    ['Vos taux', [
      { n: 'taux_atmp', l: 'Taux accidents du travail (AT/MP), en %', h: 'Il est propre à votre entreprise : compte entreprise sur net-entreprises.fr, ou dernière fiche de paie.', t: 'nombre', req: 1, max: 30 },
      { n: 'caisse', l: 'Votre caisse de congés du bâtiment', t: 'choix', req: 1, si: estBat, o: function () { return P.CAISSES; } },
      { n: 'taux_vm', l: 'Versement mobilité, en %', h: 'Seulement à partir de 11 salariés, selon la commune. Le taux est sur urssaf.fr. Vide si aucun.', t: 'nombre', max: 5, si: function (v) { return v.effectif && v.effectif !== 'moins de 11'; } },
      { n: 'taux_conv', l: 'Autres contributions de votre convention, en %', h: 'Part de l’employeur seulement, si votre comptable vous en a donné une.', t: 'nombre', max: 10 }
    ]]
  ];
  var CAS_SAL = ['apprenti', 'dirigeant', 'forfait', 'avantages', 'abattement', 'exoneration', 'travaux_publics', 'retraite'];
  var CAS_MOIS = ['arret', 'intemperies', 'fin', 'saisie', 'epargne'];
  var Q_SAL = [
    ['Le salarié', [
      { n: 'nom', l: 'Nom et prénom', req: 1 },
      { n: 'adresse', l: 'Son adresse', t: 'area' },
      { n: 'emploi', l: 'Son emploi', h: 'Par exemple « plombier chauffagiste ».', req: 1 },
      { n: 'categorie', l: 'Sa catégorie', t: 'choix', req: 1, o: [['ouvrier', 'Ouvrier'], ['etam', 'Employé, technicien ou agent de maîtrise'], ['cadre', 'Cadre']] },
      { n: 'classification', l: 'Sa classification', h: 'Niveau, position et coefficient écrits au contrat.', req: 1 },
      { n: 'contrat', l: 'Son contrat', t: 'choix', req: 1, o: [['CDI', 'CDI'], ['CDD', 'CDD']] },
      { n: 'entree', l: 'Date d’embauche', t: 'date', req: 1 },
      { n: 'fin', l: 'Date de fin du CDD', t: 'date', req: 1, si: function (v) { return v.contrat === 'CDD'; } }
    ]],
    ['Son salaire', [
      { n: 'heures_hebdo', l: 'Heures par semaine au contrat', h: 'Par exemple 35 ou 39.', t: 'nombre', req: 1, max: 48 },
      { n: 'type_salaire', l: 'Salaire indiqué au contrat', t: 'choix', req: 1, o: [['horaire', 'Un taux horaire brut'], ['mensuel', 'Un montant brut par mois']] },
      { n: 'salaire', l: 'Montant brut, en euros', h: 'Par mois : le montant pour 35 h (ou pour le temps partiel), sans les heures supplémentaires.', t: 'nombre', req: 1, max: 10000 },
      { n: 'maj1', l: 'Majoration des 8 premières heures supplémentaires, en %', h: '25 % par défaut, sauf autre taux dans votre accord.', t: 'nombre', def: '25', max: 100 },
      { n: 'maj2', l: 'Majoration des heures suivantes, en %', h: '50 % par défaut.', t: 'nombre', def: '50', max: 100 }
    ]],
    ['Mutuelle, prévoyance et impôt', [
      { n: 'mutuelle_sal', l: 'Mutuelle, part du salarié, en euros par mois', h: 'Sur votre contrat de mutuelle. 0 s’il en est dispensé.', t: 'nombre', req: 1, max: 500 },
      { n: 'mutuelle_emp', l: 'Mutuelle, part de l’employeur, en euros par mois', h: 'Au moins la moitié du total.', t: 'nombre', req: 1, max: 500 },
      { n: 'prev_sal', l: 'Prévoyance, part du salarié, en % du brut', h: 'Sur votre contrat (PRO BTP ou autre). Vide si aucune.', t: 'nombre', max: 10 },
      { n: 'prev_emp', l: 'Prévoyance, part de l’employeur, en % du brut', h: 'Dans le bâtiment, un taux courant est proposé : comparez-le à votre contrat.', t: 'nombre', max: 10 },
      { n: 'prev_ifc', l: 'Dont fin de carrière et maintien de salaire, en %', h: 'Part déjà comprise dans le taux de l’employeur, non soumise à la CSG. 0,60 chez PRO BTP. 0 si votre contrat n’en a pas.', t: 'nombre', max: 10, si: function (v) { return v.categorie === 'ouvrier' && estBat(entreprise || {}); } },
      { n: 'pas_type', l: 'Impôt à la source', t: 'choix', req: 1, o: [['personnalise', 'Taux transmis par les impôts'], ['neutre', 'Aucun taux reçu (taux neutre)']] },
      { n: 'pas_taux', l: 'Taux du salarié, en %', h: 'Dans votre retour DSN ou sur le service TOPAze. 0 est possible.', t: 'nombre', req: 1, max: 43, si: function (v) { return v.pas_type === 'personnalise'; } }
    ]]
  ];
  var Q_MOIS = [
    ['Le mois', [
      { n: 'mois', l: 'Mois de la fiche', t: 'choix', req: 1, o: listeMois },
      { n: 'date_paiement', l: 'Date de paiement du salaire', t: 'date', req: 1 }
    ]],
    ['Heures supplémentaires de ce mois', [
      { n: 'hs1', l: function () { return 'Heures à ' + (W.sal.maj1 || 25) + ' %'; }, h: 'En plus de celles déjà prévues au contrat. Vide si aucune.', t: 'nombre', max: 100 },
      { n: 'hs2', l: function () { return 'Heures à ' + (W.sal.maj2 || 50) + ' %'; }, t: 'nombre', max: 100 }
    ]],
    ['Primes', [{ n: 'primes', t: 'liste', l: 'Prime soumise à cotisations', ajout: 'Ajouter une prime', champs: [{ n: 'libelle', l: 'Nom de la prime', req: 1 }, { n: 'montant', l: 'Montant brut, en euros', t: 'nombre', req: 1, max: 5000 }] }]],
    ['Absences et congés', [
      { n: 'absences', t: 'liste', l: 'Absence non payée', ajout: 'Ajouter une absence non payée', champs: [
        { n: 'motif', l: 'Motif', t: 'choix', req: 1, o: [['sans_solde', 'Absence ou congé sans solde'], ['injustifiee', 'Absence non rémunérée'], ['entree', 'Heures avant l’embauche']] },
        { n: 'heures', l: 'Heures d’absence', t: 'nombre', req: 1, max: 220 }, { n: 'du', l: 'Du', t: 'date', req: 1 }, { n: 'au', l: 'Au', t: 'date', req: 1 }] },
      { n: 'conges_heures', l: 'Heures de congés payés', h: function () { return estBat(W.ent) ? 'Payées par votre caisse de congés : l’outil les retire du salaire.' : 'Vide si aucun congé.'; }, t: 'nombre', max: 220 },
      { n: 'conges_du', l: 'Premier jour de congé', t: 'date', req: 1, si: aConges },
      { n: 'conges_au', l: 'Dernier jour de congé', t: 'date', req: 1, si: aConges },
      { n: 'conges_indemnite', l: 'Indemnité de congés payés, en euros', h: 'Vide : le salaire habituel est maintenu. Sinon, le montant de la règle du dixième s’il est plus élevé.', t: 'nombre', max: 10000, si: function (v) { return aConges(v) && !estBat(W.ent); } },
      { n: 'heures_mois', l: 'Heures qu’il aurait dû faire ce mois-ci', h: 'Avec ses horaires normaux, jours fériés compris. Un chiffre est proposé, corrigez-le si besoin.', t: 'nombre', req: 1, max: 260, si: function (v) { return aConges(v) || (v.absences || []).length > 0; } }
    ]],
    ['Remboursements et acompte', [
      { n: 'transport', l: 'Remboursement de l’abonnement de transport, en euros', t: 'nombre', max: 500 },
      { n: 'indemnites', t: 'liste', l: 'Indemnité sans cotisation', ajout: 'Ajouter une indemnité (panier, trajet, frais)', champs: [{ n: 'libelle', l: 'Nom de l’indemnité', req: 1 }, { n: 'montant', l: 'Montant, en euros', t: 'nombre', req: 1, max: 5000 }] },
      { n: 'acompte', l: 'Acompte déjà versé, en euros', t: 'nombre', max: 5000 }
    ]],
    ['Totaux depuis janvier, avant cette fiche', [
      { n: 'cumul_imposable', l: 'Net imposable déjà cumulé', h: 'Sur sa dernière fiche. Repris tout seul si elle a été faite ici. Vide si c’est la première de l’année.', t: 'nombre', max: 200000 },
      { n: 'cumul_pas', l: 'Impôt déjà prélevé', t: 'nombre', max: 100000 },
      { n: 'cumul_brut', l: 'Brut déjà cumulé', t: 'nombre', max: 200000 },
      { n: 'cumul_hs', l: 'Heures supplémentaires exonérées déjà cumulées, en euros', t: 'nombre', max: 20000 }
    ]]
  ];
  function aConges(v) { return P && P.nb(v.conges_heures) > 0; }
  function listeMois() {
    var r = [], d = new Date(), courant = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    for (var a = +P.PERIODE_MIN.slice(0, 4), m = +P.PERIODE_MIN.slice(5); ;) {
      var k = a + '-' + String(m).padStart(2, '0');
      if (k > P.PERIODE_MAX || k > courant) break;
      r.unshift([k, nomMois(k)]);
      if (++m > 12) { m = 1; a++; }
    }
    return r;
  }

  // --- Formulaire à partir d'une liste de questions --------------------------
  function champ(q, valeurs, id, change) {
    if (q.t === 'liste') return listeRep(q, valeurs, id, change);
    var texte = typeof q.l === 'function' ? q.l() : q.l, aide = typeof q.h === 'function' ? q.h() : q.h;
    var i, v = valeurs[q.n];
    if (v == null && q.def) v = valeurs[q.n] = q.def;
    var a = { name: q.n, id: id + q.n, autocomplete: 'off' };
    if (q.t === 'choix') {
      i = el('select', a);
      var o = typeof q.o === 'function' ? q.o() : q.o;
      if (o.length !== 1) i.appendChild(el('option', { value: '', texte: 'À choisir' }));
      o.forEach(function (x) { i.appendChild(el('option', { value: x[0], texte: x[1] })); });
    } else if (q.t === 'area') i = el('textarea', Object.assign(a, { rows: 2, maxlength: 300 }));
    else i = el('input', Object.assign(a, { type: q.t === 'date' ? 'date' : 'text', inputmode: q.t === 'nombre' ? 'decimal' : q.num ? 'numeric' : false, maxlength: q.t === 'date' ? false : q.t === 'nombre' ? 12 : 120 }));
    i.value = v == null ? '' : v;
    if (q.t === 'choix' && i.value) valeurs[q.n] = i.value;
    i.addEventListener(q.t === 'choix' || q.t === 'date' ? 'change' : 'input', function () { valeurs[q.n] = i.value.trim(); i.removeAttribute('aria-invalid'); change(q.n); });
    if (aide) i.setAttribute('aria-describedby', id + q.n + '-aide');
    var bloc = el('div', { class: 'paie-champ' }, [
      el('label', { for: id + q.n, texte: texte + (q.req ? '' : ' (facultatif)') }),
      aide ? el('span', { class: 'hint', id: id + q.n + '-aide', texte: aide }) : null, i
    ]);
    bloc._q = q; bloc._i = i; bloc._v = valeurs;
    return bloc;
  }
  function listeRep(q, valeurs, id, change) {
    var zone = el('div', { class: 'paie-liste' }), corps = el('div');
    if (!Array.isArray(valeurs[q.n])) valeurs[q.n] = [];
    function dessiner() {
      corps.textContent = '';
      valeurs[q.n].forEach(function (v, k) {
        corps.appendChild(el('fieldset', { class: 'ligne' }, [el('legend', { texte: q.l + ' ' + (k + 1) })]
          .concat(q.champs.map(function (c) { return champ(c, v, id + q.n + k, change); }))
          .concat(btn('Retirer', 'link-btn', function () { valeurs[q.n].splice(k, 1); dessiner(); change(q.n); }))));
      });
      ajout.hidden = valeurs[q.n].length >= 5;
    }
    var ajout = btn(q.ajout, 'link-btn devis-ajout', function () {
      valeurs[q.n].push({}); dessiner(); change(q.n);
      var f = corps.lastChild.querySelector('input,select'); if (f) f.focus();
    });
    dessiner();
    zone.appendChild(corps); zone.appendChild(ajout);
    return zone;
  }

  // Formulaire complet : groupes, cas exclus, validation.
  function formulaire(o) {
    var id = 'p-' + o.id + '-', blocs = [], erreur = el('div', { class: 'onb-errors', role: 'alert', hidden: true });
    var f = el('form', { class: 'onb devis-form paie-form', novalidate: true });
    function visibles() {
      Array.prototype.forEach.call(f.querySelectorAll('.paie-champ'), function (b) { if (b._q && b._q.si) b.hidden = !b._q.si(b._v); });
    }
    o.groupes.forEach(function (g) {
      f.appendChild(el('fieldset', { class: 'paie-groupe' }, [el('legend', { texte: g[0] })].concat(g[1].map(function (q) {
        var b = champ(q, o.valeurs, id, function (n) { visibles(); if (o.change) o.change(n, f); });
        blocs.push(b); return b;
      }))));
    });
    var aucun = null;
    if (o.cas) {
      var choix = o.valeurs.cas_exclus = Array.isArray(o.valeurs.cas_exclus) ? o.valeurs.cas_exclus : [];
      var cases = o.cas.map(function (k) {
        var i = el('input', { type: 'checkbox', value: k });
        i.checked = choix.indexOf(k) !== -1;
        i.addEventListener('change', function () { if (i.checked) aucun.checked = false; lire(); });
        return el('label', { class: 'check' }, [i, el('span', { texte: P.CAS_EXCLUS[k] })]);
      });
      aucun = el('input', { type: 'checkbox', id: id + 'aucun' });
      aucun.checked = !!o.valeurs.aucun_cas && !choix.length;
      aucun.addEventListener('change', function () { if (aucun.checked) cases.forEach(function (c) { c.firstChild.checked = false; }); lire(); });
      var lire = function () {
        o.valeurs.cas_exclus = cases.filter(function (c) { return c.firstChild.checked; }).map(function (c) { return c.firstChild.value; });
        o.valeurs.aucun_cas = aucun.checked; aucun.removeAttribute('aria-invalid');
      };
      f.appendChild(el('fieldset', { class: 'paie-groupe' }, [el('legend', { texte: o.casTitre }), el('p', { class: 'hint', texte: 'L’outil ne calcule pas ces situations. Il préfère refuser que donner une fiche fausse.' })]
        .concat(cases).concat(el('label', { class: 'check paie-aucun' }, [aucun, el('span', { texte: 'Aucun de ces cas' })]))));
    }
    f.appendChild(erreur);
    var envoyer = el('button', { type: 'submit', class: 'onb-submit', texte: o.bouton });
    f.appendChild(envoyer);
    if (o.retour) f.appendChild(btn('Revenir', 'link-btn paie-retour', o.retour));
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var pb = [], premier = null;
      Array.prototype.forEach.call(f.querySelectorAll('.paie-champ'), function (b) {
        if (b.hidden) return;
        var q = b._q, i = b._i, v = i.value.trim(), nom = b.querySelector('label').textContent, m = '';
        i.removeAttribute('aria-invalid');
        if (!v) { if (q.req) m = nom + ' : à remplir.'; }
        else if (q.t === 'nombre') {
          var n = v.replace(/[\s€%\u00a0\u202f]/g, '').replace(',', '.');
          if (!/^\d+(\.\d+)?$/.test(n)) m = nom + ' : écrivez un nombre.';
          else if (q.max && +n > q.max) m = nom + ' : ce nombre paraît trop grand (maximum ' + q.max + ').';
          else b._v[q.n] = n;
        } else if (q.ok) { var r = q.ok(v); if (r !== true) m = r; }
        if (m) { pb.push(m); i.setAttribute('aria-invalid', 'true'); premier = premier || i; }
      });
      if (aucun && !aucun.checked && !o.valeurs.cas_exclus.length) { pb.push('Cochez les cas particuliers, ou « Aucun de ces cas ».'); aucun.setAttribute('aria-invalid', 'true'); premier = premier || aucun; }
      if (!pb.length && o.verifier) { var x = o.verifier(o.valeurs); if (x) pb = [].concat(x); }
      montrerErreurs(erreur, pb);
      if (premier) return premier.focus();
      if (pb.length) return;
      envoyer.disabled = true;
      Promise.resolve(o.suite(o.valeurs)).catch(function (e2) { montrerErreurs(erreur, [message(e2)]); }).then(function () { envoyer.disabled = false; });
    });
    visibles();
    if (o.change) o.change(null, f);
    return f;
  }
  function montrerErreurs(zone, liste) {
    zone.textContent = ''; zone.hidden = !liste.length;
    if (liste.length === 1) zone.appendChild(el('p', { texte: liste[0] }));
    else if (liste.length) zone.appendChild(el('ul', {}, liste.map(function (t) { return el('li', { texte: t }); })));
  }
  function message(e) {
    var c = e && (e.code || '');
    if (c === '42501') return 'L’enregistrement est refusé : ce bloc n’est pas actif pour votre entreprise, ou votre session a expiré. Reconnectez-vous et réessayez.';
    return 'L’enregistrement n’a pas marché. Vérifiez votre connexion et réessayez : vos réponses sont toujours là.';
  }
  function verif(r) { if (r.error) throw r.error; return r.data; }

  // --- Écrans ---------------------------------------------------------------
  function ecran(titre, intro, contenu, etape) {
    racine.textContent = '';
    var p = el('section', { class: 'panel devis paie', 'aria-labelledby': 't-paie' }, [
      etape ? el('p', { class: 'paie-etape', texte: 'Étape ' + etape + ' sur 4' }) : null,
      el('h1', { id: 't-paie', texte: titre }),
      intro ? el('p', { class: 'devis-intro', texte: intro }) : null
    ].concat(contenu));
    racine.appendChild(p);
    return p;
  }

  function accueil(focus) {
    W = null;
    var c = [];
    if (ouvert) c.push(btn('Créer une fiche de paie', 'onb-submit', function () { nouvelle(null); }));
    else c.push(el('p', { class: 'devis-info', texte: 'Cet outil fait partie du bloc « Facturation en brouillon ». Il n’est pas encore en service pour votre entreprise. Nous vous prévenons dès qu’il l’est.' }));
    var ul = el('ul', { class: 'suivi-liste' });
    fiches.forEach(function (f) {
      var s = f.saisie.salarie || {}, actions = [
        btn(ouvert ? (f.statut === 'definitive' ? 'Voir ou corriger' : 'Reprendre') : 'Voir', 'btn', function () { ouvrirFiche(f); }),
        btn('Télécharger le PDF', 'btn', function (e) { pdf(f, e.currentTarget); })
      ];
      if (!f.verifiee_le) actions.push(supprimer(function () { return db.from('paie_fiches').delete().eq('id', f.id).select('id'); }, function () { fiches.splice(fiches.indexOf(f), 1); accueil(); }));
      ul.appendChild(el('li', {}, [
        el('div', { class: 'suivi-tete' }, [
          el('div', {}, [el('strong', { texte: s.nom + ', ' + nomMois(f.mois) }), el('span', { class: 'hint', texte: 'Net payé : ' + P.eur(f.resultat.netPaye) })]),
          el('span', { class: 'paie-statut' + (f.statut === 'definitive' ? ' est-ok' : ''), texte: f.statut === 'definitive' ? 'Vérifiée' : 'Brouillon' })
        ]), el('div', { class: 'suivi-actions' }, actions)]));
    });
    var p = ecran('Fiches de paie', 'Répondez aux questions, l’outil calcule la fiche avec les taux officiels 2026. Vous la corrigez si besoin, puis vous la téléchargez. Rien n’est envoyé à votre place.', c);
    if (fiches.length) { p.appendChild(el('h2', { class: 'paie-h2', texte: 'Vos fiches' })); p.appendChild(ul); }
    if (ouvert && (entreprise || salaries.length)) {
      p.appendChild(el('h2', { class: 'paie-h2', texte: 'Vos informations' }));
      var us = el('ul', { class: 'suivi-liste' });
      if (entreprise) us.appendChild(el('li', {}, el('div', { class: 'suivi-tete' }, [el('strong', { texte: entreprise.nom }), btn('Modifier', 'btn', function () { ecranEntreprise(function () { accueil(true); }, function () { accueil(true); }); })])));
      salaries.forEach(function (s) {
        var a = [btn('Modifier', 'btn', function () { ecranSalarie(s, function () { accueil(true); }, function () { accueil(true); }); })];
        if (!fiches.some(function (f) { return f.salarie_id === s.id; })) a.push(supprimer(function () { return db.from('paie_salaries').delete().eq('id', s.id).select('id'); }, function () { salaries.splice(salaries.indexOf(s), 1); accueil(); }));
        us.appendChild(el('li', {}, [el('strong', { texte: s.nom }), el('span', { class: 'hint', texte: s.infos.emploi || '' }), el('div', { class: 'suivi-actions' }, a)]));
      });
      p.appendChild(us);
    }
    p.appendChild(el('details', { class: 'suivi-ajout' }, [el('summary', { texte: 'Ce que l’outil fait, et ce qu’il ne fait pas' }), el('ul', { class: 'paie-notes' }, [
      'Il calcule avec les règles publiées par l’Urssaf pour 2026. Vérifier la fiche avant de la remettre reste votre responsabilité, avec votre comptable si vous le souhaitez.',
      'Il refuse les cas qu’il ne sait pas calculer : arrêt maladie, intempéries, fin de contrat, apprenti, forfait en jours, avantages en nature, saisie sur salaire.',
      'Il ne fait pas la déclaration sociale (DSN) et ne paie personne.',
      'Il ne demande pas le numéro de sécurité sociale. Vous seul voyez les données de vos salariés.',
      'Gardez un double de chaque fiche pendant 5 ans.'
    ].map(function (t) { return el('li', { texte: t }); }))]));
    if (focus) vers(p);
  }
  // Suppression en deux touches, sans fenêtre du navigateur.
  function supprimer(requete, apres) {
    var sur = false, b = btn('Supprimer', 'btn suivi-non', function () {
      if (!sur) { sur = true; b.textContent = 'Confirmer la suppression'; setTimeout(function () { sur = false; b.textContent = 'Supprimer'; }, 5000); return; }
      b.disabled = true;
      requete().then(function (r) { if (r.error || !r.data.length) { b.disabled = false; b.textContent = 'Suppression impossible'; } else apres(); });
    });
    return b;
  }

  function nouvelle() {
    W = { ent: entreprise, sal: null, mois: {}, corrections: {}, statut: 'brouillon' };
    if (!entreprise) ecranEntreprise(choisirSalarie, function () { accueil(true); }); else choisirSalarie();
  }

  function ecranEntreprise(suite, retour) {
    var v = copie(entreprise || { nom: client.nom_entreprise || '', adresse: client.adresse || '' });
    var p = ecran('Votre entreprise', 'À remplir une seule fois. Vous pourrez modifier ces réponses.', [formulaire({
      id: 'ent', groupes: Q_ENT, valeurs: v, bouton: 'Continuer', retour: retour,
      verifier: function (x) {
        var r = [];
        if (x.lieu === 'autre') r.push('Alsace, Moselle et outre-mer ont des cotisations différentes : l’outil ne les calcule pas.');
        if (x.effectif === '50 ou plus') r.push('L’outil est prévu pour les entreprises de moins de 50 salariés.');
        return r.length ? r : null;
      },
      suite: function (x) {
        return db.from('paie_entreprise').upsert({ client_id: client.id, infos: x }).then(verif).then(function () { entreprise = x; if (W) W.ent = x; suite(); });
      }
    })], W ? 1 : 0);
    vers(p);
  }

  function choisirSalarie() {
    if (!salaries.length) return ecranSalarie(null, prendre, function () { accueil(true); });
    var p = ecran('Pour quel salarié ?', '', [el('div', { class: 'paie-choix' }, salaries.map(function (s) {
      return btn(s.nom, 'btn', function () { prendre(s); });
    }).concat(btn('Ajouter un salarié', 'btn btn-primary', function () { ecranSalarie(null, prendre, choisirSalarie); }))), btn('Revenir', 'link-btn paie-retour', function () { accueil(true); })], 2);
    vers(p);
  }
  function prendre(s) { W.sal = s.infos; W.salarieId = s.id; ecranMois(); }

  function ecranSalarie(s, suite, retour) {
    var v = copie(s ? s.infos : {}), propose = null;
    var p = ecran(s ? s.nom : 'Ajouter un salarié', 'À remplir une seule fois par salarié. Prenez son contrat de travail.', [formulaire({
      id: 'sal', groupes: Q_SAL, valeurs: v, cas: CAS_SAL, casTitre: 'Est-il dans l’un de ces cas ?', bouton: s ? 'Enregistrer' : 'Continuer', retour: retour,
      change: function (n, f) {
        // Bâtiment : taux de prévoyance proposés, tant que le client n'a rien écrit d'autre.
        if (n !== 'categorie' || !estBat(entreprise || {})) return;
        var t = P.PREVOYANCE_BTP[v.categorie]; if (!t) return;
        [['prev_sal', 'sal'], ['prev_emp', 'emp']].forEach(function (k) {
          var i = f.querySelector('#p-sal-' + k[0]);
          if (i.value && !(propose && i.value === propose[k[1]])) return;
          i.value = v[k[0]] = String(t[k[1]]).replace('.', ',');
        });
        var ifc = f.querySelector('#p-sal-prev_ifc');
        if (v.categorie === 'ouvrier' && ifc && !ifc.value) ifc.value = v.prev_ifc = String(P.IFC_OUVRIER_BTP.toFixed(2)).replace('.', ',');
        propose = { sal: String(t.sal).replace('.', ','), emp: String(t.emp).replace('.', ',') };
      },
      suite: function (x) {
        var l = { nom: x.nom, infos: x };
        var q = s ? db.from('paie_salaries').update(l).eq('id', s.id) : db.from('paie_salaries').insert(l);
        return q.select('id,nom,infos').single().then(verif).then(function (r) {
          if (s) { s.nom = r.nom; s.infos = r.infos; } else { s = r; salaries.push(r); salaries.sort(function (a, b) { return a.nom.localeCompare(b.nom); }); }
          suite(s);
        });
      }
    })], W ? 2 : 0);
    vers(p);
  }

  function heuresPrevues(m, hebdo) {
    var p = m.split('-'), n = 0, d = new Date(+p[0], +p[1] - 1, 1);
    while (d.getMonth() === +p[1] - 1) { if (d.getDay() % 6) n++; d.setDate(d.getDate() + 1); }
    return Math.round(n * hebdo / 5 * 100) / 100;
  }

  function ecranMois() {
    // Les réponses à jour sur l'entreprise et le salarié, pas celles du brouillon.
    var s = salaries.filter(function (x) { return x.id === W.salarieId; })[0];
    if (s) W.sal = s.infos;
    if (entreprise) W.ent = entreprise;
    var v = W.mois, propose = null;
    function mettre(f, n, x) { v[n] = x; var i = f.querySelector('#p-mois-' + n); if (i) i.value = x; }
    var p = ecran('Le mois de ' + W.sal.nom, 'Laissez vide ce qui ne s’applique pas.', [formulaire({
      id: 'mois', groupes: Q_MOIS, valeurs: v, cas: CAS_MOIS, casTitre: 'Ce mois-ci, y a-t-il l’un de ces cas ?', bouton: 'Calculer la fiche', retour: function () { choisirSalarie(); },
      change: function (n, f) {
        if (!v.mois) return;
        if (n === 'mois') {
          // Cumuls repris de la dernière fiche du salarié, la même année.
          var avant = fiches.filter(function (x) { return x.salarie_id === W.salarieId && x.mois < v.mois && x.mois.slice(0, 4) === v.mois.slice(0, 4); }).sort(function (a, b) { return a.mois < b.mois ? 1 : -1; })[0];
          var k = avant && avant.resultat.cumuls;
          [['cumul_imposable', 'imposable'], ['cumul_pas', 'pas'], ['cumul_brut', 'brut'], ['cumul_hs', 'hs']].forEach(function (c) { mettre(f, c[0], k ? fr(k[c[1]], 2) : ''); });
          mettre(f, 'heures_mois', '');
        }
        if (n !== 'heures_mois' && !v.heures_mois && (aConges(v) || v.absences.length)) mettre(f, 'heures_mois', String(heuresPrevues(v.mois, P.nb(W.sal.heures_hebdo))).replace('.', ','));
      },
      suite: function () {
        var deja = fiches.filter(function (x) { return x.salarie_id === W.salarieId && x.mois === v.mois; })[0];
        if (deja && deja !== W.fiche) { W.fiche = deja; W.remplace = true; }
        // De nouvelles réponses : les corrections faites sur l'ancien calcul ne valent plus.
        W.perdues = Object.keys(W.corrections).length > 0;
        W.corrections = {};
        return moteurPret().then(function () { calculer(); return enregistrer('brouillon'); }).then(ecranResultat, function (e) {
          if (e && e.refus) return ecranRefus(e.refus);
          throw e;
        });
      }
    })], 3);
    vers(p);
  }

  function moteurPret() {
    if (moteur) return Promise.resolve();
    return script('js/vendor/paie-moteur.min.js').then(function () { moteur = window.PaieMoteur.creer(); });
  }
  function calculer() {
    var r = P.calculer(moteur, W.ent, W.sal, W.mois, W.corrections);
    if (r.refus.length) throw { refus: r.refus };
    W.resultat = r;
  }
  function enregistrer(statut) {
    var l = { client_id: client.id, salarie_id: W.salarieId, mois: W.mois.mois, statut: statut, saisie: { entreprise: W.ent, salarie: W.sal, mois: W.mois }, resultat: W.resultat, corrections: W.corrections };
    return db.from('paie_fiches').upsert(l, { onConflict: 'client_id,salarie_id,mois' }).select('id,salarie_id,mois,statut,saisie,resultat,corrections,verifiee_le,modifie_le').single().then(verif).then(function (f) {
      fiches = fiches.filter(function (x) { return x.id !== f.id; }); fiches.push(f);
      trier(); W.fiche = f; W.statut = statut;
    });
  }
  function trier() { fiches.sort(function (a, b) { return a.mois === b.mois ? String((a.saisie.salarie || {}).nom).localeCompare(String((b.saisie.salarie || {}).nom)) : a.mois < b.mois ? 1 : -1; }); }

  function ecranRefus(liste) {
    var p = ecran('L’outil ne peut pas faire cette fiche', 'Il préfère s’arrêter que donner un résultat faux.', [
      el('ul', { class: 'paie-notes' }, liste.map(function (t) { return el('li', { texte: t }); })),
      btn('Modifier les réponses du mois', 'onb-submit', ecranMois),
      btn('Modifier le salarié', 'link-btn paie-retour', function () { ecranSalarie(salaries.filter(function (s) { return s.id === W.salarieId; })[0], function (s) { prendre(s); }, function () { ecranRefus(liste); }); }),
      btn('Modifier l’entreprise', 'link-btn paie-retour', function () { ecranEntreprise(ecranMois, function () { ecranRefus(liste); }); })
    ], 3);
    vers(p);
  }

  function ouvrirFiche(f) {
    W = { ent: f.saisie.entreprise, sal: f.saisie.salarie, mois: copie(f.saisie.mois), salarieId: f.salarie_id, corrections: copie(f.corrections || {}), statut: f.statut, resultat: f.resultat, fiche: f };
    ecranResultat();
  }

  // --- Résultat : chaque ligne se corrige --------------------------------------
  function ecranResultat(sansFocus) {
    var r = W.resultat, fini = W.statut === 'definitive' || !ouvert;
    var etat = el('p', { class: 'onb-save', role: 'status' });
    function saisieLigne(id, cle, valeur, nom) {
      if (fini) return el('span', { texte: valeur || cle === 'montant' ? fr(valeur) : '' });
      var i = el('input', { type: 'text', inputmode: 'decimal', class: 'paie-case', value: fr(valeur), 'aria-label': nom, maxlength: 12 });
      i.addEventListener('focus', function () { i.select(); });
      i.addEventListener('change', function () {
        var t = i.value.replace(/[\s€\u00a0\u202f]/g, '').replace(',', '.');
        if (t !== '' && !/^-?\d+(\.\d+)?$/.test(t)) { i.setAttribute('aria-invalid', 'true'); etat.textContent = 'Écrivez un nombre, par exemple 12,50.'; return; }
        var avant = copie(W.corrections);
        W.corrections[id] = W.corrections[id] || {};
        if (t === '') delete W.corrections[id][cle]; else W.corrections[id][cle] = t;
        if (!Object.keys(W.corrections[id]).length) delete W.corrections[id];
        etat.textContent = 'Calcul…';
        moteurPret().then(function () { calculer(); return enregistrer('brouillon'); }).then(function () {
          ecranResultat(true); racine.querySelector('.onb-save').textContent = 'Corrigé, totaux refaits et fiche enregistrée.';
        }, function (e) { W.corrections = avant; ecranResultat(true); racine.querySelector('.onb-save').textContent = e && e.refus ? e.refus[0] : message(e); });
      });
      return i;
    }
    function rang(cells, classe) { return el('tr', { class: classe }, cells); }
    function td(t, classe) { return el('td', { class: classe }, t); }
    function table(entetes, lignes, legende) {
      return el('div', { class: 'paie-table' }, el('table', {}, [el('caption', { texte: legende }), el('thead', {}, el('tr', {}, entetes.map(function (h, i) { return el('th', { scope: 'col', class: i ? 'n' : '', texte: h }); }))), el('tbody', {}, lignes)]));
    }
    var gains = r.gains.map(function (g) { return rang([el('th', { scope: 'row', texte: g.libelle }), td(g.nombre == null ? '' : fr(g.nombre) + ' h', 'n'), td(g.taux == null ? '' : fr(g.taux, 3), 'n'), td(fr(g.montant), 'n')]); });
    gains.push(rang([el('th', { scope: 'row', texte: 'Salaire brut' }), td('', 'n'), td('', 'n'), td(fr(r.brut), 'n')], 'total'));

    var cot = [], dernier = '';
    r.lignes.concat(r.exoneration ? [Object.assign({ rubrique: 'exo' }, r.exoneration)] : []).forEach(function (l) {
      if (fini && l.id === 'statutaire' && !l.sal && !l.emp) return;
      if (l.rubrique !== dernier) { dernier = l.rubrique; cot.push(rang([el('th', { scope: 'colgroup', colspan: 3, texte: l.rubrique === 'exo' ? 'Allègements (en moins)' : P.RUBRIQUES[l.rubrique] })], 'rubrique')); }
      cot.push(rang([el('th', { scope: 'row' }, [l.libelle, l.corrige ? el('em', { class: 'paie-corrige', texte: 'corrigé à la main' }) : null,
        l.base && (l.tauxSal || l.tauxEmp) ? el('span', { class: 'hint', texte: 'Base ' + fr(l.base) + (l.tauxSal ? ', salarié ' + frTaux(l.tauxSal) : '') + (l.tauxEmp ? ', employeur ' + frTaux(l.tauxEmp) : '') }) : null]),
        td(saisieLigne(l.id, 'sal', l.sal, l.libelle + ', part du salarié'), 'n'), td(saisieLigne(l.id, 'emp', l.emp, l.libelle + ', part de l’employeur'), 'n')]));
    });
    cot.push(rang([el('th', { scope: 'row', texte: 'Total, allègements déduits' }), td(fr(r.cotisationsNettes), 'n'), td(fr(r.totalEmp - r.exoneration.emp), 'n')], 'total'));

    var bas = [
      ['Salaire brut', fr(r.brut)], ['Cotisations du salarié', '- ' + fr(r.cotisationsNettes)]
    ].concat(r.autres.map(function (a) { return [a.libelle, fr(a.montant)]; })).map(function (x) { return rang([el('th', { scope: 'row', texte: x[0] }), td(x[1], 'n')]); });
    bas.push(rang([el('th', { scope: 'row', texte: 'Net à payer avant impôt' }), td(fr(r.netAvantImpot), 'n')], 'total'));
    [['imposable', 'Net imposable', r.netImposable], ['mns', 'Montant net social', r.montantNetSocial], ['pas', 'Impôt à la source (' + frTaux(r.tauxPas) + (r.pasNeutre ? ', taux neutre' : '') + ')', r.pas]].forEach(function (x) {
      bas.push(rang([el('th', { scope: 'row' }, [x[1], r.figes[x[0]] !== undefined ? el('em', { class: 'paie-corrige', texte: 'corrigé à la main' }) : null]), td(saisieLigne(x[0], 'montant', x[2], x[1]), 'n')]));
    });
    bas.push(rang([el('th', { scope: 'row', texte: 'Net payé' }), td(fr(r.netPaye), 'n')], 'total'));
    bas.push(rang([el('th', { scope: 'row', texte: 'Coût total pour l’employeur' }), td(fr(r.totalEmployeur), 'n')]));

    var c = [
      el('dl', { class: 'paie-chiffres' }, [['Brut', r.brut], ['Net payé', r.netPaye], ['Coût employeur', r.totalEmployeur]].map(function (x) { return el('div', {}, [el('dt', { texte: x[0] }), el('dd', { texte: P.eur(x[1]) })]); }))
    ];
    if (W.remplace) c.push(el('p', { class: 'devis-info', texte: 'Une fiche existait déjà pour ce mois : elle est remplacée par celle-ci.' }));
    if (W.perdues) c.push(el('p', { class: 'devis-info', texte: 'Vos réponses ont changé : les corrections faites à la main ont été effacées, vérifiez les lignes.' }));
    W.remplace = W.perdues = false;
    if (r.alertes.length) c.push(el('section', { class: 'paie-alertes', 'aria-label': 'À vérifier' }, [el('h2', { texte: 'À vérifier' }), el('ul', {}, r.alertes.map(function (t) { return el('li', { texte: t }); }))]));
    c.push(etat);
    c.push(table(['Salaire', 'Nombre', 'Taux', 'Montant'], gains, 'Salaire brut'));
    if (!fini) c.push(el('p', { class: 'hint', texte: 'Une erreur sur le salaire, les heures ou les primes se corrige dans vos réponses. Une cotisation se corrige directement dans sa case : les totaux suivent. Case vidée : retour au calcul.' }));
    c.push(table(['Cotisations', 'Salarié', 'Employeur'], cot, 'Cotisations'));
    c.push(table(['Net', 'Montant'], bas, 'Du brut au net'));
    if (Object.keys(W.corrections).length && !fini) c.push(btn('Effacer mes corrections', 'link-btn paie-retour', function () {
      W.corrections = {}; moteurPret().then(function () { calculer(); return enregistrer('brouillon'); }).then(function () { ecranResultat(true); }, function (e) { etat.textContent = message(e); });
    }));
    var erreur = el('div', { class: 'onb-errors', role: 'alert', hidden: true });
    if (!fini) {
      var ok = el('input', { type: 'checkbox', id: 'paie-verifie' });
      c.push(el('label', { class: 'check paie-aucun' }, [ok, el('span', { texte: 'J’ai vérifié cette fiche, ou je l’ai fait vérifier. Je suis responsable de la fiche que je remets à mon salarié.' })]));
      c.push(erreur);
      c.push(btn('Valider la fiche', 'onb-submit', function (e) {
        if (!ok.checked) { montrerErreurs(erreur, ['Cochez la case de vérification.']); return ok.focus(); }
        var b = e.currentTarget; b.disabled = true;
        enregistrer('definitive').then(function () { ecranResultat(); }, function (x) { b.disabled = false; montrerErreurs(erreur, [message(x)]); });
      }));
    }
    var act = [btn(fini && W.statut === 'definitive' ? 'Télécharger la fiche en PDF' : 'Télécharger le brouillon en PDF', 'btn' + (fini ? ' btn-primary' : ''), function (e) { pdf(W.fiche, e.currentTarget); })];
    if (!fini) act.push(btn('Modifier les réponses du mois', 'btn', function () { ecranMois(); }));
    if (fini && ouvert) act.push(btn('Corriger cette fiche', 'btn', function () { W.statut = 'brouillon'; ecranResultat(); }));
    act.push(btn('Retour à mes fiches', 'btn', function () { accueil(true); }));
    c.push(el('div', { class: 'suivi-actions paie-actions' }, act));
    var p = ecran(W.sal.nom + ', ' + nomMois(W.mois.mois), W.statut === 'definitive' ? 'Fiche vérifiée. Téléchargez-la et remettez-la à votre salarié. Gardez un double 5 ans.' : 'Brouillon enregistré. Relisez chaque ligne avant de valider.', c, ouvert && W.statut !== 'definitive' ? 4 : 0);
    if (sansFocus !== true) vers(p);
  }

  // --- PDF ------------------------------------------------------------------------
  function pdf(f, bouton) {
    var texte = bouton && bouton.textContent;
    if (bouton) { bouton.disabled = true; bouton.textContent = 'Préparation…'; }
    return (window.PaiePdf ? Promise.resolve() : script('js/vendor/pdf.min.js')).then(function () {
      return window.PaieBulletin ? 0 : script('js/paie-pdf.js' + VERSION);
    }).then(function () {
      var d = window.PaieBulletin(f, P);
      d.save('fiche-de-paie-' + f.mois + '-' + (f.saisie.salarie.nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-') + (f.statut === 'definitive' ? '' : '-BROUILLON') + '.pdf');
      if (bouton) { bouton.disabled = false; bouton.textContent = texte; }
    }).catch(function () { if (bouton) { bouton.disabled = false; bouton.textContent = 'Le PDF n’a pas pu être créé, réessayer'; } });
  }

  // --- Démarrage : à l'ouverture de l'onglet, une fois le client connu --------------
  function demarrer() {
    if (charge || !client || !db || document.getElementById('vue-fiche-paie').hidden) return;
    charge = true;
    ecran('Fiches de paie', 'Chargement…', []);
    script('js/paie-calcul.js' + VERSION).then(function () {
      P = window.PaieCalcul;
      return Promise.all([
        db.rpc('paie_ouverte'),
        db.from('paie_entreprise').select('infos').maybeSingle(),
        db.from('paie_salaries').select('id,nom,infos').eq('actif', true).order('nom'),
        db.from('paie_fiches').select('id,salarie_id,mois,statut,saisie,resultat,corrections,verifiee_le,modifie_le').order('mois', { ascending: false }).limit(500)
      ]);
    }).then(function (r) {
      r.forEach(verif);
      ouvert = r[0].data === true;
      entreprise = r[1].data ? r[1].data.infos : null;
      salaries = r[2].data; fiches = r[3].data; trier();
      accueil();
    }).catch(function () {
      charge = false;
      ecran('Fiches de paie', 'Impossible de charger vos fiches pour le moment.', [btn('Réessayer', 'btn', demarrer)]);
    });
  }
  window.addEventListener('espace:pret', function (e) { db = window.__db; client = e.detail; demarrer(); });
  new MutationObserver(demarrer).observe(document.getElementById('vue-fiche-paie'), { attributes: true, attributeFilter: ['hidden'] });
})();
