// lib3d.js — briques low-poly réutilisables pour des vidéos verticales 3D rendues image par image.
// Unités : 1 unité ≈ 123 px à l'écran avec la caméra par défaut (distance 22, fov 40, 1080×1920).
import * as THREE from 'three';
export { THREE };

/* ---------- temps & animation ---------- */
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
/** smoothstep de a à b : 0 avant a, 1 après b, courbe douce entre les deux */
export const ss = (a, b, t) => { const x = clamp01((t - a) / (b - a)); return x * x * (3 - 2 * x); };
export const lerp = (a, b, k) => a + (b - a) * k;
/** visibilité d'un élément : fondu entrant à tin, sortant à tout (durée fd) */
export const vis = (t, tin, tout, fd = 0.35) => ss(tin, tin + fd, t) * (1 - ss(tout, tout + fd, t));
/** saut : liste [[début, durée, hauteur], ...] → décalage vertical à l'instant t */
export const hop = (t, hops) => {
  for (const [t0, d, h] of hops) if (t >= t0 && t <= t0 + d) return h * Math.sin(Math.PI * (t - t0) / d);
  return 0;
};
/** pulsation unique (0→1→0) entre t0 et t0+d, utile pour révérence, pression, flash */
export const pulse = (t, t0, d) => (t >= t0 && t <= t0 + d ? Math.sin(Math.PI * (t - t0) / d) : 0);
export function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- scène ---------- */
export function createStage({ width = 1080, height = 1920, clear = 0x120d1a, fov = 40, camZ = 22, camY = 1, parent } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height);
  renderer.setClearColor(clear, 1);
  (parent || document.body).prepend(renderer.domElement);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 300);
  camera.position.set(0, camY, camZ);
  camera.lookAt(0, camY, 0);
  return { renderer, scene, camera };
}

/** matériau « low-poly » : facettes visibles (flatShading), mat. emissive > 0 pour qu'une couleur reste vive dans le noir */
export const std = (color, o = {}) =>
  new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, metalness: 0, ...o });
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export function mesh(geo, mat, x, y, z, parent) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (draw) draw(g, w, h);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return { c, g, tex };
}

/* ---------- éclairages ---------- */
/** Nuit : ambiance violette froide + lune + lampe chaude (intensité animable) */
export function nightLights(scene, { lampPos = [-3.0, 3.2, 1.4], ambient = 1.15 } = {}) {
  const hemi = new THREE.HemisphereLight(0x9d90c9, 0x3a2a22, ambient);
  const moon = new THREE.DirectionalLight(0xb9a8ff, 0.6); moon.position.set(6, 6, 8);
  const lamp = new THREE.PointLight(0xffc766, 0, 22, 1.2); lamp.position.set(...lampPos);
  scene.add(hemi, moon, lamp);
  return { hemi, moon, lamp };
}
/** Jour : lumière blanche douce + soleil chaud */
export function dayLights(scene) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 1.4);
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.6); sun.position.set(-5, 8, 6);
  scene.add(hemi, sun);
  return { hemi, sun };
}

/* ---------- décor ---------- */
export function backdrop(scene, { color = 0x17111f, floor = 0x2c2019, floorY = -2.5 } = {}) {
  mesh(new THREE.PlaneGeometry(60, 30), std(color), 0, 2, -3.3, scene);
  mesh(new THREE.PlaneGeometry(60, 20), std(floor), 0, floorY, 6, scene).rotation.x = -Math.PI / 2;
}

export function pegboardWall(scene, { x = -1.6, y = 1.05, z = -1.5, w = 6, h = 7.1, color = '#E3BE84', hole = '#7d4f24' } = {}) {
  const pw = 640, ph = Math.round(640 * h / w);
  const t = canvasTex(pw, ph, (g) => {
    g.fillStyle = color; g.fillRect(0, 0, pw, ph);
    g.fillStyle = hole;
    for (let yy = 20; yy < ph; yy += 40) for (let xx = 20; xx < pw; xx += 40) { g.beginPath(); g.arc(xx, yy, 7, 0, Math.PI * 2); g.fill(); }
  });
  return mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.95 }), x, y, z, scene);
}

