
/* ================= personnages ================= */
const baker = makeMan({ shirt: 0xf4f1ea, apron: 0x2f7f86, hair: 0x5a3a22 }); K.add(baker.root); baker.root.position.set(1.0, 0, -4.4);
const cl = makeMan({ shirt: 0xe85d8a, apron: 0xe85d8a, hair: 0x6b3a1e, pants: 0x2b2f45 }); K.add(cl.root);
mk(RB(0.8, 1.0, 0.4, 0.25), M(0x6b3a1e), 0, 0.15, -0.62, cl.head, false); // queue de cheval
const by1 = makeMan({ shirt: 0x6a8f3a, apron: 0xf5efe3, hair: 0x1d1a22 }); by1.root.position.set(-7.4, 0, -1.0); K.add(by1.root);
const by2 = makeMan({ shirt: 0x8a5ad8, apron: 0xf5efe3, hair: 0xb8562a }); by2.root.position.set(4.6, 0, 1.0); K.add(by2.root);

// baguette tenue en main, sac en papier
const baguetteHand = mkBag(baker.arms[1].el, 0, -0.95, 0.25, 0, 0, 0, 1.0);
const bag = mk(RB(0.7, 0.9, 0.45, 0.04), M(0xe9d8b4), 0, -1.0, 0.3, baker.arms[1].el, false);
mkBag(bag, 0.15, 0.55, 0, 0, 0, 0.3, 0.9);

/* ================= trajectoire de la cliente ================= */
// [t, x, z] : entre à gauche, va au comptoir, sort en courant par la porte, revient
const WP = [[0, -6.4, 4.6], [3.0, -1.4, 0.6], [28.6, -1.4, 0.6], [30.4, -4.8, 0.2], [31.4, -4.8, -6.2], [33.2, -4.6, -12.0], [44.6, -4.6, -12.0], [48.0, -4.8, -6.2], [49.4, -4.8, 0.2], [51.0, -1.4, 0.6], [60, -1.4, 0.6]];
function cliPos(t) {
  let k = 0; while (k < WP.length - 2 && t >= WP[k + 1][0]) k++;
  const [t0, x0, z0] = WP[k], [t1, x1, z1] = WP[k + 1];
  const u = clamp01((t - t0) / (t1 - t0)), x = lerp(x0, x1, u), z = lerp(z0, z1, u);
  const dx = x1 - x0, dz = z1 - z0, moving = Math.hypot(dx, dz) > 0.01 && t >= t0 && t < t1;
  const ry = moving ? Math.atan2(dx, dz) : 0;
  return { x, z, ry, walk: moving ? 1 : 0, run: t >= 28.6 && t <= 33.2 };
}

/* ================= bâtons de jeu ================= */
const SPEAK = (a, b, t) => t >= a && t <= b;
function bakerArms(t) {
  let aL = null, aR = null, mood = 0.3, brow = 0;
  if (SPEAK(9.4, 13.2, t)) { aL = { s: -0.6, e: -1.0 }; aR = { s: -0.6, e: -1.0 }; brow = 0.6; }
  if (SPEAK(18.8, 25.6, t)) { aR = { s: -1.5, e: -0.25 }; aL = { s: 0.1, e: -0.2 }; mood = 0.8; }
  if (SPEAK(25.6, 29.2, t)) { aR = { s: -0.7, e: -1.1 }; mood = 0.5; }
  if (SPEAK(35.8, 38.9, t)) { aL = { s: -0.6, e: -1.0 }; aR = { s: -0.6, e: -1.0 }; brow = -0.5; mood = 0.5; }
  if (SPEAK(49.5, 56.5, t)) { aR = { s: -1.2, e: -0.1 }; mood = 0.6; }
  return { aL, aR, mood, brow };
}
function clArms(t) {
  if (SPEAK(50, 56.5, t)) return { aL: { s: -1.2, e: -0.2 }, aR: null };
  return { aL: null, aR: null };
}

