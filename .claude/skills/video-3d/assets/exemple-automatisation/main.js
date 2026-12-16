import * as THREE from 'three';

const W = 1080, H = 1920;
const $ = (id) => document.getElementById(id);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const ss = (a, b, t) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const vis = (t, tin, tout, fd = 0.35) => ss(tin, tin + fd, t) * (1 - ss(tout, tout + fd, t));

function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- renderer ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.setClearColor(0x120d1a, 1);
$('stage').prepend(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 300);
camera.position.set(0, 1, 22);
camera.lookAt(0, 1, 0);

/* ---------- helpers ---------- */
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...o });
function mesh(geo, mat, x, y, z, parent = scene) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (draw) draw(g);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return { c, g, tex };
}

/* ---------- lights ---------- */
scene.add(new THREE.HemisphereLight(0x9d90c9, 0x3a2a22, 1.15));
const moon = new THREE.DirectionalLight(0xb9a8ff, 0.6);
moon.position.set(6, 6, 8);
scene.add(moon);
const lamp = new THREE.PointLight(0xffc766, 0, 22, 1.2);
lamp.position.set(-3.0, 3.2, 1.4);
scene.add(lamp);

/* ---------- backdrop & floor ---------- */
mesh(new THREE.PlaneGeometry(60, 30), std(0x17111f), 0, 2, -3.3);
mesh(new THREE.PlaneGeometry(60, 20), std(0x2c2019), 0, -2.5, 6).rotation.x = -Math.PI / 2;

/* ---------- pegboard wall (left) ---------- */
const peg = canvasTex(640, 760, (g) => {
  g.fillStyle = '#E3BE84'; g.fillRect(0, 0, 640, 760);
  g.fillStyle = '#7d4f24';
  for (let y = 20; y < 760; y += 40) for (let x = 20; x < 640; x += 40) {
    g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill();
  }
});
mesh(new THREE.PlaneGeometry(6.0, 7.1), new THREE.MeshStandardMaterial({ map: peg.tex, roughness: 0.95 }), -1.6, 1.05, -1.5);

/* ---------- window with night city (right) ---------- */
const WIN_W = 320, WIN_H = 710;
const R = rng(7);
const blds = [];
{
  let x = 0;
  const cols = ['#4A3F6B', '#5B4A7A', '#6B5B8E', '#3f3461', '#7a6a9a'];
  while (x < WIN_W) {
    const w = 26 + R() * 42, h = 180 + R() * 420;
    blds.push({ x, w, h, col: cols[Math.floor(R() * cols.length)] });
    x += w + (R() < 0.35 ? 0 : 4);
  }
}
const wins = [];
{
  const RW = rng(99);
  for (const b of blds) for (let yy = 40; yy < b.h - 26; yy += 28) for (let xx = b.x + 8; xx < b.x + b.w - 12; xx += 17) {
    wins.push({ x: xx, y: WIN_H - yy - 14, r: RW() });
  }
}
const city = canvasTex(WIN_W, WIN_H);
function drawCity(t) {
  const g = city.g;
  const grad = g.createLinearGradient(0, 0, 0, WIN_H);
  grad.addColorStop(0, '#241b38');
  grad.addColorStop(1, '#6e5f94');
  g.fillStyle = grad; g.fillRect(0, 0, WIN_W, WIN_H);
  for (const b of blds) { g.fillStyle = b.col; g.fillRect(b.x, WIN_H - b.h, b.w, b.h); }
  const thr = 0.16 + 0.5 * ss(41.2, 45.2, t);
  for (const w of wins) { g.fillStyle = w.r < thr ? '#FFC766' : '#2b2344'; g.fillRect(w.x, w.y, 9, 13); }
  city.tex.needsUpdate = true;
}
mesh(new THREE.PlaneGeometry(3.2, 7.1), new THREE.MeshBasicMaterial({ map: city.tex }), 2.96, 1.05, -1.5);
const mull = canvasTex(WIN_W, WIN_H, (g) => {
  g.clearRect(0, 0, WIN_W, WIN_H);
  g.fillStyle = '#140d1a';
  for (let y = 0; y <= WIN_H; y += 142) g.fillRect(0, y - 5, WIN_W, 10);
  for (const x of [0, 159, 317]) g.fillRect(x - 5, 0, 10, WIN_H);
});
mesh(new THREE.PlaneGeometry(3.2, 7.1), new THREE.MeshBasicMaterial({ map: mull.tex, transparent: true, depthWrite: false }), 2.96, 1.05, -1.42);

