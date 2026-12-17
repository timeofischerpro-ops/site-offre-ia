// « Feu de poêle : les deux erreurs et le bon réflexe » — récit à la 2e personne, compte à rebours, rembobinage.
// Décor : cuisine du soir. Flammes en sprites additifs + lumière dynamique. Tout dépend de t seulement.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ss, lerp, rng, clamp01, pulse, $ } from 'lib3d';

const TL = await (await fetch('timeline.json')).json();
const ENV = await (await fetch('env.json')).json();
const FPS = 30, END = TL.duree;
window.VIDEO = { duree: END, fps: FPS };
const L = TL.lines;
const S = (i) => L[i].start, E = (i) => L[i].end;
const Wt = (i, w, f = 0.5) => { const m = (L[i].mots || []).find((x) => x[0].replace(/^[-']+/, '') === w); return m ? m[1] : S(i) + f * (E(i) - S(i)); };
const backOut = (x) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
const EV = []; const ev = (t, n, v) => EV.push([+t.toFixed(2), n, v]); window.EVENTS = EV;

/* ================= rendu ================= */
const W = 1080, H = 1920;
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.2;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('stage').prepend(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0a14);
const camera = new THREE.PerspectiveCamera(48, W / H, 0.1, 300);
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.32, 0.6, 0.9); composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uGl: { value: 0 }, uFl: { value: 0 }, uRed: { value: 0 }, uWarm: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uT, uGl, uFl, uRed, uWarm; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv; vec2 c0 = uv - .5;
      float ab = .0018 + .014 * uGl + .004 * uRed;
      uv.x += uGl * .03 * sin(uv.y * 40. + uT * 60.) * step(.5, h(vec2(floor(uv.y*30.), floor(uT*30.))));
      vec3 col;
      col.r = texture2D(tDiffuse, uv + c0 * ab).r; col.g = texture2D(tDiffuse, uv).g; col.b = texture2D(tDiffuse, uv - c0 * ab).b;
      float l = dot(col, vec3(.299,.587,.114));
      col = mix(vec3(l), col, 1.1);
      col += vec3(-.012,.004,.02) * (1.-l);
      col *= mix(vec3(1.), vec3(1.08,1.0,.9), smoothstep(.3,1.,l) * (.6 + uWarm));
      float d = length(c0 * vec2(1., 1.25));
      col *= mix(1., .5, smoothstep(.28,.8,d));
      col = mix(col, col * vec3(1.2,.75,.68), uRed * smoothstep(.25,.8,d) * .6);
      float n = h(floor(vUv * vec2(1080.,1920.) / 1.4) + floor(uT * 30.) * 7.13);
      col += (n - .5) * .045;
      col = mix(col, vec3(1.,.92,.8), uFl);
      gl_FragColor = vec4(col, 1.); }`,
});
composer.addPass(grade);

/* ================= aides ================= */
const M = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, ...o });
const geoCache = new Map();
const RB = (w, h, d, r = 0.08) => {
  const k = [w, h, d, r].join(); if (geoCache.has(k)) return geoCache.get(k);
  const g = new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001)); geoCache.set(k, g); return g;
};
const mk = (geo, m, x, y, z, parent = scene, cast = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; parent.add(o); return o; };
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (draw) draw(g, w, h);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 8; return { c, g, tx };
}
const K = new THREE.Group(); scene.add(K);

/* ================= lumières ================= */
const hemi = new THREE.HemisphereLight(0x9fb2ee, 0x7a5a48, 1.15); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffdcb4, 1.7); key.position.set(-6, 11, 12); key.target.position.set(0, 2, -4); scene.add(key, key.target);
key.castShadow = true; key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 50 }); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.03;
const lampL = new THREE.PointLight(0xffc98a, 34, 26, 1.4); lampL.position.set(0, 9.0, -2); scene.add(lampL);
const rimL = new THREE.DirectionalLight(0x7d9bff, 0.55); rimL.position.set(8, 5, -8); scene.add(rimL);

/* ================= cuisine ================= */
const BACK = -7, CEIL = 10, CT = 2.4; // plan de travail à 2,4
const STOVE = new THREE.Vector3(0.5, CT + 0.12, -5.9);
{
  const tiles = canvas(512, 512, (g) => {
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 2 ? '#ecdcc6' : '#cdb89b'; g.fillRect(x * 64, y * 64, 64, 64); }
    g.strokeStyle = 'rgba(80,60,40,.35)'; g.lineWidth = 2; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, 512); g.moveTo(0, i * 64); g.lineTo(512, i * 64); g.stroke(); }
  });
  tiles.tx.wrapS = tiles.tx.wrapT = THREE.RepeatWrapping; tiles.tx.repeat.set(7, 5);
  mk(new THREE.PlaneGeometry(40, 28), M(0xffffff, { map: tiles.tx, roughness: 0.38 }), 0, 0, -1, K, false).rotation.x = -Math.PI / 2;
  mk(new THREE.PlaneGeometry(40, 28), M(0xcfc6b8), 0, CEIL, -1, K, false).rotation.x = Math.PI / 2;
  const sub = canvas(512, 256, (g) => {
    g.fillStyle = '#f2eee6'; g.fillRect(0, 0, 512, 256);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const ox = y % 2 ? 32 : 0; g.fillStyle = '#fbf8f1'; g.fillRect(x * 64 + ox + 2, y * 32 + 2, 60, 28); }
  });
  sub.tx.wrapS = sub.tx.wrapT = THREE.RepeatWrapping; sub.tx.repeat.set(4, 1);
  const paint = M(0x2f7f86, { roughness: 0.9 });
  // mur du fond : ouverture fenêtre x 2.3→5.5, y 4.2→7.8 ; ouverture porte x -9.6→-7.0, y 0→6.4
  mk(new THREE.PlaneGeometry(40, 3.0), M(0xffffff, { map: sub.tx, roughness: 0.3 }), 0, CT + 1.5, BACK + 0.01, K, false);
  mk(RB(23.4, 4.6, 0.4, 0.02), paint, 1.4 - 4.3 + 0.0 + 4.3 - 0.4, 7.7, BACK, K); // bandeau haut (large)
  mk(RB(14, 2.4, 0.4, 0.02), M(0xd8cfc0), 1.0, 1.2, BACK - 0.2, K);
  mk(RB(8, 3.2, 0.4, 0.02), paint, 4, 8.4, BACK, K, false);
  // fenêtre (cadre + dehors)
  const fm = M(0xefe9dc, { roughness: 0.5 });
  mk(RB(3.6, 0.2, 0.5, 0.05), fm, 3.9, 4.1, BACK + 0.05, K); mk(RB(3.6, 0.2, 0.5, 0.05), fm, 3.9, 7.9, BACK + 0.05, K);
  mk(RB(0.2, 3.8, 0.5, 0.05), fm, 2.2, 6.0, BACK + 0.05, K); mk(RB(0.2, 3.8, 0.5, 0.05), fm, 5.6, 6.0, BACK + 0.05, K); mk(RB(0.12, 3.8, 0.4, 0.04), fm, 3.9, 6.0, BACK + 0.05, K);
  const sky = canvas(8, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#16204a'); gr.addColorStop(0.6, '#5a4a8c'); gr.addColorStop(1, '#e58f6e'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
  mk(new THREE.PlaneGeometry(10, 6), new THREE.MeshBasicMaterial({ map: sky.tx, toneMapped: false }), 3.9, 6.0, BACK - 3, K, false);
  { const R = rng(3), c = canvas(512, 128, (g) => { g.fillStyle = '#1b1636'; for (let x = 0; x < 512;) { const bw = 20 + R() * 40, bh = 20 + R() * 80; g.fillRect(x, 128 - bh, bw, bh); for (let yy = 128 - bh + 8; yy < 120; yy += 12) for (let xx = x + 4; xx < x + bw - 6; xx += 10) if (R() < 0.35) { g.fillStyle = '#ffd08a'; g.fillRect(xx, yy, 4, 6); g.fillStyle = '#1b1636'; } x += bw + 3; } });
    mk(new THREE.PlaneGeometry(10, 2.5), new THREE.MeshBasicMaterial({ map: c.tx, transparent: true, toneMapped: false }), 3.9, 4.9, BACK - 2.9, K, false); }
  // côtés
  mk(new THREE.PlaneGeometry(30, 12), M(0xd9cdb9), -10.2, 5, -1, K, false).rotation.y = Math.PI / 2;
  mk(new THREE.PlaneGeometry(30, 12), M(0xd9cdb9), 10.2, 5, -1, K, false).rotation.y = -Math.PI / 2;
  // meubles bas, plan de travail
  const wood = M(0xc9a276, { roughness: 0.55 });
  mk(RB(14, 2.2, 2.2, 0.06), wood, 3.0, 1.1, -5.9, K);
  mk(RB(14.2, 0.2, 2.4, 0.05), M(0x3a3944, { roughness: 0.3 }), 3.0, CT - 0.1, -5.9, K);
  for (let i = 0; i < 7; i++) mk(RB(1.9, 1.8, 0.06, 0.03), M(0xb98f62), -3.4 + i * 2.0, 1.15, -4.78, K, false);
  for (let i = 0; i < 7; i++) mk(RB(0.5, 0.07, 0.07, 0.03), M(0x23212b), -3.4 + i * 2.0, 1.9, -4.72, K, false);
  // cuisinière : plaque + feux + manettes
  mk(RB(3.0, 0.1, 1.8, 0.05), M(0x15141a, { roughness: 0.2, metalness: 0.4 }), STOVE.x, CT + 0.05, STOVE.z, K);
  var burners = [];
  [[-0.75, 0.35], [0.75, 0.35], [-0.75, -0.4], [0.75, -0.4]].forEach(([dx, dz], i) => {
    const r = mk(new THREE.TorusGeometry(i === 1 ? 0.5 : 0.36, 0.05, 8, 24), M(0x2b2b33, { metalness: 0.6, roughness: 0.4 }), STOVE.x + dx, CT + 0.12, STOVE.z + dz, K, false); r.rotation.x = Math.PI / 2;
  });
  var gasRing = mk(new THREE.TorusGeometry(0.46, 0.05, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.3, 3), toneMapped: false }), STOVE.x + 0.75, CT + 0.16, STOVE.z + 0.35, K, false); gasRing.rotation.x = Math.PI / 2;
  var knobs = []; for (let i = 0; i < 4; i++) { const k = new THREE.Group(); k.position.set(STOVE.x - 1.2 + i * 0.8, CT + 0.07, STOVE.z + 1.0); K.add(k); mk(new THREE.CylinderGeometry(0.2, 0.22, 0.18, 14), M(0x8c8c96, { metalness: 0.7, roughness: 0.3 }), 0, 0.09, 0, k); mk(RB(0.06, 0.04, 0.3, 0.01), M(0xe8412f), 0, 0.19, -0.05, k, false); knobs.push(k); }
  // hotte
  mk(RB(3.8, 0.8, 2.2, 0.1), M(0x8f95a0, { metalness: 0.7, roughness: 0.3 }), STOVE.x, 7.2, -6.0, K);
  mk(RB(1.5, 3.2, 1.3, 0.08), M(0x8f95a0, { metalness: 0.7, roughness: 0.3 }), STOVE.x, 8.9, -6.3, K);
  // placards hauts + étagère à crochets + frigo + porte
  mk(RB(6.4, 2.6, 1.3, 0.06), M(0xf0e9da), -5.2, 7.4, -6.35, K); mk(RB(4.4, 2.6, 1.3, 0.06), M(0xf0e9da), 8.0, 7.4, -6.35, K);
  mk(RB(3.4, 0.1, 0.16, 0.03), M(0x23212b), -1.6, 5.7, -6.85, K);
  mk(RB(2.8, 6.6, 2.5, 0.12), M(0xdbe3ea, { roughness: 0.3, metalness: 0.2 }), -5.6, 3.3, -5.7, K); mk(RB(0.12, 2.0, 0.12, 0.04), M(0x8c8c96), -4.2, 3.6, -4.35, K, false);
  const dm = M(0xa9754a, { roughness: 0.6 });
  mk(RB(0.4, 6.8, 0.4, 0.04), dm, -9.8, 3.4, BACK, K); mk(RB(0.4, 6.8, 0.4, 0.04), dm, -7.0, 3.4, BACK, K); mk(RB(3.2, 0.4, 0.4, 0.04), dm, -8.4, 6.6, BACK, K);
  mk(new THREE.PlaneGeometry(2.6, 6.3), new THREE.MeshBasicMaterial({ color: 0x1a1426 }), -8.4, 3.15, BACK - 0.6, K, false);
  // table + chaise (avant-plan gauche)
  mk(RB(3.6, 0.2, 2.2, 0.08), M(0xe9c590), -3.4, 2.3, 0.2, K); for (const [x, z] of [[-4.9, -0.7], [-1.9, -0.7], [-4.9, 1.1], [-1.9, 1.1]]) mk(RB(0.22, 2.2, 0.22, 0.05), M(0x6a4a30), x, 1.1, z, K);
  mk(RB(1.3, 0.2, 1.3, 0.1), M(0xe8412f), -3.4, 1.4, 2.5, K); for (const [x, z] of [[-3.9, 2.0], [-2.9, 2.0], [-3.9, 3.0], [-2.9, 3.0]]) mk(RB(0.14, 1.4, 0.14, 0.04), M(0x6a4a30), x, 0.7, z, K);
  mk(RB(1.3, 1.4, 0.14, 0.08), M(0xe8412f), -3.4, 2.3, 3.0, K);
  // objets de plan de travail
  mk(new THREE.CylinderGeometry(0.38, 0.32, 0.5, 14), M(0xf4eee2), -2.6, CT + 0.25, -6.0, K); mk(new THREE.CylinderGeometry(0.34, 0.34, 0.8, 12), M(0x3d6fd1), -3.4, CT + 0.4, -6.2, K);
  mk(new THREE.SphereGeometry(0.28, 12, 10), M(0xe8412f), 5.9, CT + 0.3, -5.4, K); mk(new THREE.SphereGeometry(0.28, 12, 10), M(0xf0b429), 6.3, CT + 0.28, -5.6, K);
  // horloge murale
  var clockG = new THREE.Group(); clockG.position.set(-1.6, 8.6, BACK + 0.25); K.add(clockG);
  mk(new THREE.CylinderGeometry(0.9, 0.9, 0.12, 36), M(0x23212b), 0, 0, 0, clockG).rotation.x = Math.PI / 2;
  const cf = canvas(256, 256, (g) => { g.fillStyle = '#f7f1e4'; g.beginPath(); g.arc(128, 128, 120, 0, 7); g.fill(); g.fillStyle = '#23212b'; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; g.save(); g.translate(128 + Math.sin(a) * 104, 128 - Math.cos(a) * 104); g.rotate(a); g.fillRect(-4, -11, 8, 22); g.restore(); } });
  const cfm = new THREE.Mesh(new THREE.CircleGeometry(0.8, 36), new THREE.MeshBasicMaterial({ map: cf.tx })); cfm.position.z = 0.07; clockG.add(cfm);
  var hH = new THREE.Group(), mH = new THREE.Group(); hH.position.z = 0.1; mH.position.z = 0.12; clockG.add(hH, mH);
  mk(RB(0.08, 0.46, 0.03, 0.01), M(0x23212b), 0, 0.2, 0, hH, false); mk(RB(0.06, 0.68, 0.03, 0.01), M(0xe8412f), 0, 0.3, 0, mH, false);
  hH.rotation.z = -(8 / 12) * 6.283; mH.rotation.z = 0;
}

/* ---------- rideaux ---------- */
const curtains = [];
{
  const cm = M(0xf0c060, { roughness: 0.9 });
  mk(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), M(0x23212b), 3.9, 7.95, BACK + 0.25, K, false).rotation.z = Math.PI / 2;
  for (let side = 0; side < 2; side++) for (let i = 0; i < 4; i++) {
    const x = side === 0 ? 2.3 + i * 0.28 : 5.5 - i * 0.28, h = 4.4 + (i % 2) * 0.15;
    const m = mk(RB(0.3, h, 0.18, 0.09), cm.clone(), x, 7.85 - h / 2, BACK + 0.35 + (i % 2) * 0.05, K); m.userData = { side, h }; curtains.push(m);
  }
}

/* ================= le bonhomme ================= */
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
const man = makeMan(); K.add(man.root);
const man2 = makeMan({ shirt: 0x3b6fd8 }); K.add(man2.root); // assis à la table à la fin
// téléphone dans la main droite
const phone = new THREE.Group(); man.arms[1].el.add(phone); phone.position.set(0, -1.0, 0.12);
mk(RB(0.5, 0.86, 0.07, 0.05), M(0x15131c), 0, 0, 0, phone, false); mk(new THREE.PlaneGeometry(0.4, 0.74), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.7, 2.2), toneMapped: false }), 0, 0, 0.04, phone, false); phone.rotation.x = -0.7;

/* ================= poêle, couvercle, verre ================= */
const pan = new THREE.Group(); K.add(pan);
{
  const dark = M(0x1d1c22, { roughness: 0.4, metalness: 0.5 });
  mk(new THREE.CylinderGeometry(0.98, 0.84, 0.3, 28), dark, 0, 0.15, 0, pan);
  mk(new THREE.CylinderGeometry(0.88, 0.88, 0.02, 28), M(0x7a4a12, { roughness: 0.2, metalness: 0.2, emissive: 0x2a1204 }), 0, 0.27, 0, pan, false);
  mk(RB(1.9, 0.14, 0.24, 0.06), M(0x15141a), 1.7, 0.27, 0, pan); mk(RB(0.5, 0.2, 0.28, 0.08), M(0xe8412f), 2.5, 0.27, 0, pan);
}
const panHeat = M(0xff5a1a, { transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const panGlow = mk(new THREE.CylinderGeometry(1.0, 0.86, 0.31, 28), panHeat, 0, 0.15, 0, pan, false);
const lid = new THREE.Group(); K.add(lid);
{
  const st = M(0xb7bcc6, { metalness: 0.8, roughness: 0.25 });
  mk(new THREE.CylinderGeometry(1.04, 1.04, 0.12, 30), st, 0, 0, 0, lid); mk(new THREE.SphereGeometry(0.34, 14, 10), st, 0, 0.18, 0, lid); mk(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 8), M(0x23212b), 0, 0.12, 0, lid);
}
const hookPos = new THREE.Vector3(-1.8, 4.9, -6.8);
const lidRing = mk(new THREE.TorusGeometry(1.25, 0.05, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.4, 1.2), transparent: true, opacity: 0, toneMapped: false }), hookPos.x, hookPos.y, hookPos.z + 0.2, K, false);
for (const dx of [-0.6, 0.6]) mk(RB(0.5, 0.06, 0.06, 0.02), M(0x23212b), hookPos.x + dx * 1.2, 5.45, -6.82, K, false);
mk(RB(0.16, 1.0, 0.1, 0.04), M(0x8c8c96, { metalness: 0.7 }), -3.2, 5.0, -6.82, K, false); mk(new THREE.SphereGeometry(0.3, 10, 8), M(0x8c8c96, { metalness: 0.7 }), -3.2, 4.3, -6.82, K, false);
const glass = new THREE.Group(); K.add(glass);
mk(new THREE.CylinderGeometry(0.34, 0.28, 0.8, 14), M(0xbfe6ff, { transparent: true, opacity: 0.55, roughness: 0.1 }), 0, 0, 0, glass, false);
mk(new THREE.CylinderGeometry(0.3, 0.26, 0.55, 14), M(0x56b4ff, { transparent: true, opacity: 0.8, emissive: 0x0b3a6a }), 0, -0.1, 0, glass, false);

/* ================= flammes, fumée, étincelles ================= */
const flameTex = canvas(128, 256, (g) => {
  const gr = g.createRadialGradient(64, 190, 6, 64, 150, 120); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,.75)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(64, 4); g.bezierCurveTo(100, 80, 126, 150, 108, 205); g.bezierCurveTo(98, 245, 30, 245, 20, 205); g.bezierCurveTo(2, 150, 28, 80, 64, 4); g.fill();
}).tx;
const sparkTex = canvas(32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,240,180,1)'); r.addColorStop(1, 'rgba(255,160,60,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }).tx;
const smokeTex = canvas(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(70,66,74,.9)'); r.addColorStop(1, 'rgba(70,66,74,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }).tx;
const FCOL = [new THREE.Color(1.15, 0.15, 0.03), new THREE.Color(1.5, 0.55, 0.1), new THREE.Color(1.5, 1.2, 0.5)];
const FH = [2.0, 1.5, 0.95];
function makeFire(parent, n = 12, seed = 1, withLight = true) {
  const g = new THREE.Group(); parent.add(g); const R = rng(seed), sp = [], ss2 = [];
  for (let i = 0; i < n; i++) {
    const layer = i % 3, m = new THREE.SpriteMaterial({ map: flameTex, color: FCOL[layer], blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const s = new THREE.Sprite(m); s.center.set(0.5, 0.06); g.add(s); sp.push({ s, ph: R() * 6.28, ox: (R() - 0.5) * 1.3, oz: (R() - 0.5) * 0.9, layer, sp: 4 + R() * 5, k: 0.75 + R() * 0.5 });
  }
  for (let i = 0; i < 8; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); g.add(s); ss2.push({ s, ph: R(), ox: (R() - 0.5) * 1.4, sp: 0.4 + R() * 0.6 }); }
  const light = withLight ? new THREE.PointLight(0xff7a2a, 0, 22, 1.5) : null; if (light) { light.position.y = 1.0; g.add(light); }
  return {
    g, update(t, level, lean = 0) {
      g.visible = level > 0.02;
      if (!g.visible) { if (light) light.intensity = 0; return; }
      for (const f of sp) {
        const fl = 0.78 + 0.22 * Math.sin(t * f.sp + f.ph) + 0.08 * Math.sin(t * f.sp * 2.7 + f.ph * 3), h = FH[f.layer] * level * fl * f.k, w = h * 0.5 * (1 + 0.1 * level);
        f.s.scale.set(w, h, 1); f.s.position.set(f.ox * Math.min(level, 1.6) * 0.6 + lean * h * 0.25, 0, f.oz * Math.min(level, 1.6) * 0.6);
        f.s.material.opacity = clamp01(level * 1.1) / (1 + 0.55 * Math.max(0, level - 1));
      }
      for (const k of ss2) { const u = (t * k.sp + k.ph) % 1; k.s.position.set(k.ox * 0.7 + lean * u * 1.5 + 0.3 * Math.sin(t * 3 + k.ph * 9) * u, 0.4 + u * (1.4 + level * 1.8), 0.2 * Math.sin(k.ph * 20)); k.s.scale.setScalar(0.12 + 0.1 * (1 - u)); k.s.material.opacity = clamp01(level) * (1 - u); }
      if (light) light.intensity = Math.min(1, level) * 22 * (0.82 + 0.18 * Math.sin(t * 23) * Math.sin(t * 13.7)) + Math.max(0, level - 1) * 12;
    },
  };
}
function makeSmoke(parent, n = 10, seed = 2) {
  const g = new THREE.Group(); parent.add(g); const R = rng(seed), a = [];
  for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 })); g.add(s); a.push({ s, ph: R(), ox: (R() - 0.5) * 0.8, sp: 0.18 + R() * 0.15 }); }
  return { g, update(t, amount, h = 3) { for (const k of a) { const u = (t * k.sp + k.ph) % 1; k.s.position.set(k.ox + 0.7 * u * Math.sin(k.ph * 10 + t * 0.7), 0.5 + u * h, 0.3 * Math.sin(k.ph * 7)); k.s.scale.setScalar(0.7 + u * 2.0); k.s.material.opacity = clamp01(amount) * 0.45 * Math.sin(u * Math.PI); } } };
}
const panFire = makeFire(pan, 12, 1); panFire.g.position.set(0, 0.28, 0);
const curtFireA = makeFire(K, 10, 5, true), curtFireB = makeFire(K, 10, 6, false);
curtFireA.g.position.set(2.8, 3.9, BACK + 0.9); curtFireB.g.position.set(2.7, 5.7, BACK + 0.9);
const patches = []; for (let i = 0; i < 8; i++) { const f = makeFire(K, 6, 20 + i, i < 3); patches.push(f); }
const smoke = makeSmoke(pan, 10, 4), smokeC = makeSmoke(K, 8, 7); smokeC.g.position.set(2.8, 6.8, BACK + 1);
const fireball = new THREE.Sprite(new THREE.SpriteMaterial({ map: flameTex, color: new THREE.Color(1.7, 0.75, 0.15), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); fireball.center.set(0.5, 0.5); K.add(fireball); fireball.visible = false;
const burst = []; for (let i = 0; i < 16; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: sparkTex, color: i % 2 ? new THREE.Color(0.7, 1.4, 2.6) : new THREE.Color(2.4, 1.3, 0.3), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); K.add(s); burst.push({ s, a: i / 16 * 6.283, v: 2 + (i % 5) * 0.9 }); }
const steamS = []; for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0 })); K.add(s); steamS.push(s); }

/* ================= accessoires de fin (A/B) ================= */
const propA = new THREE.Group(); propA.position.set(-1.0, CT, -4.6); propA.scale.setScalar(1.7); K.add(propA);
mk(RB(1.9, 0.22, 0.5, 0.08), M(0xf1efe8), 0, 0.11, 0, propA); for (let i = 0; i < 4; i++) { mk(RB(0.28, 0.04, 0.2, 0.02), M(0x23212b), -0.6 + i * 0.4, 0.23, 0, propA, false); }
mk(RB(0.16, 0.16, 0.7, 0.05), M(0xf1efe8), 1.1, 0.1, 0.2, propA); mk(RB(0.4, 0.4, 0.3, 0.1), M(0xe8412f), 1.35, 0.2, 0.8, propA);
const heatA = mk(new THREE.SphereGeometry(0.5, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.9, 0.2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 0.1, 0.4, 0.1, propA, false);
const smokeA = makeSmoke(propA, 6, 9); smokeA.g.position.set(0.6, 0.3, 0);
const propB = new THREE.Group(); propB.position.set(2.6, CT, -4.6); propB.scale.setScalar(1.7); K.add(propB);
mk(new THREE.CylinderGeometry(0.5, 0.55, 0.3, 20), M(0x8c8c96, { metalness: 0.7, roughness: 0.3 }), 0, 0.15, 0, propB); mk(new THREE.CylinderGeometry(0.28, 0.28, 0.14, 16), M(0x23212b), 0, 0.37, 0, propB); mk(RB(0.1, 0.06, 0.5, 0.02), M(0xe8412f), 0, 0.46, 0, propB, false);
const gasS = []; for (let i = 0; i < 6; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: new THREE.Color(0.5, 2.0, 1.0), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })); propB.add(s); gasS.push({ s, ph: i / 6 }); }

/* ================= caméra ================= */
const SH = {
  WIDE: { p0: [0.9, 4.3, 13.6], p1: [0.7, 4.1, 11.8], t0: [0.4, 3.6, -5.5], t1: [0.4, 3.7, -5.5], f: 46 },
  CU_MAN: { p0: [3.2, 5.0, 1.8], p1: [2.6, 4.9, 0.6], t0: [-1.2, 4.4, -4.0], t1: [-1.3, 4.4, -4.0], f: 36 },
  CU_PAN: { p0: [3.6, 4.9, 2.6], p1: [2.8, 4.5, 1.2], t0: [0.4, 3.5, -5.9], t1: [0.4, 3.6, -5.9], f: 40 },
  WIDE2: { p0: [1.8, 3.9, 11.0], p1: [1.4, 4.4, 9.2], t0: [1.2, 4.0, -5.5], t1: [1.2, 4.3, -5.5], f: 48 },
  THROW: { p0: [-0.4, 4.3, 5.2], p1: [-0.1, 4.3, 4.0], t0: [-0.4, 3.9, -5.0], t1: [-0.3, 3.9, -5.0], f: 46 },
  EXPL: { p0: [1.2, 4.6, 10.8], p1: [1.2, 4.8, 9.6], t0: [1.0, 4.6, -5.5], t1: [1.0, 4.8, -5.5], f: 52 },
  FIRE_W: { p0: [2.4, 5.2, 9.4], p1: [1.8, 5.4, 8.2], t0: [2.0, 5.2, -5.2], t1: [2.0, 5.2, -5.2], f: 52 },
  W3: { p0: [0.2, 4.0, 10.6], p1: [-0.3, 3.9, 9.2], t0: [-1.5, 3.6, -4.5], t1: [-1.5, 3.6, -4.5], f: 48 },
  RUN: { fo0: [3.6, 1.0, 9.6], fo1: [2.8, 0.8, 8.6], ft: [-2.0, 3.2, 0], f: 48 },
  DOOR: { fo0: [3.6, 1.0, 8.4], fo1: [2.8, 0.9, 7.4], ft: [-1.6, 3.2, 0], f: 46 },
  DOOR2: { p0: [-5.2, 4.2, 1.6], p1: [-6.2, 4.2, 0.2], t0: [-8.2, 3.8, -6.0], t1: [-8.2, 3.8, -6.0], f: 42 },
  FLOORF: { p0: [-2.4, 4.0, 9.4], p1: [-3.4, 3.8, 8.4], t0: [-7.0, 3.0, -4.6], t1: [-7.0, 3.0, -4.6], f: 50 },
  WIDE_G: { p0: [1.0, 4.2, 12.4], p1: [0.8, 4.0, 10.8], t0: [0.4, 3.6, -5.5], t1: [0.4, 3.6, -5.5], f: 46 },
  KNOB: { p0: [1.2, 3.5, 0.6], p1: [0.8, 3.4, -0.5], t0: [0.5, 2.8, -5.4], t1: [0.5, 2.8, -5.4], f: 38 },
  FETCH: { p0: [-0.2, 4.6, 3.2], p1: [-0.6, 4.6, 2.0], t0: [-1.0, 4.5, -5.6], t1: [-0.8, 4.4, -5.6], f: 42 },
  LIDON: { p0: [2.0, 4.1, 0.6], p1: [1.4, 4.0, -0.6], t0: [0.5, 3.4, -5.9], t1: [0.5, 3.4, -5.9], f: 38 },
  DIES: { p0: [0.0, 4.6, 8.8], p1: [0.4, 4.2, 7.0], t0: [0.6, 3.8, -5.5], t1: [0.6, 3.7, -5.5], f: 44 },
  LIDCU: { p0: [1.8, 4.2, -0.6], p1: [1.4, 4.0, -1.4], t0: [0.5, 3.3, -5.9], t1: [0.5, 3.3, -5.9], f: 34 },
  COOL: { p0: [1.2, 3.9, 11.4], p1: [0.8, 3.8, 10.0], t0: [0.5, 3.6, -5.5], t1: [0.5, 3.6, -5.5], f: 46 },
  EXIT: { fo0: [3.8, 0.9, 9.0], fo1: [2.8, 0.8, 8.0], ft: [-2.0, 3.2, 0], f: 48 },
  CLOSE: { p0: [-5.4, 4.2, 0.6], p1: [-6.4, 4.2, -0.6], t0: [-8.3, 3.7, -6.3], t1: [-8.3, 3.7, -6.3], f: 40 },
  LIDHOOK: { p0: [1.8, 4.9, 6.2], p1: [0.6, 4.9, 5.0], t0: [-1.8, 4.5, -6.8], t1: [-1.8, 4.5, -6.8], f: 40 },
  TABLE: { p0: [-0.2, 3.9, 12.0], p1: [-1.0, 3.8, 11.0], t0: [-3.4, 2.7, 2.5], t1: [-3.4, 2.7, 2.5], f: 42 },
  POLL: { p0: [0.6, 4.2, 6.2], p1: [0.7, 4.3, 7.4], t0: [0.6, 3.5, -5.2], t1: [0.6, 3.6, -5.2], f: 44 },
};
const T_DOUSE = Wt(3, 'dessus'), T_EXP = T_DOUSE + 0.12;
const T_RW1 = S(5) - 0.22, T_RW2 = S(7) - 0.25, T_GRAB = Wt(5, 'attraper'), T_FIRE0 = Wt(1, 'feu') - 0.45;
const T_KNOB = Wt(7, 'coupes'), T_LID0 = Wt(8, 'prends'), T_LIDON = Wt(8, 'sur'), T_LAND = Wt(8, 'poêle') + 0.25;
const T_EXIT = Wt(11, 'sors') - 0.5, T_DOORCL = Wt(11, 'fermes') - 0.2;
const CUTS = [
  [0, 'WIDE'], [Wt(0, 'téléphone') - 0.15, 'CU_MAN'], [Wt(1, 'la', 0.5) + 0.0 - 0.0 + 0.0, 'CU_PAN'], [S(2) - 0.05, 'WIDE2'], [S(3) - 0.1, 'THROW'], [T_EXP + 0.05, 'EXPL'], [S(4) + 0.55, 'FIRE_W'],
  [T_RW1 + 0.25, 'W3'], [T_GRAB - 0.35, 'RUN'], [Wt(5, 'courir') - 0.1, 'DOOR'], [Wt(6, 'mains') - 0.2, 'FLOORF'], [S(7) - 0.05, 'WIDE_G'], [T_KNOB - 0.45, 'KNOB'], [T_LID0 - 0.5, 'FETCH'], [T_LIDON - 0.55, 'LIDON'],
  [S(9) - 0.05, 'DIES'], [Wt(9, 'soulèves') - 0.7, 'LIDCU'], [S(10) - 0.05, 'COOL'], [S(11) - 0.05, 'EXIT'], [T_DOORCL - 0.55, 'CLOSE'], [S(12) - 0.05, 'DOOR2'], [S(13) - 0.05, 'LIDHOOK'], [S(14) - 0.05, 'TABLE'], [S(15) - 0.05, 'POLL'],
];
// la 2e coupe du plan 1 : au mot « la poêle »
CUTS[2][0] = Wt(1, 'poêle') - 0.35;
for (const c of CUTS) if (c[0] > 0) ev(c[0] - 0.04, 'cut');
function shotAt(t) {
  let i = 0; for (let k = 0; k < CUTS.length; k++) if (t >= CUTS[k][0]) i = k;
  const t0 = CUTS[i][0], t1 = i + 1 < CUTS.length ? CUTS[i + 1][0] : END;
  return { name: CUTS[i][1], u: clamp01((t - t0) / Math.max(0.1, t1 - t0)), t0 };
}
let shakeAmt = 0; const MP = { x: 0, z: 0 };
function placeCamera(t) {
  const { name, u, t0 } = shotAt(t), s = SH[name], k = u * u * (3 - 2 * u) * 0.6 + u * 0.4;
  const v = (a, b) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  let p, tg;
  if (s.fo0) { const o = v(s.fo0, s.fo1); p = [MP.x + o[0], 3.9 + (o[1] - 0.9), MP.z + o[2]]; tg = [MP.x + s.ft[0], s.ft[1], MP.z + s.ft[2]]; }
  else { p = v(s.p0, s.p1); tg = v(s.t0, s.t1); }
  const sh = Math.exp(-(t - t0) * 9) * 0.1 + shakeAmt;
  camera.position.set(p[0] + 0.045 * Math.sin(t * 1.3) + sh * Math.sin(t * 90), p[1] + 0.035 * Math.sin(t * 1.7 + 1) + sh * Math.cos(t * 77), p[2]);
  camera.lookAt(tg[0] + 0.03 * Math.sin(t * 0.9), tg[1] + 0.03 * Math.sin(t * 1.1), tg[2]);
  camera.fov = s.f + 0.6 * Math.sin(t * 0.5); camera.updateProjectionMatrix();
  camera.setViewOffset(W, H, 0, 150, W, H);
  return name;
}

/* ================= HTML : étiquettes, cartes, HUD, sous-titres ================= */
const tagEls = {};
function tag(id, txt, red) { const d = document.createElement('div'); d.className = 'tag' + (red ? ' red' : ''); d.id = id; d.innerHTML = `<b>${txt}</b><i></i>`; $('tags').appendChild(d); tagEls[id] = d; }
tag('tToi', 'TOI'); tag('tLid', 'TON COUVERCLE ?'); tag('tA', 'A'); tag('tB', 'B'); tag('tNo', 'NE PAS SOULEVER', true);
const V3 = new THREE.Vector3();
function tagAt(id, pos, tin, tout, t, scale = 1) {
  const el = tagEls[id], e = clamp01((t - tin) / 0.3), x = clamp01((t - tout) / 0.25);
  if (t < tin || x >= 1) { el.style.opacity = 0; return; }
  V3.copy(pos).project(camera); const sx = (V3.x * 0.5 + 0.5) * W, sy = (-V3.y * 0.5 + 0.5) * H;
  el.style.opacity = Math.min(1, e * 2.2) * (1 - x); el.style.left = sx + 'px'; el.style.top = sy + 'px';
  el.style.transform = `translate(-50%,-100%) scale(${(0.6 + 0.4 * backOut(e)) * scale * (1 - 0.25 * x)})`;
}
// cartes : [id, classe, icône, titre, valeur, entrée, sortie, bascule(t), valeur après bascule, haut(px)]
const NOTES = [
  ['n1', 'err', '!', 'RÉFLEXE N°1', 'JETER DE L\'EAU', S(3) - 0.05, T_RW1 - 0.1, Wt(3, 'erreur') - 0.08, 'ERREUR ✕', 350],
  ['n2', 'err', '!', 'RÉFLEXE N°2', 'COURIR AVEC LA POÊLE', S(5) - 0.05, T_RW2 - 0.12, Wt(5, 'erreur') - 0.08, 'ERREUR ✕', 350],
  ['nok', 'ok', '✓', 'LE BON RÉFLEXE', 'COUPER LA CHALEUR', S(7), S(9) - 0.2, T_LID0 - 0.1, 'POSER UN COUVERCLE', 350],
  ['nair', 'inf', 'i', 'SANS AIR', 'LE FEU S\'ÉTOUFFE', S(9), Wt(9, 'surtout') - 0.1, 1e9, '', 350],
  ['nno', 'err', '✕', 'SURTOUT', 'NE PAS LE SOULEVER', Wt(9, 'surtout') - 0.05, E(10) - 0.3, 1e9, '', 350],
  ['ncool', 'ok', '❄', 'ENSUITE', 'LAISSER REFROIDIR', Wt(10, 'refroidir') - 0.15, S(11) - 0.1, 1e9, '', 350],
  ['nsec', 'inf', '!', 'SI ÇA GROSSIT', 'SORTIR · FERMER · APPELER', S(11), S(12) - 0.1, 1e9, '', 350],
  ['n18', 'inf', '☎', 'SECOURS', '18  ·  112', Wt(12, 'dix') - 0.2, S(13) - 0.15, 1e9, '', 350],
  ['nA', 'ok', '✓', 'FEU D\'HUILE', 'ÉTOUFFER', Wt(13, 'étouffe') - 0.2, S(14) - 0.2, 1e9, '', 350],
  ['nB', 'err', '✕', 'FEU D\'HUILE', 'ARROSER', Wt(13, 'arrose') - 0.15, S(14) - 0.2, 1e9, '', 510],
];
$('notes').innerHTML = NOTES.map(([id, c, ic, k, v, , , , , top]) => `<div class="note ${c}" id="${id}" style="top:${top}px"><div class="ic">${ic}</div><div class="bd"><div class="k">${k}</div><div class="v sm">${v}</div></div></div>`).join('');
function noteAnim(spec, t) {
  const [id, , , , v0, tin, tout, tflip, v1] = spec, el = $(id), e = clamp01((t - tin) / 0.42), x = clamp01((t - tout) / 0.3);
  if (t < tin || x >= 1) { el.style.opacity = 0; return; }
  const flip = t >= tflip, sh = flip ? pulse(t, tflip, 0.35) : 0, v = el.querySelector('.v'), want = flip ? v1 : v0;
  if (v.textContent !== want) v.textContent = want;
  el.style.opacity = Math.min(1, e * 2.5) * (1 - x);
  el.style.transform = `translateY(${(1 - e) * -70 - 60 * x}px) scale(${(0.8 + 0.2 * backOut(e)) * (1 + 0.06 * sh)}) rotate(${Math.sin(t * 60) * 1.4 * sh}deg)`;
}
$('epi').innerHTML = `<span class="t">ÉPISODE 2 : TU CHOISIS ?</span><div class="c a"><b>A</b>UNE MULTIPRISE QUI CHAUFFE</div><div class="c b"><b>B</b>UNE ODEUR DE GAZ</div>`;
function popChild(el, t, tin) { const e = clamp01((t - tin) / 0.3); el.style.opacity = t < tin ? 0 : Math.min(1, e * 2.2); el.style.transform = `scale(${0.6 + 0.4 * backOut(e)})`; }
const gaugeEl = $('gauge');
gaugeEl.innerHTML = `<svg viewBox="0 0 170 170"><circle cx="85" cy="85" r="74" fill="rgba(8,8,16,.78)" stroke="rgba(255,255,255,.18)" stroke-width="10"/><circle id="garc" cx="85" cy="85" r="74" fill="none" stroke="#ff4b3a" stroke-width="10" stroke-linecap="round" transform="rotate(-90 85 85)" stroke-dasharray="0 465"/></svg><div class="n"><span id="gn">0</span><small>FEU %</small></div>`;
const garc = $('garc'), gn = $('gn');

/* ---------- niveau du feu (la « physique » de l'histoire) ---------- */
function panLevel(t) {
  if (t < T_FIRE0) return 0;
  let lv = 0.35 * ss(T_FIRE0, T_FIRE0 + 0.7, t) + 0.8 * ss(Wt(1, 'est') + 0.2, S(2) + 3.0, t);
  if (t >= T_EXP && t < T_RW1) lv = 1.15 + 1.45 * ss(T_EXP, T_EXP + 0.35, t) - 0.2 * ss(T_EXP + 1.5, T_EXP + 5, t);
  if (t >= T_RW1 && t < T_RW2) lv = 1.15 + 0.35 * ss(T_GRAB, T_GRAB + 0.8, t);
  if (t >= T_RW2) lv = 1.15 * (1 - ss(T_LAND, T_LAND + 1.9, t));
  return Math.max(0, lv);
}
function remaining(t) { // secondes avant les rideaux
  if (t < T_RW1) return 30 - 11 * ss(T_FIRE0 + 0.3, T_DOUSE, t);
  if (t < T_RW2) return 30 - 7 * ss(T_RW1 + 0.4, Wt(5, 'erreur'), t);
  return 30 - 5 * ss(T_RW2 + 0.4, T_KNOB, t);
}
const hudEl = $('hud'); let lastHud = '';
function hud(t) {
  const el = hudEl; let html, red = false;
  const fmt = (s) => `0:${String(Math.max(0, Math.round(s))).padStart(2, '0')}`;
  if (t < 0.4 || t >= S(13) - 0.1) { el.style.opacity = 0; return; }
  if (t < T_FIRE0) html = `<span class="dim">20 H 00</span><span>CUISINE · TOUT VA BIEN</span>`;
  else if (t < T_RW1) { if (t < T_EXP) { html = `<span class="dim">FEU</span><span>RIDEAUX DANS ${fmt(remaining(t))}</span>`; red = true; } else { html = `<span class="dim">FEU</span><span>✕ PIÈCE EN FEU</span>`; red = true; } }
  else if (t < T_RW2) { if (t < Wt(5, 'erreur') - 0.1) { html = `<span class="dim">FEU</span><span>RIDEAUX DANS ${fmt(remaining(t))}</span>`; } else html = `<span class="dim">FEU</span><span>✕ FLAMMES PARTOUT</span>`; red = true; }
  else if (t < T_KNOB) { html = `<span class="dim">FEU</span><span>RIDEAUX DANS ${fmt(remaining(t))}</span>`; red = true; }
  else if (t < T_LAND) { html = `<span class="dim">GAZ</span><span>✓ CHALEUR COUPÉE</span>`; }
  else if (t < Wt(9, 'éteint') + 0.9) html = `<span class="dim">COUVERCLE</span><span>ÉTOUFFEMENT…</span>`;
  else if (t < S(11)) html = `<span class="dim">FEU</span><span>✓ ÉTEINT</span>`;
  else html = `<span class="dim">SECOURS</span><span>18 · 112</span>`;
  if (html !== lastHud) { el.innerHTML = html; lastHud = html; }
  el.classList.toggle('red', red);
  const rw = (t >= T_RW1 - 0.1 && t < T_RW1 + 0.3) || (t >= T_RW2 - 0.1 && t < T_RW2 + 0.3);
  el.style.opacity = ss(0.4, 0.8, t) * (1 - ss(S(13) - 0.35, S(13) - 0.1, t)); el.style.transform = rw ? `translateX(${Math.sin(t * 90) * 8}px)` : 'none';
}
function gaugeAnim(t) {
  const lv = panLevel(t), on = t >= T_FIRE0 + 0.2 && t < S(10) - 0.2 && !(t > T_LAND + 2 && lv < 0.02);
  const pct = Math.round(clamp01(lv / 2.6) * 100);
  gaugeEl.style.opacity = on ? ss(T_FIRE0 + 0.2, T_FIRE0 + 0.5, t) * (1 - ss(S(10) - 0.5, S(10) - 0.2, t)) : 0;
  gn.textContent = pct; garc.setAttribute('stroke-dasharray', `${465 * pct / 100} 465`);
  garc.setAttribute('stroke', pct > 55 ? '#ff4b3a' : pct > 20 ? '#ffb02e' : '#3de283');
}

const CH = [
  [['IL EST [y|20 H]', 0], ['TU FAIS CHAUFFER', 4], ['DE L\'HUILE', 7], ['ET TON', 10], ['[y|TÉLÉPHONE]', 12], ['[y|VIBRE]', 13]],
  [['TU REGARDES', 0], ['L\'ÉCRAN', 2], ['[y|2 SECONDES]', 4], ['QUAND TU RELÈVES', 6], ['LA TÊTE', 9], ['LA POÊLE', 11], ['EST EN [r|FEU]', 13]],
  [['LES [r|FLAMMES]', 0], ['MONTENT', 2], ['DANS [y|30 SECONDES]', 3], ['ELLES TOUCHENT', 6], ['LES [r|RIDEAUX]', 8]],
  [['PREMIER RÉFLEXE', 0], ['JETER DE L\'EAU', 2], ['DESSUS', 6], ['[r|ERREUR]', 7]],
  [['L\'EAU COULE', 0], ['AU FOND', 3], ['ELLE [r|EXPLOSE]', 5], ['EN VAPEUR', 7], ['ET ENVOIE', 9], ['L\'HUILE [r|ENFLAMMÉE]', 12], ['DANS TOUTE', 15], ['LA PIÈCE', 17]],
  [['DEUXIÈME RÉFLEXE', 0], ['ATTRAPER', 2], ['LA POÊLE', 3], ['ET COURIR', 5], ['DEHORS', 7], ['DEUXIÈME [r|ERREUR]', 8]],
  [['TU TE [r|BRÛLES]', 0], ['LES MAINS', 3], ['TU EN RENVERSES', 5], ['PARTOUT', 8], ['ET LE [r|FEU]', 9], ['TE SUIT', 12]],
  [['LE [g|BON RÉFLEXE]', 0], ['D\'ABORD', 3], ['TU [g|COUPES]', 5], ['LA SOURCE', 7], ['DE CHALEUR', 9]],
  [['ENSUITE', 0], ['TU PRENDS', 1], ['UN [g|COUVERCLE]', 3], ['ET TU LE POSES', 5], ['[g|DOUCEMENT]', 9], ['SUR LA POÊLE', 10]],
  [['SANS [y|AIR]', 0], ['LE FEU S\'ÉTEINT', 2], ['TOUT SEUL', 6], ['ET SURTOUT', 8], ['TU NE LE', 10], ['[r|SOULÈVES PAS]', 13]],
  [['TU LAISSES', 0], ['[g|REFROIDIR]', 2], ['COMPLÈTEMENT', 3], ['TU NE TOUCHES', 4], ['À RIEN AVANT', 7]],
  [['ET SI ÇA GROSSIT', 0], ['TROP VITE', 4], ['TU [y|SORS]', 6], ['TU FERMES', 8], ['LA PORTE', 10], ['TU [y|APPELLES]', 12], ['LES SECOURS', 15]],
  [['LE [y|18]', 0], ['OU LE [y|112]', 3], ['TU NE JOUES PAS', 7], ['AU HÉROS', 11]],
  [['RETIENS ÇA', 0], ['UN FEU D\'HUILE', 2], ['ÇA [g|S\'ÉTOUFFE]', 6], ['ÇA NE', 9], ['S\'[r|ARROSE]', 11], ['[r|JAMAIS]', 13]],
  [['ALORS MAINTENANT', 0], ['REGARDE TA CUISINE', 2], ['EST-CE QUE TU SAIS', 5], ['OÙ EST TON', 10], ['[y|COUVERCLE ?]', 13]],
  [['[y|ÉPISODE 2]', 0], ['TU CHOISIS', 2], ['[y|A]', 4], ['UNE MULTIPRISE', 5], ['QUI CHAUFFE', 7], ['[y|B]', 9], ['UNE ODEUR', 10], ['DE GAZ', 12]],
];
const SUBS = [];
CH.forEach((chs, i) => {
  const m = L[i].mots;
  chs.forEach(([txt, wi], k) => {
    const mm = m[Math.min(wi, m.length - 1)], nx = chs[k + 1] ? m[Math.min(chs[k + 1][1], m.length - 1)] : null;
    const s = mm[1] - 0.04, e = nx ? nx[1] - 0.04 : E(i) + 0.3;
    SUBS.push({ s, e: Math.max(e, s + 0.25), html: txt.replace(/\[([ryg])\|([^\]]+)\]/g, '<span class="$1">$2</span>') });
  });
});
let lastSub = null;
function subAnim(t) {
  const el = $('sub'), s = SUBS.find((x) => t >= x.s && t < x.e);
  if (!s) { el.style.opacity = 0; return; }
  if (s !== lastSub) { el.innerHTML = s.html; lastSub = s; }
  const e = clamp01((t - s.s) / 0.11);
  el.style.opacity = 1; el.style.transform = `scale(${0.9 + 0.1 * backOut(e)}) translateY(${(1 - e) * 10}px)`;
}

/* ================= trajectoires du bonhomme ================= */
const P0 = { x: -1.35, z: -4.0, r: 1.05 };
const PATH_RUN = [[T_GRAB + 0.3, -1.35, -4.0, 1.05], [Wt(5, 'courir') + 0.1, -3.4, -2.6, 1.9], [Wt(5, 'dehors') + 0.3, -6.3, -3.4, 2.4], [Wt(5, 'dehors') + 1.0, -8.2, -5.7, 3.0]];
const PATH_EXIT = [[T_EXIT, -1.35, -4.0, 1.05], [T_EXIT + 0.7, -3.0, -3.8, 1.9], [T_EXIT + 1.7, -6.2, -3.6, 2.3], [T_EXIT + 2.4, -8.2, -5.6, 3.0], [T_EXIT + 3.1, -8.4, -8.0, 3.14]];
function pathPos(path, t) {
  if (t <= path[0][0]) return { x: path[0][1], z: path[0][2], r: path[0][3], mv: 0 };
  for (let i = 1; i < path.length; i++) if (t <= path[i][0]) { const a = path[i - 1], b = path[i], u = ss(a[0], b[0], t) * 0.0 + (t - a[0]) / (b[0] - a[0]); return { x: lerp(a[1], b[1], u), z: lerp(a[2], b[2], u), r: lerp(a[3], b[3], u), mv: 1 }; }
  const l = path[path.length - 1]; return { x: l[1], z: l[2], r: l[3], mv: 0 };
}
function manState(t) {
  if (t >= T_GRAB && t < T_RW2) { const p = pathPos(PATH_RUN, t); return { ...p, phase: 'run' }; }
  if (t >= T_EXIT) { const p = pathPos(PATH_EXIT, t); return { ...p, phase: 'exit' }; }
  const rec = pulse(t, T_EXP - 0.05, 0.9) * (t < T_RW1 ? 1 : 0);
  return { x: P0.x - 0.9 * rec * 1.0, z: P0.z + 0.2 * rec, r: P0.r, mv: 0, phase: 'stove', rec };
}
const armUp = { s: -2.4, e: -0.3, z: 0.5 };

/* ================= animation globale ================= */
const glitchEl = $('glitch'), rewEl = $('rew'), cnv = renderer.domElement;
const door = new THREE.Group(); door.position.set(-9.55, 0, BACK + 0.2); K.add(door);
mk(RB(2.4, 6.3, 0.22, 0.06), M(0xc58a52, { roughness: 0.6 }), 1.2, 3.15, 0, door); mk(new THREE.SphereGeometry(0.12, 10, 8), M(0xd8d8e0, { metalness: 0.8 }), 2.0, 3.1, 0.18, door, false);
for (const w of [0.7, 1.1]) mk(RB(0.04, 0.04, 0.04, 0.01), M(0x000000), 0, 0, 0, door, false);

window.renderAt = function renderAt(t) {
  const ms = manState(t); MP.x = ms.x; MP.z = ms.z;
  placeCamera(t);
  const lv = panLevel(t);

  /* --- poêle : attachée à la plaque ou à la main --- */
  const inHand = t >= T_GRAB && t < Wt(6, 'renverses') + 0.1 && t < T_RW2;
  const dropped = t >= Wt(6, 'renverses') + 0.1 && t < T_RW2;
  let panHeld = false;
  if (inHand) {
    const dir = ms.r, hx = ms.x + Math.sin(dir) * 1.0, hz = ms.z + Math.cos(dir) * 1.0;
    const u = ss(T_GRAB - 0.1, T_GRAB + 0.4, t); // soulevée
    pan.position.set(lerp(STOVE.x + 0.75 * 0 + 0.0, hx, u), lerp(STOVE.y, 3.0, u), lerp(STOVE.z + 0.35 * 0, hz, u));
    pan.rotation.set(0, ms.r - 1.5, 0.05 * Math.sin(t * 14) * ms.mv); panHeld = true;
  } else if (dropped) {
    const u = clamp01((t - (Wt(6, 'renverses') + 0.1)) / 0.35), x0 = -8.2, z0 = -5.7;
    pan.position.set(lerp(x0 + 0.9, -7.3, u), lerp(3.0, 0.31, u * u), lerp(z0 + 1, -4.4, u)); pan.rotation.set(0, 0.6, 0.25 * u);
  } else { pan.position.set(STOVE.x, STOVE.y, STOVE.z + 0.35); pan.rotation.set(0, 0, 0); pan.position.x = STOVE.x + 0.0; }
  // le brûleur se trouve sous la poêle : poêle sur le feu avant la saisie
  if (!inHand && !dropped) pan.position.set(STOVE.x + 0.0, STOVE.y, STOVE.z + 0.35);
  const lean = inHand ? -ms.mv * 0.9 : 0;
  const lvPan = dropped ? lv * 0.55 : lv;
  panFire.update(t, lvPan, lean);
  panHeat.opacity = (lvPan > 0 ? 0.03 : 0) + (t >= T_LAND ? 0.22 * (1 - ss(T_LAND, T_LAND + 14, t)) * (t < S(11) ? 1 : 0.2) : 0);
  if (t >= T_RW2 && t < T_LAND) panHeat.opacity = 0.04;
  smoke.update(t, clamp01(t >= T_LAND ? (1 - ss(S(10), S(10) + 3, t)) * 1.0 : (lv > 0.5 ? 0.6 : 0)) * (t >= T_FIRE0 ? 1 : 0), 3.2);

  /* --- gaz : anneau bleu, éteint à la manette --- */
  const gasOn = t < T_KNOB + 0.15 || (t >= T_RW1 && t < T_RW2) ? 1 : (t >= T_RW2 && t < T_KNOB + 0.15 ? 1 : 0);
  gasRing.visible = (t < T_KNOB + 0.15) || (t >= T_RW2 && t < T_KNOB + 0.15) ? true : false;
  if (t >= T_RW2 && t >= T_KNOB + 0.15) gasRing.visible = false;
  knobs[1].rotation.y = -1.6 * ss(T_KNOB - 0.25, T_KNOB + 0.1, t) * (t >= T_RW2 ? 1 : 0);

  /* --- verre d'eau, explosion, éclaboussures, vapeur --- */
  const tg0 = Wt(3, 'jeter') + 0.15, ug = clamp01((t - tg0) / (T_DOUSE - tg0 + 0.02));
  glass.visible = t >= tg0 - 0.2 && t < T_EXP + 0.2 && t < T_RW1;
  if (glass.visible) { const s = new THREE.Vector3(ms.x + 0.9, 4.0, ms.z + 0.3), e = new THREE.Vector3(STOVE.x, STOVE.y + 1.6, STOVE.z + 0.3); const p = new THREE.Vector3().lerpVectors(s, e, ug); p.y += 1.0 * 4 * ug * (1 - ug); glass.position.copy(p); glass.rotation.set(ug * 4, 0, 2.2 * ug); }
  const ue = clamp01((t - T_EXP) / 0.9);
  fireball.visible = t >= T_EXP && t < T_EXP + 0.95 && t < T_RW1;
  if (fireball.visible) { const sc = (2.0 + 4.2 * Math.sin(Math.min(1, ue * 1.3) * 1.57)) * (1 - 0.6 * ue); fireball.position.set(STOVE.x, STOVE.y + 2.4 + ue * 1.5, STOVE.z + 0.6); fireball.scale.set(sc, sc * 1.2, 1); fireball.material.opacity = 0.85 * (1 - ss(0.35, 1, ue)); }
  burst.forEach((b) => { b.s.visible = t >= T_EXP - 0.12 && t < T_EXP + 1.0 && t < T_RW1; if (!b.s.visible) return; const u = clamp01((t - (T_EXP - 0.12)) / 1.1); b.s.position.set(STOVE.x + Math.cos(b.a) * b.v * u * 1.3, STOVE.y + 0.6 + Math.sin(b.a * 0.5 + 1) * b.v * u * 0.9 + 4 * u * (1 - u) * 1.5 - 1.5 * u * u, STOVE.z + 0.5 + Math.sin(b.a) * b.v * u * 0.9); b.s.scale.setScalar(0.34 * (1 - u * 0.7)); b.s.material.opacity = 1 - u; });
  steamS.forEach((s, i) => { s.visible = t >= T_DOUSE - 0.05 && t < T_DOUSE + 1.2 && t < T_RW1; if (!s.visible) return; const u = clamp01((t - (T_DOUSE - 0.05)) / 1.25); s.position.set(STOVE.x + (i - 2.5) * 0.35, STOVE.y + 0.5 + u * 2.4, STOVE.z + 0.5 + 0.2 * Math.sin(i)); s.scale.setScalar(0.9 + u * 2.2); s.material.opacity = 0.6 * Math.sin(u * 3.1); });
  shakeAmt = t >= T_EXP && t < T_EXP + 0.8 ? 0.35 * (1 - (t - T_EXP) / 0.8) : (t >= T_RW1 - 0.1 && t < T_RW1 + 0.3 ? 0.12 : 0);

  /* --- rideaux et feu de rideaux --- */
  const tCurt = T_EXP + 1.3, cb = t >= tCurt && t < T_RW1 ? ss(tCurt, tCurt + 2.4, t) : 0;
  curtains.forEach((c, i) => { const col = new THREE.Color(0xf0c060).lerp(new THREE.Color(0x1a1410), clamp01(cb * 1.4 - (c.userData.side ? 0.5 : 0))); c.material.color.copy(col); });
  curtFireA.update(t, cb * 2.0, 0.6); curtFireB.update(t, clamp01(cb - 0.25) * 1.9, 0.6); smokeC.update(t, cb, 2.4);

  /* --- flaques de feu au sol (course de la poêle) --- */
  patches.forEach((f, i) => {
    let lvp = 0, px = -7, pz = -5;
    if (t >= T_RW1 && t < T_RW2) {
      const ts = Wt(5, 'dehors') + 0.15 + i * 0.22; if (t >= ts) { const q = Math.min(1, (t - ts) / 0.5); lvp = 0.7 * q * (1 - 0.2 * (i % 3)); const pp = pathPos(PATH_RUN, ts); px = i < 4 ? pp.x : -7.4 + (i - 4) * 0.7; pz = i < 4 ? pp.z : -4.6 + ((i * 7) % 5) * 0.2; if (t > Wt(6, 'renverses') + 0.1) { px = -7.4 + (i - 3) * 0.8; pz = -4.4 + ((i * 5) % 4) * 0.5; lvp = (0.5 + 0.2 * (i % 2)) * q; } }
    }
    f.g.position.set(px, 0.05, pz); f.update(t, lvp, 0);
  });

  /* --- bonhomme --- */
  const scare = (t >= T_EXP - 0.1 && t < T_RW1 ? 1 : 0) + (t >= Wt(6, 'brûles') - 0.2 && t < T_RW2 - 0.2 ? 1 : 0);
  const near = t < T_FIRE0 ? 0 : 1;
  const mood = (t < T_FIRE0) ? 0.3 : (t >= T_LAND + 1.5 ? 0.85 : -0.7);
  const aLhold = { s: -1.15, e: -1.1, z: 0 }, aReach = { s: -1.35, e: -0.55, z: 0 };
  let aL = null, aR = null;
  const phase = ms.phase, ph = t * 11;
  if (t < T_FIRE0 + 0.4) { aR = { s: -1.0, e: -1.15, z: 0 }; aL = { s: 0.1, e: -0.2, z: 0 }; } // téléphone devant le visage
  else if (t < T_EXP - 0.45) { aL = { s: -0.6, e: -0.3, z: 0.1 }; aR = { s: -0.6, e: -0.3, z: 0.1 }; }
  else if (t >= T_EXP - 0.45 && t < T_RW1) { aL = aR = (t < T_EXP - 0.1 ? aReach : armUp); if (t < T_EXP - 0.1) { aR = { s: -1.6, e: -0.4, z: 0 }; aL = { s: -0.3, e: -0.3, z: 0.1 }; } }
  else if (t >= T_RW1 && t < T_GRAB) { aL = { s: -0.5, e: -0.3, z: 0.1 }; aR = { s: -0.5, e: -0.3, z: 0.1 }; }
  else if (t >= T_GRAB - 0.1 && t < Wt(6, 'renverses') + 0.1) { aL = { s: -1.25, e: -0.5, z: 0 }; aR = { s: -1.25, e: -0.5, z: 0 }; }
  else if (t >= Wt(6, 'renverses') + 0.1 && t < T_RW2) { aL = { s: -1.5, e: -1.6, z: 0.2 + 0.1 * Math.sin(t * 25) }; aR = { s: -1.5, e: -1.6, z: 0.2 + 0.1 * Math.sin(t * 25) }; }
  else if (t >= T_RW2 && t < T_KNOB - 0.3) { aL = { s: -0.3, e: -0.3, z: 0.1 }; aR = { s: -0.3, e: -0.3, z: 0.1 }; }
  else if (t >= T_KNOB - 0.3 && t < T_KNOB + 0.6) { aR = { s: -1.3, e: -0.4 - 0.2 * ss(T_KNOB - 0.2, T_KNOB + 0.1, t), z: 0 }; aL = { s: -0.2, e: -0.2, z: 0.1 }; }
  else if (t >= T_LID0 - 0.4 && t < T_LAND + 0.4) { const u = ss(T_LID0 - 0.3, T_LID0 + 0.5, t); aR = { s: lerp(-0.2, -2.4 * (1 - ss(T_LID0 + 0.5, T_LID0 + 1.2, t)) - 1.0 * ss(T_LID0 + 0.5, T_LID0 + 1.2, t), u), e: -0.5, z: 0 }; aL = { s: -0.3, e: -0.4, z: 0.1 }; }
  else if (t >= T_LAND + 0.4 && t < S(11)) { aL = { s: -0.7, e: -0.5, z: 0.5 }; aR = { s: -0.7, e: -0.5, z: -0.5 }; if (t < S(10)) { aR = { s: -1.0 + 0.3 * Math.sin(t * 6), e: -0.7, z: 0 }; } }
  else if (t >= S(11) && t < T_EXIT + 3.0) { aL = null; aR = { s: -0.4 + 0.3 * Math.sin(ph), e: -0.3, z: 0 }; }
  const hidden = t >= T_EXIT + 2.35 && t < S(14) + 0.01;
  const visMan = !hidden && t < S(14);
  man.root.visible = visMan;
  man.root.position.set(ms.x, 0, ms.z); man.root.rotation.y = ms.r;
  poseMan(man, { st: 1, t, walk: ms.mv * (phase === 'run' ? 1.2 : 0.9), ph, mood, brow: t >= T_FIRE0 && t < T_LAND ? -1 : 0, scare: scare > 0 ? 1 : 0, turn: t < T_FIRE0 ? 0.0 : -0.1, lean: t < T_FIRE0 + 0.3 ? 0.18 : 0, aL, aR });
  const showPhone = t < T_FIRE0 + 1.0 || (t >= Wt(11, 'appelles') - 0.2 && t < T_EXIT + 2.4);
  phone.visible = showPhone;
  if (t >= Wt(11, 'appelles') - 0.2 && t < T_EXIT + 2.4) { man.arms[1].sh.rotation.x = -2.4; man.arms[1].el.rotation.x = -1.3; }
  // porte
  const dOpen = ss(T_EXIT + 1.5, T_EXIT + 2.2, t) * (1 - ss(T_DOORCL, T_DOORCL + 0.5, t)) * 1.5;
  door.rotation.y = -dOpen;
  // homme assis à la fin
  man2.root.visible = t >= S(14) - 0.2;
  man2.root.position.set(-3.4, 0.0, 2.5); man2.root.rotation.y = 2.8;
  poseMan(man2, { st: 0, t, mood: 0.6, aL: { s: -0.9, e: -0.9, z: 0 }, aR: { s: -0.5, e: -0.4, z: 0 }, turn: -0.5 });

  /* --- couvercle --- */
  const lidIn = ss(T_LID0 + 0.15, T_LID0 + 1.0, t), lidDown = ss(T_LIDON - 0.1, T_LAND, t);
  if (t >= T_RW2 && t < S(10) + 2) {
    const a = hookPos, b = new THREE.Vector3(ms.x + 0.9, 4.3, ms.z + 0.3), c = new THREE.Vector3(STOVE.x, STOVE.y + 0.62, STOVE.z + 0.35);
    const p1 = new THREE.Vector3().lerpVectors(a, b, lidIn), p2 = new THREE.Vector3().lerpVectors(b, c, lidDown);
    lid.position.copy(t < T_LIDON - 0.1 ? p1 : p2); lid.position.y += (t < T_LIDON - 0.1 ? 0 : 0.5 * Math.sin(Math.PI * lidDown) * (1 - lidDown));
    lid.rotation.set(lerp(Math.PI / 2, 0.1, ss(T_LID0 + 0.3, T_LID0 + 1.2, t)) * (1 - lidDown) + 0, 0, 0);
    lid.visible = true;
  } else { lid.position.copy(hookPos); lid.position.z += 0.08; lid.rotation.set(Math.PI / 2, 0, 0); lid.visible = true; }
  if (t >= S(11)) { lid.position.set(STOVE.x, STOVE.y + 0.62, STOVE.z + 0.35); lid.rotation.set(0, 0, 0); }
  if (t >= S(13) - 0.2 && t < S(14)) { lid.position.copy(hookPos); lid.position.z += 0.08; lid.rotation.set(Math.PI / 2, 0, 0); }
  lidRing.material.opacity = (t >= S(13) && t < S(14) ? 0.9 : 0) * (0.7 + 0.3 * Math.sin(t * 9)) + (t >= S(14) && t < S(15) ? 0 : 0);
  lidRing.scale.setScalar(1 + 0.08 * Math.sin(t * 9));
  if (t >= S(14) - 0.2 && t < S(15)) { pan.position.set(STOVE.x, STOVE.y, STOVE.z + 0.35); pan.rotation.set(0, 0, 0); lid.position.copy(hookPos); lid.position.z += 0.08; lid.rotation.set(Math.PI / 2, 0, 0); }
  lidRing.material.opacity = ((t >= S(13) && t < S(15)) ? 0.9 : 0) * (0.75 + 0.25 * Math.sin(t * 9));

  /* --- accessoires A/B --- */
  const pa = t >= S(15) ? 1 : 0; propA.visible = propB.visible = t >= S(15) - 0.1;
  heatA.material.opacity = pa * (0.25 + 0.15 * Math.sin(t * 7)); smokeA.update(t, pa, 2);
  gasS.forEach((g, i) => { const u = (t * 0.35 + g.ph) % 1; g.s.position.set(0.5 * Math.sin(g.ph * 9 + t) * u, 0.5 + u * 1.4, 0.2 * Math.cos(g.ph * 7)); g.s.scale.setScalar(0.5 + u * 1.3); g.s.material.opacity = pa * 0.3 * Math.sin(u * 3.14); });
  if (t >= S(15) - 0.1) { pan.position.set(STOVE.x, STOVE.y, STOVE.z + 0.35); }

  /* --- horloge (8 h au début, 8 h 30 à la fin) --- */
  mH.rotation.z = -(t / END) * 6.28 * 2.0; hH.rotation.z = -(8 / 12) * 6.283 - (t / END) * 0.5;

  /* --- lumières --- */
  const fl = lvPan; lampL.intensity = 34 * (1 - 0.35 * clamp01(lv / 2)) + 4 * Math.sin(t * 2);
  hemi.intensity = 1.15 * (1 - 0.25 * clamp01(lv / 2));
  const dim = ss(T_FIRE0, T_FIRE0 + 1.5, t) * (t < T_RW2 ? 1 : (t < T_LAND ? 1 : 1 - ss(T_LAND, T_LAND + 2, t)));

  /* --- surcouches --- */
  hud(t); gaugeAnim(t);
  for (const n of NOTES) noteAnim(n, t);
  tagAt('tToi', new THREE.Vector3(ms.x, 5.4, ms.z), 0.45, 2.7, t);
  tagAt('tLid', new THREE.Vector3(hookPos.x, hookPos.y + 1.3, hookPos.z + 0.3), Wt(14, 'couvercle') - 0.3, S(15) - 0.15, t);
  tagAt('tA', new THREE.Vector3(-0.8, CT + 1.4, -5.3), Wt(15, 'a') - 0.1, 1e9, t, 1.1); tagAt('tB', new THREE.Vector3(2.0, CT + 1.4, -5.2), Wt(15, 'b') - 0.1, 1e9, t, 1.1);
  tagAt('tNo', new THREE.Vector3(STOVE.x, STOVE.y + 1.3, STOVE.z + 0.35), Wt(9, 'soulèves') - 0.2, S(10) - 0.1, t, 0.95);
  { const el = $('epi'), a = S(15) - 0.05, e = clamp01((t - a) / 0.45); el.style.opacity = t >= a ? Math.min(1, e * 2) : 0; el.style.transform = `translateY(${(1 - e) * -50}px) scale(${0.85 + 0.15 * backOut(e)})`;
    popChild(el.querySelector('.c.a'), t, Wt(15, 'a') - 0.1); popChild(el.querySelector('.c.b'), t, Wt(15, 'b') - 0.1); }
  subAnim(t);

  // rembobinage, flash d'explosion, rougeoiement du danger
  const gl = Math.max(pulse(t, T_RW1 - 0.05, 0.4), pulse(t, T_RW2 - 0.05, 0.4));
  glitchEl.style.opacity = gl * 0.8; rewEl.style.opacity = gl > 0.05 ? 1 : 0;
  cnv.style.filter = gl > 0.02 ? `hue-rotate(${gl * 40}deg) saturate(${1 + gl * 0.8})` : 'none';
  let fl2 = 0; for (const c of CUTS) fl2 = Math.max(fl2, 0.1 * Math.exp(-Math.max(0, t - c[0]) * 28) * (t >= c[0] ? 1 : 0));
  fl2 = Math.max(fl2, 0.7 * Math.exp(-Math.max(0, t - T_EXP) * 7) * (t >= T_EXP && t < T_RW1 ? 1 : 0), 0.45 * Math.exp(-Math.max(0, t - T_LAND) * 6) * (t >= T_LAND ? 1 : 0) * 0);
  const red = clamp01(lv / 2) * (t < T_RW1 || (t >= T_RW1 && t < T_RW2) ? 1 : 0) + 0.7 * pulse(t, Wt(6, 'brûles'), 0.7);
  grade.uniforms.uT.value = t; grade.uniforms.uGl.value = gl; grade.uniforms.uFl.value = fl2; grade.uniforms.uRed.value = clamp01(red);
  grade.uniforms.uWarm.value = 0.2 * clamp01(lv);
  composer.render();
};

/* ================= événements sonores (même horloge que l'image) ================= */
ev(Wt(0, 'téléphone') + 0.3, 'vibre'); ev(Wt(0, 'vibre'), 'vibre');
ev(T_FIRE0, 'allume'); ev(T_FIRE0 + 0.2, 'feu', 1);
ev(S(3) - 0.05, 'pop'); ev(Wt(3, 'erreur') - 0.08, 'erreur'); ev(S(5) - 0.05, 'pop'); ev(Wt(5, 'erreur') - 0.08, 'erreur');
ev(T_DOUSE - 0.1, 'splash'); ev(T_EXP, 'explosion'); ev(T_RW1 - 0.05, 'glitch'); ev(T_RW2 - 0.05, 'glitch'); ev(T_RW1 - 0.4, 'montee'); ev(T_RW2 - 0.4, 'montee');
ev(T_GRAB, 'whoosh'); ev(Wt(6, 'brûles'), 'impact'); ev(Wt(6, 'renverses') + 0.1, 'impact');
ev(T_KNOB, 'clic'); ev(S(7), 'succes'); ev(T_LID0 + 0.4, 'swoosh'); ev(T_LAND, 'impact'); ev(T_LAND + 0.1, 'etouffe');
ev(Wt(9, 'soulèves') - 0.2, 'alerte'); ev(Wt(10, 'refroidir'), 'pop'); ev(S(11), 'pop'); ev(T_DOORCL + 0.35, 'porte'); ev(Wt(12, 'dix'), 'ding'); ev(Wt(13, 'étouffe'), 'succes'); ev(Wt(13, 'arrose'), 'erreur');
ev(Wt(14, 'couvercle') - 0.2, 'ding'); ev(S(15), 'swoosh'); ev(Wt(15, 'a'), 'pop'); ev(Wt(15, 'b'), 'pop'); ev(END - 2.3, 'carillon');
for (let tt = T_GRAB; tt < T_GRAB + 2.6; tt += 0.28) ev(tt, 'pas');
for (let tt = T_EXIT + 0.4; tt < T_EXIT + 2.4; tt += 0.3) ev(tt, 'pas');

document.fonts.load('800 58px NU').then(() => document.fonts.load('900 58px NU')).then(() => { window.renderAt(0); window.ready = true; });
window.__dbg = () => JSON.stringify({ man: man.root.position.toArray(), vis: man.root.visible, scale: man.root.scale.toArray(), cam: camera.position.toArray(), shot: shotAt(24.5).name, hip: man.hip.position.y });