/* ================= caméra ================= */
const SH = {
  WIDE: { p0: [0.4, 3.8, 14.0], p1: [0.2, 3.9, 13.5], t0: [0.0, 2.6, -3.6], t1: [0.0, 2.6, -3.6], f: 48 },
  CU_CLI: { p0: [-1.4, 2.6, 7.6], p1: [-1.4, 2.7, 7.2], t0: [-1.4, 3.5, 0.6], t1: [-1.4, 3.5, 0.6], f: 50 },
  CU_BAKER: { p0: [1.0, 2.9, 3.4], p1: [1.0, 3.0, 3.0], t0: [1.0, 3.7, -4.4], t1: [1.0, 3.7, -4.4], f: 50 },
  CLOCK: { p0: [1.0, 4.2, 6.0], p1: [1.2, 4.3, 5.6], t0: [4.5, 6.0, -6.6], t1: [4.5, 6.0, -6.6], f: 40 },
  BREAD: { p0: [1.6, 3.3, 2.8], p1: [1.6, 3.2, 2.5], t0: [1.7, 3.7, -4.4], t1: [1.7, 3.7, -4.4], f: 46 },
  BAKER_BAG: { p0: [0.4, 3.0, 5.6], p1: [0.2, 3.0, 5.2], t0: [0.8, 3.3, -4.2], t1: [0.8, 3.3, -4.2], f: 52 },
  STREET_RUN: { p0: [-7.6, 3.4, 6.8], p1: [-7.6, 3.4, 6.8], follow: true, f: 44 },
  STREET: { p0: [2.0, 2.6, -24.0], p1: [1.8, 2.6, -23.5], t0: [-3.5, 1.9, -10.0], t1: [-3.5, 1.9, -10.0], f: 50 },
  TRAIN: { p0: [0, 2.8, -30], p1: [0, 2.8, -30], t0: [0, 2.8, -15.5], t1: [0, 2.8, -15.5], f: 50 },
  LAST: { p0: [0.2, 3.0, 7.4], p1: [0.2, 3.0, 7.4], t0: [-0.4, 3.3, -2.6], t1: [-0.4, 3.3, -2.6], f: 50 },
};
const CUTS = [[0, 'WIDE'], [6.1, 'CU_CLI'], [9.3, 'CU_BAKER'], [13.4, 'CU_CLI'], [15, 'CLOCK'], [18.7, 'BREAD'], [25.0, 'CU_CLI'], [26, 'BAKER_BAG'],
  [29.1, 'STREET_RUN'], [34, 'STREET'], [35.7, 'CU_BAKER'], [39, 'TRAIN'], [44.8, 'WIDE'], [50, 'LAST'], [56.5, 'WIDE']];
for (const [t, n] of CUTS) if (t > 0) ev(t, 'cut');
function shotAt(t) {
  let i = 0; for (let k = 0; k < CUTS.length; k++) if (t >= CUTS[k][0]) i = k;
  const t0 = CUTS[i][0], t1 = i + 1 < CUTS.length ? CUTS[i + 1][0] : END;
  return { name: CUTS[i][1], u: clamp01((t - t0) / Math.max(0.1, t1 - t0)), t0 };
}
function placeCamera(t) {
  const { name, u } = shotAt(t), s = SH[name], k = u * u * (3 - 2 * u) * 0.6 + u * 0.4;
  const v = (a, b) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const p = v(s.p0, s.p1);
  const tg = s.follow ? [cl.root.position.x, 2.6, cl.root.position.z] : v(s.t0, s.t1);
  camera.position.set(p[0] + 0.04 * Math.sin(t * 1.3), p[1] + 0.03 * Math.sin(t * 1.7 + 1), p[2]);
  camera.lookAt(tg[0] + 0.03 * Math.sin(t * 0.9), tg[1] + 0.03 * Math.sin(t * 1.1), tg[2]);
  camera.fov = s.f + 0.5 * Math.sin(t * 0.5); camera.updateProjectionMatrix();
  camera.setViewOffset(W, H, 0, 150, W, H);
}

