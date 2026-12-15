// main.js — UNE vidéo = une timeline. Tout est fonction de t (secondes) : renderAt(t) doit être déterministe.
import {
  createStage, nightLights, backdrop, pegboardWall, cityWindow, counter, deskLamp, cubeMascot, blockPerson,
  ss, vis, hop, pulse, setO, slide, subtitles, $,
} from 'lib3d';

// 1. Paramètres de la vidéo (lus par l'enregistreur)
window.VIDEO = { duree: 12, fps: 30 };

// 2. Décor et personnages
const { renderer, scene, camera } = createStage({ parent: $('stage') });
const lights = nightLights(scene);
backdrop(scene);
pegboardWall(scene);
const city = cityWindow(scene);
const { drawers } = counter(scene);
deskLamp(scene);
const cube = cubeMascot(scene, { x: -1.0 });
const perso = blockPerson(scene, { x: 2.9 });

// 3. Sous-titres (mots entre * = couleur d'accent). Caler s/e sur la voix-off.
const updateSub = subtitles($('sub'), [
  { s: 0.2, e: 3.9, t: "Ici, le *hook* de la vidéo." },
  { s: 4.2, e: 7.9, t: "Une *carte* explique le point clé." },
  { s: 8.2, e: 11.9, t: "Et on *conclut*." },
]);

// 4. Timeline
window.renderAt = function renderAt(t) {
  // Caméra : léger balancement, recul final
  camera.position.set(0.35 * Math.sin(t * 0.3), 1, 22 + 2 * ss(9, 12, t));
  camera.lookAt(0, 1, 0);

  // Lumières : la lampe s'allume à 1 s
  lights.lamp.intensity = 3.8 * ss(1.0, 1.6, t);
  city.draw(t, 0.16 + 0.5 * ss(9, 12, t));          // fenêtres qui s'allument à la fin

  // Personnages
  cube.group.position.y = 1.2 + hop(t, [[1.2, 0.9, 0.9], [5.0, 0.8, 0.6]]) + 0.02 * Math.sin(t * 3);
  cube.group.rotation.x = 0.35 * pulse(t, 8.6, 0.7);  // petite révérence
  cube.orb.visible = t > 2 && t < 4;
  perso.group.rotation.y = -0.25 + 0.35 * ss(2.0, 3.0, t);
  perso.rightArm.rotation.z = -1.3 * (ss(7.0, 7.6, t) - ss(8.4, 9.0, t));
  drawers[1].position.z = 0.6 * (ss(4.5, 5.2, t) - ss(7.0, 7.6, t));

  // Surcouches
  setO('carte1', vis(t, 4.4, 8.0));
  slide('carte1', t, 4.4, 300, 0, 0.6);
  $('c2').textContent = t >= 6.0 ? '✓' : '';
  setO('pastille', vis(t, 7.4, 8.0, 0.2));
  setO('titre', vis(t, 9.0, 13, 0.5));

  updateSub(t);
  renderer.render(scene, camera);
};

document.fonts.load('800 64px BG').then(() => { window.renderAt(0); window.ready = true; });
