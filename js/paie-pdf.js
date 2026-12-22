/* PDF d'une fiche de paie, sur le modèle de l'arrêté du 25 février 2016 :
   mêmes rubriques, même ordre. Fabriqué dans le navigateur avec jsPDF. */
window.PaieBulletin = function (fiche, P) {
  'use strict';
  var r = fiche.resultat, e = fiche.saisie.entreprise, s = fiche.saisie.salarie, m = fiche.saisie.mois;
  var brouillon = fiche.statut !== 'definitive', bat = e.activite === 'batiment';
  var d = new window.PaiePdf({ unit: 'mm', format: 'a4' });
  var G = 14, D = 196, y = 16, ENCRE = [23, 32, 43], GRIS = [92, 104, 117], TRAIT = [200, 207, 214];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var p = m.mois.split('-'), dernier = new Date(+p[0], +p[1], 0).getDate(), mois = MOIS[+p[1] - 1] + ' ' + p[0];
  // Les polices intégrées du PDF ne connaissent que l'alphabet latin courant.
  function net(t) { return String(t == null ? '' : t).replace(/[\u202f\u00a0]/g, ' ').replace(/[^\u0020-\u00ff\u2018\u2019\u201c\u201d\u2013\u2014\u2026\u20ac\u0152\u0153\n]/g, '?'); }
  function n2(n) { return n === 0 || n == null ? '' : P.eur(n).replace(' €', ''); }
  function t2(t) { return t == null || t === 0 ? '' : String(Math.round(t * 1000) / 1000).replace('.', ',') + ' %'; }
  function ecrit(t, x, yy, o) {
    o = o || {};
    d.setFont('helvetica', o.gras ? 'bold' : 'normal'); d.setFontSize(o.taille || 8.5); d.setTextColor.apply(d, o.couleur || ENCRE);
    d.text(net(t), x, yy, { align: o.align || 'left', maxWidth: o.large });
  }
  function coupe(t, large, taille, gras) { d.setFont('helvetica', gras ? 'bold' : 'normal'); d.setFontSize(taille); return d.splitTextToSize(net(t), large); }
  function trait(yy, c) { d.setDrawColor.apply(d, c || TRAIT); d.setLineWidth(c ? 0.35 : 0.15); d.line(G, yy, D, yy); }
  function filigrane() {
    if (!brouillon) return;
    d.setFillColor(255, 241, 204); d.rect(G, 8, D - G, 6, 'F');
    ecrit('BROUILLON, à vérifier avant remise au salarié', (G + D) / 2, 12.2, { gras: 1, align: 'center', taille: 9, couleur: [110, 70, 0] });
  }
  function place(h) { if (y + h > 284) { d.addPage(); filigrane(); y = 20; } }

  filigrane(); y = 21;
  ecrit('Bulletin de paie', G, y, { gras: 1, taille: 16 });
  ecrit('Période du 01/' + p[1] + '/' + p[0] + ' au ' + dernier + '/' + p[1] + '/' + p[0], D, y - 3, { align: 'right', gras: 1, taille: 9.5 });
  ecrit('Payé le ' + P.jour(m.date_paiement), D, y + 1.5, { align: 'right', taille: 9 });
  y += 7;

  // Employeur et salarié.
  var conv = bat ? P.CONVENTIONS_BTP[s.categorie === 'etam' ? '2609' : s.categorie === 'cadre' ? '2420' : e.effectif === 'moins de 11' ? '1596' : '1597'] : e.convention;
  function cadre(x, l, titre, lignes) {
    var yy = y + 9;
    lignes.forEach(function (t, i) { coupe(t, l - 6, i ? 8.3 : 9.5, !i).forEach(function (u) { ecrit(u, x + 3, yy, { gras: !i, taille: i ? 8.3 : 9.5 }); yy += i ? 3.9 : 4.4; }); });
    return function (h) { d.setDrawColor.apply(d, TRAIT); d.setLineWidth(0.2); d.rect(x, y, l, h); ecrit(titre, x + 3, y + 4.4, { taille: 7.3, couleur: GRIS }); };
  }
  function haut(lignes, l) { return lignes.reduce(function (t, u, i) { return t + coupe(u, l - 6, i ? 8.3 : 9.5, !i).length * (i ? 3.9 : 4.4); }, 8.5); }
  var A = [e.nom, (e.adresse || '').replace(/\s*\n\s*/g, ', '), 'SIRET ' + e.siret + ', code APE ' + e.ape.toUpperCase(), 'Convention collective : ' + conv];
  var B = [s.nom].concat(s.adresse ? [s.adresse.replace(/\s*\n\s*/g, ', ')] : [], ['Emploi : ' + s.emploi, 'Classification : ' + s.classification, 'Contrat : ' + s.contrat + ', depuis le ' + P.jour(s.entree) + (s.contrat === 'CDD' ? ' jusqu’au ' + P.jour(s.fin) : '')]);
  var L = (D - G - 4) / 2, h = Math.max(haut(A, L), haut(B, L)) + 1;
  cadre(G, L, 'EMPLOYEUR', A)(h); cadre(G + L + 4, L, 'SALARIÉ', B)(h);
  y += h + 6;

  // Tableau à colonnes : libellé, base ou nombre, taux salarié, part salarié, part employeur.
  var C = [112, 133, 163, D - 1];
  function entete(t) { place(12); d.setFillColor(235, 239, 243); d.rect(G, y - 4, D - G, 5.8, 'F'); ecrit(t[0], G + 1, y, { gras: 1, taille: 8 }); t.slice(1).forEach(function (u, i) { ecrit(u, C[i], y, { gras: 1, taille: 8, align: 'right' }); }); y += 5.4; }
  function rang(t, o) {
    o = o || {};
    var lib = coupe(t[0], (o.libre || 78) - (o.retrait || 0), 8.3, o.gras); place(lib.length * 3.6 + 1);
    if (o.total) trait(y - 3.3, ENCRE);
    lib.forEach(function (u, i) { ecrit(u, G + 1 + (o.retrait || 0), y + i * 3.6, { gras: o.gras, taille: 8.3 }); });
    t.slice(1).forEach(function (u, i) { if (u) ecrit(u, C[i], y, { gras: o.gras, taille: 8.3, align: 'right' }); });
    y += lib.length * 3.6 + (o.total ? 1.6 : 0.75);
  }
  entete(['Salaire', 'Nombre', 'Taux', '', 'Montant']);
  r.gains.forEach(function (g) { rang([g.libelle, g.nombre == null ? '' : P.eur(g.nombre).replace(' €', ' h'), g.taux == null ? '' : g.taux.toFixed(4).replace('.', ','), '', n2(g.montant)]); });
  y += 1; rang(['Salaire brut', '', '', '', n2(r.brut)], { gras: 1, total: 1 });
  y += 2.5;

  entete(['Cotisations et contributions sociales', 'Base', 'Taux salarié', 'Part salarié', 'Part employeur']);
  var ordre = ['sante', 'atmp', 'retraite', 'famille', 'chomage', 'apec', 'autres', 'statutaires', 'csg'], prevoyance = null, note = false;
  function lib(l) { if (l.corrige) note = true; return l.libelle + (l.corrige ? ' *' : ''); }
  ordre.forEach(function (k) {
    var ls = r.lignes.filter(function (l) { return l.rubrique === k && (l.sal || l.emp); });
    if (!ls.length) return;
    if (k === 'autres') {
      if (ls.some(function (l) { return l.corrige; })) note = true;
      return rang([P.RUBRIQUES.autres + ' (détail en annexe)', '', '', '', n2(P.arrondi(ls.reduce(function (t, l) { return t + l.emp; }, 0)))]);
    }
    if (k === 'sante' || k === 'retraite') rang([P.RUBRIQUES[k]], { gras: 1 });
    ls.forEach(function (l) { rang([lib(l), l.base == null ? '' : n2(l.base), t2(l.tauxSal), n2(l.sal), n2(l.emp)], { retrait: k === 'sante' || k === 'retraite' ? 2.5 : 0 }); });
  });
  r.lignes.forEach(function (l) { if (l.rubrique === 'facultatives') prevoyance = l; });
  var ps = prevoyance ? prevoyance.sal : 0, pe = prevoyance ? prevoyance.emp : 0;
  y += 1; rang(['Total des cotisations et contributions', '', '', n2(P.arrondi(r.totalSal - ps)), n2(P.arrondi(r.totalEmp - pe))], { gras: 1, total: 1 });
  if (r.exoneration.sal || r.exoneration.emp) rang([lib(r.exoneration), '', '', r.exoneration.sal ? '-' + n2(r.exoneration.sal) : '', r.exoneration.emp ? '-' + n2(r.exoneration.emp) : '']);
  if (prevoyance) { rang([P.RUBRIQUES.facultatives], { gras: 1 }); rang([lib(prevoyance), n2(prevoyance.base), t2(prevoyance.tauxSal), n2(ps), n2(pe)], { retrait: 2.5 }); }
  y += 2.5;

  function grand(t, v, f) { place(9); d.setFillColor.apply(d, f || [235, 239, 243]); d.rect(G, y - 4.4, D - G, 7, 'F'); ecrit(t, G + 2, y + 0.2, { gras: 1, taille: 10 }); ecrit(P.eur(v), D - 2, y + 0.2, { gras: 1, taille: 10, align: 'right' }); y += 8.4; }
  function fig(id) { if (r.figes && r.figes[id] !== undefined) { note = true; return ' *'; } return ''; }
  grand('Montant net social' + fig('mns'), r.montantNetSocial);
  if (r.autres.length) { rang(['Remboursements et déductions diverses'], { gras: 1 }); r.autres.forEach(function (a) { rang([a.libelle, '', '', n2(a.montant), '']); }); y += 1.5; }
  grand('Net à payer avant impôt sur le revenu', r.netAvantImpot);
  entete(['Impôt sur le revenu', 'Base', 'Taux', 'Montant', 'Cumul annuel']);
  rang(['Montant net imposable' + fig('imposable'), '', '', n2(r.netImposable), n2(r.cumuls.imposable)]);
  rang(['Impôt sur le revenu prélevé à la source' + (r.pasNeutre ? ', taux neutre' : '') + fig('pas'), n2(r.netImposable), (t2(r.tauxPas) || '0 %'), '-' + (n2(r.pas) || '0,00'), n2(r.cumuls.pas)]);
  if (r.hsExonerees || r.cumuls.hs) rang(['Montant net des heures supplémentaires exonérées', '', '', n2(r.hsExonerees), n2(r.cumuls.hs)]);
  y += 2.5;
  grand('Net à payer au salarié', r.netPaye, [214, 236, 246]);
  rang(['Total versé par l’employeur', '', '', '', n2(r.totalEmployeur)], { gras: 1 });
  rang(['Dont allègements de cotisations de l’employeur', '', '', '', n2(r.exoneration.emp) || '0,00']);
  y += 2;
  function para(t) { coupe(t, D - G, 7.6).forEach(function (u) { place(4); ecrit(u, G, y, { taille: 7.6, couleur: GRIS }); y += 3.5; }); y += 0.8; }
  if (note) para('* Montant corrigé par l’employeur.');
  para('Pour en savoir plus sur le bulletin de paie : www.service-public.fr. Dans votre intérêt, et pour vous aider à faire valoir vos droits, conservez ce bulletin de paie sans limitation de durée.');

  // Annexe : détail des charges de l'employeur.
  var det = r.lignes.filter(function (l) { return l.rubrique === 'autres' && l.emp; }), ex = r.exoneration.detail || [];
  place(16 + (det.length + ex.length) * 4.4); y += 3;
  ecrit('Annexe : détail', G, y, { gras: 1, taille: 10 }); y += 6;
  entete(['Autres charges dues par l’employeur', 'Base', 'Taux', '', 'Part employeur']);
  det.forEach(function (l) { rang([lib(l), n2(l.base), t2(l.tauxEmp), '', n2(l.emp)]); });
  if (ex.length && !r.exoneration.corrige) { y += 2.5; entete(['Allègements de cotisations', '', '', 'Part salarié', 'Part employeur']); ex.forEach(function (x) { rang([x.libelle, '', '', n2(x.sal), n2(x.emp)]); }); }

  var pages = d.getNumberOfPages();
  for (var i = 1; i <= pages; i++) { d.setPage(i); ecrit(s.nom + ', ' + mois, G, 291, { taille: 7.3, couleur: GRIS }); ecrit('Page ' + i + ' sur ' + pages, D, 291, { taille: 7.3, couleur: GRIS, align: 'right' }); }
  d.setProperties({ title: 'Bulletin de paie, ' + mois });
  return d;
};
