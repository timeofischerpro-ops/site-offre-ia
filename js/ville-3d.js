/* Vue 3D « ville » de la vue admin : chaque tour est un client, un clic ouvre sa fiche.
   - Chargé en module par admin.html. Ne lit que les données déjà chargées par js/admin.js
     (window.__villeData, événement « ville:donnees ») ; le clic appelle window.__adminOuvrirClient(id).
   - three.js (js/vendor/three-bureau.min.js, partagé avec la vue 3D du bureau) n'est chargé que si la section est visible.
   - Les immeubles sans étiquette sont un décor : seules les tours étiquetées sont des clients réels.
   - Sans WebGL : la liste des clients en boutons, même clic. Aucun montant n'est affiché. */

const section = document.getElementById('ville');

const ETATS = {
  en_service: { libelle: 'En service', couleur: 0x3aa6c9, toit: 0x10b981 },
  recu: { libelle: 'Questionnaire reçu', couleur: 0xd8a24a, toit: 0xf2c14e },
  a_remplir: { libelle: 'Questionnaire à remplir', couleur: 0x8fa3ad, toit: 0xc9d2d8 }
};
const fmtMoment = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function init() {
  const scene3d = section.querySelector('.v3d-scene');
  const liste = section.querySelector('.v3d-liste');
  const etat = { donnees: null, vue: null };

  function ouvrir(id) {
    if (typeof window.__adminOuvrirClient === 'function') window.__adminOuvrirClient(id);
  }

  function boutons() {
    liste.textContent = '';
    etat.donnees.clients.forEach((c) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'v3d-client' + (c.alerte ? ' is-alerte' : '') + ' is-' + c.statut;
      const nom = document.createElement('strong'); nom.textContent = c.nom;
      const st = document.createElement('span'); st.textContent = c.alerte ? 'À vérifier : ' + c.raison : (ETATS[c.statut] || ETATS.en_service).libelle;
      const au = document.createElement('small'); au.textContent = c.actives + ' automatisation(s) active(s)' + (c.dernier ? ' · ' + fmtMoment.format(new Date(c.dernier)) : '');
      b.append(nom, st, au);
      b.addEventListener('click', () => ouvrir(c.id));
      li.appendChild(b);
      liste.appendChild(li);
    });
  }

  function recevoir(d) {
    if (!d) return;
    etat.donnees = d;
    section.hidden = false;
    boutons();
    if (etat.vue) etat.vue.maj(d);
    else demarrer();
  }

  let lance = false;
  function demarrer() {
    if (lance) return;
    lance = true;
    if (!webglDispo()) return repli('Vue 3D indisponible sur cet appareil : voici la liste des clients.');
    const go = () => import(new URL('vendor/three-bureau.min.js', import.meta.url).href)
      .then((T) => { etat.vue = creerVille(T, scene3d, ouvrir, repli); etat.vue.maj(etat.donnees); section.classList.add('is-3d'); })
      .catch(() => repli('La vue 3D n\'a pas pu se charger : voici la liste des clients.'));
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: '300px' });
      io.observe(section);
    } else go();
  }

  function repli(msg) {
    section.classList.remove('is-3d');
    section.classList.add('is-plan');
    scene3d.hidden = true;
    const n = section.querySelector('.v3d-note');
    if (n) n.textContent = msg;
  }

  window.addEventListener('ville:donnees', () => recevoir(window.__villeData));
  if (window.__villeData) recevoir(window.__villeData);
}

function webglDispo() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

// Aléatoire reproductible : la ville garde le même décor d'une visite à l'autre.
function graine(n) { return () => { n = (n * 16807) % 2147483647; return (n - 1) / 2147483646; }; }