/* ================= sous-titres, bandeau, étiquettes ================= */
// « *mot* » = mot en jaune. Découpage en groupes, répartis à égalité sur la durée de la réplique.
const CH = [
  ['LUNDI, 7 H 58.', 'IL RESTE *UNE* BAGUETTE.', 'ET UNE CLIENTE *TRÈS PRESSÉE*.'],
  ['UNE BAGUETTE, *VITE* !', 'MON TRAIN PART DANS *3 MINUTES* !'],
  ['DANS 3 MINUTES ?', 'MME LEBRUN, C\'EST *LE MÊME TRAIN* DEPUIS 3 ANS.'],
  ['CETTE FOIS *C\'EST VRAI* !'],
  ['TOUTE LA BOULANGERIE', 'REGARDE LA PENDULE.', 'PERSONNE NE *BOUGE*.'],
  ['BON. ELLE EST *TIÈDE*,', '*DORÉE*, *CROUSTILLANTE*.', 'POUR LE TRAIN...', 'OU POUR LA MANGER ?'],
  ['POUR LE *TRAIN* !'],
  ['TRÈS BIEN. UN SAC *EN PAPIER*.', 'POUR *L\'ÉCOLOGIE*.'],
  ['LE SAC EST *TROP PETIT*.', 'LA BAGUETTE *DÉPASSE*.', 'ELLE PART *EN COURANT*.'],
  ['LE TRAIN, IL *PART PAS* !'],
  ['LE TRAIN DE *8 H 04*.', 'IL VIENT DE PARTIR.', '*REVENEZ DEMAIN*.'],
];
const fmt = (s) => s.split('*').map((p, i) => (i % 2 ? `<span class="y">${p}</span>` : p)).join('');
function subAnim(t) {
  let html = '';
  for (let i = 0; i < L.length; i++) {
    if (t < S(i) - 0.02 || t > E(i) + 0.15) continue;
    const ch = CH[i], n = ch.length;
    const k = Math.max(0, Math.min(n - 1, Math.floor((t - S(i)) / ((E(i) - S(i)) / n))));
    html = fmt(ch[k]);
  }
  const el = $('sub'); el.innerHTML = html; el.style.opacity = html ? 1 : 0;
}
function fade(t, a, b) { return clamp01(Math.min((t - a) / 0.25, (b - t) / 0.25)); }
const pill = (id, txt, css) => { const d = document.createElement('div'); d.id = id; d.style.cssText = css; d.innerHTML = txt; $('tags').appendChild(d); return d; };
const tBaker = pill('tBaker', '3 ANS !', 'position:absolute;left:620px;top:520px;opacity:0;background:#ff4b3a;color:#fff;font:900 56px "NU",sans-serif;padding:10px 30px;border-radius:40px;box-shadow:0 8px 0 rgba(0,0,0,.35)');
const tRun = pill('tRun', 'EN COURANT !', 'position:absolute;left:0;right:0;text-align:center;top:520px;opacity:0;font:900 74px "NU",sans-serif;color:#ff4b3a;text-shadow:0 5px 0 rgba(0,0,0,.45),0 0 14px rgba(0,0,0,.8)');
const tLend = pill('tLend', 'LE LENDEMAIN', 'position:absolute;left:120px;right:120px;top:440px;opacity:0;text-align:center;background:#fbf6e6;color:#17141f;font:900 80px "NU",sans-serif;padding:28px 0;border-radius:18px;box-shadow:0 14px 36px rgba(0,0,0,.5);letter-spacing:1px');
const tEnd = pill('tEnd', 'DEMAIN, 7 H 58', 'position:absolute;left:120px;right:120px;top:440px;opacity:0;text-align:center;background:#ffd23a;color:#17141f;font:900 84px "NU",sans-serif;padding:26px 0;border-radius:18px;box-shadow:0 14px 36px rgba(0,0,0,.5)');
function hudAnim(t) {
  const h = $('hud');
  const txt = t < 39 ? '7 H 58 · BOULANGERIE' : t < 46 ? '8 H 04 · LE TRAIN' : '7 H 58 · LENDEMAIN';
  h.innerHTML = txt; h.classList.toggle('red', t >= 29.2 && t < 34);
  h.style.opacity = clamp01(Math.min(t / 0.5, (END - t) / 0.4)) * 0.97;
}

