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