/* ---------- counter & cabinets ---------- */
const WOOD = 0xE8C48A, CAB = 0xC99E5E, DRAWER = 0xD9AE70;
mesh(box(6.0, 0.18, 1.9), std(WOOD), -1.6, 1.11, 0);
mesh(box(5.9, 3.5, 1.5), std(CAB), -1.6, -0.75, -0.1);
const drawers = [];
[0.3, -0.85, -1.95].forEach((y) => {
  const g = new THREE.Group();
  g.position.set(-1.6, y, 0);
  scene.add(g);
  mesh(box(5.7, 0.95, 0.12), std(DRAWER), 0, 0, 0.72, g);
  mesh(box(0.9, 0.08, 0.1), std(0x161616), 0, 0.22, 0.8, g);
  drawers.push(g);
});

/* ---------- desk lamp ---------- */
const black = std(0x161616);
mesh(box(0.9, 0.12, 0.7), black, -3.7, 1.2, 0);
mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), black, -3.7, 2.45, 0);
mesh(box(1.1, 0.12, 0.12), black, -3.45, 3.75, 0).rotation.z = -0.35;
mesh(box(0.9, 0.45, 0.5), black, -3.1, 3.95, 0).rotation.z = -0.35;
mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), -3.1, 3.55, 0.2);

/* ---------- orange cube character ---------- */
const ORANGE = 0xFF5A1F;
const ORANGE_MAT = () => std(ORANGE, { emissive: 0x4a1606 });
const cube = new THREE.Group();
cube.position.set(-1.0, 1.2, 0.35);
scene.add(cube);
mesh(box(1.6, 1.3, 1.3), ORANGE_MAT(), 0, 1.0, 0, cube);
[-0.55, -0.18, 0.18, 0.55].forEach((x) => mesh(box(0.32, 0.36, 0.9), std(ORANGE), x, 0.18, 0, cube));
mesh(box(0.14, 0.32, 0.05), std(0x111111), -0.3, 1.05, 0.67, cube);
mesh(box(0.14, 0.32, 0.05), std(0x111111), 0.3, 1.05, 0.67, cube);
mesh(box(0.22, 0.2, 0.02), std(0xd4451a), -0.55, 0.7, 0.67, cube);
const orb = mesh(new THREE.SphereGeometry(0.14, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffe08a }), 0, 2.45, 0.2, cube);

/* ---------- man in blue shirt ---------- */
const SKIN = 0xE8B88A, SHIRT = 0x2A3FB0, SHIRT_EM = 0x0a1a5c, PANTS = 0x2a2b3d, HAIR = 0x4a2e1a;
const man = new THREE.Group();
man.position.set(2.9, -2.5, 0.6);
man.rotation.y = -0.25;
scene.add(man);
mesh(box(0.42, 1.8, 0.5), std(PANTS), -0.26, 0.9, 0, man);
mesh(box(0.42, 1.8, 0.5), std(PANTS), 0.26, 0.9, 0, man);
mesh(box(1.2, 1.6, 0.72), std(SHIRT, { emissive: SHIRT_EM }), 0, 2.6, 0, man);
mesh(box(0.38, 1.5, 0.38), std(SHIRT, { emissive: SHIRT_EM }), -0.8, 2.5, 0, man);
mesh(box(0.4, 0.4, 0.4), std(SKIN), -0.8, 1.6, 0, man);
const rightArm = new THREE.Group();
rightArm.position.set(0.8, 3.3, 0);
man.add(rightArm);
mesh(box(0.38, 1.5, 0.38), std(SHIRT, { emissive: SHIRT_EM }), 0, -0.75, 0, rightArm);
mesh(box(0.4, 0.4, 0.4), std(SKIN), 0, -1.6, 0, rightArm);
mesh(box(0.9, 1.0, 0.9), std(SKIN), 0, 3.9, 0, man);
mesh(box(0.98, 0.36, 0.98), std(HAIR), 0, 4.47, 0, man);

