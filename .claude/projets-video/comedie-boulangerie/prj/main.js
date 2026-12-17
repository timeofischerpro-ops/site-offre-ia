// « Allô la boulangerie » — comédie de 60 s : une baguette, une cliente pressée, un train de 8 h 04.
// Tout dépend de t seulement (rendu image par image).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { lerp, clamp01, pulse, $ } from 'lib3d';

const TL = await (await fetch('timeline.json')).json();
const FPS = 30, END = 60;
window.VIDEO = { duree: END, fps: FPS };
const L = TL.lines.map((x) => ({ start: x.debut, end: x.fin, who: x.qui, text: x.texte }));
const S = (i) => L[i].start, E = (i) => L[i].end;
const EV = []; const ev = (t, n, v = null) => EV.push([+t.toFixed(2), n, v]); window.EVENTS = EV;

/* ================= rendu ================= */
const W = 1080, H = 1920;
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('stage').prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x221e3a);
const camera = new THREE.PerspectiveCamera(48, W / H, 0.1, 300);
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.18, 0.5, 0.92));
composer.addPass(new OutputPass());

/* ================= aides ================= */
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, ...o });
const geoCache = new Map();
const RB = (w, h, d, r = 0.08) => {
  const k = [w, h, d, r].join(); if (geoCache.has(k)) return geoCache.get(k);
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)); geoCache.set(k, g); return g;
};
const mk = (geo, m, x, y, z, parent = scene, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; };
const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false });
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (draw) draw(g, w, h);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return { c, g, tx };
}
const K = new THREE.Group(); scene.add(K);

/* ================= lumières ================= */
const hemi = new THREE.HemisphereLight(0xbfc8ff, 0x8a6a50, 1.2); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffe2bf, 1.5); key.position.set(-5, 11, 12); key.target.position.set(0, 2, -4); scene.add(key, key.target);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
const lampL = new THREE.PointLight(0xffc98a, 30, 26, 1.4); lampL.position.set(0.5, 7.0, -3); scene.add(lampL);
const streetL = new THREE.PointLight(0x7fa6ff, 22, 22, 1.5); streetL.position.set(-3, 4.5, -10); scene.add(streetL);

