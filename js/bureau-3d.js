/* Vue 3D du bureau (espace client) : le bureau de l'entreprise vu de haut, une pièce par automatisation.
   - Chargé en module par espace-client.html. Ne lit que les données déjà chargées par js/espace-client.js
     (window.__bureauData, événement « bureau:donnees ») : aucune requête ni clé ici.
   - three.js (js/vendor/three-bureau.min.js) n'est téléchargé que si la section est visible et WebGL disponible.
   - Sans WebGL : plan simple en 2D (les mêmes pièces en boutons), avec le même détail au clic.
   - Aucun montant n'est affiché : seulement des nombres d'actions et des états. */

const ZONES = [
  { id: 'mails', nom: 'Emails et demandes', court: 'Mails', col: 0, row: 0, sol: 0xcfe9f2, cible: 't-chart' },
  { id: 'devis', nom: 'Devis et relances', court: 'Devis', col: 1, row: 0, sol: 0xf6e4c0, cible: 't-l-devis' },
  { id: 'factures', nom: 'Factures et impayés', court: 'Factures', col: 2, row: 0, sol: 0xf3d3c8, cible: 't-bill' },
  { id: 'pilotage', nom: 'Point du matin et bilan', court: 'Pilotage', col: 3, row: 0, sol: 0xd3ecdc, cible: 't-l-heures' },
  { id: 'rdv', nom: 'Rendez-vous', court: 'Rendez-vous', col: 0, row: 1, sol: 0xe0dbf3, cible: 't-activity' },
  { id: 'standard', nom: 'Standard : appels manqués', court: 'Standard SMS', col: 1, row: 1, sol: 0xcde6f6, cible: 't-activity' },
  { id: 'dossiers', nom: 'Dossiers clients', court: 'Dossiers', col: 2, row: 1, sol: 0xebe3d3, cible: 't-l-dossiers' },
  { id: 'entretien', nom: 'Rappels d\'entretien', court: 'Entretien', col: 3, row: 1, sol: 0xf6ebc2, cible: 't-activity' }
];
const PAR_ID = Object.fromEntries(ZONES.map((z) => [z.id, z]));

// Classement d'un nom d'automatisation ou d'une ligne d'activité dans une pièce (ordre important).
const REGLES = [
  ['mails', /mails? tri/i],
  ['standard', /appel manqu|standard|sms/i],
  ['entretien', /entretien|échéance|contrat/i],
  ['rdv', /rendez-vous/i],
  ['dossiers', /dossier|compte rendu|avis|pièces/i],
  ['devis', /devis|signature|envois/i],
  ['factures', /factur|impay|export|fournisseur/i],
  ['pilotage', /point du matin|bilan|rapport/i],
  ['mails', /mail|tri|demande/i]
];
function zoneDe(texte) {
  for (const [id, re] of REGLES) if (re.test(texte || '')) return id;
  return null;
}

const nb = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const fmtMoment = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const JOUR = 24 * 3600 * 1000;

// ---------------------------------------------------------------------------
// Résumé par pièce, à partir des vraies données du client
function resumer(d) {
  const now = Date.now();
  const prefix = d.prefix;
  const r = {};
  ZONES.forEach((z) => { r[z.id] = { compteur: 0, unite: '', lignes: [], recents: [], autos: [], etat: 'aucune' }; });

  (d.autos || []).forEach((a) => { const id = zoneDe(a.nom); if (id) r[id].autos.push(a); });
  ZONES.forEach((z) => {
    const autos = r[z.id].autos;
    if (!autos.length) return;
    r[z.id].etat = autos.some((a) => a.statut === 'erreur') ? 'erreur'
      : autos.some((a) => a.statut === 'actif') ? 'actif' : 'pause';
  });
  (d.activite || []).forEach((a) => { const id = zoneDe(a.texte); if (id) r[id].recents.push(a); });

  // Mails
  const emailsMois = (d.emails || []).filter((e) => String(e.semaine_debut).indexOf(prefix) === 0).reduce((t, e) => t + Number(e.nombre), 0);
  const derniere = (d.emails || [])[0];
  r.mails.compteur = emailsMois; r.mails.unite = 'triés ce mois';
  r.mails.lignes = [['Emails triés ce mois', nb(emailsMois)], ['Dernière semaine', derniere ? nb(derniere.nombre) : '—']];

  // Devis
  const devis = d.devis || [];
  const enCours = devis.filter((x) => ['brouillon', 'envoye', 'en_attente'].includes(x.statut)).length;
  const signes = devis.filter((x) => x.statut === 'signe').length;
  const relances = devis.filter((x) => x.derniere_relance && x.derniere_relance.indexOf(prefix) === 0).reduce((t, x) => t + Number(x.nb_relances || 0), 0);
  r.devis.compteur = enCours; r.devis.unite = 'en cours';
  r.devis.lignes = [['Devis en cours', nb(enCours)], ['Devis signés', nb(signes)], ['Relances préparées ce mois', nb(relances)]];

  // Factures (nombres seulement, jamais de montant)
  const fact = d.factures || [];
  const aSuivre = fact.filter((f) => ['brouillon', 'en_attente', 'retard'].includes(f.statut)).length;
  const retard = fact.filter((f) => f.statut === 'retard').length;
  const ceMois = fact.filter((f) => String(f.date_emission).indexOf(prefix) === 0).length;
  r.factures.compteur = aSuivre; r.factures.unite = 'à suivre';
  r.factures.lignes = [['Factures préparées ce mois', nb(ceMois)], ['À suivre (brouillon ou en attente)', nb(aSuivre)], ['En retard de paiement', nb(retard)]];

  // Pilotage
  const heures = (d.heures || []).filter((h) => h.mois === d.mois).reduce((t, h) => t + Number(h.heures), 0);
  const matins = (d.matin || []).length;
  r.pilotage.compteur = heures; r.pilotage.unite = 'h gagnées';
  r.pilotage.lignes = [['Heures gagnées ce mois', nb(heures) + ' h'], ['Points du matin récents', nb(matins)]];
  r.pilotage.heuresParBloc = ['emails', 'devis', 'dossiers', 'facturation', 'matin'].map((b) =>
    (d.heures || []).filter((h) => h.bloc === b && h.mois === d.mois).reduce((t, h) => t + Number(h.heures), 0));

  // Rendez-vous
  const rdv = (d.activite || []).filter((a) => /rendez-vous planifi/i.test(a.texte)).length;
  r.rdv.compteur = rdv; r.rdv.unite = 'planifiés';
  r.rdv.lignes = [['Rendez-vous planifiés récemment', nb(rdv)]];

  // Standard (30 derniers jours)
  const appels = (d.appels || []).filter((a) => now - new Date(a.appele_le).getTime() < 30 * JOUR);
  const demandes = (d.demandes || []).filter((a) => now - new Date(a.recue_le).getTime() < 30 * JOUR);
  const urgentes = demandes.filter((x) => x.priorite === 'urgent' && !x.traitee).length;
  r.standard.compteur = demandes.length; r.standard.unite = 'demandes';
  r.standard.lignes = [['Appels manqués (30 jours)', nb(appels.length)], ['SMS de réponse envoyés', nb(appels.filter((a) => a.sms_envoye).length)],
    ['Demandes reçues par SMS', nb(demandes.length)], ['Urgentes à traiter', nb(urgentes)]];

  // Dossiers
  const dos = d.dossiers || [];
  const ouverts = dos.filter((x) => x.statut !== 'clos').length;
  r.dossiers.compteur = ouverts; r.dossiers.unite = 'ouverts';
  r.dossiers.lignes = [['Dossiers ouverts ou en cours', nb(ouverts)], ['Dossiers clos', nb(dos.length - ouverts)]];

  // Entretien
  const ech = (d.echeances || []).filter((x) => x.actif);
  const bientot = ech.filter((x) => x.prochaine && new Date(x.prochaine).getTime() - now < 30 * JOUR && new Date(x.prochaine).getTime() >= now - JOUR).length;
  const depassees = ech.filter((x) => x.prochaine && new Date(x.prochaine).getTime() < now - JOUR).length;
  const rappels = ech.filter((x) => x.rappel_le).length;
  r.entretien.compteur = ech.length; r.entretien.unite = 'échéances';
  r.entretien.lignes = [['Échéances suivies', nb(ech.length)], ['À venir dans les 30 jours', nb(bientot)], ['Rappels préparés', nb(rappels)], ['Échéances dépassées', nb(depassees)]];

  return r;
}