function creerVille(T, hote, ouvrir, repli) {
  const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 700;
  const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.shadowMap.enabled = !mobile;
  renderer.shadowMap.type = T.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.className = 'v3d-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  hote.appendChild(canvas);
  const calque = document.createElement('div');
  calque.className = 'v3d-calque';
  calque.setAttribute('aria-hidden', 'true');
  hote.appendChild(calque);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); enMarche = false; repli('La vue 3D s\'est interrompue : voici la liste des clients.'); });

  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-10, 10, 10, -10, 0.1, 300);
  scene.add(new T.HemisphereLight(0xeaf6ff, 0x5d7180, 1.5));
  const soleil = new T.DirectionalLight(0xfff4e6, 2.0);
  soleil.position.set(-20, 40, 14);
  soleil.castShadow = !mobile;
  soleil.shadow.mapSize.set(1024, 1024);
  Object.assign(soleil.shadow.camera, { left: -34, right: 34, top: 30, bottom: -30, near: 1, far: 100 });
  soleil.shadow.bias = -0.0008;
  scene.add(soleil);

  const mats = {};
  const mat = (c) => (mats[c] = mats[c] || new T.MeshLambertMaterial({ color: c }));
  const lum = (c) => (mats['b' + c] = mats['b' + c] || new T.MeshBasicMaterial({ color: c }));
  function box(p, w, h, d, m, x, y, z) {
    const o = new T.Mesh(new T.BoxGeometry(w, h, d), typeof m === 'number' ? mat(m) : m);
    o.position.set(x, y + h / 2, z);
    p.add(o);
    return o;
  }
  function cone(p, r, h, c, x, y, z, seg) { const o = new T.Mesh(new T.ConeGeometry(r, h, seg || 7), mat(c)); o.position.set(x, y + h / 2, z); p.add(o); return o; }
  function cyl(p, r, h, c, x, y, z) { const o = new T.Mesh(new T.CylinderGeometry(r, r, h, 8), mat(c)); o.position.set(x, y + h / 2, z); p.add(o); return o; }
  function fusionner(g, clientId) {
    const parMat = new Map(), retirer = [];
    g.updateMatrixWorld(true);
    g.traverse((o) => {
      if (!o.isMesh || o.userData.anime) return;
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(o.matrixWorld);
      if (!parMat.has(o.material)) parMat.set(o.material, []);
      parMat.get(o.material).push(geo);
      retirer.push(o);
    });
    retirer.forEach((o) => { o.parent.remove(o); o.geometry.dispose(); });
    parMat.forEach((geos, m) => {
      const fm = new T.Mesh(T.mergeGeometries(geos, false), m);
      fm.castShadow = true; fm.receiveShadow = true;
      if (clientId) fm.userData.client = clientId;
      g.add(fm);
      geos.forEach((x) => x.dispose());
    });
  }

  // --- Plan de la ville : 5 × 4 îlots, rues, fleuve au nord, parc au centre ----------------
  const N_X = 5, N_Z = 4, ILOT = 6.4, RUE = 2.2, PAS = ILOT + RUE;
  const cx = (i) => (i - (N_X - 1) / 2) * PAS;
  const cz = (j) => (j - (N_Z - 1) / 2) * PAS;
  const decor = new T.Group();
  scene.add(decor);
  const LARG = N_X * PAS + 6, PROF = N_Z * PAS + 6;
  box(decor, LARG + 20, 0.3, PROF + 26, 0x4c5a64, 0, -0.3, 2); // bitume
  box(decor, LARG + 20, 0.05, 6, 0x5fa9cf, 0, -0.05, -PROF / 2 - 4); // fleuve
  box(decor, LARG + 20, 0.4, 0.6, 0xb9c2c8, 0, -0.1, -PROF / 2 - 0.8); // quai
  // pont
  box(decor, 3, 0.3, 8, 0x8b98a2, cx(1) + PAS / 2, 0.5, -PROF / 2 - 4);
  [-1.4, 1.4].forEach((dx) => box(decor, 0.2, 2.4, 8, 0xc2564a, cx(1) + PAS / 2 + dx, 0.8, -PROF / 2 - 4));
  // passages piétons et lignes des rues
  for (let i = 0; i < N_X - 1; i++) for (let z = -PROF / 2; z < PROF / 2; z += 2.4) box(decor, 0.12, 0.02, 1.1, 0xf2d27a, cx(i) + PAS / 2, 0, z);
  for (let j = 0; j < N_Z - 1; j++) for (let x = -LARG / 2; x < LARG / 2; x += 2.4) box(decor, 1.1, 0.02, 0.12, 0xf2d27a, x, 0, cz(j) + PAS / 2);

  const rnd = graine(42);
  const PALETTE = [0xb8c4cc, 0x9fb0bb, 0xd9cfbf, 0x7f93a1, 0xc7b8a4, 0x6f8797, 0xa8b7c0, 0xe2dccf];
  const ilots = [];
  for (let j = 0; j < N_Z; j++) for (let i = 0; i < N_X; i++) ilots.push({ i, j, x: cx(i), z: cz(j) });
  const PARC = ilots.find((b) => b.i === 2 && b.j === 2);
  // ordre d'attribution des îlots aux clients : autour du parc d'abord
  const ordre = ilots.filter((b) => b !== PARC).sort((a, b) => (Math.abs(a.i - 2) + Math.abs(a.j - 1.6)) - (Math.abs(b.i - 2) + Math.abs(b.j - 1.6)));

  function trottoir(g, b) { box(g, ILOT, 0.18, ILOT, 0xc9ced2, b.x, 0, b.z); }

  // parc
  (function () {
    trottoir(decor, PARC);
    box(decor, ILOT - 0.6, 0.06, ILOT - 0.6, 0x8cc47a, PARC.x, 0.18, PARC.z);
    box(decor, ILOT - 0.6, 0.03, 0.6, 0xe2d6b8, PARC.x, 0.24, PARC.z);
    box(decor, 0.6, 0.03, ILOT - 0.6, 0xe2d6b8, PARC.x, 0.24, PARC.z);
    cyl(decor, 0.8, 0.3, 0x9fd3e6, PARC.x, 0.24, PARC.z);
    for (let k = 0; k < 10; k++) {
      const a = k / 10 * Math.PI * 2, r = 1.8 + (k % 2) * 0.6;
      const x = PARC.x + Math.cos(a) * r, z = PARC.z + Math.sin(a) * r;
      cyl(decor, 0.1, 0.5, 0x8a6142, x, 0.24, z);
      cone(decor, 0.6, 1.4, k % 2 ? 0x4f9e5f : 0x6bb874, x, 0.6, z);
    }
  })();

  // décor : immeubles anonymes (jamais présentés comme des clients)
  const decorIlots = [];
  function remplirDecor(b) {
    trottoir(decor, b);
    const n = 2 + Math.floor(rnd() * 3);
    const demi = ILOT / 2 - 0.5;
    const pos = [[-1, -1], [1, -1], [-1, 1], [1, 1]].sort(() => rnd() - 0.5).slice(0, n);
    pos.forEach(([sx, sz]) => {
      const w = 1.8 + rnd() * 0.8, d = 1.8 + rnd() * 0.8, h = 1.5 + rnd() * rnd() * 9;
      const x = b.x + sx * (demi - w / 2 - 0.2), z = b.z + sz * (demi - d / 2 - 0.2);
      const c = PALETTE[Math.floor(rnd() * PALETTE.length)];
      box(decor, w, h, d, c, x, 0.18, z);
      box(decor, w + 0.1, 0.12, d + 0.1, 0x55636d, x, 0.18 + h, z);
      if (h > 6 && rnd() > 0.5) cyl(decor, 0.08, 1.4, 0x55636d, x, 0.3 + h, z);
      for (let y = 1; y < h - 0.4; y += 0.9) box(decor, w + 0.02, 0.12, d + 0.02, 0xdfe7ec, x, 0.18 + y, z);
    });
  }

  // --- Tours des clients et places libres (reconstruites à chaque mise à jour) ---------------
  let villeClients = new T.Group();
  scene.add(villeClients);
  const tours = [];
  const balises = [];
  const etiquettes = [];
  let decorFait = false;

  function construire(d) {
    scene.remove(villeClients);
    villeClients.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    villeClients = new T.Group();
    scene.add(villeClients);
    tours.length = 0; balises.length = 0;
    etiquettes.forEach((e) => e.el.remove());
    etiquettes.length = 0;

    const clients = d.clients.slice(0, ordre.length);
    const libres = Math.max(0, Math.min(ordre.length - clients.length, (d.objectif || 3) - clients.length));
    clients.forEach((c, k) => tour(c, ordre[k]));
    for (let k = 0; k < libres; k++) chantier(ordre[clients.length + k]);
    if (!decorFait) {
      ordre.slice(clients.length + libres).forEach(remplirDecor);
      fusionner(decor, null);
      decorFait = true;
    }
  }

  function tour(c, b) {
    const g = new T.Group();
    g.userData.client = c.id;
    villeClients.add(g);
    const e = ETATS[c.statut] || ETATS.en_service;
    trottoir(g, b);
    box(g, ILOT - 0.8, 0.05, ILOT - 0.8, 0xe8edf0, b.x, 0.18, b.z); // parvis
    const h = Math.min(18, 5 + c.actives * 0.55 + c.total * 0.1);
    const w = 3.4;
    box(g, w, h, w, e.couleur, b.x, 0.23, b.z);
    box(g, w - 0.8, 1.4, w - 0.8, e.couleur, b.x, 0.23 + h, b.z); // couronnement
    box(g, w + 0.15, 0.18, w + 0.15, 0x2e3a43, b.x, 0.23 + h, b.z);
    // fenêtres éclairées : plus il y a d'automatisations actives, plus il y a de lumière
    const etages = Math.floor(h / 0.8);
    const allumees = c.total ? c.actives / c.total : 0;
    const fen = lum(c.alerte ? 0xffb4a6 : 0xfff2c4), eteinte = mat(0x2a3a46);
    for (let k = 0; k < etages; k++) {
      const y = 0.23 + 0.45 + k * 0.8;
      const on = ((k * 7 + 3) % 10) / 10 < allumees * 0.95 + 0.05;
      box(g, w + 0.04, 0.32, w - 0.5, on ? fen : eteinte, b.x, y, b.z);
      box(g, w - 0.5, 0.32, w + 0.04, on ? fen : eteinte, b.x, y, b.z);
    }
    // enseigne lumineuse au sommet, couleur de l'état ; balise rouge si alerte
    const toit = box(g, 1.2, 0.5, 1.2, lum(c.alerte ? 0xe0533d : e.toit), b.x, 1.63 + h, b.z);
    toit.userData.anime = true;
    if (c.alerte) balises.push(toit);
    // petits arbres sur le parvis
    [[-1, 1], [1, 1]].forEach(([sx, sz]) => { cyl(g, 0.08, 0.4, 0x8a6142, b.x + sx * 2.4, 0.23, b.z + sz * 2.4); cone(g, 0.45, 1, 0x5fae6e, b.x + sx * 2.4, 0.5, b.z + sz * 2.4); });
    fusionner(g, c.id);
    tours.push({ g, c, b, h });
    etiquette(c, new T.Vector3(b.x, h + 2.6, b.z), false);
  }

  function chantier(b) {
    const g = new T.Group();
    villeClients.add(g);
    trottoir(g, b);
    box(g, ILOT - 0.8, 0.08, ILOT - 0.8, 0xb59a72, b.x, 0.18, b.z);
    // grue
    box(g, 0.35, 7, 0.35, 0xf2b632, b.x - 1.6, 0.26, b.z - 1.6);
    box(g, 6, 0.3, 0.3, 0xf2b632, b.x + 0.6, 7, b.z - 1.6);
    box(g, 0.05, 2.5, 0.05, 0x2a2f33, b.x + 2.6, 4.6, b.z - 1.6);
    box(g, 0.6, 0.4, 0.6, 0x9aa7b0, b.x + 2.6, 4.3, b.z - 1.6);
    // palissade
    [[0, 2.7, 5.4, 0.1], [0, -2.7, 5.4, 0.1], [2.7, 0, 0.1, 5.4], [-2.7, 0, 0.1, 5.4]].forEach(([dx, dz, w, d]) => box(g, w, 0.6, d, 0xe8e2d4, b.x + dx, 0.26, b.z + dz));
    box(g, 1.6, 0.8, 1.6, 0x8b98a2, b.x + 0.8, 0.26, b.z + 0.8);
    fusionner(g, null);
    etiquette({ nom: 'Place libre', statut: 'libre' }, new T.Vector3(b.x, 8.6, b.z), true);
  }

  function etiquette(c, v, libre) {
    const el = document.createElement('div');
    el.className = 'v3d-tag' + (libre ? ' is-libre' : ' is-' + c.statut + (c.alerte ? ' is-alerte' : ''));
    const i = document.createElement('i');
    const s = document.createElement('span'); s.textContent = c.nom;
    el.append(i, s);
    if (!libre) { const b = document.createElement('b'); b.textContent = c.alerte ? 'À vérifier' : (ETATS[c.statut] || ETATS.en_service).libelle; el.appendChild(b); }
    else { const b = document.createElement('b'); b.textContent = 'prochain pilote'; el.appendChild(b); }
    calque.appendChild(el);
    etiquettes.push({ el, v });
  }

  // taxis jaunes sur les rues
  const taxis = [];
  for (let k = 0; k < (mobile ? 5 : 9); k++) {
    const t = new T.Group();
    box(t, 1.1, 0.4, 0.55, 0xf2c14e, 0, 0.12, 0);
    box(t, 0.6, 0.28, 0.5, 0xf2c14e, -0.05, 0.52, 0);
    box(t, 0.62, 0.2, 0.52, 0x2a3a46, -0.05, 0.56, 0);
    t.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    const horizontal = k % 2 === 0;
    const voie = horizontal ? cz(Math.floor(k / 2) % (N_Z - 1)) + PAS / 2 + (k % 4 < 2 ? 0.5 : -0.5) : cx(Math.floor(k / 2) % (N_X - 1)) + PAS / 2 + (k % 4 < 2 ? 0.5 : -0.5);
    t.userData = { horizontal, voie, pos: (k * 7.3) % 40 - 20, v: (k % 3 + 2) * (k % 4 < 2 ? 1 : -1) };
    if (!horizontal) t.rotation.y = Math.PI / 2;
    if (t.userData.v < 0) t.rotation.y += Math.PI;
    scene.add(t);
    taxis.push(t);
  }

  // --- Caméra, contrôles, clic ----------------------------------------------------------
  let azimut = Math.PI / 4, azimutCible = azimut, zoom = 1, zoomCible = 1;
  const ELEV = 0.66;
  let largeur = 1, hauteur = 1;
  function cadrer() {
    const r = hote.getBoundingClientRect();
    largeur = Math.max(1, r.width); hauteur = Math.max(1, r.height);
    renderer.setSize(largeur, hauteur, false);
    const aspect = largeur / hauteur;
    let demiH = (aspect < 1 ? Math.max(11, 17 / aspect) : Math.max(14, 30 / aspect)) / zoom;
    camera.left = -demiH * aspect; camera.right = demiH * aspect; camera.top = demiH; camera.bottom = -demiH;
    camera.updateProjectionMatrix();
    placer();
    demander();
  }
  function placer() {
    camera.position.set(Math.sin(azimut) * Math.cos(ELEV) * 90, Math.sin(ELEV) * 90 + 6, Math.cos(azimut) * Math.cos(ELEV) * 90);
    camera.lookAt(0, 4, 0);
  }
  new ResizeObserver(cadrer).observe(hote);

  const ctl = document.createElement('div');
  ctl.className = 'v3d-ctl';
  [['↺', 'Tourner à gauche', () => { azimutCible += Math.PI / 4; }], ['↻', 'Tourner à droite', () => { azimutCible -= Math.PI / 4; }],
    ['+', 'Rapprocher', () => { zoomCible = Math.min(2.6, zoomCible * 1.25); }], ['−', 'Éloigner', () => { zoomCible = Math.max(0.6, zoomCible / 1.25); }],
    ['⌂', 'Vue de départ', () => { azimutCible = Math.PI / 4 + Math.round((azimut - Math.PI / 4) / (2 * Math.PI)) * 2 * Math.PI; zoomCible = 1; }]]
    .forEach(([t, l, f]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.title = l; b.setAttribute('aria-label', l); b.addEventListener('click', () => { f(); demander(); }); ctl.appendChild(b); });
  hote.appendChild(ctl);

  const ray = new T.Raycaster(), ptr = new T.Vector2();
  let glisse = null, survolee = null;
  canvas.addEventListener('pointerdown', (e) => { glisse = { x: e.clientX, az: azimutCible, bouge: false }; });
  canvas.addEventListener('pointermove', (e) => {
    if (!glisse) {
      if (e.pointerType === 'mouse') { const id = viser(e); canvas.style.cursor = id ? 'pointer' : ''; if (id !== survolee) { survolee = id; demander(); } }
      return;
    }
    const dx = e.clientX - glisse.x;
    if (Math.abs(dx) > 6) glisse.bouge = true;
    if (glisse.bouge) { azimutCible = glisse.az - dx * 0.008; demander(); }
  });
  const fin = (e) => { if (glisse && !glisse.bouge && e.type === 'pointerup') { const id = viser(e); if (id) ouvrir(id); } glisse = null; };
  canvas.addEventListener('pointerup', fin);
  canvas.addEventListener('pointercancel', fin);
  function viser(e) {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    for (const t of ray.intersectObjects(villeClients.children, true)) {
      let o = t.object;
      while (o && !o.userData.client) o = o.parent;
      if (o) return o.userData.client;
    }
    return null;
  }

  // --- Boucle ----------------------------------------------------------------------------
  let enMarche = false, dernier = 0, visible = true, temps = 0;
  function demander() { if (!enMarche) { enMarche = true; requestAnimationFrame(boucle); } }
  const tmp = new T.Vector3();
  function boucle(t) {
    if (!enMarche) return;
    const dt = Math.min(0.05, dernier ? (t - dernier) / 1000 : 0.016);
    dernier = t; temps += dt;
    let continuer = !calme && visible && !document.hidden;
    if (Math.abs(azimutCible - azimut) > 0.001) { azimut += (azimutCible - azimut) * Math.min(1, dt * 8); placer(); continuer = true; }
    if (Math.abs(zoomCible - zoom) > 0.001) { zoom += (zoomCible - zoom) * Math.min(1, dt * 8); cadrer(); continuer = true; }
    if (!calme) {
      taxis.forEach((x) => {
        const u = x.userData;
        u.pos += u.v * dt;
        const lim = (u.horizontal ? LARG : PROF) / 2 + 4;
        if (u.pos > lim) u.pos = -lim; else if (u.pos < -lim) u.pos = lim;
        if (u.horizontal) x.position.set(u.pos, 0, u.voie); else x.position.set(u.voie, 0, u.pos);
      });
      balises.forEach((b) => { b.material.color.setHex(Math.sin(temps * 5) > 0 ? 0xe0533d : 0x7a2a1f); });
    }
    tours.forEach((tw) => { const s = survolee === tw.c.id ? 1.04 : 1; tw.g.scale.set(1, 1, 1); tw.g.children.forEach((o) => { o.scale.y = s; }); });
    renderer.render(scene, camera);
    etiquettes.forEach(({ el, v }) => {
      tmp.copy(v).project(camera);
      const x = (tmp.x + 1) / 2 * largeur, y = (1 - tmp.y) / 2 * hauteur;
      el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)';
      el.style.visibility = (x < -40 || x > largeur + 40 || y < 0 || y > hauteur + 30) ? 'hidden' : '';
    });
    if (continuer) requestAnimationFrame(boucle);
    else { enMarche = false; dernier = 0; }
  }
  new IntersectionObserver((e) => { visible = e.some((x) => x.isIntersecting); if (visible) demander(); }).observe(hote);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) demander(); });

  cadrer();
  return { maj: (d) => { construire(d); demander(); } };
}

// En dernier : si les clients sont déjà chargés, init() s'en sert tout de suite (constantes ci-dessus comprises).
if (section) init();
