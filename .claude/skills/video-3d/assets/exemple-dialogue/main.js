// Dialogue homme ↔ cube : « ce que l'IA peut prendre en charge » — 6 blocs.
// Style calqué sur la référence : plans coupés, gros plans, blocs « ? » → numéros, cartes sombres bord jaune.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ss, vis, lerp, rng, clamp01, pulse, $ } from 'lib3d';

const TL = await (await fetch('timeline.json')).json();
const ENV = await (await fetch('env.json')).json();
const FPS = 30, END = TL.duree;
window.VIDEO = { duree: END, fps: FPS };
const L = TL.lines;
const S = (i) => L[i].start, E = (i) => L[i].end;
const at = (i, f) => S(i) + f * (E(i) - S(i));
const env = (who, t) => { const a = ENV[who]; const k = Math.max(0, Math.min(a.length - 1, Math.round(t * FPS))); return a[k] || 0; };
const backOut = (x) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

/* ================= rendu ================= */
const W = 1080, H = 1920;
const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('stage').prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07060d);
const camera = new THREE.PerspectiveCamera(48, W / H, 0.1, 400);

const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.55, 0.6, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uT; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      float d = distance(vUv, vec2(.5,.5)); c.rgb *= mix(1., .5, smoothstep(.32,.9,d));
      c.rgb = mix(c.rgb, c.rgb*vec3(1.04,1.,.95), .6);
      float n = h(floor(vUv*vec2(1080.,1920.)/1.5) + floor(uT*30.)*7.13);
      c.rgb += (n-.5)*.05; gl_FragColor = c; }`,
});
composer.addPass(grade);

/* ================= matériaux & aides ================= */
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...o });
const add = (geo, m, x, y, z, parent = scene) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); parent.add(o); return o; };
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h);
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; tx.anisotropy = 4; return tx;
}

/* ================= pièce ================= */
const FLOOR = 0, CEIL = 8.6, BACK = -3.5, LEFT = -7, RIGHT = 9;
add(new THREE.PlaneGeometry(40, 40), mat(0x3a281d, { roughness: 0.7 }), 1, FLOOR, 4).rotation.x = -Math.PI / 2;
add(new THREE.PlaneGeometry(40, 40), mat(0x15111c), 1, CEIL, 4).rotation.x = Math.PI / 2;

function pegTex(wu, hu) {
  const tx = canvas(128, 128, (g) => {
    g.fillStyle = '#E4C390'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,240,210,.25)'; g.beginPath(); g.arc(66, 67, 15, 0, 7); g.fill();
    g.fillStyle = '#5a3818'; g.beginPath(); g.arc(64, 64, 13, 0, 7); g.fill();
  });
  tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(wu / 0.36, hu / 0.36); return tx;
}
const peg = (w, h) => new THREE.MeshStandardMaterial({ map: pegTex(w, h), roughness: 0.92 });
add(new THREE.PlaneGeometry(6.2, CEIL), peg(6.2, CEIL), -3.9, CEIL / 2, BACK);
const lw = add(new THREE.PlaneGeometry(14, CEIL), peg(14, CEIL), LEFT, CEIL / 2, 3.5); lw.rotation.y = Math.PI / 2;
const rw = add(new THREE.PlaneGeometry(14, CEIL), mat(0x231d33), RIGHT, CEIL / 2, 3.5); rw.rotation.y = -Math.PI / 2;
// cadre de la grande fenêtre (x de -0.8 à 9)
const frameM = mat(0x120e18, { roughness: 0.6 });
add(B(9.8, 0.95, 0.4), mat(0x1d1726), 4.1, 0.47, BACK);
for (const x of [-0.8, 1.65, 4.1, 6.55, 9]) add(B(0.18, CEIL, 0.3), frameM, x, CEIL / 2, BACK);
for (const y of [0.95, 3.5, 6.05, CEIL - 0.05]) add(B(9.8, 0.15, 0.3), frameM, 4.1, y, BACK);
add(B(9.9, 0.12, 0.7), mat(0x2a2234), 4.1, 1.0, BACK + 0.25);   // rebord

// outils accrochés au panneau perforé
const dark = mat(0x1a1a1f, { roughness: 0.5 });
const handle = mat(0x8a5a2b);
function hammer(x, y, z, ry) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
  add(B(0.12, 1.4, 0.14), handle, 0, 0, 0, g); add(B(0.2, 0.28, 0.78), dark, 0, 0.72, 0.12, g); return g;
}
hammer(LEFT + 0.12, 4.7, 2.3, Math.PI / 2);
hammer(-5.6, 5.1, BACK + 0.1, 0).rotation.z = 0.15;
add(B(0.08, 1.6, 0.22), mat(0xd9d2c0), -4.4, 5.3, BACK + 0.08);     // règle
add(B(1.6, 0.08, 0.5), mat(0x8a5a2b), -2.6, 5.9, BACK + 0.25);       // étagère
add(B(0.5, 0.5, 0.4), mat(0x3d6fd1), -3.1, 6.2, BACK + 0.25);
add(B(0.36, 0.7, 0.36), mat(0xe8e1d0), -2.45, 6.3, BACK + 0.25);
add(B(0.4, 0.34, 0.4), mat(0xff7a3d), -2.0, 6.12, BACK + 0.25);
// petites boîtes sur le mur de gauche
add(B(0.5, 0.08, 1.6), mat(0x8a5a2b), LEFT + 0.25, 5.8, 0.2);
add(B(0.4, 0.45, 0.45), mat(0x2fbf71), LEFT + 0.25, 6.07, -0.3);
add(B(0.4, 0.62, 0.38), mat(0xe8e1d0), LEFT + 0.25, 6.15, 0.3);

/* ================= bureau + lampe ================= */
const DESK_Y = 2.1, DESK_X = -3.1, DESK_Z = 0.35;
add(B(5.6, 0.16, 1.8), mat(0xE7BD80, { roughness: 0.6 }), DESK_X, DESK_Y - 0.08, DESK_Z);
add(B(5.4, DESK_Y - 0.16, 1.55), mat(0xC28E55), DESK_X, (DESK_Y - 0.16) / 2, DESK_Z - 0.05);
for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) {
  const y = 0.38 + r * 0.6, x = DESK_X - 1.35 + c * 2.7;
  add(B(2.55, 0.5, 0.06), mat(0xD6A468), x, y, DESK_Z + 0.75);
  add(B(0.7, 0.07, 0.07), dark, x, y + 0.08, DESK_Z + 0.8);
}
// lampe de bureau
const LX = -5.1, LZ = 0.6;
add(B(0.8, 0.12, 0.7), dark, LX, DESK_Y + 0.06, LZ);
add(new THREE.CylinderGeometry(0.05, 0.05, 1.7, 6), dark, LX, DESK_Y + 0.9, LZ);
const arm = add(B(1.3, 0.09, 0.09), dark, LX + 0.5, DESK_Y + 1.85, LZ); arm.rotation.z = -0.3;
const shade = add(new THREE.ConeGeometry(0.42, 0.55, 6, 1, true), mat(0x1c1c22, { side: THREE.DoubleSide }), LX + 1.15, DESK_Y + 1.62, LZ);
shade.rotation.z = 0.75;
const bulb = add(new THREE.SphereGeometry(0.16, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.3, 2.2) }), LX + 1.28, DESK_Y + 1.48, LZ);
// mug + carnet
add(new THREE.CylinderGeometry(0.2, 0.18, 0.4, 7), mat(0xf2ede0), -3.9, DESK_Y + 0.2, 0.95);
add(B(0.9, 0.08, 0.65), mat(0x3d6fd1), -4.6, DESK_Y + 0.04, 0.95).rotation.y = 0.2;

/* ================= ville de nuit (plans à profondeurs différentes) ================= */
function cityLayer({ z, w, h, yBase, seed, minH, maxH, bright, blur, cols }) {
  const R = rng(seed), PX = 2048, PY = 1024, sx = PX / w, sy = PY / h;
  const raw = document.createElement('canvas'); raw.width = PX; raw.height = PY;
  { const g = raw.getContext('2d');
    for (let x = 0; x < PX;) {
      const bw = (0.9 + R() * 2.2) * sx, bh = (minH + R() * (maxH - minH)) * sy;
      g.fillStyle = cols[Math.floor(R() * cols.length)]; g.fillRect(x, PY - bh, bw, bh);
      const pal = ['#FFC766', '#FF9F43', '#FFE3A3', '#FF6FA0', '#7FB7FF', '#FFC766'];
      const cw = 0.16 * sx, ch = 0.22 * sy, gx = 0.34 * sx, gy = 0.42 * sy;
      for (let yy = PY - bh + gy; yy < PY - ch; yy += gy) for (let xx = x + gx * 0.6; xx < x + bw - cw - 2; xx += gx) {
        if (R() < bright) { g.fillStyle = pal[Math.floor(R() * pal.length)]; g.fillRect(xx, yy, cw, ch); }
        else if (R() < 0.35) { g.fillStyle = 'rgba(120,130,200,.18)'; g.fillRect(xx, yy, cw, ch); }
      }
      x += bw + (R() < 0.3 ? 0 : 0.15 * sx);
    }
  }
  const tx = canvas(PX, PY, (g) => { g.filter = `blur(${blur}px)`; g.drawImage(raw, 0, 0); });
  const m = new THREE.MeshBasicMaterial({ map: tx, transparent: true, color: new THREE.Color(1.55, 1.5, 1.55), depthWrite: false });
  add(new THREE.PlaneGeometry(w, h), m, 4, yBase + h / 2, z);
}
const sky = canvas(64, 512, (g) => {
  const gr = g.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, '#060818'); gr.addColorStop(0.45, '#151a45'); gr.addColorStop(0.8, '#3b2a68'); gr.addColorStop(1, '#6b3b6e');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 512);
});
add(new THREE.PlaneGeometry(260, 120), new THREE.MeshBasicMaterial({ map: sky }), 4, 20, -90);
cityLayer({ z: -70, w: 200, h: 60, yBase: -22, seed: 3, minH: 25, maxH: 52, bright: 0.18, blur: 3, cols: ['#161433', '#1b1840', '#14112c'] });
cityLayer({ z: -40, w: 120, h: 40, yBase: -18, seed: 11, minH: 14, maxH: 34, bright: 0.26, blur: 2, cols: ['#1d1a3e', '#221d48', '#191535'] });
cityLayer({ z: -20, w: 70, h: 24, yBase: -14, seed: 29, minH: 8, maxH: 19, bright: 0.33, blur: 1.2, cols: ['#231e47', '#2a2353', '#1d1838'] });

/* ================= lumières ================= */
scene.add(new THREE.HemisphereLight(0x6d79c9, 0x2a1a10, 0.7));
const moon = new THREE.DirectionalLight(0x6f86ff, 2.2); moon.position.set(7, 8, -14); moon.target.position.set(-1, 2, 0); scene.add(moon, moon.target);
const lampL = new THREE.PointLight(0xffc27a, 22, 16, 2); lampL.position.set(LX + 1.3, DESK_Y + 1.35, LZ); scene.add(lampL);
const spot = new THREE.SpotLight(0xffc98a, 45, 14, 0.7, 0.7, 2);
spot.position.set(LX + 1.25, DESK_Y + 1.5, LZ + 0.2); spot.target.position.set(-1.6, DESK_Y, 0.2);
spot.castShadow = true; spot.shadow.mapSize.set(1024, 1024); spot.shadow.bias = -0.0015; scene.add(spot, spot.target);
const fill = new THREE.PointLight(0xffd7a8, 14, 22, 2); fill.position.set(3, 6.5, 5); scene.add(fill);
const faceL = new THREE.PointLight(0xffe1b8, 0, 6, 2); scene.add(faceL);   // éclairage d'appoint des gros plans

/* ================= personnages ================= */
// Cube : corps orange, pattes en rangée, yeux noirs
const CUBE = new THREE.Group(); scene.add(CUBE);
const CUBE_POS = new THREE.Vector3(-1.75, DESK_Y, 0.25), CUBE_ROT = 1.35;
CUBE.position.copy(CUBE_POS); CUBE.rotation.y = CUBE_ROT;
const orange = mat(0xFF8C2E, { emissive: 0xff7a1a, emissiveIntensity: 0.22, roughness: 0.75 });
const cubeBody = new THREE.Group(); CUBE.add(cubeBody);
add(B(1.5, 1.22, 1.22), orange, 0, 0.61, 0, cubeBody);
add(B(1.36, 0.14, 1.08), mat(0xff7a3d, { emissive: 0xff4400, emissiveIntensity: 0.2 }), 0, 1.25, 0, cubeBody);
cubeBody.position.y = 0.36;
for (const fx of [-0.54, -0.18, 0.18, 0.54]) add(B(0.28, 0.38, 1.0), orange, fx, 0.19, 0, CUBE);
const eyes = new THREE.Group(); eyes.position.set(0, 0.68, 0.62); cubeBody.add(eyes);
const eyeM = new THREE.MeshBasicMaterial({ color: 0x0b0b0b });
add(B(0.15, 0.38, 0.04), eyeM, -0.28, 0, 0, eyes); add(B(0.15, 0.38, 0.04), eyeM, 0.28, 0, 0, eyes);

// Homme : tête à facettes, cheveux en pics, costume bleu
const skin = mat(0xF4C33F, { emissive: 0x5a3a00, emissiveIntensity: 0.18, roughness: 0.7 });
const suit = mat(0x2747C9, { emissive: 0x0a1a66, emissiveIntensity: 0.25 });
const pantsM = mat(0x1b2150), hairM = mat(0x5a3317, { roughness: 0.8 });
const MAN = new THREE.Group(); scene.add(MAN);
const MAN_POS = new THREE.Vector3(1.75, FLOOR, -1.05), MAN_ROT = -0.69;
MAN.position.copy(MAN_POS); MAN.rotation.y = MAN_ROT;
for (const s of [-1, 1]) { add(B(0.44, 1.7, 0.5), pantsM, 0.25 * s, 0.95, 0, MAN); add(B(0.48, 0.22, 0.7), dark, 0.25 * s, 0.11, 0.08, MAN); }
const torso = new THREE.Group(); torso.position.y = 1.75; MAN.add(torso);
const tg = new THREE.CylinderGeometry(0.66, 0.56, 1.6, 6); tg.scale(1, 1, 0.62);
add(tg, suit, 0, 0.8, 0, torso);
const collar = add(new THREE.ConeGeometry(0.26, 0.45, 3), mat(0xf6f3ec), 0, 1.45, 0.3, torso); collar.rotation.x = Math.PI; collar.rotation.y = Math.PI;
add(new THREE.CylinderGeometry(0.17, 0.2, 0.35, 6), skin, 0, 1.75, 0, torso);
function makeArm(side) {
  const sh = new THREE.Group(); sh.position.set(0.74 * side, 1.45, 0); torso.add(sh);
  add(B(0.34, 0.9, 0.38), suit, 0, -0.42, 0, sh);
  const el = new THREE.Group(); el.position.y = -0.85; sh.add(el);
  add(B(0.31, 0.8, 0.34), suit, 0, -0.4, 0, el);
  add(B(0.27, 0.34, 0.3), skin, 0, -0.95, 0.02, el);
  add(B(0.08, 0.2, 0.1), skin, 0.15 * side, -0.85, 0.1, el);      // pouce
  return { sh, el };
}
const armR = makeArm(-1), armL = makeArm(1);      // côté « droit » du personnage = x négatif
const head = new THREE.Group(); head.position.y = 2.32; torso.add(head);
const hg = new THREE.IcosahedronGeometry(0.62, 1); hg.scale(0.95, 1.12, 0.95);
add(hg, skin, 0, 0, 0, head);
const capG = new THREE.IcosahedronGeometry(0.64, 0); capG.scale(1.02, 0.62, 1.04);
add(capG, hairM, 0, 0.36, -0.06, head);
const R0 = rng(5);
for (let i = 0; i < 11; i++) {
  const a = (i / 11) * Math.PI * 2, r = 0.32 + R0() * 0.12;
  const sp = add(new THREE.ConeGeometry(0.17, 0.5 + R0() * 0.25, 4), hairM, Math.cos(a) * r, 0.62 + R0() * 0.1, Math.sin(a) * r - 0.08, head);
  sp.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
}
const eyeL = add(B(0.09, 0.15, 0.05), eyeM, -0.2, 0.08, 0.57, head);
const eyeR = add(B(0.09, 0.15, 0.05), eyeM, 0.2, 0.08, 0.57, head);
const browL = add(B(0.18, 0.05, 0.05), hairM, -0.2, 0.27, 0.57, head);
const browR = add(B(0.18, 0.05, 0.05), hairM, 0.2, 0.27, 0.57, head);
const nose = add(new THREE.ConeGeometry(0.09, 0.26, 4), skin, 0, -0.06, 0.66, head); nose.rotation.x = Math.PI / 2;
const mouth = add(B(0.2, 1, 0.05), new THREE.MeshBasicMaterial({ color: 0x3a0c0c }), 0, -0.3, 0.55, head);

for (const o of [CUBE, MAN]) o.traverse((m) => { if (m.isMesh) m.castShadow = true; });
scene.traverse((m) => { if (m.isMesh && !m.material.transparent) m.receiveShadow = true; });

/* ================= gestes ================= */
const REST = { rx: 0.05, rz: 0.1, ex: -0.15 };
const POSES = {
  count: { R: { rx: -0.85, rz: 0.15, ex: -1.25 }, L: { rx: -0.45, rz: 0.12, ex: -0.9 } },
  ask:   { R: { rx: -0.7, rz: 0.45, ex: -0.55 }, L: { rx: -0.7, rz: 0.45, ex: -0.55 } },
  point: { R: { rx: -1.35, rz: 0.1, ex: -0.35 }, L: REST },
  worry: { R: { rx: -0.55, rz: -0.3, ex: -1.45 }, L: { rx: -0.55, rz: -0.3, ex: -1.45 } },
  thumb: { R: { rx: -0.9, rz: 0.2, ex: -1.7 }, L: REST },
};
function poseArms(t) {
  const W8 = [
    ['count', vis(t, S(0) - 0.2, E(0), 0.3)],
    ['ask', vis(t, S(2) - 0.2, E(2) + 0.2, 0.3)],
    ['point', vis(t, S(9) - 0.2, E(9) + 0.1, 0.3)],
    ['worry', vis(t, S(18) - 0.2, E(18) + 0.5, 0.3)],
    ['thumb', vis(t, at(20, 0.5), END + 1, 0.35)],
  ];
  for (const [side, a] of [['R', armR], ['L', armL]]) {
    let rx = REST.rx, rz = REST.rz, ex = REST.ex;
    for (const [p, w] of W8) { const q = POSES[p][side]; rx += (q.rx - REST.rx) * w; rz += (q.rz - REST.rz) * w; ex += (q.ex - REST.ex) * w; }
    const sgn = side === 'R' ? -1 : 1;
    const wig = vis(t, S(0), E(0), 0.2) * (side === 'R' ? 0.22 * Math.sin(t * 13) : 0);
    a.sh.rotation.set(rx, 0, rz * sgn); a.el.rotation.x = ex + wig;
  }
}

/* ================= caméra : plans coupés ================= */
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CUBE_F = v3(Math.sin(CUBE_ROT), 0, Math.cos(CUBE_ROT)), MAN_F = v3(Math.sin(MAN_ROT), 0, Math.cos(MAN_ROT));
const UP = v3(0, 1, 0);
const CUBE_FACE = v3(CUBE_POS.x, DESK_Y + 1.0, CUBE_POS.z), MAN_FACE = v3(MAN_POS.x, 4.05, MAN_POS.z);
// plan rapproché : caméra devant le visage (dist), décalée de côté (side) et en hauteur (up)
function cu(target, front, dist, side, up, dolly, fov, tUp = 0) {
  const perp = v3().crossVectors(UP, front).normalize();
  const p0 = target.clone().addScaledVector(front, dist).addScaledVector(perp, side).add(v3(0, up, 0));
  const p1 = target.clone().addScaledVector(front, dist - dolly).addScaledVector(perp, side * 0.92).add(v3(0, up, 0));
  const tg = target.clone().add(v3(0, tUp, 0));
  return { p0: p0.toArray(), p1: p1.toArray(), t0: tg.toArray(), t1: tg.toArray(), fov };
}
const SH = {
  WIDE:     { p0: [6.6, 4.3, 7.6], p1: [6.0, 4.1, 6.9], t0: [-0.5, 3.1, -1.2], t1: [-0.4, 3.1, -1.2], fov: 46 },
  CUBE_CU:  cu(CUBE_FACE, CUBE_F, 6.6, 1.3, -0.1, 0.5, 36, 0.35),
  MAN_CU:   cu(MAN_FACE, MAN_F, 5.4, -1.0, 0.1, 0.4, 34, -0.35),
  MAN_CU2:  cu(MAN_FACE, MAN_F, 5.6, 0.9, 0.0, 0.35, 34, -0.45),
  CUBE_LOW: cu(CUBE_FACE, CUBE_F, 9.0, 1.6, 0.2, 0.6, 40, 1.5),
  OVER_A:   { p0: [0.8, 3.3, 9.2], p1: [0.5, 3.35, 8.6], t0: [0.6, 6.1, -3.5], t1: [0.5, 6.1, -3.5], fov: 46 },
  OVER_A2:  { p0: [2.6, 3.2, 9.0], p1: [2.9, 3.3, 8.5], t0: [-0.4, 6.1, -3.5], t1: [-0.5, 6.1, -3.5], fov: 46 },
  OVER_B:   { p0: [-2.4, 3.6, 8.8], p1: [-2.0, 3.6, 8.3], t0: [1.4, 6.1, -3.5], t1: [1.3, 6.1, -3.5], fov: 46 },
  OVER_C:   { p0: [-0.6, 2.3, 8.6], p1: [-0.4, 2.4, 8.1], t0: [0.9, 6.4, -3.5], t1: [0.8, 6.4, -3.5], fov: 48 },
  SIDE_L:   { p0: [-4.0, 4.0, 7.0], p1: [-3.7, 4.0, 6.5], t0: [1.2, 5.8, -3.0], t1: [1.1, 5.8, -3.0], fov: 46 },
  END:      { p0: [0.8, 3.7, 7.6], p1: [1.6, 4.6, 12.0], t0: [0.2, 5.6, -3.5], t1: [0.3, 5.8, -3.5], fov: 48 },
};
const CUTS = [
  [0, 'WIDE'], [S(1) - 0.1, 'CUBE_CU'], [S(2) - 0.1, 'MAN_CU'], [S(3) - 0.1, 'OVER_A'],
  [S(5) - 0.25, 'OVER_B'], [at(6, 0.45), 'SIDE_L'],
  [S(7) - 0.3, 'OVER_A2'], [S(9) - 0.1, 'MAN_CU'],
  [S(10) - 0.25, 'OVER_C'], [at(11, 0.5), 'OVER_B'],
  [S(12) - 0.3, 'SIDE_L'], [at(13, 0.5), 'OVER_A'],
  [S(14) - 0.3, 'OVER_C'], [at(15, 0.5), 'SIDE_L'],
  [S(16) - 0.3, 'OVER_B'], [at(17, 0.5), 'OVER_A2'],
  [S(18) - 0.1, 'MAN_CU2'], [S(19) - 0.2, 'CUBE_LOW'], [S(20) - 0.15, 'END'],
];
function shotAt(t) {
  let i = 0; for (let k = 0; k < CUTS.length; k++) if (t >= CUTS[k][0]) i = k;
  const t0 = CUTS[i][0], t1 = i + 1 < CUTS.length ? CUTS[i + 1][0] : END;
  return { name: CUTS[i][1], u: clamp01((t - t0) / Math.max(0.1, t1 - t0)) };
}
function placeCamera(t) {
  const { name, u } = shotAt(t), s = SH[name];
  const k = name === 'END' ? ss(0, 1, u) : u;
  camera.position.set(lerp(s.p0[0], s.p1[0], k), lerp(s.p0[1], s.p1[1], k), lerp(s.p0[2], s.p1[2], k));
  camera.position.x += 0.025 * Math.sin(t * 1.3); camera.position.y += 0.02 * Math.sin(t * 1.7 + 1);
  camera.lookAt(lerp(s.t0[0], s.t1[0], k), lerp(s.t0[1], s.t1[1], k), lerp(s.t0[2], s.t1[2], k));
  camera.fov = s.fov; camera.updateProjectionMatrix();
  // lumière douce sur le visage dans les gros plans
  const cu = name.startsWith('MAN_CU') || name.startsWith('CUBE');
  faceL.intensity = cu ? 9 : 0;
  if (cu) faceL.position.copy(camera.position).add(new THREE.Vector3(0, 0.6, 0));
  return name;
}

/* ================= surcouche HTML ================= */
const svg = (w, h, inner) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
const DOC = (w, h, label, col = '#F4F1EA') => svg(w, h, `
  <path d="M6 4 H${w - 34} L${w - 6} ${32} V${h - 8} Q${w - 6} ${h - 4} ${w - 10} ${h - 4} H10 Q6 ${h - 4} 6 ${h - 8} Z" fill="${col}"/>
  <path d="M${w - 34} 4 V32 H${w - 6} Z" fill="#cfc7b4"/>
  <text x="16" y="${Math.round(h * 0.3)}" font-family="NU" font-weight="900" font-size="${Math.round(w * 0.16)}" fill="#2a2433">${label}</text>
  ${[0.45, 0.58, 0.71, 0.84].map((f, i) => `<rect x="16" y="${Math.round(h * f)}" width="${Math.round((w - 40) * (i === 3 ? 0.55 : 1))}" height="${Math.max(4, Math.round(h * 0.045))}" rx="3" fill="#c9c1ae"/>`).join('')}`);
const ENVL = (w, h) => svg(w, h, `<rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="10" fill="#F4F1EA"/><path d="M6 8 L${w / 2} ${h * 0.58} L${w - 6} 8" fill="none" stroke="#bdb39c" stroke-width="6" stroke-linejoin="round"/>`);
const CAL = (s) => svg(s, s, `<rect x="3" y="8" width="${s - 6}" height="${s - 11}" rx="10" fill="#F4F1EA"/><rect x="3" y="8" width="${s - 6}" height="${s * 0.26}" rx="10" fill="#FF5A3C"/>
  ${[0, 1, 2].map((r) => [0, 1, 2, 3].map((c) => `<rect x="${12 + c * (s - 24) / 4}" y="${s * 0.45 + r * s * 0.16}" width="${(s - 24) / 4 - 6}" height="${s * 0.1}" rx="2" fill="#cfc7b4"/>`).join('')).join('')}`);
const FOLDER = (w, h) => svg(w, h, `<path d="M4 16 Q4 6 14 6 H${w * 0.38} L${w * 0.46} 18 H${w - 12} Q${w - 4} 18 ${w - 4} 28 V${h - 10} Q${w - 4} ${h - 4} ${w - 12} ${h - 4} H12 Q4 ${h - 4} 4 ${h - 10} Z" fill="#F7B21E"/><rect x="4" y="34" width="${w - 8}" height="${h - 38}" rx="10" fill="#FFC83D"/>`);
const LOCK = (w, h) => svg(w, h, `<path d="M${w * 0.27} ${h * 0.45} V${h * 0.3} A${w * 0.23} ${w * 0.23} 0 0 1 ${w * 0.73} ${h * 0.3} V${h * 0.45}" fill="none" stroke="#e9e3d4" stroke-width="${w * 0.1}"/><rect x="4" y="${h * 0.42}" width="${w - 8}" height="${h * 0.56}" rx="14" fill="#FFC83D"/><circle cx="${w / 2}" cy="${h * 0.66}" r="${w * 0.08}" fill="#3a2203"/><rect x="${w / 2 - 4}" y="${h * 0.66}" width="8" height="${h * 0.16}" fill="#3a2203"/>`);
const BELL = (s) => svg(s, s, `<path d="M${s * 0.2} ${s * 0.72} Q${s * 0.24} ${s * 0.6} ${s * 0.25} ${s * 0.42} Q${s * 0.28} ${s * 0.16} ${s / 2} ${s * 0.15} Q${s * 0.72} ${s * 0.16} ${s * 0.75} ${s * 0.42} Q${s * 0.76} ${s * 0.6} ${s * 0.8} ${s * 0.72} Z" fill="#FFC83D"/><circle cx="${s / 2}" cy="${s * 0.82}" r="${s * 0.08}" fill="#FFC83D"/>`);
const CLOCK = (s) => svg(s, s, `<circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 6}" fill="#F4F1EA"/><circle cx="${s / 2}" cy="${s / 2}" r="${s / 2 - 6}" fill="none" stroke="#FFC83D" stroke-width="8"/><path d="M${s / 2} ${s * 0.22} V${s / 2} L${s * 0.7} ${s * 0.62}" stroke="#2a2433" stroke-width="8" fill="none" stroke-linecap="round"/>`);
const it = (id, x, y, html, cls = '', extra = '') => `<div id="${id}" class="it ${cls}" style="left:${x}px;top:${y}px;${extra}">${html}</div>`;

