// Tests de js/paie-calcul.js sur des salariés inventés.
// Les valeurs attendues sont recalculées ici à la main, avec les taux 2026
// publiés par l'Urssaf écrits en clair : elles ne viennent pas du moteur.
// Contrôle plus large sur des centaines de cas tirés au sort : audit.mjs.
import Engine from 'publicodes';
import regles from 'modele-social';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const bac = { module: { exports: {} } }; bac.exports = bac.module.exports;
vm.runInNewContext(readFileSync(new URL('../../js/paie-calcul.js', import.meta.url), 'utf8'), bac);
const P = bac.module.exports;
const moteur = new Engine(regles, { logger: { log() {}, warn() {}, error() {} } });
const c = (n) => Math.round((n + 1e-9) * 100) / 100;
let ok = 0, ko = 0;
function test(nom, f) { try { f(); ok++; console.log('✓', nom); } catch (e) { ko++; console.log('✗', nom, '\n   ', e.message.split('\n').slice(0, 6).join('\n    ')); } }
const pres = (a, b, quoi, tol = 0.011) => assert.ok(Math.abs(a - b) <= tol, `${quoi} : obtenu ${a}, attendu ${b}`);
const L = (r, id) => r.lignes.find((l) => l.id === id);

const BAT = { activite: 'batiment', caisse: 'centre', effectif: 'moins de 11', taux_atmp: '5,5', lieu: 'metropole' };
const AUT = { activite: 'autre', effectif: 'moins de 11', taux_atmp: 1.2, lieu: 'metropole' };
const OUV = { categorie: 'ouvrier', contrat: 'CDI', entree: '2024-03-01', type_salaire: 'mensuel', salaire: 2200, heures_hebdo: 39, mutuelle_sal: 40, mutuelle_emp: 40, prev_sal: 0.87, prev_emp: 1.72 };
const EMP = { categorie: 'etam', contrat: 'CDI', entree: '2024-03-01', type_salaire: 'horaire', salaire: 14.5, heures_hebdo: 35, mutuelle_sal: 30, mutuelle_emp: 30, pas_type: 'personnalise', pas_taux: 3.2 };
const calc = (e, s, m, k) => P.calculer(moteur, e, s, m, k);
const tauxCaisse = 20.70;

// Contrôle complet : recalcule chaque total à partir du brut.
function controle(r, { hs = 0, hsH = 0, mutS, mutE, pvS = 0, pvE = 0, smic = 12.02, heures, majo = 1, at, employeurAutres }) {
  const B = r.brut;
  const ps = c(B * pvS / 100), pe = c(B * pvE / 100);
  // Ouvrier du bâtiment : 0,60 % des 1,72 % ne sont pas de la prévoyance (notice PRO BTP 2026).
  const csgPe = c(pe - (pvE === 1.72 ? c(B * 0.006) : 0));
  const base = c(B * 0.9825 + mutE + csgPe - c(hs * 0.9825)), bhs = c(hs * 0.9825);
  const sal = c(B * 0.069) + c(B * 0.004) + c(B * 0.0401) + mutS + ps + c(base * 0.068) + c(base * 0.029) + c(bhs * 0.097);
  const red = c(hs * 0.1131), net = c(sal - red);
  pres(r.cotisationsNettes, net, 'cotisations salariales', 0.02);
  pres(r.netAvantImpot, c(B - net + r.autres.reduce((s, a) => s + a.montant, 0)), 'net avant impôt', 0.02);
  // Sans la part de l'employeur en 2026 (décret n° 2026-1129 du 2/12/2026, art. 3).
  pres(r.montantNetSocial, c(B - net), 'montant net social', 0.02);
  pres(r.netImposable, c(B - net + c(base * 0.029) + c(bhs * 0.097) + mutE - hs), 'net imposable', 0.02);
  pres(r.hsExonerees, hs ? c(hs - bhs * 0.068) : 0, 'heures sup exonérées');
  // Réduction générale 2026 : Smic du 1er janvier, moins de 50 salariés.
  const S = smic * heures;
  let co = B >= 3 * S ? 0 : (0.02 + 0.3781 * Math.pow(0.5 * (3 * S / B - 1), 1.75)) * majo;
  co = Math.round(Math.min(co, 0.3981) * 1e4) / 1e4;
  pres(r.rgdu, B * co, 'réduction générale', 0.02);
  const emp = 13 + at + 8.55 + 2.11 + 6.01 + 5.25 + 4.25 + 0.1 + 0.3 + 0.016 + 0.55 + 0.68 + employeurAutres;
  pres(r.totalEmp, c(B * emp / 100 + mutE + pe), 'cotisations patronales', 0.08);
  pres(r.totalEmployeur, c(B + r.totalEmp - r.rgdu - hsH * 1.5 + r.autres.filter((a) => a.montant > 0).reduce((s, a) => s + a.montant, 0)), 'coût employeur', 0.02);
}
const oppbtp = 0.11 * 1.1314;

