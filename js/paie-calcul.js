/* Calcul d'une fiche de paie (métropole, année 2026, secteur privé).

   Les taux et la réduction générale viennent du moteur officiel de l'Urssaf
   (paquets « modele-social » et « publicodes », licence MIT), fourni par
   js/vendor/paie-moteur.min.js. Ce fichier
   prépare la situation, relit les lignes, puis calcule les totaux du bulletin.
   Les rares règles absentes du moteur sont ci-dessous, avec leur source.

   Aucun réseau, aucun stockage : une fonction, des nombres. Testé par
   outils/paie/tests.mjs. */
(function (racine, fabrique) {
  if (typeof module === 'object' && module.exports) module.exports = fabrique();
  else racine.PaieCalcul = fabrique();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Barèmes vérifiés pour ces mois seulement. Avant de l'étendre : mettre à
  // jour « modele-social », relancer les tests, puis changer PERIODE_MAX.
  var PERIODE_MIN = '2026-01';
  var PERIODE_MAX = '2026-12';

  // Prévoyance du bâtiment lue dans le modèle de l'Urssaf, à comparer au
  // contrat PRO BTP de l'entreprise. Le client peut changer ces taux.
  var PREVOYANCE_BTP = {
    ouvrier: { sal: 0.87, emp: 1.72 },
    etam: { sal: 0.60, emp: 1.25 },
    cadre: { sal: 0, emp: 1.50 }
  };

  // Dans les 1,72 % des ouvriers, 0,60 % ne paie pas la prévoyance mais les
  // indemnités de fin de carrière et le maintien de salaire : cette part n'entre
  // pas dans la base de la CSG ni du forfait social (notice PRO BTP 2026 : 1,12 %).
  var IFC_OUVRIER_BTP = 0.60;

  // ETAM du bâtiment : l'employeur paie 5,76 % de retraite tranche 1 au lieu de
  // 6,01 % (notice PRO BTP, le moteur l'applique). La réduction générale ne couvre
  // que les taux payés par l'employeur (art. D241-7, III), donc 0,25 point de moins.
  var RGDU_ETAM_BTP = 0.0025;

  // Impôt : la grille neutre de 2026 vaut pour les salaires versés à partir du
  // 1er mai 2026, celle de mai 2025 avant (loi n° 2026-103, art. 4 ; BOFiP du
  // 7/04/2026). Le moteur l'applique dès janvier.
  var GRILLE_2026 = '2026-05-01';

  var CONVENTIONS_BTP = {
    '1596': 'Bâtiment, ouvriers, entreprises jusqu’à 10 salariés (IDCC 1596)',
    '1597': 'Bâtiment, ouvriers, entreprises de plus de 10 salariés (IDCC 1597)',
    '2609': 'Bâtiment, ETAM (IDCC 2609)',
    '2420': 'Bâtiment, cadres (IDCC 2420)'
  };

  var CAISSES = [
    ['idf', 'Île-de-France'], ['nord ouest', 'Nord-Ouest'], ['grand ouest', 'Grand Ouest'],
    ['centre ouest', 'Centre-Ouest'], ['centre', 'Centre'], ['grand est', 'Grand Est'],
    ['rhône alpes auvergne', 'Rhône-Alpes Auvergne'], ['méditerranée', 'Méditerranée'],
    ['sud ouest', 'Sud-Ouest']
  ];

  var EFFECTIFS = { 'moins de 11': 10, '11 à 19': 19, '20 à 49': 49 };

  var RUBRIQUES = {
    sante: 'Santé',
    atmp: 'Accidents du travail et maladies professionnelles',
    retraite: 'Retraite',
    famille: 'Famille',
    chomage: 'Assurance chômage',
    apec: 'Cotisations Apec',
    autres: 'Autres charges dues par l’employeur',
    statutaires: 'Cotisations statutaires ou prévues par la convention collective',
    csg: 'CSG et CRDS',
    facultatives: 'Cotisations facultatives'
  };

  function nb(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined) return 0;
    var n = parseFloat(String(v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
    return isFinite(n) ? n : 0;
  }
  // Arrondi au centime, sans l'erreur des nombres à virgule (1,005 -> 1,01).
  function c(n) {
    var r = Math.round((Math.abs(n) + 1e-9) * 100) / 100;
    return n < 0 && r !== 0 ? -r : r;
  }
  function eur(n) { return c(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €'; }

  // --- 1. Du dossier au salaire brut -------------------------------------
  function brut(ent, sal, mois) {
    var refus = [], alertes = [], gains = [];
    var btp = ent.activite === 'batiment';
    var hebdo = nb(sal.heures_hebdo);
    var baseH = c(Math.min(hebdo, 35) * 52 / 12);
    var structH = hebdo > 35 ? c((hebdo - 35) * 52 / 12) : 0;
    // 36e à 43e heure à 25 %, au-delà à 50 %, sauf taux saisis.
    var struct25 = hebdo > 35 ? c((Math.min(hebdo, 43) - 35) * 52 / 12) : 0;
    var struct50 = c(structH - struct25);
    var maj1 = sal.maj1 === '' || sal.maj1 == null ? 25 : nb(sal.maj1);
    var maj2 = sal.maj2 === '' || sal.maj2 == null ? 50 : nb(sal.maj2);
    var tauxH = sal.type_salaire === 'horaire' ? nb(sal.salaire) : (baseH ? nb(sal.salaire) / baseH : 0);
    var salBase = c(sal.type_salaire === 'horaire' ? nb(sal.salaire) * baseH : nb(sal.salaire));

    if (!hebdo || !nb(sal.salaire)) refus.push('Indiquez les heures par semaine et le salaire du salarié.');
    if (hebdo > 48) refus.push('Plus de 48 heures par semaine : c’est au-delà de la durée maximale légale.');
    if (maj1 < 10 || maj2 < 10) refus.push('La majoration des heures supplémentaires ne peut pas être inférieure à 10 %.');

    gains.push({ id: 'base', libelle: 'Salaire de base', nombre: baseH, taux: tauxH, montant: salBase });
    var t1 = tauxH * (1 + maj1 / 100), t2 = tauxH * (1 + maj2 / 100);
    var eStruct25 = c(struct25 * t1), eStruct50 = c(struct50 * t2);
    if (struct25) gains.push({ id: 'hs_c25', libelle: 'Heures supplémentaires du contrat à ' + maj1 + ' %', nombre: struct25, taux: t1, montant: eStruct25 });
    if (struct50) gains.push({ id: 'hs_c50', libelle: 'Heures supplémentaires du contrat à ' + maj2 + ' %', nombre: struct50, taux: t2, montant: eStruct50 });
    var eStruct = c(eStruct25 + eStruct50);

    // Heures supplémentaires du mois, en plus du contrat.
    var h1 = nb(mois.hs1), h2 = nb(mois.hs2);
    if (h1 < 0 || h2 < 0) refus.push('Les heures supplémentaires ne peuvent pas être négatives.');
    if ((h1 || h2) && hebdo < 35) refus.push('Heures complémentaires d’un temps partiel : ce cas n’est pas géré, voyez votre comptable.');
    var e1 = c(h1 * t1), e2 = c(h2 * t2);

    // Absences non payées par l'entreprise : heures d'absence sur heures du mois.
    var absH = 0, absLignes = [];
    (mois.absences || []).forEach(function (a) { if (nb(a.heures) > 0) { absH += nb(a.heures); absLignes.push(a); } });
    var cpH = nb(mois.conges_heures);
    var reelH = nb(mois.heures_mois);
    if ((absH || cpH) && !reelH) refus.push('Indiquez les heures que le salarié aurait dû faire ce mois-ci, pour calculer la retenue.');
    if (reelH && absH + cpH > reelH + 0.001) refus.push('Il y a plus d’heures d’absence que d’heures prévues dans le mois.');
    if (reelH && (reelH > hebdo * 5.2 + 0.01 || reelH < hebdo * 3.4)) alertes.push('Vérifiez les heures prévues dans le mois (' + String(reelH).replace('.', ',') + ' h) : elles ne correspondent pas à ' + String(hebdo).replace('.', ',') + ' h par semaine.');
    var contratEur = c(salBase + eStruct);
    var nonPaye = 0;     // part du contrat non payée par l'entreprise
    var MOTIFS = { sans_solde: 'Absence sans solde', injustifiee: 'Absence non rémunérée', entree: 'Heures avant l’embauche' };
    function dates(a) { return !a.du ? '' : a.au && a.au !== a.du ? ' du ' + jour(a.du) + ' au ' + jour(a.au) : ' le ' + jour(a.du); }
    if (reelH) {
      absLignes.forEach(function (a, i) {
        var part = nb(a.heures) / reelH;
        nonPaye += part;
        gains.push({ id: 'abs_' + i, libelle: (MOTIFS[a.motif] || 'Absence') + dates(a), nombre: nb(a.heures), taux: contratEur / reelH, montant: -c(contratEur * part) });
      });
    }
    if (cpH && reelH) {
      var cp = { du: mois.conges_du, au: mois.conges_au };
      if (btp) {
        nonPaye += cpH / reelH;
        gains.push({ id: 'cp_abs', libelle: 'Congés payés par la caisse' + dates(cp), nombre: cpH, taux: contratEur / reelH, montant: -c(contratEur * cpH / reelH) });
      } else {
        var ret = c(contratEur * cpH / reelH);
        var ind = mois.conges_indemnite === '' || mois.conges_indemnite == null ? ret : c(nb(mois.conges_indemnite));
        gains.push({ id: 'cp_abs', libelle: 'Absence pour congés payés' + dates(cp), nombre: cpH, taux: contratEur / reelH, montant: -ret });
        gains.push({ id: 'cp_ind', libelle: 'Indemnité de congés payés' + dates(cp), nombre: cpH, taux: ind / cpH, montant: ind });
        if (ind < ret) alertes.push('L’indemnité de congés payés est inférieure au salaire habituel : le salarié a droit au plus favorable des deux calculs (salaire maintenu ou un dixième).');
        else alertes.push('Congés payés : l’indemnité reprend le salaire habituel. Comparez avec la règle du dixième et gardez le montant le plus élevé.');
      }
    }
    if (nonPaye > 1) nonPaye = 1;

    if (h1) gains.push({ id: 'hs1', libelle: 'Heures supplémentaires à ' + maj1 + ' %', nombre: h1, taux: t1, montant: e1 });
    if (h2) gains.push({ id: 'hs2', libelle: 'Heures supplémentaires à ' + maj2 + ' %', nombre: h2, taux: t2, montant: e2 });
    var primes = 0;
    (mois.primes || []).forEach(function (p, i) {
      if (!nb(p.montant)) return;
      if (nb(p.montant) < 0) refus.push('Une prime ne peut pas être négative.');
      primes += nb(p.montant);
      gains.push({ id: 'prime_' + i, libelle: p.libelle || 'Prime', montant: c(nb(p.montant)) });
    });
    if (primes && (structH || h1 || h2)) alertes.push('Il y a une prime et des heures supplémentaires : certaines primes liées au travail (rendement, poste…) augmentent aussi le taux des heures supplémentaires. L’outil ne l’applique pas, à vérifier.');

    var total = c(gains.reduce(function (s, g) { return s + g.montant; }, 0));
    var hsEur = c(eStruct * (1 - nonPaye) + e1 + e2);
    var hsH = c(structH * (1 - nonPaye) + h1 + h2);
    // Heures payées, qui servent au Smic de la réduction générale.
    var heures = c(baseH * (1 - nonPaye) + hsH);
    if (hebdo + (h1 + h2) * 12 / 52 > 48) alertes.push('Le total dépasse 48 heures par semaine en moyenne : vérifiez les heures supplémentaires.');
    if (total <= 0) refus.push('Le salaire brut du mois est nul : il n’y a pas de fiche à calculer avec cet outil.');
    return {
      refus: refus, alertes: alertes, gains: gains, brut: total, hsEur: hsEur, hsH: hsH, heures: heures,
      baseH: c(baseH * (1 - nonPaye)), tauxH: tauxH, structH: structH, nonPaye: nonPaye, contratEur: contratEur
    };
  }

  function jour(iso) { var p = String(iso).split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }

  // --- 2. Cas que l'outil refuse -----------------------------------------
  function refusCas(ent, sal, mois) {
    var r = [], m = mois.mois || '';
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) r.push('Choisissez le mois de la fiche.');
    else if (m < PERIODE_MIN) r.push('L’outil ne calcule que les fiches de l’année 2026.');
    else if (m > PERIODE_MAX) r.push('Les taux de ce mois ne sont pas encore dans l’outil. Il est mis à jour dès qu’ils sont publiés : aucune fiche n’est calculée avec d’anciens taux.');
    if ([ent.taux_atmp, ent.taux_vm, ent.taux_conv, sal.mutuelle_sal, sal.mutuelle_emp, sal.prev_sal, sal.prev_emp, mois.conges_heures, mois.conges_indemnite]
      .concat((mois.absences || []).map(function (a) { return a.heures; })).some(function (x) { return nb(x) < 0; })) r.push('Un taux, un montant ou des heures sont négatifs : vérifiez vos réponses.');
    if (ent.lieu !== 'metropole') r.push('Alsace-Moselle et outre-mer : les cotisations sont différentes, ce cas n’est pas géré.');
    if (!EFFECTIFS[ent.effectif]) r.push('L’outil est prévu pour les entreprises de moins de 50 salariés : indiquez votre effectif.');
    if (!nb(ent.taux_atmp)) r.push('Indiquez votre taux accidents du travail (AT/MP), notifié par la Carsat.');
    if (ent.activite === 'batiment' && !ent.caisse) r.push('Indiquez votre caisse de congés du bâtiment.');
    (sal.cas_exclus || []).concat(mois.cas_exclus || []).forEach(function (k) {
      if (CAS_EXCLUS[k]) r.push(CAS_EXCLUS[k] + ' : ce cas n’est pas géré, passez par votre comptable pour cette fiche.');
    });
    if (sal.contrat === 'CDD') {
      if (!sal.fin) r.push('Indiquez la date de fin du CDD.');
      else if (m && sal.fin.slice(0, 7) <= m) r.push('Le contrat se termine ce mois-ci : le solde de tout compte (indemnité de fin de contrat, congés restants) n’est pas géré.');
    }
    (mois.absences || []).concat({ du: mois.conges_du, au: mois.conges_au }).forEach(function (a) {
      if (a.du && a.au && a.au < a.du) r.push('Une absence se termine avant d’avoir commencé : vérifiez les dates.');
    });
    if (sal.entree && m && sal.entree.slice(0, 7) > m) r.push('Le salarié n’était pas encore embauché ce mois-là.');
    if (sal.entree && m && sal.entree.slice(0, 7) === m && sal.entree.slice(8) !== '01' &&
        !(mois.absences || []).some(function (a) { return a.motif === 'entree' && nb(a.heures) > 0; })) {
      r.push('Le salarié est arrivé en cours de mois : ajoutez une absence « Heures avant l’embauche ».');
    }
    return r;
  }

  var CAS_EXCLUS = {
    arret: 'Arrêt maladie, accident du travail, maternité ou paternité',
    intemperies: 'Chômage intempéries ou activité partielle',
    fin: 'Fin de contrat et solde de tout compte',
    apprenti: 'Apprenti, stagiaire, contrat de professionnalisation ou intérimaire',
    dirigeant: 'Dirigeant de l’entreprise',
    forfait: 'Forfait en jours',
    avantages: 'Avantage en nature (véhicule, logement, repas), titres-restaurant',
    saisie: 'Saisie sur salaire',
    epargne: 'Intéressement, participation ou prime de partage de la valeur',
    abattement: 'Déduction forfaitaire spécifique pour frais professionnels',
    exoneration: 'Exonération particulière (zone, aide à l’embauche, temps partiel thérapeutique…)',
    travaux_publics: 'Travaux publics',
    retraite: 'Salarié déjà retraité ou non-résident fiscal'
  };

  // --- 3. Cotisations, avec le moteur de l'Urssaf --------------------------
  function calculer(moteur, ent, sal, mois, corrections) {
    var b = brut(ent, sal, mois);
    var refus = refusCas(ent, sal, mois).concat(b.refus);
    var alertes = b.alertes.slice();
    if (refus.length) return { refus: refus, alertes: alertes };

    var btp = ent.activite === 'batiment';
    var cadre = sal.categorie === 'cadre';
    var S = 'salarié . ';
    var p = mois.mois.split('-');
    var mutS = c(nb(sal.mutuelle_sal)), mutE = c(nb(sal.mutuelle_emp));
    var pvS = c(b.brut * nb(sal.prev_sal) / 100), pvE = c(b.brut * nb(sal.prev_emp) / 100);
    var ouvrierBtp = btp && sal.categorie === 'ouvrier';
    var ifcVide = sal.prev_ifc === undefined || sal.prev_ifc === null || sal.prev_ifc === '';
    var ifcTaux = !ouvrierBtp ? 0 : !ifcVide ? nb(sal.prev_ifc) : nb(sal.prev_emp) === PREVOYANCE_BTP.ouvrier.emp ? IFC_OUVRIER_BTP : 0;
    if (ifcTaux < 0 || ifcTaux > nb(sal.prev_emp)) return { refus: ['La part « fin de carrière » ne peut pas dépasser le taux de prévoyance de l’employeur.'], alertes: alertes };
    if (ouvrierBtp && ifcVide && nb(sal.prev_emp) && !ifcTaux) alertes.push('Prévoyance de l’ouvrier : indiquez dans sa fiche la part « fin de carrière » de votre contrat. Elle n’est pas soumise à la CSG, et sans elle le net est légèrement trop bas.');
    var psc = c(mutE + pvE - c(b.brut * ifcTaux / 100));

    var sit = { 'salarié': 'oui', 'dirigeant': 'non', 'date': '01/' + p[1] + '/' + p[0] };
    sit['entreprise . salariés . effectif'] = EFFECTIFS[ent.effectif] + ' employé';
    sit['établissement . taux ATMP'] = nb(ent.taux_atmp) + '%';
    sit[S + 'contrat'] = "'" + (sal.contrat === 'CDD' ? 'CDD' : 'CDI') + "'";
    if (sal.contrat === 'CDD') sit[S + 'rémunération . indemnités CDD'] = '0 €/mois';
    if (cadre) sit[S + 'contrat . statut cadre'] = 'oui';
    if (btp) {
      sit[S + 'convention collective'] = "'BTP'";
      sit[S + 'convention collective . BTP . catégorie'] = "'" + sal.categorie + "'";
      sit[S + 'convention collective . BTP . congés intempéries . caisse de rattachement'] = "'" + ent.caisse + "'";
      sit[S + 'cotisations . exonérations . RGDU . caisse de congés payés'] = 'oui';
    }
    sit[S + 'contrat . salaire brut'] = b.brut + ' €/mois';
    sit[S + 'rémunération . brut'] = b.brut + ' €/mois';
    sit[S + 'cotisations . assiette'] = b.brut + ' €/mois';
    sit[S + 'temps de travail'] = b.heures + ' heure/mois';
    sit[S + 'temps de travail . heures supplémentaires'] = b.hsH + ' heure/mois';
    sit[S + 'rémunération . heures supplémentaires'] = b.hsEur + ' €/mois';
    sit[S + 'rémunération . net . imposable . heures supplémentaires et complémentaires défiscalisées'] = b.hsEur + ' €/mois';
    sit[S + 'cotisations . prévoyances . employeur'] = psc + ' €/mois';
    sit[S + 'cotisations . prévoyances . salarié'] = c(mutS + pvS) + ' €/mois';
    moteur.setSituation(sit);
    function v(regle, prefixe) {
      var n = moteur.evaluate((prefixe === undefined ? S + 'cotisations . ' : prefixe) + regle).nodeValue;
      if (n === null || n === undefined || n === false) return 0;
      if (typeof n !== 'number' || !isFinite(n)) throw new Error('Règle illisible : ' + regle);
      return n;
    }

    if (btp && sal.categorie === 'etam') {
      var TD = 'exonérations . RGDU . Tdelta';
      sit[S + 'cotisations . ' + TD] = Math.round((v(TD) - RGDU_ETAM_BTP) * 1e4) / 1e4;
      moteur.setSituation(sit);
    }

    var smicH = v('SMIC . horaire', '');
    var pmss = v('plafond sécurité sociale', '');
    var pmssProrata = c(pmss * Math.min(1, b.heures / (35 * 52 / 12)));
    if (c(b.tauxH) < smicH) refus.push('Le taux horaire (' + eur(b.tauxH) + ') est inférieur au Smic (' + eur(smicH) + ' brut de l’heure ce mois-là).');
    if (b.brut > pmssProrata) refus.push('Le salaire brut du mois (' + eur(b.brut) + ') dépasse le plafond de la Sécurité sociale (' + eur(pmssProrata) + ') : ce cas demande une régularisation que l’outil ne fait pas.');
    if (refus.length) return { refus: refus, alertes: alertes };

    // --- Lignes ---
    var lignes = [];
    function ligne(id, rubrique, libelle, base, tS, pS, tE, pE, detail) {
      lignes.push({ id: id, rubrique: rubrique, libelle: libelle, base: base == null ? null : c(base), tauxSal: tS || null, sal: c(pS || 0), tauxEmp: tE || null, emp: c(pE || 0), detail: !!detail });
    }
    var B = b.brut;
    function tx(part) { return Math.round(part / B * 1e6) / 1e4; }
    var maladie = v('maladie . employeur');
    ligne('maladie', 'sante', 'Sécurité sociale : maladie, maternité, invalidité, décès', B, 0, 0, tx(maladie), maladie);
    if (mutS || mutE) ligne('mutuelle', 'sante', 'Complémentaire santé', null, 0, mutS, 0, mutE);
    var at = v('ATMP');
    ligne('atmp', 'atmp', 'Accidents du travail et maladies professionnelles', B, 0, 0, tx(at), at);
    var vps = v('vieillesse . plafonnée . salarié'), vpe = v('vieillesse . plafonnée . employeur');
    ligne('vieillesse_p', 'retraite', 'Sécurité sociale plafonnée', B, tx(vps), vps, tx(vpe), vpe);
    var vds = v('vieillesse . déplafonnée . salarié'), vde = v('vieillesse . déplafonnée . employeur');
    ligne('vieillesse_d', 'retraite', 'Sécurité sociale déplafonnée', B, tx(vds), vds, tx(vde), vde);
    var rs = v('retraite complémentaire-CEG-CET . salarié'), re = v('retraite complémentaire-CEG-CET . employeur');
    ligne('agirc', 'retraite', 'Complémentaire tranche 1', B, tx(rs), rs, tx(re), re);
    var af = v('allocations familiales');
    ligne('famille', 'famille', 'Allocations familiales', B, 0, 0, tx(af), af);
    var ch = v('assurance chômage');
    ligne('chomage', 'chomage', 'Assurance chômage et AGS', B, 0, 0, tx(ch), ch);
    if (cadre) { var aps = v('APEC . salarié'), ape = v('APEC . employeur'); ligne('apec', 'apec', 'Apec', B, tx(aps), aps, tx(ape), ape); }

    // Autres charges de l'employeur : une ligne sur le bulletin, détail en annexe.
    [['fnal', 'Fonds national d’aide au logement (FNAL)', 'FNAL'],
     ['csa', 'Contribution solidarité autonomie', 'CSA'],
     ['dialogue', 'Contribution au dialogue social', 'contribution au dialogue social'],
     ['formation', 'Formation professionnelle', 'formation professionnelle'],
     ['apprentissage', 'Taxe d’apprentissage', 'taxe d\'apprentissage']].forEach(function (a) {
      var m2 = v(a[2]); if (m2) ligne(a[0], 'autres', a[1], B, 0, 0, tx(m2), m2, true);
    });
    if (sal.contrat === 'CDD') { var cpf = v('CPF CDD'); if (cpf) ligne('cpf', 'autres', 'Formation des salariés en CDD (CPF-CDD)', B, 0, 0, tx(cpf), cpf, true); }
    if (nb(ent.taux_vm)) ligne('vm', 'autres', 'Versement mobilité', B, 0, 0, nb(ent.taux_vm), B * nb(ent.taux_vm) / 100, true);
    if (btp) {
      var ci = v('congés intempéries', S + 'convention collective . BTP . '), op = v('OPPBTP', S + 'convention collective . BTP . ');
      ligne('caisse', 'autres', 'Caisse de congés du bâtiment', B, 0, 0, tx(ci), ci, true);
      ligne('oppbtp', 'autres', 'OPPBTP (prévention)', B, 0, 0, tx(op), op, true);
    }
    if (nb(ent.taux_conv)) ligne('conv_emp', 'autres', 'Contributions conventionnelles', B, 0, 0, nb(ent.taux_conv), B * nb(ent.taux_conv) / 100, true);
    ligne('statutaire', 'statutaires', 'Cotisation prévue par la convention', null, 0, 0, 0, 0);

    var cor = corrections || {}, corr = [];
    function corriger(l) {
      var k = cor[l.id]; if (!k) return l;
      ['sal', 'emp'].forEach(function (q) {
        if (k[q] === undefined || k[q] === null || k[q] === '') return;
        var n = c(nb(k[q]));
        if (n !== l[q]) { l[q + 'Calcule'] = l[q]; l[q] = n; l[q === 'sal' ? 'tauxSal' : 'tauxEmp'] = null; l.corrige = true; corr.push(l.id); }
      });
      return l;
    }
    lignes.forEach(corriger);
    if (pvS || pvE || cor.prevoyance) {
      ligne('prevoyance', 'facultatives', 'Prévoyance : incapacité, invalidité, décès' + (ifcTaux ? ', et fin de carrière' : ''), B, nb(sal.prev_sal), pvS, nb(sal.prev_emp), pvE);
      corriger(lignes[lignes.length - 1]);
    }
    function L(id) { for (var i = 0; i < lignes.length; i++) if (lignes[i].id === id) return lignes[i]; return { sal: 0, emp: 0 }; }

    // CSG et CRDS : 98,25 % du brut, plus la mutuelle et la prévoyance payées
    // par l'employeur. La part des heures supplémentaires est à part, car elles
    // ne sont pas imposables.
    var ifc = Math.min(c(B * ifcTaux / 100), L('prevoyance').emp);
    var pscE = c(L('mutuelle').emp + L('prevoyance').emp - ifc);
    // Forfait social, dès 11 salariés (service-public.fr, fiche F31532).
    var tFS = psc ? Math.round(v('forfait social') / psc * 1e4) / 1e2 : 0;
    if (tFS) {
      ligne('forfait_social', 'autres', 'Forfait social sur la mutuelle et la prévoyance', pscE, 0, 0, tFS, pscE * tFS / 100, true);
      var fs = corriger(lignes.pop());
      lignes.splice(lignes.indexOf(L('statutaire')), 0, fs); // avec les autres charges
    }
    var part = v('CSG-CRDS . assiette de base . assiette abattue') / B; // 0,9825
    var tD = v('CSG-CRDS . CSG . déductible . taux'), tN = v('CSG-CRDS . CSG . non déductible . taux') + v('CSG-CRDS . CRDS . taux');
    var bHS = c(b.hsEur * part), bCSG = c(B * part + pscE - bHS);
    ligne('csg_ded', 'csg', 'CSG déductible de l’impôt sur le revenu', bCSG, tD, bCSG * tD / 100, 0, 0);
    ligne('csg_nd', 'csg', 'CSG et CRDS non déductibles de l’impôt sur le revenu', bCSG, tN, bCSG * tN / 100, 0, 0);
    if (b.hsEur) ligne('csg_hs', 'csg', 'CSG et CRDS sur les revenus non imposables', bHS, tD + tN, bHS * (tD + tN) / 100, 0, 0);
    lignes.slice(-3).forEach(function (l) { if (l.rubrique === 'csg') corriger(l); });

    // Exonérations.
    var exo = { id: 'exo', libelle: 'Exonérations et allègements de cotisations', sal: 0, emp: 0, detail: [] };
    var rg = c(v('exonérations . RGDU'));
    if (rg) exo.detail.push({ libelle: 'Réduction générale de cotisations patronales', emp: rg });
    if (b.hsH) {
      var hsS = c(v('exonérations . heures supplémentaires . salarié')), hsE = c(v('exonérations . heures supplémentaires . employeur'));
      exo.sal = hsS;
      exo.detail.push({ libelle: 'Réduction salariale sur les heures supplémentaires', sal: hsS });
      exo.detail.push({ libelle: 'Déduction patronale sur les heures supplémentaires', emp: hsE });
      exo.emp = hsE;
    }
    exo.emp = c(exo.emp + rg);
    corriger(exo);

    // --- Totaux, à partir des lignes arrondies ---
    var totS = c(lignes.reduce(function (s, l) { return s + l.sal; }, 0));
    var totE = c(lignes.reduce(function (s, l) { return s + l.emp; }, 0));
    var cotNet = c(totS - exo.sal);
    var autres = [], rembours = 0;
    if (nb(mois.transport)) { autres.push({ id: 'transport', libelle: 'Remboursement des frais de transport', montant: c(nb(mois.transport)) }); }
    (mois.indemnites || []).forEach(function (i, k) { if (nb(i.montant)) autres.push({ id: 'ind_' + k, libelle: i.libelle || 'Indemnité', montant: c(nb(i.montant)) }); });
    autres.forEach(function (a) { if (a.montant < 0) refus.push('Un remboursement ne peut pas être négatif.'); rembours += a.montant; });
    rembours = c(rembours);
    var acompte = c(nb(mois.acompte));
    if (acompte < 0) refus.push('L’acompte ne peut pas être négatif.');
    if (acompte) autres.push({ id: 'acompte', libelle: 'Acompte déjà versé', montant: -acompte });

    var fige = {};
    function figer(id, calcule) { var k = cor[id]; if (k && k.montant !== undefined && k.montant !== null && k.montant !== '') { var n = c(nb(k.montant)); if (n !== calcule) { fige[id] = calcule; corr.push(id); return n; } } return calcule; }
    // Montant net social : brut moins toutes les cotisations salariales. La part
    // patronale de la mutuelle et de la prévoyance n'y entre que pour les
    // ressources perçues à partir du 1er janvier 2027 (décret n° 2026-1129, art. 3).
    var mns = figer('mns', c(B - cotNet));
    var hsCsg = b.hsEur ? c(b.hsEur - bHS * tD / 100) : 0; // heures sup exonérées, nettes
    var imposable = figer('imposable', c(B - cotNet + L('csg_nd').sal + L('csg_hs').sal + L('mutuelle').emp - b.hsEur));
    var avant = c(B - cotNet + rembours - acompte);
    var tauxPas, neutre = sal.pas_type !== 'personnalise';
    if (neutre) {
      moteur.setSituation({ 'date': (mois.date_paiement || mois.mois + '-28') < GRILLE_2026 ? '01/05/2025' : sit.date, 'salarié': 'oui', 'dirigeant': 'non', 'impôt . revenu imposable': imposable + ' €/mois' });
      tauxPas = v('impôt . taux neutre d\'impôt sur le revenu', '');
      var duree = sal.contrat === 'CDD' && sal.entree && sal.fin ? (new Date(sal.fin) - new Date(sal.entree)) / 864e5 : 999;
      if (duree <= 62) refus.push('CDD de deux mois ou moins avec le taux neutre d’impôt : un abattement particulier s’applique, ce cas n’est pas géré.');
    } else tauxPas = nb(sal.pas_taux);
    if (tauxPas < 0 || tauxPas > 43) refus.push('Le taux d’impôt doit être compris entre 0 et 43 %.');
    var pas = figer('pas', c(imposable * tauxPas / 100));
    var paye = c(avant - pas);
    var totalEmp = c(B + totE - exo.emp + rembours);
    if (paye < 0) refus.push('Le net à payer est négatif : vérifiez l’acompte et les absences.');

    // --- Points à vérifier ---
    var hsAn = c(nb(mois.cumul_hs) + hsCsg);
    if (hsAn > 7500) refus.push('Le salarié dépasse 7 500 € d’heures supplémentaires exonérées d’impôt dans l’année : ce cas n’est pas géré.');
    var psTot = c(L('prevoyance').sal + L('prevoyance').emp - ifc + L('mutuelle').sal);
    if (psTot > 0.05 * pmss + 0.02 * B || pscE > 0.06 * pmss + 0.015 * B) refus.push('La mutuelle et la prévoyance dépassent la limite de déduction : une partie devient imposable, ce cas n’est pas géré.');
    if (mutS + mutE === 0) alertes.push('Aucune mutuelle d’entreprise : elle est obligatoire sauf si le salarié en est dispensé (gardez sa demande écrite).');
    else if (mutE < mutS) alertes.push('L’employeur doit payer au moins la moitié de la mutuelle obligatoire.');
    alertes.push('Le salaire minimum de votre convention collective n’est pas vérifié par l’outil : comparez avec la grille en vigueur.');
    if (btp) {
      alertes.push('Prévoyance : comparez les taux avec votre contrat (PRO BTP ou autre).');
      if (!nb(ent.taux_conv)) alertes.push('Les contributions propres au bâtiment hors caisse de congés et OPPBTP (apprentissage CCCA-BTP, chômage intempéries, organisations professionnelles) ne sont pas calculées. Elles ne changent pas le net du salarié, seulement le coût de l’employeur.');
    } else if (cadre && nb(sal.prev_emp) < 1.5) alertes.push('Cadre : l’employeur doit financer une prévoyance décès d’au moins 1,50 % du salaire jusqu’au plafond.');
    if (rembours) alertes.push('Les remboursements et indemnités sont comptés sans cotisation : c’est vrai seulement dans les limites fixées par l’Urssaf, justificatifs à l’appui.');
    if (rg && p[1] === '12') alertes.push('Décembre : la réduction générale doit être régularisée sur l’année. L’outil calcule chaque mois séparément. Cela ne change que le coût de l’employeur.');
    if ((mois.date_paiement || '') >= '2027-01-01') alertes.push('Salaire versé en 2027 : le montant net social, la grille du taux neutre et l’année fiscale du cumul imposable peuvent changer. L’outil calcule avec les règles de 2026, faites vérifier cette fiche.');
    if (ent.effectif !== 'moins de 11' && !nb(ent.taux_vm)) alertes.push('À partir de 11 salariés, vérifiez si votre commune applique un versement mobilité.');
    if (refus.length) return { refus: refus, alertes: alertes };

    return {
      refus: [], alertes: alertes, corrections: corr, figes: fige,
      mois: mois.mois, gains: b.gains, brut: B, heures: b.heures, heuresSup: b.hsH, heuresSupEur: b.hsEur, heuresBase: b.baseH,
      lignes: lignes, exoneration: exo, totalSal: totS, totalEmp: totE, cotisationsNettes: cotNet,
      montantNetSocial: mns, autres: autres, netAvantImpot: avant, netImposable: imposable, hsExonerees: hsCsg,
      tauxPas: tauxPas, pasNeutre: neutre, pas: pas, netPaye: paye, totalEmployeur: totalEmp,
      cumuls: { brut: c(nb(mois.cumul_brut) + B), imposable: c(nb(mois.cumul_imposable) + imposable), pas: c(nb(mois.cumul_pas) + pas), hs: hsAn, heures: c(nb(mois.cumul_heures) + b.heures) },
      smicHoraire: smicH, plafond: pmssProrata, rgdu: rg, versionMoteur: moteur.__version || ''
    };
  }

  return {
    calculer: calculer, brut: brut, nb: nb, arrondi: c, eur: eur, jour: jour,
    PERIODE_MIN: PERIODE_MIN, PERIODE_MAX: PERIODE_MAX, PREVOYANCE_BTP: PREVOYANCE_BTP, IFC_OUVRIER_BTP: IFC_OUVRIER_BTP,
    CONVENTIONS_BTP: CONVENTIONS_BTP, CAISSES: CAISSES, EFFECTIFS: EFFECTIFS, CAS_EXCLUS: CAS_EXCLUS, RUBRIQUES: RUBRIQUES
  };
});