const CARDS = [
  { id: 'k1', pill: '1/6', lbl: 'bloc', title: 'Devis et ventes', html:
      it('k1doc', 10, 6, DOC(118, 150, 'DEVIS')) + it('k1st', 4, 168, '<span class="stamp">Envoyé</span>') +
      `<div id="k1line" class="line" style="left:178px;top:92px;width:540px;opacity:0"></div>` +
      it('k1a', 180, 122, '<span class="tag yl">J+3</span>') + it('k1b', 370, 122, '<span class="tag yl">J+7</span>') + it('k1c', 560, 122, '<span class="tag yl">J+14</span>') +
      it('k1d', 300, 222, '<span class="tag ok">✓ Sans oubli</span>') },
  { id: 'k2', pill: '2/6', lbl: 'bloc', title: 'Emails et leads', html:
      it('k2t1', 0, 0, '<span class="tag">Devis</span>') + it('k2t2', 200, 0, '<span class="tag">Question</span>') + it('k2t3', 470, 0, '<span class="tag">Autre</span>') +
      it('k2e1', 300, 190, ENVL(96, 66)) + it('k2e2', 300, 190, ENVL(96, 66)) + it('k2e3', 300, 190, ENVL(96, 66)) +
      it('k2q', 0, 100, '<span class="tag ok">✓ Demande qualifiée</span>') +
      it('k2d', 0, 178, DOC(74, 96, 'RÉP.') + '<span>Brouillon de réponse prêt</span>') },
  { id: 'k3', pill: '3/6', lbl: 'bloc', title: 'Facturation et compta', html:
      it('k3doc', 10, 4, DOC(120, 152, 'FACTURE')) + it('k3st', 40, 112, '<span class="stamp">Pré-saisie</span>') +
      it('k3imp', 300, 20, '<span class="tag hot">Impayé</span>') + it('k3rel', 300, 20, '<span class="tag ok">✓ Relancé</span>') +
      it('k3exp', 300, 140, CAL(96) + '<span>Export mensuel prêt</span>') },
  { id: 'k4', pill: '4/6', lbl: 'bloc', title: 'Réunions et suivi client', html:
      it('k4doc', 10, 4, DOC(118, 150, 'NOTES')) +
      it('k4r1', 190, 0, '<span id="k4c1" class="chk"></span><span>Compte rendu</span>') +
      it('k4r2', 190, 72, '<span id="k4c2" class="chk"></span><span>Actions</span>') +
      it('k4r3', 190, 144, '<span id="k4c3" class="chk"></span><span>Mail de suivi</span>') +
      it('k4f', 190, 222, '<span class="tag ok">✓ Dès la fin de la réunion</span>') },
  { id: 'k5', pill: '5/6', lbl: 'bloc', title: 'Documents et onboarding', html:
      it('k5f', 14, 74, FOLDER(180, 136)) + it('k5c', 30, 0, '<span class="tag ok">✓ Dossier client créé</span>') +
      it('k5p1', 620, 60, DOC(60, 76, '')) + it('k5p2', 620, 60, DOC(60, 76, '')) + it('k5p3', 620, 60, DOC(60, 76, '')) +
      it('k5j', 250, 84, '<span class="tag yl">Justificatifs classés</span>') +
      it('k5m', 250, 178, ENVL(86, 60) + '<span>Mail de bienvenue ✓</span>') },
  { id: 'k6', pill: '6/6', lbl: 'bloc', title: 'Pilotage et suivi', html:
      `<div id="k6ch" style="position:absolute;left:10px;top:30px;width:400px;height:240px;">` +
      [90, 130, 112, 168, 150, 196].map((h, i) => `<div id="k6b${i}" class="barc" style="left:${i * 66}px;height:${h}px;transform:scaleY(0)"></div>`).join('') + `</div>` +
      it('k6r', 430, 20, '<span class="tag yl">Rapport hebdo</span>') +
      it('k6a', 430, 110, BELL(62) + '<span class="tag hot">Alerte</span>') +
      it('k6t', 430, 196, '<span>Un indicateur dérive</span>') },
  { id: 'kv', pill: 'Votre accord', lbl: '', title: 'Validation humaine', html:
      it('kvl', 30, 10, LOCK(130, 170)) + it('kvb', 300, 70, '<span class="btn">Valider</span>') +
      it('kvo', 260, 78, '<span class="tag ok" style="font-size:40px;padding:14px 28px">✓ Validé par vous</span>') },
  { id: 'ke', pill: 'Pour commencer', lbl: '', title: 'Échange de cadrage', html:
      it('kec', 20, 40, CLOCK(170)) + it('ken', 230, -6, '<span class="big30">30 min</span>') +
      it('kel', 238, 196, '<span>pour cadrer votre besoin</span>') },
];
$('cards').innerHTML = CARDS.map((c) => `<div id="${c.id}" class="card"><div class="pill"><b>${c.pill}</b>${c.lbl ? `<span>${c.lbl}</span>` : ''}</div>
  <div class="zone">${c.html}</div><div class="bar">${c.title}</div></div>`).join('');