/** Fenêtre sur une ville de nuit. Retourne { draw(t, ratioAllume) } à appeler à chaque image. */
export function cityWindow(scene, { x = 2.96, y = 1.05, z = -1.5, w = 3.2, h = 7.1, seed = 7 } = {}) {
  const W = Math.round(w * 100), H = Math.round(h * 100);
  const R = rng(seed), blds = [];
  const cols = ['#4A3F6B', '#5B4A7A', '#6B5B8E', '#3f3461', '#7a6a9a'];
  for (let xx = 0; xx < W;) {
    const bw = 26 + R() * 42, bh = H * (0.25 + R() * 0.6);
    blds.push({ x: xx, w: bw, h: bh, col: cols[Math.floor(R() * cols.length)] });
    xx += bw + (R() < 0.35 ? 0 : 4);
  }
  const RW = rng(seed * 13), wins = [];
  for (const b of blds) for (let yy = 40; yy < b.h - 26; yy += 28) for (let xx = b.x + 8; xx < b.x + b.w - 12; xx += 17)
    wins.push({ x: xx, y: H - yy - 14, r: RW() });
  const city = canvasTex(W, H);
  mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: city.tex }), x, y, z, scene);
  const mull = canvasTex(W, H, (g) => {
    g.fillStyle = '#140d1a';
    for (let yy = 0; yy <= H; yy += Math.round(H / 5)) g.fillRect(0, yy - 5, W, 10);
    for (const xx of [0, W / 2, W - 3]) g.fillRect(xx - 5, 0, 10, H);
  });
  mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: mull.tex, transparent: true, depthWrite: false }), x, y, z + 0.08, scene);
  return {
    draw(t, lit = 0.16) {
      const g = city.g;
      const grad = g.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#241b38'); grad.addColorStop(1, '#6e5f94');
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
      for (const b of blds) { g.fillStyle = b.col; g.fillRect(b.x, H - b.h, b.w, b.h); }
      for (const wv of wins) { g.fillStyle = wv.r < lit ? '#FFC766' : '#2b2344'; g.fillRect(wv.x, wv.y, 9, 13); }
      city.tex.needsUpdate = true;
    },
  };
}

/** Comptoir + meuble à tiroirs. Retourne { drawers } (groupes animables, ex. drawers[1].position.z = 0.6). */
export function counter(scene, { x = -1.6, w = 6, top = 1.2, floorY = -2.5, wood = 0xE8C48A, cab = 0xC99E5E, front = 0xD9AE70 } = {}) {
  mesh(box(w, 0.18, 1.9), std(wood), x, top - 0.09, 0, scene);
  const ch = top - 0.2 - floorY;
  mesh(box(w - 0.1, ch, 1.5), std(cab), x, floorY + ch / 2, -0.1, scene);
  const drawers = [];
  const n = 3, dh = ch / n;
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group();
    g.position.set(x, top - 0.2 - dh * (i + 0.5), 0);
    scene.add(g);
    mesh(box(w - 0.3, dh - 0.12, 0.12), std(front), 0, 0, 0.72, g);
    mesh(box(0.9, 0.08, 0.1), std(0x161616), 0, dh * 0.25, 0.8, g);
    drawers.push(g);
  }
  return { drawers };
}

export function deskLamp(scene, { x = -3.7, y = 1.2 } = {}) {
  const k = std(0x161616);
  mesh(box(0.9, 0.12, 0.7), k, x, y, 0, scene);
  mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.4, 8), k, x, y + 1.25, 0, scene);
  mesh(box(1.1, 0.12, 0.12), k, x + 0.25, y + 2.55, 0, scene).rotation.z = -0.35;
  mesh(box(0.9, 0.45, 0.5), k, x + 0.6, y + 2.75, 0, scene).rotation.z = -0.35;
  const bulb = mesh(new THREE.SphereGeometry(0.14, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }), x + 0.6, y + 2.35, 0.2, scene);
  return { bulb, lightPos: [x + 0.7, y + 2.0, 1.4] };
}

/* ---------- personnages ---------- */
/** Mascotte cube : corps, pattes en gradins, yeux. Retourne { group, orb, body }. */
export function cubeMascot(scene, { color = 0xFF5A1F, emissive = 0x4a1606, x = -1, y = 1.2, z = 0.35, size = 1 } = {}) {
  const group = new THREE.Group();
  group.position.set(x, y, z); group.scale.setScalar(size);
  scene.add(group);
  const body = mesh(box(1.6, 1.3, 1.3), std(color, { emissive }), 0, 1.0, 0, group);
  for (const fx of [-0.55, -0.18, 0.18, 0.55]) mesh(box(0.32, 0.36, 0.9), std(color, { emissive }), fx, 0.18, 0, group);
  mesh(box(0.14, 0.32, 0.05), std(0x111111), -0.3, 1.05, 0.67, group);
  mesh(box(0.14, 0.32, 0.05), std(0x111111), 0.3, 1.05, 0.67, group);
  const orb = mesh(new THREE.SphereGeometry(0.14, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffe08a }), 0, 2.45, 0.2, group);
  orb.visible = false;
  return { group, orb, body };
}

