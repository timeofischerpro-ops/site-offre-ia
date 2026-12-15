(function () {
  'use strict';

  // Démo : affiche les barres et explique les boutons. Aucune donnée n'est envoyée.
  var bars = document.getElementById('bars');
  if (bars) {
    var values = (bars.getAttribute('data-values') || '').split(',').map(Number);
    var max = Math.max.apply(null, values);
    values.forEach(function (v) {
      var span = document.createElement('span');
      span.setAttribute('role', 'presentation');
      span.title = v + ' emails';
      bars.appendChild(span);
      window.setTimeout(function () {
        span.style.height = Math.round((v / max) * 100) + '%';
      }, 120);
    });
  }

  var note = document.querySelector('.sim-note');
  Array.prototype.forEach.call(document.querySelectorAll('[data-sim]'), function (btn) {
    btn.addEventListener('click', function () {
      if (note) note.hidden = false;
    });
  });
})();