/* ---------- subtitles ---------- */
// * = mot en orange
const SEG = [
  { s: 0.2,  e: 3.9,  t: "*Devis,* *relances,* *emails,* *factures…* encore tout à la main ?" },
  { s: 4.2,  e: 6.9,  t: "Voici ce que l'IA peut *prendre* *en* *charge*." },
  { s: 7.2,  e: 11.9, t: "*Devis* envoyés, relances à *J+3,* *J+7,* *J+14.* Sans oubli." },
  { s: 12.2, e: 16.9, t: "Emails *triés,* demandes *qualifiées,* brouillon de réponse *prêt.*" },
  { s: 17.2, e: 21.9, t: "Factures fournisseurs *pré-saisies,* impayés *relancés,* export mensuel *prêt.*" },
  { s: 22.2, e: 26.9, t: "Compte rendu, actions et mail de suivi, *dès* *la* *fin* de la réunion." },
  { s: 27.2, e: 31.9, t: "Dossier client *créé,* justificatifs *classés,* mail de bienvenue." },
  { s: 32.2, e: 36.9, t: "Un rapport *chaque* *semaine,* et une *alerte* dès qu'un indicateur dérive." },
  { s: 37.2, e: 40.9, t: "Rien de sensible ne part *sans* *votre* *accord.*" },
  { s: 41.2, e: 45.9, t: "*Trente* *minutes* d'échange pour cadrer votre besoin." },
];
const subEl = $('sub');
let curSeg = -2;
function parseWords(text) {
  return text.split(' ').filter(Boolean).map((tok) => ({ k: tok.includes('*'), w: tok.replace(/\*/g, '') }));
}
function subUpdate(t) {
  let idx = -1;
  for (let i = 0; i < SEG.length; i++) if (t >= SEG[i].s && t < SEG[i].e) { idx = i; break; }
  if (idx !== curSeg) {
    curSeg = idx;
    subEl.innerHTML = '';
    if (idx >= 0) for (const w of parseWords(SEG[idx].t)) {
      const s = document.createElement('span');
      s.textContent = w.w;
      if (w.k) s.className = 'k';
      subEl.appendChild(s);
    }
  }
  if (idx < 0) { subEl.style.opacity = 0; return; }
  subEl.style.opacity = 1;
  const seg = SEG[idx], spans = subEl.children, n = spans.length;
  const step = Math.max(0.1, (seg.e - seg.s - 0.6) / n);
  for (let i = 0; i < n; i++) spans[i].classList.toggle('on', t >= seg.s + 0.05 + i * step);
}

/* ---------- UI helpers ---------- */
const setO = (id, v) => { $(id).style.opacity = v; };
const slide = (id, t, tin, dx = 0, dy = 0, dur = 0.5) => {
  const k = 1 - ss(tin, tin + dur, t);
  $(id).style.transform = `translate(${dx * k}px, ${dy * k}px)`;
};
const flight = (id, t, t0, t1, from, to) => {
  const k = ss(t0, t1, t);
  const el = $(id);
  el.style.opacity = t >= t0 - 0.05 && t <= t1 ? 1 : 0;
  el.style.left = lerp(from[0], to[0], k) + 'px';
  el.style.top = lerp(from[1], to[1], k) + 'px';
};
const BAR_TARGETS = [0.42, 0.58, 0.5, 0.66, 0.3, 0.74];
const hops = [[4.2, 0.9, 0.9], [8.6, 0.8, 0.7], [17.3, 0.7, 0.45], [35.0, 0.8, 0.6]];