// fenêtres d'affichage des cartes
const HEAD = [5, 7, 10, 12, 14, 16];
const CARD_T = {
  k1: [S(5) - 0.25, S(7) - 0.3], k2: [S(7) - 0.3, S(9) - 0.12], k3: [S(10) - 0.25, S(12) - 0.3],
  k4: [S(12) - 0.3, S(14) - 0.3], k5: [S(14) - 0.3, S(16) - 0.3], k6: [S(16) - 0.3, S(18) - 0.12],
  kv: [S(19) - 0.2, S(20) - 0.3], ke: [S(20) - 0.15, END + 5],
};
function cardAnim(id, t) {
  const [tin, tout] = CARD_T[id], el = $(id);
  const e = clamp01((t - tin) / 0.42), x = clamp01((t - tout) / 0.4);
  if (t < tin - 0.01 || x >= 1) { el.style.opacity = 0; return; }
  const sc = (0.72 + 0.28 * backOut(e)) * (1 - 0.55 * x * x);
  const ty = (1 - e) * 90 - 360 * x * x;
  el.style.opacity = Math.min(1, e * 2.5) * (1 - x);
  el.style.transform = `translateY(${ty}px) scale(${sc})`;
}
function pop(id, t, ta, d = 0.32) {
  const el = $(id); if (!el) return;
  const e = clamp01((t - ta) / d);
  el.style.opacity = Math.min(1, e * 2.2);
  el.style.transform = `scale(${0.55 + 0.45 * backOut(e)})`;
}
const hide = (id) => { $(id).style.opacity = 0; };
function fly(id, t, t0, d, from, to) {
  const el = $(id), k = ss(t0, t0 + d, t);
  el.style.left = lerp(from[0], to[0], k) + 'px'; el.style.top = lerp(from[1], to[1], k) + 'px';
  el.style.opacity = t < t0 - 0.2 ? 0 : (t < t0 ? clamp01((t - t0 + 0.2) / 0.2) : 1 - ss(t0 + d - 0.08, t0 + d + 0.05, t));
  el.style.transform = `scale(${1 - 0.5 * k})`;
}
function cardContents(t) {
  // 1. devis
  const d1 = (f) => at(6, f);
  pop('k1doc', t, S(5) + 0.15); pop('k1st', t, d1(0.08));
  const ln = $('k1line'); ln.style.opacity = t > d1(0.24) ? 1 : 0; ln.style.transform = `scaleX(${ss(d1(0.24), d1(0.24) + 0.5, t)})`;
  pop('k1a', t, d1(0.40)); pop('k1b', t, d1(0.52)); pop('k1c', t, d1(0.64)); pop('k1d', t, d1(0.86));
  // 2. emails
  const d2 = (f) => at(8, f);
  pop('k2t1', t, S(7) + 0.2); pop('k2t2', t, S(7) + 0.32); pop('k2t3', t, S(7) + 0.44);
  fly('k2e1', t, d2(0.0), 0.45, [300, 190], [20, 0]); fly('k2e2', t, d2(0.1), 0.45, [300, 190], [240, 0]); fly('k2e3', t, d2(0.2), 0.45, [300, 190], [490, 0]);
  pop('k2q', t, d2(0.42)); pop('k2d', t, d2(0.72));
  // 3. factures
  const d3 = (f) => at(11, f);
  pop('k3doc', t, S(10) + 0.15); pop('k3st', t, d3(0.22));
  pop('k3imp', t, d3(0.40)); if (t > d3(0.58)) hide('k3imp');
  if (t > d3(0.58)) pop('k3rel', t, d3(0.58)); else hide('k3rel');
  pop('k3exp', t, d3(0.78));
  // 4. réunions
  const d4 = (f) => at(13, f);
  pop('k4doc', t, S(12) + 0.15);
  pop('k4r1', t, S(12) + 0.3); pop('k4r2', t, S(12) + 0.42); pop('k4r3', t, S(12) + 0.54);
  [['k4c1', 0.04], ['k4c2', 0.22], ['k4c3', 0.4]].forEach(([id, f]) => { const on = t > d4(f); $(id).classList.toggle('on', on); $(id).textContent = on ? '✓' : ''; });
  pop('k4f', t, d4(0.66));
  // 5. documents
  const d5 = (f) => at(15, f);
  pop('k5f', t, S(14) + 0.15); pop('k5c', t, d5(0.02));
  fly('k5p1', t, d5(0.30), 0.42, [620, 40], [60, 118]); fly('k5p2', t, d5(0.38), 0.42, [640, 120], [80, 128]); fly('k5p3', t, d5(0.46), 0.42, [600, 200], [100, 133]);
  pop('k5j', t, d5(0.40)); pop('k5m', t, d5(0.70));
  // 6. pilotage
  const d6 = (f) => at(17, f);
  for (let i = 0; i < 6; i++) {
    const b = $('k6b' + i), g = ss(S(16) + 0.25 + i * 0.1, S(16) + 0.55 + i * 0.1, t);
    let h = [90, 130, 112, 168, 150, 196][i];
    if (i === 5) { const dr = ss(d6(0.5), d6(0.5) + 0.35, t); h = lerp(196, 70, dr); b.style.background = dr > 0.3 ? '#FF5A3C' : '#FFC83D'; }
    b.style.height = h + 'px'; b.style.transform = `scaleY(${g})`;
  }
  pop('k6r', t, d6(0.05)); pop('k6a', t, d6(0.55)); pop('k6t', t, d6(0.66));
  // validation
  const dv = (f) => at(19, f);
  pop('kvl', t, S(19) - 0.05); pop('kvb', t, S(19) + 0.2);
  if (t > dv(0.68)) { hide('kvb'); pop('kvo', t, dv(0.68)); } else { hide('kvo'); if (t > dv(0.55)) $('kvb').style.transform = `scale(${1 - 0.1 * pulse(t, dv(0.55), 0.13)})`; }
  // fin
  pop('kec', t, S(20) + 0.05); pop('ken', t, at(20, 0.12)); pop('kel', t, at(20, 0.55));
}

