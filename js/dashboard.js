(function () {
  'use strict';

  // Calcul de rentabilité : uniquement avec les chiffres saisis par le client
  var fmt = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
  var $ = function (id) { return document.getElementById(id); };
  function num(id) {
    var v = parseFloat($(id).value);
    return isNaN(v) ? null : v;
  }
  function recalc() {
    var hours = num('roi-hours'), rate = num('roi-rate'), sub = num('roi-sub');
    $('out-value').textContent = (hours !== null && rate !== null) ? fmt.format(hours * rate) : '—';
    var net = (hours !== null && rate !== null && sub !== null) ? hours * rate - sub : null;
    $('out-net').textContent = net !== null ? fmt.format(net) : '—';
  }
  var formRoi = document.getElementById('roi-form');
  if (formRoi) formRoi.addEventListener('submit', function (e) { e.preventDefault(); });
  ['roi-hours', 'roi-rate', 'roi-sub'].forEach(function (id) {
    $(id).addEventListener('input', recalc);
  });
  recalc();
})();