// ---------------------------------------------------------------------------
// Interface HTML (commune à la 3D et au plan de repli)
const section = document.getElementById('bureau');
if (section) init();

function init() {
  const scene3d = section.querySelector('.b3d-scene');
  const listeZones = section.querySelector('.b3d-zones');
  const detail = section.querySelector('.b3d-detail');
  const etat = { donnees: null, resume: null, choisie: null, vue: null };

  function boutonsZones() {
    listeZones.textContent = '';
    ZONES.forEach((z) => {
      const s = etat.resume[z.id];
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'b3d-zone is-' + s.etat;
      b.dataset.zone = z.id;
      b.style.setProperty('--sol', '#' + z.sol.toString(16).padStart(6, '0'));
      b.setAttribute('aria-pressed', etat.choisie === z.id ? 'true' : 'false');
      const nom = document.createElement('span'); nom.className = 'b3d-zone-nom'; nom.textContent = z.nom;
      const val = document.createElement('strong'); val.textContent = nb(s.compteur) + (z.id === 'pilotage' ? ' h' : '');
      const u = document.createElement('span'); u.className = 'b3d-zone-unite'; u.textContent = z.id === 'pilotage' ? 'gagnées ce mois' : s.unite;
      const st = document.createElement('span'); st.className = 'b3d-dot'; st.title = libelleEtat(s.etat);
      b.append(st, nom, val, u);
      b.addEventListener('click', () => choisir(z.id, true));
      li.appendChild(b);
      listeZones.appendChild(li);
    });
  }

  function libelleEtat(e) {
    return e === 'erreur' ? 'Une automatisation demande votre attention'
      : e === 'actif' ? 'Automatisations actives' : e === 'pause' ? 'En pause' : 'Pas encore installé';
  }

  function choisir(id, depuisListe) {
    if (id === 'ia') return afficherFiche('ia');
    etat.choisie = id;
    listeZones.querySelectorAll('.b3d-zone').forEach((b) => b.setAttribute('aria-pressed', b.dataset.zone === id ? 'true' : 'false'));
    afficherDetail(id);
    if (etat.vue) {
      etat.vue.surligner(id);
      etat.vue.envoyerMascotte(id);
      afficherFiche(id);
      if (depuisListe) scene3d.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }

  // Fiche « Ce qui a été fait », posée sur la scène 3D au clic sur une pièce (ou sur la mascotte).
  const fiche = document.createElement('div');
  fiche.className = 'b3d-fiche';
  fiche.hidden = true;
  fiche.setAttribute('role', 'dialog');
  fiche.setAttribute('aria-live', 'polite');
  scene3d.appendChild(fiche);

  function afficherFiche(id) {
    fiche.textContent = '';
    const ia = id === 'ia';
    const z = ia ? null : PAR_ID[id], s = ia ? null : etat.resume[id];
    const tete = document.createElement('div'); tete.className = 'b3d-fiche-tete';
    const h = document.createElement('strong'); h.textContent = ia ? 'L\'IA, ces derniers jours' : z.nom;
    const fermer = document.createElement('button'); fermer.type = 'button'; fermer.className = 'b3d-fermer'; fermer.setAttribute('aria-label', 'Fermer'); fermer.textContent = '×';
    fermer.addEventListener('click', () => { fiche.hidden = true; });
    tete.append(h, fermer);
    fiche.appendChild(tete);

    if (!ia) {
      const chiffres = document.createElement('div'); chiffres.className = 'b3d-fiche-chiffres';
      s.lignes.slice(0, 3).forEach(([k, v]) => { const c = document.createElement('span'); const b = document.createElement('b'); b.textContent = v; c.append(k + ' : ', b); chiffres.appendChild(c); });
      fiche.appendChild(chiffres);
      if (s.etat === 'erreur') { const a = document.createElement('p'); a.className = 'b3d-fiche-alerte'; a.textContent = 'Une automatisation de cette pièce demande votre attention.'; fiche.appendChild(a); }
    }
    const t = document.createElement('p'); t.className = 'b3d-fiche-titre'; t.textContent = 'Ce qui a été fait';
    fiche.appendChild(t);
    const ul = document.createElement('ul');
    const lignes = ia ? (etat.donnees.activite || []).slice(0, 6) : s.recents.slice(0, 5);
    if (!lignes.length) { const li = document.createElement('li'); li.textContent = 'Rien pour le moment dans cette pièce.'; ul.appendChild(li); }
    lignes.forEach((a) => { const li = document.createElement('li'); const tm = document.createElement('time'); tm.textContent = fmtMoment.format(new Date(a.date_evt)); const sp = document.createElement('span'); sp.textContent = a.texte; li.append(tm, sp); ul.appendChild(li); });
    fiche.appendChild(ul);
    if (!ia) {
      const plus = document.createElement('button'); plus.type = 'button'; plus.className = 'b3d-lien'; plus.textContent = 'Tout le détail';
      plus.addEventListener('click', () => detail.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      fiche.appendChild(plus);
    }
    fiche.hidden = false;
  }

  function afficherDetail(id) {
    const z = PAR_ID[id], s = etat.resume[id];
    detail.textContent = '';
    detail.hidden = false;
    const tete = document.createElement('div'); tete.className = 'b3d-detail-tete';
    const h = document.createElement('h3'); h.textContent = z.nom;
    const pill = document.createElement('span'); pill.className = 'b3d-pill is-' + s.etat; pill.textContent = libelleEtat(s.etat);
    const fermer = document.createElement('button'); fermer.type = 'button'; fermer.className = 'b3d-fermer'; fermer.setAttribute('aria-label', 'Fermer le détail'); fermer.textContent = '×';
    fermer.addEventListener('click', () => { detail.hidden = true; etat.choisie = null; if (etat.vue) etat.vue.surligner(null); listeZones.querySelectorAll('.b3d-zone').forEach((b) => b.setAttribute('aria-pressed', 'false')); });
    tete.append(h, pill, fermer);
    detail.appendChild(tete);

    const dl = document.createElement('dl'); dl.className = 'b3d-chiffres';
    s.lignes.forEach(([k, v]) => { const div = document.createElement('div'); const dt = document.createElement('dt'); dt.textContent = k; const dd = document.createElement('dd'); dd.textContent = v; div.append(dt, dd); dl.appendChild(div); });
    detail.appendChild(dl);

    const cols = document.createElement('div'); cols.className = 'b3d-cols';
    const c1 = document.createElement('div');
    const t1 = document.createElement('h4'); t1.textContent = 'Dernières actions de l\'IA';
    const ul1 = document.createElement('ul'); ul1.className = 'b3d-liste';
    if (!s.recents.length) { const li = document.createElement('li'); li.textContent = 'Rien de récent dans cette pièce.'; ul1.appendChild(li); }
    s.recents.slice(0, 5).forEach((a) => { const li = document.createElement('li'); const t = document.createElement('time'); t.textContent = fmtMoment.format(new Date(a.date_evt)); const sp = document.createElement('span'); sp.textContent = a.texte; li.append(t, sp); ul1.appendChild(li); });
    c1.append(t1, ul1);
    const c2 = document.createElement('div');
    const t2 = document.createElement('h4'); t2.textContent = 'Automatisations de la pièce';
    const ul2 = document.createElement('ul'); ul2.className = 'b3d-liste';
    if (!s.autos.length) { const li = document.createElement('li'); li.textContent = 'Aucune automatisation installée ici.'; ul2.appendChild(li); }
    s.autos.forEach((a) => { const li = document.createElement('li'); const sp = document.createElement('span'); sp.textContent = a.nom; const st = document.createElement('b'); st.className = 'is-' + a.statut; st.textContent = a.statut === 'actif' ? 'Active' : a.statut === 'erreur' ? 'Attention' : 'En pause'; li.append(sp, st); ul2.appendChild(li); });
    c2.append(t2, ul2);
    cols.append(c1, c2);
    detail.appendChild(cols);

    const cible = document.getElementById(z.cible);
    if (cible && !cible.closest('[hidden]')) {
      const lien = document.createElement('button'); lien.type = 'button'; lien.className = 'b3d-lien'; lien.textContent = 'Voir dans le tableau de bord';
      lien.addEventListener('click', () => cible.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      detail.appendChild(lien);
    }
  }

  function recevoir(d) {
    if (!d) return;
    etat.donnees = d;
    etat.resume = resumer(d);
    section.hidden = false;
    const titre = section.querySelector('.b3d-entreprise');
    if (titre) titre.textContent = d.entreprise || 'Votre entreprise';
    boutonsZones();
    if (etat.choisie) afficherDetail(etat.choisie);
    if (etat.vue) etat.vue.maj(etat.resume, d);
    else demarrer3d();
  }

  let demarrage = false;
  function demarrer3d() {
    if (demarrage) return;
    demarrage = true;
    if (!webglDispo()) return repli('Vue 3D indisponible sur cet appareil : voici le plan simplifié.');
    const go = () => {
      import(new URL('vendor/three-bureau.min.js', import.meta.url).href)
        .then((T) => {
          etat.vue = creerVue(T, scene3d, etat, (id) => choisir(id, false), repli);
          etat.vue.maj(etat.resume, etat.donnees);
          section.classList.add('is-3d');
        })
        .catch(() => repli('La vue 3D n\'a pas pu se charger : voici le plan simplifié.'));
    };
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '300px' });
      io.observe(section);
    } else go();
  }

  function repli(msg) {
    section.classList.remove('is-3d');
    section.classList.add('is-plan');
    scene3d.hidden = true;
    const n = section.querySelector('.b3d-note');
    if (n) n.textContent = msg;
  }

  window.addEventListener('bureau:donnees', () => recevoir(window.__bureauData));
  if (window.__bureauData) recevoir(window.__bureauData);
}