// blocs « ? » → numéros → rangée de progression
const QPOS = [[120, 560], [430, 480], [770, 600], [230, 840], [560, 770], [790, 900]];
$('blocks').innerHTML = [1, 2, 3, 4, 5, 6].map((n) => `<div id="q${n}" class="q"><div class="in"><div class="f">?</div><div class="b">${n}</div></div><div class="ck">✓</div></div>`).join('');
const ROW_Y = 452, ROW_S = 0.56, ROW_GAP = 104, ROW_X0 = (W - (5 * ROW_GAP + 150 * ROW_S)) / 2;
const CLOSE = [[S(9) - 0.12, S(10) - 0.25], [S(18) - 0.12, S(19) - 0.2]];
function blocksAnim(t) {
  let hideK = 0; for (const [a, b] of CLOSE) hideK = Math.max(hideK, vis(t, a, b, 0.12));
  for (let i = 0; i < 6; i++) {
    const el = $('q' + (i + 1)), inner = el.firstChild, ck = el.lastChild;
    const tp = S(3) + 0.12 + i * 0.3, tf = S(4) - 0.06 + i * 0.08, tr = E(4) + 0.15 + i * 0.05;
    if (t < tp) { el.style.opacity = 0; continue; }
    const e = clamp01((t - tp) / 0.3);
    const flip = ss(tf, tf + 0.32, t);
    inner.style.transform = `rotateY(${180 * flip}deg)`;
    const r = ss(tr, tr + 0.55, t);
    const bob = 12 * Math.sin(2 * Math.PI * (t * 0.6 + i * 0.17)) * (1 - r);
    const sx = lerp(QPOS[i][0], ROW_X0 + i * ROW_GAP, r), sy = lerp(QPOS[i][1] + bob, ROW_Y, r);
    // état dans la rangée : bloc courant agrandi, blocs faits cochés
    let cur = -1; for (let k = 0; k < 6; k++) if (t >= S(HEAD[k]) - 0.25) cur = k;
    const allDone = t >= S(18) - 0.2;
    const isCur = r >= 1 && cur === i && !allDone, done = r >= 1 && (i < cur || allDone);
    const big = isCur ? 1 + 0.2 * ss(S(HEAD[i]) - 0.25, S(HEAD[i]) + 0.05, t) : 1;
    const sc = lerp(1, ROW_S, r) * (0.5 + 0.5 * backOut(e)) * big * (1 + 0.12 * pulse(t, tf + 0.1, 0.25));
    const off = (150 * lerp(1, ROW_S, r) * (big - 1)) / 2;
    el.style.left = (sx - off) + 'px'; el.style.top = (sy - off) + 'px';
    el.style.transformOrigin = '0 0'; el.style.transform = `scale(${sc})`;
    const dim = r >= 1 && !isCur && !done && cur >= 0 ? 0.55 : 1;
    el.style.opacity = Math.min(1, e * 2) * dim * (1 - hideK);
    ck.style.opacity = done ? 1 : 0;
  }
}