/* ================= boulangerie ================= */
// baguettes (capsules dorées)
const baguetteMat = M(0xd89a4c, { roughness: 0.6 });
function mkBag(parent, x, y, z, rx = 0, ry = 0, rz = 0, len = 1.2) {
  const g = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, len, 4, 10), baguetteMat);
  g.position.set(x, y, z); g.rotation.set(rx, ry, rz); g.castShadow = true; parent.add(g); return g;
}
{
  const tiles = canvas(512, 512, (g) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#e9d6b6' : '#c8a980'; g.fillRect(x * 64, y * 64, 64, 64); }
  });
  tiles.tx.wrapS = tiles.tx.wrapT = THREE.RepeatWrapping; tiles.tx.repeat.set(6, 5);
  mk(new THREE.PlaneGeometry(40, 30), M(0xffffff, { map: tiles.tx, roughness: 0.45 }), 0, 0, -8, K, false).rotation.x = -Math.PI / 2;
  mk(new THREE.PlaneGeometry(40, 30), M(0xd9ccb8), 0, 10, -8, K, false).rotation.x = Math.PI / 2;
  const WALL = M(0xefe3cd), TEAL = M(0x2f7f86, { roughness: 0.9 });
  // mur du fond (z = -7) avec ouverture de porte x -6→0, hauteur 0→6,6
  mk(RB(4, 10, 0.5, 0.05), WALL, -8, 5, -7, K);
  mk(RB(6, 3.4, 0.5, 0.05), WALL, -3, 8.3, -7, K);
  mk(RB(10, 10, 0.5, 0.05), WALL, 5, 5, -7, K);
  mk(RB(0.4, 10, 16, 0.05), WALL, -10.2, 5, 0.5, K); mk(RB(0.4, 10, 16, 0.05), WALL, 10.2, 5, 0.5, K);
  mk(RB(20, 1.6, 0.2, 0.04), TEAL, 0, 0.8, -6.9, K, false);
  // enseigne
  const sign = canvas(512, 128, (g) => { g.fillStyle = '#d83b2b'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#fff6e0'; g.font = '900 74px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BOULANGERIE', 256, 66); });
  mk(RB(7, 1.7, 0.2, 0.05), new THREE.MeshBasicMaterial({ map: sign.tx, toneMapped: false }), -3, 6.6, -6.7, K, false);
  // étagères du fond, à droite
  for (const y of [3.5, 4.9]) {
    mk(RB(6.2, 0.14, 0.9, 0.03), M(0xb98f62), 4.6, y, -6.5, K);
    for (let i = 0; i < 6; i++) mkBag(K, 1.8 + i * 0.95, y + 0.16, -6.5, 0, 0, Math.PI / 2, 1.0);
  }
  // horloge murale
  // comptoir
  mk(RB(8.6, 2.2, 2.2, 0.06), M(0xc9a276, { roughness: 0.55 }), 0.7, 1.1, -2.4, K);
  mk(RB(8.8, 0.2, 2.5, 0.05), M(0xf1ece2, { roughness: 0.25 }), 0.7, 2.3, -2.4, K);
  for (let i = 0; i < 5; i++) mkBag(K, -1.8 + i * 0.9, 2.6, -2.5, 0, 0, Math.PI / 2, 1.0);
  // suspension
  mk(new THREE.CylinderGeometry(0.02, 0.02, 2.2, 6), M(0x222222), 0.5, 8.4, -3, K, false);
  mk(new THREE.SphereGeometry(0.5, 16, 12), glow(2, 1.6, 1.0), 0.5, 7.2, -3, K, false);
}
// horloge : aiguilles pivotantes
const clockG = new THREE.Group(); clockG.position.set(4.5, 6.6, -6.6); K.add(clockG);
mk(new THREE.CylinderGeometry(1.05, 1.05, 0.16, 36), M(0xfbf7ee), 0, 0, 0, clockG).rotation.x = Math.PI / 2;
mk(new THREE.TorusGeometry(1.05, 0.09, 8, 40), M(0x3a2a1e), 0, 0, 0.09, clockG);
const hourH = new THREE.Group(), minH = new THREE.Group(); hourH.position.z = minH.position.z = 0.12; clockG.add(hourH, minH);
mk(RB(0.12, 0.6, 0.06, 0.03), M(0x1c1a24), 0, 0.27, 0, hourH, false);
mk(RB(0.09, 0.92, 0.06, 0.03), M(0x1c1a24), 0, 0.4, 0, minH, false);

/* ================= rue et train (derrière la porte) ================= */
mk(new THREE.PlaneGeometry(60, 40), M(0x3c3e4c), 0, 0, -27, K, false).rotation.x = -Math.PI / 2;
for (const x of [-9, 9]) {
  mk(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), M(0x2a2a30), x, 2.1, -11, K);
  mk(new THREE.SphereGeometry(0.35, 12, 10), glow(2.2, 1.8, 0.9), x, 4.4, -11, K, false);
}
const train = new THREE.Group(); K.add(train); train.position.set(-44, 0, -15.5);
for (const c of [{ x: 5.2, col: 0xd0342c }, { x: 0, col: 0x2f7f86 }, { x: -5.2, col: 0xf2b234 }]) {
  mk(RB(4.6, 3.4, 3.0, 0.35), M(c.col, { roughness: 0.5 }), c.x, 2.6, 0, train);
  for (let w = -1.6; w <= 1.7; w += 1.6) mk(RB(1.1, 1.0, 0.1, 0.04), glow(0.9, 1.1, 1.6), c.x + w, 3.1, 1.52, train, false);
  for (let w = -1.6; w <= 1.7; w += 1.6) mk(RB(1.1, 1.0, 0.1, 0.04), glow(0.9, 1.1, 1.6), c.x + w, 3.1, -1.52, train, false);
}
mk(new THREE.SphereGeometry(0.35, 12, 10), glow(3, 2.8, 1.8), 7.6, 2.2, 1.4, train, false);
const streetLightT = new THREE.PointLight(0xffe2a0, 10, 12, 1.6); streetLightT.position.set(0, 3, -17); scene.add(streetLightT);