function webglDispo() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

// ---------------------------------------------------------------------------
// Scène three.js
function creerVue(T, hote, etat, surClic, repli) {
  const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700;
  const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = T.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.className = 'b3d-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  hote.appendChild(canvas);
  const calque = document.createElement('div');
  calque.className = 'b3d-calque';
  calque.setAttribute('aria-hidden', 'true');
  hote.appendChild(calque);

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); arreter(); repli('La vue 3D s\'est interrompue : voici le plan simplifié.'); });

  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
  scene.add(new T.HemisphereLight(0xf4fbff, 0x9fb8a8, 1.6));
  const soleil = new T.DirectionalLight(0xffffff, 1.9);
  soleil.position.set(-14, 26, 12);
  soleil.castShadow = !mobile;
  soleil.shadow.mapSize.set(1024, 1024);
  Object.assign(soleil.shadow.camera, { left: -26, right: 26, top: 20, bottom: -20, near: 1, far: 70 });
  soleil.shadow.bias = -0.0008;
  scene.add(soleil);

  // --- Outils de construction -------------------------------------------------
  const mats = {};
  const mat = (c) => (mats[c] = mats[c] || new T.MeshLambertMaterial({ color: c }));
  function box(parent, w, h, d, c, x, y, z, opts) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), opts && opts.m ? opts.m : mat(c));
    m.position.set(x, y + h / 2, z);
    if (opts && opts.ry) m.rotation.y = opts.ry;
    parent.add(m);
    return m;
  }
  function cyl(parent, rt, rb, h, c, x, y, z, seg) {
    const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg || 12), mat(c));
    m.position.set(x, y + h / 2, z);
    parent.add(m);
    return m;
  }
  function cone(parent, r, h, c, x, y, z, seg, ry) {
    const m = new T.Mesh(new T.ConeGeometry(r, h, seg || 8), mat(c));
    m.position.set(x, y + h / 2, z);
    if (ry) m.rotation.y = ry;
    parent.add(m);
    return m;
  }
  // Fusionne les objets fixes d'un groupe par couleur : beaucoup moins d'appels de dessin sur téléphone.
  function fusionner(groupe, zone) {
    const parMat = new Map();
    const aRetirer = [];
    groupe.updateMatrixWorld(true);
    groupe.traverse((o) => {
      if (!o.isMesh || o.userData.anime) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      if (!parMat.has(o.material)) parMat.set(o.material, []);
      parMat.get(o.material).push(g);
      aRetirer.push(o);
    });
    aRetirer.forEach((o) => { o.parent.remove(o); o.geometry.dispose(); });
    parMat.forEach((geos, m) => {
      const merged = new T.Mesh(T.mergeGeometries(geos, false), m);
      merged.castShadow = true;
      merged.receiveShadow = true;
      merged.userData.zone = zone;
      groupe.add(merged);
      geos.forEach((g) => g.dispose());
    });
  }

  // --- Couleurs ---------------------------------------------------------------
  const C = {
    herbe: 0xbfdcae, herbe2: 0xa9cf98, route: 0x8d9aa3, trait: 0xf2f2ea, dalle: 0xf3efe6, couloir: 0xe9e4d8,
    mur: 0xfbfaf6, murHaut: 0xdfe6e8, bois: 0xc89f6e, boisFonce: 0x9a7350, gris: 0x7c8b95, grisClair: 0xc9d2d8,
    ecran: 0x1d2b35, peau: 0xf0c7a0, cheveux: 0x4a3426, pantalon: 0x34495e, vert: 0x10b981, vertFonce: 0x0a7d57,
    claude: 0xd97757, claudeFonce: 0xa9583c, bleu: 0x1593c6, rouge: 0xd9543f, blanc: 0xffffff, jaune: 0xf2c14e, tronc: 0x8a6142, feuille: 0x5fae6e, feuille2: 0x79c27e, toit: 0xc8664a
  };

  // --- Terrain, route, bâtiment ----------------------------------------------------
  const decor = new T.Group();
  scene.add(decor);
  box(decor, 52, 0.3, 34, C.herbe, 0, -0.3, 0);
  box(decor, 52, 0.04, 3, C.route, 0, 0, 12.5);
  for (let x = -24; x < 24; x += 3) box(decor, 1.4, 0.02, 0.18, C.trait, x + 0.7, 0.04, 12.5);
  box(decor, 2.2, 0.03, 4.3, C.couloir, 0, 0, 9.1); // allée d'entrée
  box(decor, 3, 0.03, 8, C.couloir, 16.5, 0, 6.5); // allée vers les clients
  box(decor, 24, 0.2, 14.6, C.dalle, 0, 0, 0); // dalle du bâtiment
  box(decor, 23.2, 0.02, 2.4, C.couloir, 0, 0.2, 0); // couloir central
  // murs extérieurs : hauts au fond (nord et ouest), bas devant pour voir l'intérieur
  box(decor, 24, 1.5, 0.3, C.mur, 0, 0.2, -7.15);
  box(decor, 0.3, 1.5, 14.6, C.mur, -11.85, 0.2, 0);
  box(decor, 0.3, 0.5, 14.6, C.mur, 11.85, 0.2, 0);
  box(decor, 10.6, 0.5, 0.3, C.mur, -6.7, 0.2, 7.15);
  box(decor, 10.6, 0.5, 0.3, C.mur, 6.7, 0.2, 7.15);
  box(decor, 24, 0.08, 0.34, C.murHaut, 0, 1.7, -7.15);
  box(decor, 0.34, 0.08, 14.6, C.murHaut, -11.85, 1.7, 0);
  // fenêtres du mur du fond
  for (let x = -9; x <= 9; x += 6) box(decor, 2.4, 0.6, 0.05, 0x9fd3e6, x, 0.75, -6.98);
  // auvent de l'entrée
  box(decor, 3, 0.12, 1.2, C.vertFonce, 0, 1.3, 7.6);
  cyl(decor, 0.06, 0.06, 1.3, C.gris, -1.3, 0, 8.1, 6);
  cyl(decor, 0.06, 0.06, 1.3, C.gris, 1.3, 0, 8.1, 6);

  // --- Dépôt (atelier, camionnette) à gauche ----------------------------------------
  const depot = new T.Group();
  scene.add(depot);
  box(depot, 7, 0.15, 9, 0xd8d4cb, -18.5, 0, 1);
  box(depot, 6.6, 2.6, 6, 0xe6e1d6, -18.5, 0.15, -0.5);
  box(depot, 7, 0.3, 6.4, 0x6b7c88, -18.5, 2.75, -0.5);
  box(depot, 3, 2, 0.08, 0x9aa7b0, -18.5, 0.15, 2.5);
  for (let y = 0.4; y < 2.1; y += 0.35) box(depot, 3, 0.04, 0.1, 0x7e8b94, -18.5, 0.15 + y, 2.55);
  box(depot, 1.2, 0.6, 0.8, C.rouge, -21, 0.15, 3.8); // caisse à outils
  for (let i = 0; i < 3; i++) cyl(depot, 0.35, 0.35, 0.9, 0x6f8a99, -16.2 + i * 0.8, 0.15, 4.2, 10); // ballons d'eau chaude
  fusionner(depot, null);

  const van = new T.Group();
  (function construireVan() {
    box(van, 2.6, 1.1, 1.3, C.blanc, 0, 0.35, 0);
    box(van, 0.9, 0.75, 1.28, C.blanc, 1.6, 0.35, 0);
    box(van, 0.05, 0.4, 1.1, 0x9fd3e6, 2.06, 0.65, 0);
    box(van, 2.62, 0.18, 1.32, C.vert, 0, 0.75, 0);
    [[-0.8, 0.6], [-0.8, -0.6], [1.4, 0.6], [1.4, -0.6]].forEach(([x, z]) => {
      const r = new T.Mesh(new T.CylinderGeometry(0.28, 0.28, 0.2, 10), mat(0x2a2f33));
      r.rotation.x = Math.PI / 2; r.position.set(x, 0.3, z); van.add(r);
    });
    van.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  })();
  scene.add(van);
  const VAN_DEPART = new T.Vector3(-17.5, 0, 5.2);
  van.position.copy(VAN_DEPART);

  // --- Maisons des clients à droite ----------------------------------------------
  const maisons = new T.Group();
  scene.add(maisons);
  [[19.5, -6, 0xf4e3c3], [19.5, 0.5, 0xe8eef2], [19.5, 7, 0xf2d6cc]].forEach(([x, z, c], i) => {
    box(maisons, 3.4, 1.8, 3, c, x, 0, z);
    cone(maisons, 2.7, 1.5, C.toit, x, 1.8, z, 4, Math.PI / 4);
    box(maisons, 0.7, 1.1, 0.05, C.boisFonce, x - 1.72, 0, z, { ry: Math.PI / 2 });
    box(maisons, 0.05, 0.5, 0.6, 0x9fd3e6, x - 1.71, 0.8, z + 0.9);
    box(maisons, 0.4, 0.8, 0.4, 0x9c5b45, x + 0.7, 2.4, z - 0.6);
    box(maisons, 2.2, 0.03, 1.2, C.couloir, x - 2.6, 0, z);
    if (i === 1) box(maisons, 0.5, 0.5, 0.05, C.vert, x - 1.72, 1.3, z - 0.8, { ry: Math.PI / 2 });
  });
  // arbres
  [[-14, -10], [-23, -6], [-10, 10], [9, 10], [14, -11], [23, -10], [-23, 8], [12, 9.6], [-14, 9.5], [24, 3.5], [3, -10.5], [-5, -10.8]].forEach(([x, z], i) => {
    cyl(maisons, 0.15, 0.2, 0.9, C.tronc, x, 0, z, 6);
    cone(maisons, 1.1, 2.2, i % 2 ? C.feuille : C.feuille2, x, 0.8, z, 7);
  });
  // haies
  box(maisons, 0.7, 0.6, 9, C.herbe2, 14.2, 0, -5);
  box(maisons, 9, 0.6, 0.7, C.herbe2, -18.5, 0, -7.2);
  fusionner(maisons, null);
  fusionner(decor, null);

  // --- Pièces -------------------------------------------------------------------
  const CELL = 5.8;
  const pieces = {};
  const centre = (z) => new T.Vector3((z.col - 1.5) * CELL, 0.2, z.row === 0 ? -4.15 : 4.15);

  function bureauMeuble(g, x, z, ry, ecranMat) {
    const s = new T.Group(); s.position.set(x, 0.2, z); s.rotation.y = ry || 0; g.add(s);
    box(s, 1.7, 0.08, 0.8, C.bois, 0, 0.7, 0);
    box(s, 0.08, 0.7, 0.75, C.boisFonce, -0.78, 0, 0);
    box(s, 0.08, 0.7, 0.75, C.boisFonce, 0.78, 0, 0);
    box(s, 0.7, 0.45, 0.05, C.ecran, 0, 0.9, -0.25);
    const e = box(s, 0.62, 0.37, 0.02, 0, 0, 0.94, -0.22, { m: ecranMat });
    e.userData.anime = true;
    box(s, 0.08, 0.15, 0.08, C.gris, 0, 0.78, -0.25);
    box(s, 0.5, 0.03, 0.18, C.grisClair, 0, 0.78, 0.1);
    box(s, 0.55, 0.08, 0.55, 0x3d4f5c, 0, 0.42, 0.75); // chaise
    box(s, 0.55, 0.55, 0.08, 0x3d4f5c, 0, 0.5, 1.0);
    return s;
  }
  function personnage(g, x, z, ry, couleur) {
    const p = new T.Group(); p.position.set(x, 0.2, z); p.rotation.y = ry || 0;
    const corps = new T.Group(); p.add(corps);
    box(corps, 0.22, 0.6, 0.24, C.pantalon, -0.13, 0, 0);
    box(corps, 0.22, 0.6, 0.24, C.pantalon, 0.13, 0, 0);
    box(corps, 0.56, 0.62, 0.32, couleur, 0, 0.6, 0);
    box(corps, 0.38, 0.38, 0.36, C.peau, 0, 1.22, 0);
    box(corps, 0.4, 0.12, 0.38, C.cheveux, 0, 1.58, 0);
    box(corps, 0.14, 0.5, 0.16, couleur, -0.36, 0.7, 0.05);
    box(corps, 0.14, 0.5, 0.16, couleur, 0.36, 0.7, 0.05);
    corps.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.anime = true; } });
    g.add(p);
    return corps;
  }

  ZONES.forEach((z, i) => {
    const g = new T.Group();
    g.userData.zone = z.id;
    scene.add(g);
    const c = centre(z);
    const cx = c.x, cz = c.z;
    const nord = z.row === 0; // pièces du fond : porte au sud
    const porte = nord ? 1 : -1;
    const ecranMat = new T.MeshBasicMaterial({ color: 0x2c6e86 });
    const solMat = new T.MeshLambertMaterial({ color: z.sol });
    const sol = box(g, CELL - 0.5, 0.04, 5.2, 0, cx, 0.2, cz, { m: solMat });
    sol.userData.anime = true; sol.receiveShadow = true;
    // cloisons basses (verre et bois), porte côté couloir
    const yb = 0.2, hb = 0.55;
    box(g, 0.12, hb, 5.2, C.mur, cx + CELL / 2 - 0.06, yb, cz);
    if (z.col === 0) box(g, 0.12, hb, 5.2, C.mur, cx - CELL / 2 + 0.06, yb, cz);
    box(g, 1.9, hb, 0.12, C.mur, cx - CELL / 2 + 0.95, yb, cz + porte * 2.6);
    box(g, 1.9, hb, 0.12, C.mur, cx + CELL / 2 - 0.95, yb, cz + porte * 2.6);
    box(g, CELL - 0.2, 0.05, 0.14, C.vertFonce, cx, yb + hb, cz + porte * 2.6);

    const fond = cz - porte * 2.1; // côté mur du fond de la pièce
    const ry = nord ? 0 : Math.PI;
    let ouvrier = null;
    const couleurs = [C.bleu, 0xe08a3c, 0x8e6cc9, C.vertFonce, 0xd26a8c, 0x3c9bd6, 0xa0783c, C.rouge];

    if (z.id === 'mails') {
      bureauMeuble(g, cx - 1.2, fond + 0.6, ry, ecranMat);
      bureauMeuble(g, cx + 1.2, fond + 0.6, ry, ecranMat);
      for (let k = 0; k < 5; k++) box(g, 0.5, 0.05, 0.35, k % 2 ? C.blanc : 0xeaf4fb, cx + 1.9, 0.2 + k * 0.06, cz + porte * 0.6);
      box(g, 0.6, 1.1, 0.5, C.bleu, cx - 2.2, 0.2, cz + porte * 0.9);
      box(g, 0.4, 0.06, 0.04, C.ecran, cx - 2.2, 1.05, cz + porte * 0.9 + porte * 0.26);
      ouvrier = personnage(g, cx - 1.2, fond + 1.25, ry, couleurs[i]);
    } else if (z.id === 'devis') {
      bureauMeuble(g, cx, fond + 0.6, ry, ecranMat);
      box(g, 2.4, 1.3, 0.08, C.blanc, cx, 0.75, cz - porte * 2.45); // tableau blanc
      box(g, 1.2, 0.06, 0.04, C.bleu, cx - 0.3, 1.6, cz - porte * 2.4);
      box(g, 0.8, 0.06, 0.04, C.vert, cx + 0.2, 1.35, cz - porte * 2.4);
      for (let k = 0; k < 3; k++) box(g, 0.45, 0.03 + k * 0.02, 0.6, C.blanc, cx + 1.8, 0.2 + k * 0.08, cz + porte * 0.4);
      box(g, 1.1, 0.75, 0.6, C.bois, cx + 1.8, 0.2, cz + porte * 0.4);
      ouvrier = personnage(g, cx, fond + 1.25, ry, couleurs[i]);
    } else if (z.id === 'factures') {
      bureauMeuble(g, cx - 0.9, fond + 0.6, ry, ecranMat);
      box(g, 0.8, 1.5, 0.6, C.grisClair, cx + 1.9, 0.2, fond + 0.3);
      for (let k = 0; k < 3; k++) box(g, 0.6, 0.03, 0.02, C.gris, cx + 1.9, 0.6 + k * 0.45, fond + 0.3 + porte * 0.31);
      [C.rouge, C.jaune, C.bleu, C.vert].forEach((col, k) => box(g, 0.14, 0.5, 0.4, col, cx + 1.6 + k * 0.17, 0.2, cz + porte * 0.9));
      ouvrier = personnage(g, cx - 0.9, fond + 1.25, ry, couleurs[i]);
    } else if (z.id === 'pilotage') {
      bureauMeuble(g, cx - 0.6, cz + porte * 0.2, ry, ecranMat);
      box(g, 2.6, 1.5, 0.08, C.ecran, cx + 0.2, 0.55, cz - porte * 2.45); // grand écran du bilan
      box(g, 0.9, 1.1, 0.04, 0, cx - 1.7, 0.75, cz - porte * 2.0, { m: mat(0xffffff) });
      cyl(g, 0.3, 0.25, 0.5, 0xd9cbb3, cx + 2.2, 0.2, cz + porte * 1.6, 8);
      cone(g, 0.5, 1.1, C.feuille, cx + 2.2, 0.7, cz + porte * 1.6, 7);
      ouvrier = personnage(g, cx - 0.6, cz + porte * 0.85, ry, couleurs[i]);
    } else if (z.id === 'rdv') {
      cyl(g, 1.2, 1.2, 0.08, C.bois, cx, 0.9, cz, 20);
      cyl(g, 0.15, 0.25, 0.9, C.boisFonce, cx, 0.2, cz, 8);
      [[0, 1.6], [0, -1.6], [1.6, 0], [-1.6, 0]].forEach(([dx, dz]) => box(g, 0.55, 0.45, 0.55, 0x6c5ba3, cx + dx, 0.2, cz + dz));
      box(g, 1.2, 1.2, 0.06, C.blanc, cx + 1.4, 0.8, cz - porte * 2.45); // calendrier
      box(g, 1.2, 0.25, 0.07, C.rouge, cx + 1.4, 1.75, cz - porte * 2.45);
      ouvrier = personnage(g, cx - 1.6, cz + 0.6, Math.PI / 2, couleurs[i]);
    } else if (z.id === 'standard') {
      bureauMeuble(g, cx, fond + 0.6, ry, ecranMat);
      box(g, 0.55, 0.95, 0.12, 0x24313a, cx + 1.9, 0.2, cz - porte * 0.2); // grand téléphone Android
      box(g, 0.45, 0.75, 0.02, 0, cx + 1.9, 0.3, cz - porte * 0.2 + porte * 0.07, { m: ecranMat });
      cyl(g, 0.03, 0.03, 0.7, C.gris, cx - 2.2, 0.2, fond + 0.2, 6);
      cyl(g, 0.12, 0.12, 0.12, C.rouge, cx - 2.2, 0.9, fond + 0.2, 8);
      ouvrier = personnage(g, cx, fond + 1.25, ry, couleurs[i]);
    } else if (z.id === 'dossiers') {
      for (let k = 0; k < 2; k++) {
        const sx = cx - 1.4 + k * 2.6;
        box(g, 2, 1.6, 0.5, C.boisFonce, sx, 0.2, fond);
        for (let r = 0; r < 3; r++) for (let b = 0; b < 6; b++) {
          box(g, 0.22, 0.38, 0.35, [C.bleu, C.jaune, C.vert, C.rouge, 0x8e6cc9, C.grisClair][(b + r + k) % 6], sx - 0.75 + b * 0.3, 0.32 + r * 0.5, fond + porte * 0.1);
        }
      }
      box(g, 1.4, 0.75, 0.8, C.bois, cx + 0.5, 0.2, cz + porte * 0.9);
      ouvrier = personnage(g, cx - 0.6, cz + porte * 0.9, Math.PI / 2, couleurs[i]);
    } else if (z.id === 'entretien') {
      cyl(g, 0.55, 0.55, 1.6, C.blanc, cx - 1.6, 0.2, fond + 0.4, 14); // chaudière
      box(g, 0.5, 0.25, 0.04, 0x2c6e86, cx - 1.6, 1.25, fond + 0.4 + porte * 0.55);
      cyl(g, 0.06, 0.06, 0.8, C.rouge, cx - 1.75, 1.8, fond + 0.4, 6);
      cyl(g, 0.06, 0.06, 0.8, C.bleu, cx - 1.45, 1.8, fond + 0.4, 6);
      box(g, 0.9, 0.45, 0.45, C.rouge, cx + 1.6, 0.2, cz + porte * 1.2); // caisse à outils
      box(g, 0.5, 0.08, 0.08, 0x2a2f33, cx + 1.6, 0.68, cz + porte * 1.2);
      bureauMeuble(g, cx + 1, fond + 0.6, ry, ecranMat);
      ouvrier = personnage(g, cx + 1, fond + 1.25, ry, couleurs[i]);
    }

    // panneau d'alerte (point d'exclamation) au-dessus de la pièce si une automatisation est en panne
    const alerte = new T.Group();
    box(alerte, 0.28, 0.8, 0.28, C.rouge, 0, 0.45, 0);
    box(alerte, 0.28, 0.28, 0.28, C.rouge, 0, 0, 0);
    alerte.position.set(cx, 2.4, cz);
    alerte.visible = false;
    alerte.traverse((o) => { o.userData.anime = true; });
    g.add(alerte);

    fusionner(g, z.id);
    pieces[z.id] = { groupe: g, centre: c, sol, solMat, ecranMat, ouvrier, alerte, porte: new T.Vector3(cx, 0.2, z.row === 0 ? -1.2 : 1.2), base: new T.Color(z.sol), actif: false };
  });

  // barres du grand écran de pilotage (heures par bloc), mises à jour avec les données
  const barres = [];
  (function () {
    const p = pieces.pilotage;
    const zx = p.centre.x + 0.2, zz = p.centre.z - 2.38;
    [C.bleu, C.jaune, C.vert, C.rouge, 0x8e6cc9].forEach((col, k) => {
      const b = new T.Mesh(new T.BoxGeometry(0.32, 1, 0.04), new T.MeshBasicMaterial({ color: col }));
      b.position.set(zx - 0.9 + k * 0.45, 0.7, zz);
      b.userData.anime = true;
      b.scale.y = 0.1;
      p.groupe.add(b);
      barres.push(b);
    });
  })();

  // --- Mascotte Claude (cube vert) -------------------------------------------------
  const mascotte = new T.Group();
  const cube = new T.Mesh(new T.BoxGeometry(0.85, 0.85, 0.85), mat(C.claude));
  cube.castShadow = true;
  mascotte.add(cube);
  mascotte.scale.setScalar(1.25);
  [-0.18, 0.18].forEach((x) => {
    const oeil = new T.Mesh(new T.BoxGeometry(0.16, 0.22, 0.04), mat(0x0c151d));
    oeil.position.set(x, 0.08, 0.44);
    mascotte.add(oeil);
  });
  const antenne = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.35, 6), mat(C.claudeFonce));
  antenne.position.y = 0.6; mascotte.add(antenne);
  const boule = new T.Mesh(new T.SphereGeometry(0.09, 10, 8), mat(0xf5e6d3));
  boule.position.y = 0.8; mascotte.add(boule);
  const ombre = new T.Mesh(new T.CircleGeometry(0.45, 16), new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 }));
  ombre.rotation.x = -Math.PI / 2;
  scene.add(ombre);
  scene.add(mascotte);
  const posMascotte = new T.Vector3(pieces.pilotage.porte.x, 0.2, 0);
  mascotte.position.set(posMascotte.x, 1.1, posMascotte.z);

  // --- Étiquettes HTML ---------------------------------------------------------------
  const etiquettes = {};
  ZONES.forEach((z) => {
    const e = document.createElement('div');
    e.className = 'b3d-tag';
    e.innerHTML = '<i></i><span></span><b></b>';
    e.querySelector('span').textContent = z.court;
    calque.appendChild(e);
    etiquettes[z.id] = e;
  });
  const extras = [['Dépôt', new T.Vector3(-18.5, 3.4, -0.5)], ['Vos clients', new T.Vector3(19.5, 3.6, 0.5)]].map(([t, v]) => {
    const e = document.createElement('div'); e.className = 'b3d-tag b3d-tag--lieu'; e.textContent = t; calque.appendChild(e); return { e, v };
  });
  const enseigne = document.createElement('div'); enseigne.className = 'b3d-tag b3d-tag--enseigne'; calque.appendChild(enseigne);
  extras.push({ e: enseigne, v: new T.Vector3(0, 2, 7.6) });
  const bulle = document.createElement('div'); bulle.className = 'b3d-bulle'; bulle.hidden = true; calque.appendChild(bulle);

  // --- Caméra isométrique, rotation au doigt, zoom par boutons ------------------------------
  let azimut = Math.PI / 4, azimutCible = azimut, zoom = 1, zoomCible = 1;
  const ELEV = Math.atan(1 / Math.SQRT2) * 1.08;
  let largeur = 1, hauteur = 1;
  function cadrer() {
    const r = hote.getBoundingClientRect();
    largeur = Math.max(1, r.width); hauteur = Math.max(1, r.height);
    renderer.setSize(largeur, hauteur, false);
    const aspect = largeur / hauteur;
    // on cadre le bâtiment (et un peu d'extérieur) quelle que soit la largeur de l'écran
    let demiH = aspect < 1 ? Math.max(8, 12.5 / aspect) : Math.max(9.5, 17.5 / aspect);
    demiH /= zoom;
    camera.left = -demiH * aspect; camera.right = demiH * aspect; camera.top = demiH; camera.bottom = -demiH;
    camera.updateProjectionMatrix();
    placerCamera();
    demander();
  }
  function placerCamera() {
    const dist = 60;
    camera.position.set(Math.sin(azimut) * Math.cos(ELEV) * dist, Math.sin(ELEV) * dist, Math.cos(azimut) * Math.cos(ELEV) * dist);
    camera.lookAt(0, 0, 0.6);
  }
  const ro = new ResizeObserver(cadrer);
  ro.observe(hote);

  // contrôles
  const ctl = document.createElement('div');
  ctl.className = 'b3d-ctl';
  [['↺', 'Tourner à gauche', () => { azimutCible += Math.PI / 4; }], ['↻', 'Tourner à droite', () => { azimutCible -= Math.PI / 4; }],
    ['+', 'Rapprocher', () => { zoomCible = Math.min(2.4, zoomCible * 1.25); }], ['−', 'Éloigner', () => { zoomCible = Math.max(0.7, zoomCible / 1.25); }],
    ['⌂', 'Revenir à la vue de départ', () => { azimutCible = Math.PI / 4 + Math.round((azimut - Math.PI / 4) / (2 * Math.PI)) * 2 * Math.PI; zoomCible = 1; }]]
    .forEach(([t, l, f]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.setAttribute('aria-label', l); b.title = l; b.addEventListener('click', () => { f(); demander(); }); ctl.appendChild(b); });
  hote.appendChild(ctl);

  const ray = new T.Raycaster();
  const ptr = new T.Vector2();
  let glisse = null;
  canvas.addEventListener('pointerdown', (e) => { glisse = { x: e.clientX, y: e.clientY, az: azimutCible, bouge: false, id: e.pointerId }; });
  canvas.addEventListener('pointermove', (e) => {
    if (!glisse) { survol(e); return; }
    const dx = e.clientX - glisse.x;
    if (Math.abs(dx) > 6) glisse.bouge = true;
    if (glisse.bouge) { azimutCible = glisse.az - dx * 0.008; demander(); }
  });
  const fin = (e) => {
    if (glisse && !glisse.bouge && e.type === 'pointerup') { const id = viser(e); if (id) surClic(id); }
    glisse = null;
  };
  canvas.addEventListener('pointerup', fin);
  canvas.addEventListener('pointercancel', fin);
  canvas.addEventListener('pointerleave', () => { canvas.style.cursor = ''; });
  function viser(e) {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    if (ray.intersectObject(mascotte, true).length) return 'ia';
    const touches = ray.intersectObjects(ZONES.map((z) => pieces[z.id].groupe), true);
    for (const t of touches) {
      let o = t.object;
      while (o && !o.userData.zone) o = o.parent;
      if (o) return o.userData.zone;
    }
    return null;
  }
  function survol(e) { if (e.pointerType === 'mouse') canvas.style.cursor = viser(e) ? 'pointer' : ''; }

  // --- État et animation --------------------------------------------------------------
  let resume = null, choisie = null, tournee = [], etape = 0, chemin = [], attente = 0, enRoute = false;
  const vanEtat = { actif: false, t: 0 };
  const tmp = new T.Vector3();

  function maj(r, d) {
    resume = r;
    enseigne.textContent = d.entreprise || 'Votre entreprise';
    ZONES.forEach((z) => {
      const s = r[z.id], p = pieces[z.id], e = etiquettes[z.id];
      e.className = 'b3d-tag is-' + s.etat + (choisie === z.id ? ' is-choisie' : '');
      e.querySelector('b').textContent = nb(s.compteur) + (z.id === 'pilotage' ? ' h' : '');
      p.alerte.visible = s.etat === 'erreur';
      p.actif = s.recents.length > 0 && s.etat !== 'pause';
      p.ecranMat.color.set(s.etat === 'erreur' ? 0xb8361f : s.etat === 'actif' ? 0x2fbfa0 : s.etat === 'pause' ? 0x55636d : 0x2c3a44);
    });
    const hb = r.pilotage.heuresParBloc || [];
    const max = Math.max(1, ...hb);
    barres.forEach((b, k) => { b.scale.y = Math.max(0.08, (hb[k] || 0) / max); b.position.y = 0.75 + b.scale.y / 2; });
    // tournée de la mascotte : les pièces où l'IA a agi récemment, de la plus récente à la plus ancienne
    const vues = new Set();
    tournee = [];
    (d.activite || []).forEach((a) => { const id = zoneDe(a.texte); if (id && !vues.has(id)) { vues.add(id); tournee.push({ id, texte: a.texte }); } });
    tournee = tournee.slice(0, 8);
    etape = 0;
    vanEtat.actif = r.rdv.compteur > 0 || r.entretien.compteur > 0;
    if (!enRoute && tournee.length) allerA(tournee[0].id, tournee[0].texte);
    demander();
  }

  function surligner(id) {
    choisie = id;
    ZONES.forEach((z) => {
      const p = pieces[z.id];
      p.solMat.color.copy(p.base);
      if (id && z.id !== id) p.solMat.color.lerp(new T.Color(0xeeeeee), 0.35);
      if (z.id === id) p.solMat.color.lerp(new T.Color(0x9ee6c9), 0.55);
      etiquettes[z.id].classList.toggle('is-choisie', z.id === id);
    });
    demander();
  }

  function allerA(id, texte) {
    const p = pieces[id];
    if (!p) return;
    bulle.hidden = true;
    const dep = posMascotte.clone();
    const pts = [];
    if (Math.abs(dep.z) > 1.3) pts.push(new T.Vector3(dep.x, 0.2, Math.sign(dep.z) * 0.9)); // sortir de la pièce
    pts.push(new T.Vector3(p.porte.x, 0.2, 0));
    pts.push(new T.Vector3(p.centre.x + 0.6, 0.2, p.centre.z * 0.55));
    chemin = pts;
    enRoute = true;
    mascotte.userData.texte = texte || '';
    mascotte.userData.cible = id;
    if (calme) { posMascotte.copy(pts[pts.length - 1]); chemin = []; arrivee(); }
  }
  function envoyerMascotte(id) {
    const s = resume && resume[id];
    allerA(id, s && s.recents[0] ? s.recents[0].texte : PAR_ID[id].nom + ' : rien de nouveau pour le moment.');
    attente = 6;
    demander();
  }
  function arrivee() {
    enRoute = false;
    attente = 4.5;
    const t = mascotte.userData.texte;
    if (t) { bulle.textContent = t.length > 90 ? t.slice(0, 88) + '…' : t; bulle.hidden = false; }
    const p = pieces[mascotte.userData.cible];
    if (p) p.saut = 1;
    demander();
  }

  let enMarche = false, dernier = 0, visible = true;
  function demander() { if (!enMarche) { enMarche = true; requestAnimationFrame(boucle); } }
  function arreter() { enMarche = false; }
  let tempsTotal = 0;
  function boucle(t) {
    if (!enMarche) return;
    const dt = Math.min(0.05, dernier ? (t - dernier) / 1000 : 0.016);
    dernier = t;
    tempsTotal += dt;
    let continuer = !calme && visible && !document.hidden;

    // caméra
    const daz = azimutCible - azimut, dz = zoomCible - zoom;
    if (Math.abs(daz) > 0.001) { azimut += daz * Math.min(1, dt * 8); placerCamera(); continuer = true; } else if (azimut !== azimutCible) { azimut = azimutCible; placerCamera(); }
    if (Math.abs(dz) > 0.001) { zoom += dz * Math.min(1, dt * 8); cadrer(); continuer = true; } else if (zoom !== zoomCible) { zoom = zoomCible; cadrer(); }

    // mascotte
    if (chemin.length) {
      const cible = chemin[0];
      tmp.subVectors(cible, posMascotte); tmp.y = 0;
      const d = tmp.length(), pas = 5.5 * dt;
      if (d <= pas) { posMascotte.copy(cible); chemin.shift(); if (!chemin.length) arrivee(); }
      else { tmp.normalize(); posMascotte.addScaledVector(tmp, pas); mascotte.rotation.y = Math.atan2(tmp.x, tmp.z); }
    } else if (!calme && !enRoute && tournee.length > 1) {
      attente -= dt;
      if (attente <= 0) { etape = (etape + 1) % tournee.length; allerA(tournee[etape].id, tournee[etape].texte); }
    }
    const saut = calme ? 0 : Math.abs(Math.sin(tempsTotal * (chemin.length ? 9 : 2.5))) * (chemin.length ? 0.25 : 0.12);
    mascotte.position.set(posMascotte.x, 1.0 + saut, posMascotte.z);
    ombre.position.set(posMascotte.x, 0.24, posMascotte.z);
    if (!chemin.length && mascotte.userData.cible) {
      // regarde vers la caméra une fois arrivée
      mascotte.rotation.y += (azimut - mascotte.rotation.y) * Math.min(1, dt * 4);
    }

    // personnages et écrans
    ZONES.forEach((z) => {
      const p = pieces[z.id];
      if (!p.ouvrier) return;
      const actif = p.actif && !calme;
      p.ouvrier.position.y = actif ? Math.abs(Math.sin(tempsTotal * 5 + z.col)) * 0.05 : 0;
      if (p.saut) { p.saut = Math.max(0, p.saut - dt * 1.6); p.ouvrier.position.y += Math.sin(p.saut * Math.PI) * 0.35; }
      if (p.alerte.visible && !calme) { p.alerte.rotation.y += dt * 2; p.alerte.position.y = 2.4 + Math.sin(tempsTotal * 3) * 0.15; }
    });

    // camionnette : aller-retour du dépôt vers les clients quand il y a des rendez-vous ou des entretiens
    if (vanEtat.actif && !calme) {
      vanEtat.t = (vanEtat.t + dt / 16) % 1;
      const u = vanEtat.t < 0.5 ? vanEtat.t * 2 : 2 - vanEtat.t * 2;
      const lisse = u * u * (3 - 2 * u);
      van.position.set(VAN_DEPART.x + (15 - VAN_DEPART.x) * lisse, 0, 11.8);
      van.rotation.y = vanEtat.t < 0.5 ? 0 : Math.PI;
    } else if (!vanEtat.actif) {
      van.position.copy(VAN_DEPART);
    }

    renderer.render(scene, camera);
    placerEtiquettes();
    if (continuer) requestAnimationFrame(boucle);
    else { enMarche = false; dernier = 0; }
  }

  function projeter(v, e) {
    tmp.copy(v).project(camera);
    const x = (tmp.x + 1) / 2 * largeur, y = (1 - tmp.y) / 2 * hauteur;
    e.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
    e.style.visibility = (x < -20 || x > largeur + 20 || y < 0 || y > hauteur + 30) ? 'hidden' : '';
  }
  const posTag = new T.Vector3();
  function placerEtiquettes() {
    ZONES.forEach((z) => { const p = pieces[z.id]; posTag.set(p.centre.x, 2.1, p.centre.z); projeter(posTag, etiquettes[z.id]); });
    extras.forEach((x) => projeter(x.v, x.e));
    if (!bulle.hidden) { posTag.set(posMascotte.x, 2.9, posMascotte.z); projeter(posTag, bulle); }
  }

  // pause quand la vue n'est pas à l'écran ou que l'appli est en arrière-plan
  const io = new IntersectionObserver((e) => { visible = e.some((x) => x.isIntersecting); if (visible) demander(); });
  io.observe(hote);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) demander(); });

  cadrer();
  return { maj, surligner, envoyerMascotte };
}