// sous-titres : phrase découpée en morceaux d'une ligne, affichés d'un bloc
const SUBS = [];
for (const l of L) {
  const words = l.sub.split(' '), parts = []; let cur = '';
  for (const w of words) {
    if (cur && (cur + ' ' + w).length > 27) { parts.push(cur); cur = w; }
    else cur = cur ? cur + ' ' + w : w;
    if (/[,.:?…]$/.test(cur) && cur.length >= 14 && w !== words[words.length - 1]) { parts.push(cur); cur = ''; }
  }
  if (cur) parts.push(cur);
  const tot = parts.reduce((a, p) => a + p.length, 0); let acc = 0;
  parts.forEach((p, k) => {
    const s = l.start - 0.05 + (E(l.i) - l.start) * (acc / tot); acc += p.length;
    const e = k === parts.length - 1 ? l.end + 0.25 : l.start - 0.05 + (E(l.i) - l.start) * (acc / tot);
    SUBS.push({ s, e, txt: p });
  });
}
let lastSub = null;
function subAnim(t) {
  const el = $('sub'); const s = SUBS.find((x) => t >= x.s && t < x.e);
  if (!s) { el.style.opacity = 0; return; }
  if (s !== lastSub) { el.textContent = s.txt; lastSub = s; }
  el.style.opacity = 1;
  el.style.transform = `scale(${0.94 + 0.06 * ss(s.s, s.s + 0.09, t)})`;
}