/* ================= personnages et accessoires ================= */
function makeMan({ shirt = 0x3b6fd8, skin = 0xf0c09a, hair = 0x3a2616, pants = 0x2b2f45, apron = 0xe8412f } = {}) {
  const root = new THREE.Group(), hip = new THREE.Group(); root.add(hip);
  const legs = [-0.3, 0.3].map((sx) => {
    const th = new THREE.Group(); th.position.set(sx, 0, 0); hip.add(th);
    mk(RB(0.5, 1.15, 0.55, 0.22), M(pants), 0, -0.5, 0, th);
    const kn = new THREE.Group(); kn.position.set(0, -1.0, 0); th.add(kn);
    mk(RB(0.46, 1.15, 0.5, 0.2), M(pants), 0, -0.5, 0, kn); mk(RB(0.56, 0.26, 0.95, 0.12), M(0x1c1a24), 0, -1.05, 0.18, kn);
    return { th, kn };
  });
  const torso = new THREE.Group(); torso.position.y = 0.1; hip.add(torso);
  mk(RB(1.4, 1.8, 0.88, 0.34), M(shirt), 0, 0.9, 0, torso);
  mk(RB(0.95, 1.0, 0.08, 0.08), M(apron), 0, 0.7, 0.45, torso, false);
  mk(RB(0.5, 0.22, 0.1, 0.04), M(0xf5efe3), 0, 1.7, 0.4, torso, false);
  const head = new THREE.Group(); head.position.set(0, 2.1, 0); torso.add(head);
  mk(RB(1.05, 1.12, 1.0, 0.42), M(skin, { roughness: 0.6 }), 0, 0.38, 0, head);
  mk(RB(1.12, 0.5, 1.06, 0.26), M(hair), 0, 0.82, -0.04, head); mk(RB(1.1, 0.6, 0.4, 0.2), M(hair), 0, 0.5, -0.4, head);
  const eyes = [-0.25, 0.25].map((x) => mk(RB(0.13, 0.2, 0.06, 0.04), M(0x15131c, { roughness: 0.3 }), x, 0.44, 0.5, head, false));
  const brows = [-0.25, 0.25].map((x) => { const b = new THREE.Group(); b.position.set(x, 0.66, 0.5); head.add(b); mk(RB(0.28, 0.07, 0.05, 0.02), M(hair), 0, 0, 0, b, false); return b; });
  const mouth = mk(RB(0.3, 0.07, 0.05, 0.03), M(0x8a2e2e), 0, 0.14, 0.5, head, false);
  const arcM = mk(new THREE.TorusGeometry(0.16, 0.035, 6, 14, Math.PI), M(0x8a2e2e), 0, 0.22, 0.5, head, false);
  const open = mk(RB(0.26, 0.24, 0.05, 0.1), M(0x4a1212), 0, 0.12, 0.505, head, false); open.visible = false;
  mk(RB(0.14, 0.2, 0.1, 0.05), M(skin), 0, 0.3, 0.52, head, false);
  const arm = (side) => {
    const sh = new THREE.Group(); sh.position.set(0.88 * side, 1.58, 0); torso.add(sh);
    mk(RB(0.36, 0.95, 0.38, 0.17), M(shirt), 0, -0.42, 0, sh);
    const el = new THREE.Group(); el.position.set(0, -0.82, 0); sh.add(el);
    mk(RB(0.32, 0.9, 0.34, 0.15), M(shirt), 0, -0.42, 0, el); mk(new THREE.SphereGeometry(0.2, 14, 10), M(skin), 0, -0.92, 0, el);
    return { sh, el };
  };
  return { root, hip, legs, torso, head, eyes, brows, mouth, arcM, open, arms: [arm(-1), arm(1)] };
}
// mood : -1 inquiet, 0 neutre, 1 sourire ; scare : bouche ouverte
function poseMan(m, o) {
  const { st = 1, t = 0, walk = 0, ph = 0, mood = 0, brow = 0, scare = 0, turn = 0, lean = 0, aL = null, aR = null } = o;
  m.hip.position.y = lerp(1.38, 2.3, st) + 0.06 * Math.abs(Math.sin(ph)) * (walk > 0.5 ? 1 : 0);
  for (let i = 0; i < 2; i++) {
    const s = Math.sin(ph + i * Math.PI) * 0.75 * walk;
    m.legs[i].th.rotation.x = -Math.PI / 2 * (1 - st) + s; m.legs[i].kn.rotation.x = Math.PI / 2 * (1 - st) + Math.max(0, -s) * 0.9 * walk;
  }
  m.torso.rotation.x = 0.04 * Math.sin(t * 1.9) + lean + 0.12 * walk; m.torso.rotation.z = 0.04 * Math.sin(ph) * walk;
  m.head.rotation.y = turn + 0.05 * Math.sin(t * 0.8); m.head.rotation.x = 0.03 * Math.sin(t * 1.5);
  const am = Math.abs(mood) > 0.25 && !scare; m.arcM.visible = am; m.mouth.visible = !am && !scare; m.open.visible = scare > 0;
  m.arcM.rotation.z = mood > 0 ? Math.PI : 0; m.arcM.position.y = mood > 0 ? 0.27 : 0.1; m.arcM.scale.setScalar(0.7 + 0.5 * Math.abs(mood));
  m.open.scale.set(1, 0.7 + 0.5 * Math.sin(t * 10) * 0.2 + scare * 0.4, 1);
  for (let i = 0; i < 2; i++) { m.brows[i].rotation.z = (i ? 1 : -1) * 0.4 * brow; m.brows[i].position.y = 0.66 + 0.05 * Math.abs(brow); }
  const b = 1 - 0.92 * pulse((t + 1.3) % 3.7, 0, 0.14); for (const e of m.eyes) e.scale.y = b;
  const A = [aL, aR];
  for (let i = 0; i < 2; i++) {
    const a = A[i] || { s: 0.08 + Math.sin(ph + i * Math.PI + 1.5) * 0.5 * walk, e: -0.1, z: 0 };
    m.arms[i].sh.rotation.x = a.s; m.arms[i].el.rotation.x = a.e; m.arms[i].sh.rotation.z = (i ? -1 : 1) * (0.05 + (a.z || 0));
  }
}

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
