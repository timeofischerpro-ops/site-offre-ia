(function () {
  'use strict';

  // Démo : affiche les barres et explique les boutons. Aucune donnée n'est envoyée.
  var bars = document.getElementById('bars');
  if (bars && bars.getAttribute('data-values')) {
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

  // Heures économisées par brique : barres proportionnelles (max = 6 h)
  Array.prototype.forEach.call(document.querySelectorAll('.hbar i'), function (i) {
    var h = Number(i.getAttribute('data-h'));
    window.setTimeout(function () {
      i.style.width = Math.round((h / 6) * 100) + '%';
    }, 150);
  });

  // Calcul de rentabilité : uniquement avec les chiffres saisis par le client
  var fmt = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  var $ = function (id) { return document.getElementById(id); };
  function num(id) {
    var v = parseFloat($(id).value);
    return isNaN(v) ? null : v;
  }
  function recalc() {
    var hours = num('roi-hours'), rate = num('roi-rate'), sub = num('roi-sub'), install = num('roi-install');
    $('out-value').textContent = (hours !== null && rate !== null) ? fmt.format(hours * rate) : '—';
    var net = (hours !== null && rate !== null && sub !== null) ? hours * rate - sub : null;
    $('out-net').textContent = net !== null ? fmt.format(net) : '—';
    var payback = '—';
    if (net !== null && install !== null) {
      payback = net > 0 ? (Math.ceil((install / net) * 10) / 10).toString().replace('.', ',') + ' mois' : 'Pas encore rentable';
    }
    $('out-payback').textContent = payback;
  }
  var formRoi = document.getElementById('roi-form');
  if (formRoi) formRoi.addEventListener('submit', function (e) { e.preventDefault(); });
  ['roi-hours', 'roi-rate', 'roi-sub', 'roi-install'].forEach(function (id) {
    $(id).addEventListener('input', recalc);
  });
  recalc();

  var note = document.querySelector('.sim-note');
  Array.prototype.forEach.call(document.querySelectorAll('[data-sim]'), function (btn) {
    btn.addEventListener('click', function () {
      if (note) note.hidden = false;
    });
  });
})();
