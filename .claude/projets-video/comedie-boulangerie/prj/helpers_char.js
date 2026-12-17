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