/** Personnage en blocs (style Minecraft/low-poly). Pieds à y. Retourne { group, rightArm, leftArm, head }. */
export function blockPerson(scene, {
  x = 2.9, y = -2.5, z = 0.6, rotY = -0.25,
  skin = 0xE8B88A, shirt = 0x2A3FB0, shirtEmissive = 0x0a1a5c, pants = 0x2a2b3d, hair = 0x4a2e1a, scale = 1,
} = {}) {
  const group = new THREE.Group();
  group.position.set(x, y, z); group.rotation.y = rotY; group.scale.setScalar(scale);
  scene.add(group);
  const S = std(shirt, { emissive: shirtEmissive });
  mesh(box(0.42, 1.8, 0.5), std(pants), -0.26, 0.9, 0, group);
  mesh(box(0.42, 1.8, 0.5), std(pants), 0.26, 0.9, 0, group);
  mesh(box(1.2, 1.6, 0.72), S, 0, 2.6, 0, group);
  const arm = (side) => {
    const g = new THREE.Group(); g.position.set(0.8 * side, 3.3, 0); group.add(g);
    mesh(box(0.38, 1.5, 0.38), S, 0, -0.75, 0, g);
    mesh(box(0.4, 0.4, 0.4), std(skin), 0, -1.6, 0, g);
    return g;
  };
  const leftArm = arm(-1), rightArm = arm(1);
  const head = new THREE.Group(); head.position.set(0, 3.9, 0); group.add(head);
  mesh(box(0.9, 1.0, 0.9), std(skin), 0, 0, 0, head);
  mesh(box(0.98, 0.36, 0.98), std(hair), 0, 0.57, 0, head);
  return { group, rightArm, leftArm, head };
}

/* ---------- surcouche HTML (texte net, cartes, sous-titres) ---------- */
export const $ = (id) => document.getElementById(id);
export const setO = (id, v) => { $(id).style.opacity = v; };
/** glissement d'entrée : décalage (dx, dy) en px qui se résorbe entre tin et tin+dur */
export const slide = (id, t, tin, dx = 0, dy = 0, dur = 0.5) => {
  const k = 1 - ss(tin, tin + dur, t);
  $(id).style.transform = `translate(${dx * k}px, ${dy * k}px)`;
};
/** déplacement d'un élément de from=[x,y] à to=[x,y] (px, coin haut-gauche), visible seulement pendant le trajet */
export const flight = (id, t, t0, t1, from, to) => {
  const k = ss(t0, t1, t), el = $(id);
  el.style.opacity = t >= t0 - 0.05 && t <= t1 ? 1 : 0;
  el.style.left = lerp(from[0], to[0], k) + 'px';
  el.style.top = lerp(from[1], to[1], k) + 'px';
};

/** Sous-titres dynamiques mot à mot. segments : [{s, e, t: "texte avec *mots* *clés*"}] */
export function subtitles(el, segments) {
  let cur = -2;
  const parse = (txt) => txt.split(' ').filter(Boolean).map((w) => ({ k: w.includes('*'), w: w.replace(/\*/g, '') }));
  return function update(t) {
    let idx = -1;
    for (let i = 0; i < segments.length; i++) if (t >= segments[i].s && t < segments[i].e) { idx = i; break; }
    if (idx !== cur) {
      cur = idx; el.innerHTML = '';
      if (idx >= 0) for (const w of parse(segments[idx].t)) {
        const s = document.createElement('span'); s.textContent = w.w; if (w.k) s.className = 'k'; el.appendChild(s);
      }
    }
    if (idx < 0) { el.style.opacity = 0; return; }
    el.style.opacity = 1;
    const seg = segments[idx], spans = el.children, n = spans.length;
    const step = Math.max(0.1, (seg.e - seg.s - 0.6) / n);
    for (let i = 0; i < n; i++) spans[i].classList.toggle('on', t >= seg.s + 0.05 + i * step);
  };
}