/* ================= animation globale ================= */
window.renderAt = function renderAt(t) {
  const shot = placeCamera(t);
  const eC = env('C', t), eH = env('H', t);
  // cube : souffle, parole, sauts aux annonces
  let hopY = 0;
  for (const i of [4, ...HEAD]) hopY += 0.32 * pulse(t, S(i) - 0.05, 0.34);
  hopY += 0.25 * pulse(t, at(20, 0.6), 0.32) + 0.25 * pulse(t, at(20, 0.6) + 0.4, 0.32);
  CUBE.position.y = CUBE_POS.y + hopY;
  const breath = 0.012 * Math.sin(t * 2.4);
  cubeBody.scale.set(1 - 0.04 * eC, 1 + breath + 0.08 * eC, 1 - 0.04 * eC);
  CUBE.rotation.y = CUBE_ROT + 0.05 * Math.sin(t * 0.9) + (shot === 'CUBE_LOW' ? -0.35 : shot === 'SIDE_L' ? -1.25 : 0);
  CUBE.rotation.z = 0.05 * Math.sin(t * 7) * eC;
  const bl = (t + 0.4) % 3.3; eyes.scale.y = 1 - 0.9 * pulse(bl, 0, 0.16);
  // homme : souffle, tête, bouche synchronisée, gestes
  torso.scale.y = 1 + 0.01 * Math.sin(t * 2.1);
  MAN.rotation.y = MAN_ROT + 0.03 * Math.sin(t * 0.6);
  head.rotation.x = 0.04 * Math.sin(t * 1.6) - 0.1 * eH;
  head.rotation.z = 0.04 * Math.sin(t * 0.9);
  head.rotation.y = 0.1 * Math.sin(t * 0.5);
  mouth.scale.y = 0.03 + 0.1 * eH;
  const w = vis(t, S(18) - 0.2, E(18) + 0.6, 0.25);
  browL.rotation.z = -0.35 * w; browR.rotation.z = 0.35 * w;
  browL.position.y = browR.position.y = 0.27 + 0.03 * w;
  const hb = (t + 1.7) % 4.1; eyeL.scale.y = eyeR.scale.y = 1 - 0.9 * pulse(hb, 0, 0.14);
  poseArms(t);
  // lampe qui « respire » un peu, plus chaude à la fin
  const warm = 1 + 0.25 * ss(S(20), S(20) + 1.2, t);
  spot.intensity = 45 * warm; lampL.intensity = 22 * warm;
  grade.uniforms.uT.value = t;
  composer.render();
  cardContents(t);
  for (const c of CARDS) cardAnim(c.id, t);
  blocksAnim(t);
  subAnim(t);
};

document.fonts.load('800 58px NU').then(() => { window.renderAt(0); window.ready = true; });