test('Ouvrier du bâtiment, 35 h', () => {
  const r = calc(BAT, { ...OUV, heures_hebdo: 35 }, { mois: '2026-11' });
  assert.equal(r.brut, 2200);
  controle(r, { mutS: 40, mutE: 40, pvS: 0.87, pvE: 1.72, heures: 151.67, majo: 100 / 90, at: 5.5, employeurAutres: tauxCaisse + oppbtp });
});
test('Ouvrier du bâtiment, 39 h : heures supplémentaires exonérées', () => {
  const r = calc(BAT, OUV, { mois: '2026-11' });
  const hs = c(17.33 * 2200 / 151.67 * 1.25);
  pres(r.brut, 2200 + hs, 'brut'); pres(r.heuresSupEur, hs, 'montant heures sup');
  controle(r, { hs, hsH: 17.33, mutS: 40, mutE: 40, pvS: 0.87, pvE: 1.72, heures: 169, majo: 100 / 90, at: 5.5, employeurAutres: tauxCaisse + oppbtp });
});
test('Taux de caisse de congés selon la caisse et le mois', () => {
  const t = (caisse, m) => L(calc({ ...BAT, caisse }, OUV, { mois: m }), 'caisse').tauxEmp;
  assert.equal(t('idf', '2026-02'), 19.7); assert.equal(t('idf', '2026-05'), 20.2); assert.equal(t('nord ouest', '2026-11'), 22.85);
});
test('Salarié hors bâtiment, taux horaire', () => {
  const r = calc(AUT, EMP, { mois: '2026-09' });
  pres(r.brut, 14.5 * 151.67, 'brut');
  controle(r, { mutS: 30, mutE: 30, heures: 151.67, at: 1.2, employeurAutres: 0 });
  pres(r.pas, r.netImposable * 0.032, 'impôt'); pres(r.netPaye, r.netAvantImpot - r.pas, 'net payé');
});
test('Temps partiel 24 h', () => {
  const r = calc(AUT, { ...EMP, heures_hebdo: 24 }, { mois: '2026-09' });
  pres(r.brut, 14.5 * 104, 'brut');
  controle(r, { mutS: 30, mutE: 30, heures: 104, at: 1.2, employeurAutres: 0 });
});
test('Heures supplémentaires du mois à 25 et 50 %', () => {
  const r = calc(AUT, EMP, { mois: '2026-09', hs1: 8, hs2: '2,5' });
  const hs = c(8 * 14.5 * 1.25) + c(2.5 * 14.5 * 1.5);
  controle(r, { hs, hsH: 10.5, mutS: 30, mutE: 30, heures: 162.17, at: 1.2, employeurAutres: 0 });
});
test('Absence sans solde : retenue au réel', () => {
  const r = calc(AUT, EMP, { mois: '2026-09', heures_mois: 154, absences: [{ motif: 'sans_solde', heures: 14, du: '2026-09-07', au: '2026-09-08' }] });
  const base = c(14.5 * 151.67);
  pres(r.brut, base - c(base * 14 / 154), 'brut');
  controle(r, { mutS: 30, mutE: 30, heures: c(151.67 * 140 / 154), at: 1.2, employeurAutres: 0 });
});
test('Congés hors bâtiment : salaire maintenu', () => {
  const r = calc(AUT, EMP, { mois: '2026-08', heures_mois: 147, conges_heures: 35, conges_du: '2026-08-03', conges_au: '2026-08-07' });
  pres(r.brut, 14.5 * 151.67, 'brut');
  const r2 = calc(AUT, EMP, { mois: '2026-08', heures_mois: 147, conges_heures: 35, conges_indemnite: 600 });
  assert.ok(r2.brut > r.brut);
});
test('Congés du bâtiment : payés par la caisse, donc retirés', () => {
  const r = calc(BAT, OUV, { mois: '2026-08', heures_mois: 163.8, conges_heures: 39 });
  const plein = 2200 + c(17.33 * 2200 / 151.67 * 1.25);
  pres(r.brut, plein - c(plein * 39 / 163.8), 'brut');
  assert.ok(!r.gains.some((g) => g.id === 'cp_ind'));
});
test('Transport, indemnités et acompte ne changent pas les cotisations', () => {
  const a = calc(AUT, EMP, { mois: '2026-09' });
  const r = calc(AUT, EMP, { mois: '2026-09', transport: 30, indemnites: [{ libelle: 'Paniers', montant: 100 }], acompte: 200 });
  assert.equal(r.cotisationsNettes, a.cotisationsNettes); assert.equal(r.netImposable, a.netImposable); assert.equal(r.montantNetSocial, a.montantNetSocial);
  pres(r.netPaye, a.netPaye + 130 - 200, 'net payé'); pres(r.totalEmployeur, a.totalEmployeur + 130, 'coût');
});
test('Cadre : Apec, et contribution de formation à 1 % dès 11 salariés', () => {
  const r = calc({ ...AUT, effectif: '11 à 19', taux_vm: 0.8 }, { ...EMP, categorie: 'cadre', type_salaire: 'mensuel', salaire: 3500, prev_emp: 1.5 }, { mois: '2026-09' });
  pres(L(r, 'apec').sal, 3500 * 0.00024, 'Apec salarié'); pres(L(r, 'apec').emp, 3500 * 0.00036, 'Apec employeur');
  assert.equal(L(r, 'formation').tauxEmp, 1); assert.equal(L(r, 'vm').emp, 28);
});
test('CDD : contribution CPF-CDD de 1 %, sans indemnité de fin de contrat', () => {
  const r = calc(AUT, { ...EMP, contrat: 'CDD', entree: '2026-07-01', fin: '2026-12-31' }, { mois: '2026-09' });
  assert.equal(L(r, 'cpf').tauxEmp, 1); pres(r.brut, 14.5 * 151.67, 'brut');
});
test('Taux neutre 2026', () => {
  const r = calc(AUT, { ...EMP, pas_type: 'neutre' }, { mois: '2026-09' });
  assert.ok(r.netImposable > 1698 && r.netImposable < 1807 ? r.tauxPas === 1.3 : r.netImposable < 1928 && r.tauxPas === 2.1, `${r.netImposable} ${r.tauxPas}`);
});
test('Corrections du client : totaux refaits', () => {
  const a = calc(AUT, EMP, { mois: '2026-09' });
  const r = calc(AUT, EMP, { mois: '2026-09' }, { vieillesse_p: { sal: L(a, 'vieillesse_p').sal - 10 }, statutaire: { emp: 5 }, pas: { montant: 0 } });
  pres(r.netAvantImpot, a.netAvantImpot + 10, 'net avant impôt'); pres(r.totalEmp, a.totalEmp + 5, 'employeur');
  assert.equal(r.pas, 0); pres(r.netPaye, r.netAvantImpot, 'net payé');
  assert.equal(r.corrections.length, 3);
});
test('Cumuls de l’année', () => {
  const r = calc(AUT, EMP, { mois: '2026-09', cumul_brut: 10000, cumul_imposable: 8000, cumul_pas: 100, cumul_heures: 1000 });
  pres(r.cumuls.brut, 10000 + r.brut, 'brut'); pres(r.cumuls.pas, 100 + r.pas, 'impôt');
});
test('Toutes les fiches : les lignes tombent juste au centime', () => {
  for (let m = 1; m <= 12; m++) for (const [e, s] of [[BAT, OUV], [AUT, EMP]]) {
    const r = calc(e, s, { mois: `2026-${String(m).padStart(2, '0')}`, hs1: m % 3 });
    assert.equal(r.refus.length, 0, r.refus.join());
    pres(r.lignes.reduce((t, l) => t + l.sal, 0), r.totalSal, 'somme salarié', 0.001);
    pres(r.brut - r.cotisationsNettes - r.pas, r.netPaye, 'net', 0.001);
  }
});
test('ETAM du bâtiment : retraite 4,26 / 5,76 et réduction générale sur 0,3756', () => {
  // Notice retraite PRO BTP ; art. D241-7 III du code de la sécurité sociale.
  const r = calc(BAT, { ...EMP, salaire: 18, prev_sal: 0.6, prev_emp: 1.25 }, { mois: '2026-09' });
  const B = r.brut, S = 12.02 * 151.67;
  pres(L(r, 'agirc').sal, B * 0.0426, 'salarié'); pres(L(r, 'agirc').emp, B * 0.0576, 'employeur');
  const co = Math.round((0.02 + 0.3756 * Math.pow(0.5 * (3 * S / B - 1), 1.75)) * 100 / 90 * 1e4) / 1e4;
  pres(r.rgdu, B * co, 'réduction générale', 0.02);
});
test('Forfait social de 8 % : à partir de 11 salariés seulement', () => {
  // service-public.fr F31532. Ouvrier : base = mutuelle + 1,12 % du brut.
  assert.equal(L(calc(BAT, OUV, { mois: '2026-09' }), 'forfait_social'), undefined);
  const r = calc({ ...BAT, effectif: '11 à 19' }, { ...OUV, heures_hebdo: 35 }, { mois: '2026-09' });
  pres(L(r, 'forfait_social').base, 40 + 2200 * 0.0112, 'base'); pres(L(r, 'forfait_social').emp, (40 + 24.64) * 0.08, 'montant');
  assert.equal(L(calc({ ...AUT, effectif: '11 à 19' }, { ...EMP, mutuelle_sal: 0, mutuelle_emp: 0 }, { mois: '2026-09' }), 'forfait_social'), undefined);
});
test('Part « fin de carrière » des ouvriers : saisie, vide ou à zéro', () => {
  const s = { ...OUV, heures_hebdo: 35 }, base = (x) => L(calc(BAT, { ...s, ...x }, { mois: '2026-09' }), 'csg_ded').base;
  pres(base({}), 2200 * 0.9825 + 40 + 24.64, 'par défaut'); pres(base({ prev_ifc: '0,6' }), base({}), 'saisie');
  pres(base({ prev_ifc: '0' }), 2200 * 0.9825 + 40 + 37.84, 'zéro');
  assert.ok(calc(BAT, { ...s, prev_emp: 1.5 }, { mois: '2026-09' }).alertes.some((a) => /fin de carrière/.test(a)));
  assert.ok(calc(BAT, { ...s, prev_ifc: 2 }, { mois: '2026-09' }).refus.length);
});
test('Taux neutre : grille de 2025 pour un salaire versé avant le 1er mai 2026', () => {
  // Loi n° 2026-103, art. 4 : 0 % sous 1 620 € avant le 1er mai, sous 1 635 € après.
  const t = (mois, date_paiement) => { const r = calc(AUT, { ...EMP, pas_type: 'neutre' }, { mois, date_paiement }, { imposable: { montant: 1625 } }); return r.tauxPas; };
  assert.equal(t('2026-04', '2026-04-30'), 0.5); assert.equal(t('2026-04', '2026-05-05'), 0); assert.equal(t('2026-01'), 0.5); assert.equal(t('2026-05'), 0);
});
test('Salaire de décembre versé en 2027 : signalé', () => {
  assert.ok(calc(AUT, EMP, { mois: '2026-12', date_paiement: '2027-01-05' }).alertes.some((a) => /2027/.test(a)));
  assert.ok(!calc(AUT, EMP, { mois: '2026-12', date_paiement: '2026-12-31' }).alertes.some((a) => /2027/.test(a)));
});
const refuse = (nom, e, s, m, motif) => test('Refus : ' + nom, () => { const r = calc(e, s, m); assert.ok(r.refus.length && r.refus.some((x) => motif.test(x)), 'refus obtenus : ' + r.refus.join(' | ')); assert.equal(r.netPaye, undefined); });
refuse('janvier 2027', BAT, OUV, { mois: '2027-01' }, /pas encore/);
refuse('2025', BAT, OUV, { mois: '2025-12' }, /2026/);
refuse('sous le Smic de décembre', AUT, { ...EMP, salaire: 12.4 }, { mois: '2026-12' }, /Smic/);
test('Smic exact accepté', () => assert.equal(calc(AUT, { ...EMP, salaire: 12.51 }, { mois: '2026-12' }).refus.length, 0));
refuse('au-dessus du plafond', AUT, { ...EMP, type_salaire: 'mensuel', salaire: 4100 }, { mois: '2026-09' }, /plafond/);
refuse('arrêt maladie', BAT, OUV, { mois: '2026-09', cas_exclus: ['arret'] }, /Arrêt maladie/);
refuse('apprenti', BAT, { ...OUV, cas_exclus: ['apprenti'] }, { mois: '2026-09' }, /Apprenti/);
refuse('outre-mer ou Alsace-Moselle', { ...BAT, lieu: 'alsace' }, OUV, { mois: '2026-09' }, /Alsace/);
refuse('CDD qui finit dans le mois', AUT, { ...EMP, contrat: 'CDD', entree: '2026-05-01', fin: '2026-09-15' }, { mois: '2026-09' }, /solde/);
refuse('CDD court au taux neutre', AUT, { ...EMP, pas_type: 'neutre', contrat: 'CDD', entree: '2026-09-01', fin: '2026-10-15' }, { mois: '2026-09' }, /neutre/);
refuse('heures complémentaires', AUT, { ...EMP, heures_hebdo: 24 }, { mois: '2026-09', hs1: 4 }, /complémentaires/);
refuse('taux AT/MP absent', { ...AUT, taux_atmp: '' }, EMP, { mois: '2026-09' }, /AT\/MP/);
refuse('embauche en cours de mois non saisie', AUT, { ...EMP, entree: '2026-09-14' }, { mois: '2026-09' }, /avant l’embauche/);
refuse('acompte trop élevé', AUT, EMP, { mois: '2026-09', acompte: 5000 }, /négatif/);
refuse('heures sup au-delà de 7 500 € par an', AUT, EMP, { mois: '2026-09', hs1: 5, cumul_hs: 7450 }, /7 500/);
refuse('plus d’absences que d’heures', AUT, EMP, { mois: '2026-09', heures_mois: 154, absences: [{ motif: 'sans_solde', heures: 160 }] }, /plus d’heures/);

console.log(`\n${ok} réussis, ${ko} en échec`);
process.exit(ko ? 1 : 0);