/* ---------- frame renderer (appelé par l'enregistreur) ---------- */
window.renderAt = function renderAt(t) {
  // caméra : léger mouvement, recul final
  camera.position.set(0.35 * Math.sin(t * 0.3), 1, 22 + 2.5 * ss(41, 46, t));
  camera.lookAt(0, 1, 0);

  // lampe : s'allume à 4 s, s'adoucit en fin de vidéo
  lamp.intensity = (t < 4 ? 0 : 3.8 * ss(4.0, 4.6, t)) * (1 - 0.35 * ss(41, 46, t));

  // cube : sauts, petite révérence, orbe de statut
  let hy = 0;
  for (const [t0, d, h] of hops) if (t >= t0 && t <= t0 + d) hy = h * Math.sin(Math.PI * (t - t0) / d);
  cube.position.y = 1.2 + hy + 0.02 * Math.sin(t * 3);
  cube.rotation.x = (t >= 39 && t <= 39.7) ? 0.35 * Math.sin(Math.PI * (t - 39) / 0.7) : 0;
  orb.visible = t >= 5.0 && t <= 7.0;
  orb.position.y = 2.45 + 0.12 * Math.sin(t * 5);
  orb.scale.setScalar(1 + 0.15 * Math.sin(t * 8));

  // homme : se tourne vers le cube, lève le bras pour valider
  man.rotation.y = -0.25 + 0.35 * ss(5.0, 6.0, t);
  rightArm.rotation.z = -1.3 * (ss(37.6, 38.3, t) - ss(39.3, 40.0, t));

  // tiroir qui s'ouvre (documents)
  drawers[1].position.z = 0.6 * ss(27.5, 28.3, t) - 0.6 * ss(30.9, 31.6, t);

  drawCity(t);

  // S1 — boîte de réception
  setO('inbox', vis(t, 0.4, 3.9));
  slide('inbox', t, 0.4, 0, 40);

  // S3 — devis + frise de relances
  setO('card-devis', vis(t, 7.3, 11.9));
  slide('card-devis', t, 7.3, 300, 0, 0.6);
  setO('frise', vis(t, 8.0, 11.9));
  for (const [id, tt] of [['p3', 8.6], ['p7', 9.4], ['p14', 10.2]]) {
    $(id).style.opacity = ss(tt, tt + 0.25, t);
    $(id).className = 'pill' + (t >= tt + 0.25 ? ' hot' : '');
  }

  // S4 — tri des emails
  setO('bin1', vis(t, 12.3, 15.2));
  setO('bin2', vis(t, 12.3, 15.2));
  setO('bin3', vis(t, 12.3, 15.2));
  flight('env1', t, 13.0, 13.7, [475, 560], [165, 362]);
  flight('env2', t, 13.7, 14.4, [475, 560], [475, 362]);
  flight('env3', t, 14.4, 15.1, [475, 560], [785, 362]);
  setO('draft', vis(t, 15.3, 17.0));
  slide('draft', t, 15.3, 0, 40);

  // S5 — facture puis registre
  setO('invoice', vis(t, 17.3, 18.8));
  setO('registre', vis(t, 18.6, 22.0));
  $('r1').style.opacity = ss(19.0, 19.3, t);
  $('r2').style.opacity = ss(19.3, 19.6, t);
  $('r3').style.opacity = ss(19.6, 19.9, t);
  setO('imp', vis(t, 20.2, 21.0, 0.2));
  setO('rel', vis(t, 21.0, 22.0, 0.2));

  // S6 — compte rendu
  setO('note', vis(t, 22.6, 27.0));
  $('c1').textContent = t >= 23.2 ? '✓' : '';
  $('c2').textContent = t >= 23.6 ? '✓' : '';
  $('c3').textContent = t >= 24.0 ? '✓' : '';
  flight('mail', t, 25.0, 25.9, [480, 420], [930, 200]);

  // S7 — dossier client
  setO('folder', vis(t, 28.2, 31.0));
  $('d1').style.opacity = ss(28.6, 28.9, t);
  $('d2').style.opacity = ss(29.0, 29.3, t);
  $('d3').style.opacity = ss(29.4, 29.7, t);
  setO('welcome', vis(t, 30.3, 31.0, 0.2));

  // S8 — rapport hebdomadaire
  setO('report', vis(t, 32.5, 36.6));
  document.querySelectorAll('#report .bar').forEach((b, i) => {
    const k = ss(32.9 + i * 0.15, 33.9 + i * 0.15, t);
    b.style.height = (BAR_TARGETS[i] * 260 * k) + 'px';
  });
  setO('alert', vis(t, 35.2, 36.6, 0.25));

  // S9 — validation
  setO('btn', vis(t, 37.4, 41.0));
  const press = 1 - 0.06 * (ss(38.8, 38.95, t) - ss(39.0, 39.2, t));
  $('btn').style.transform = `scale(${press})`;
  setO('valide', vis(t, 39.1, 41.0, 0.25));
  const rk = ss(39.2, 40.6, t);
  $('ring').style.opacity = (t >= 39.2 && t <= 40.6) ? 0.9 * (1 - rk) : 0;
  $('ring').style.transform = `scale(${0.4 + 1.4 * rk})`;

  // S10 — fin
  setO('end', vis(t, 42.0, 46.5, 0.5));

  subUpdate(t);
  renderer.render(scene, camera);
};

document.fonts.load('800 70px BG').then(() => {
  window.renderAt(0);
  window.ready = true;
});