/* ================= rendu d'une image ================= */
window.renderAt = function renderAt(t) {
  // horloge : 7 h 58 → 8 h 04 pendant le train, puis « demain » 7 h 58
  const mins = t < 39 ? 478 + t * (6 / 39) : t < 46 ? 484 : 478;
  hourH.rotation.z = -(mins / 720) * Math.PI * 2; minH.rotation.z = -((mins % 60) / 60) * Math.PI * 2;

  // cliente
  const c = cliPos(t);
  cl.root.position.set(c.x, 0, c.z); cl.root.rotation.y = c.ry;
  const ca = clArms(t);
  const mood = SPEAK(6.2, 9.1, t) ? 0.2 : SPEAK(13.5, 14.8, t) ? 0.8 : SPEAK(34, 35.6, t) ? -0.6 : 0.1;
  poseMan(cl, { st: 1, t, walk: c.walk, ph: t * (c.run ? 14 : 8), mood, brow: SPEAK(6.2, 9.1, t) ? 0.8 : 0, scare: SPEAK(34, 35.6, t) ? 0.7 : 0, lean: c.run ? 0.3 : 0, aL: ca.aL, aR: ca.aR });

  // boulanger
  const ba = bakerArms(t);
  poseMan(baker, { st: 1, t, mood: ba.mood, brow: ba.brow, aL: ba.aL, aR: ba.aR });

  // figurants : regardent la pendule pendant le « personne ne bouge »
  const look = SPEAK(15, 18.8, t) ? 0.7 : 0;
  poseMan(by1, { st: 1, t, mood: 0.2, turn: look });
  poseMan(by2, { st: 1, t, mood: -0.2, turn: -look * 0.6 });

  // accessoires : baguette en main au moment du « tiède », sac passé à la cliente à 29 s
  baguetteHand.visible = (t >= 18.8 && t < 25.8) || t >= 49.5;
  bag.visible = t >= 25.6;
  if (t >= 29.2) { if (bag.parent !== cl.arms[0].el) { cl.arms[0].el.add(bag); bag.position.set(0, -1.0, 0.3); } }
  else if (bag.parent !== baker.arms[1].el) { baker.arms[1].el.add(bag); bag.position.set(0, -1.0, 0.3); }

  // train qui passe de gauche à droite entre 39,5 s et 46 s
  train.position.x = lerp(-22, 22, clamp01((t - 39.5) / 6.5));
  train.visible = t >= 39 && t < 46.5;

  placeCamera(t);
  subAnim(t); hudAnim(t);

  // étiquettes
  tBaker.style.opacity = fade(t, 9.4, 13.2);
  tRun.style.opacity = fade(t, 29.2, 34.0);
  tLend.style.opacity = fade(t, 44.8, 50.2);
  tEnd.style.opacity = fade(t, 56.6, 60.0);

  composer.render();
};

// sons : pas, porte, tintements, train
for (let t = 0.2; t < 3; t += 0.38) ev(t, 'pas');
for (let t = 28.7; t < 33.3; t += 0.3) ev(t, 'pas');
for (let t = 45; t < 51; t += 0.42) ev(t, 'pas');
ev(9.4, 'pop'); ev(15.0, 'clic'); ev(18.9, 'ding'); ev(25.8, 'impact'); ev(29.3, 'porte'); ev(29.6, 'swoosh');
ev(34.0, 'alerte'); ev(39.4, 'montee'); ev(40.5, 'whoosh'); ev(44.8, 'pop'); ev(45.0, 'succes'); ev(56.8, 'carillon');

document.fonts.load('900 58px NU').then(() => { window.renderAt(0); window.ready = true; });
