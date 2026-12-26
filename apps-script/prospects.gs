/**
 * Réception des demandes du site vers le Google Sheet « Fichier prospects ».
 *
 * Installation : voir apps-script/LISEZMOI.md
 *  1. Ouvrir le Google Sheet, Extensions > Apps Script, coller ce fichier.
 *  2. Lancer une fois la fonction « installer » (crée les colonnes, le menu Statut et l'onglet Bilan).
 *  3. Déployer > Nouveau déploiement > Application Web
 *     (Exécuter en tant que : moi / Accès : tout le monde), puis copier l'URL « /exec ».
 */

var ONGLET = 'Prospects';
var ENTETES = [
  'Entreprise', 'Métier', 'Ville', 'Salariés', 'Cible', 'Canal', 'Bloc visé', 'Statut',
  'Premier contact', 'Relance', 'Douleur identifiée', 'Notes', 'Contact', 'Email', 'Téléphone'
];
var STATUTS = ['À contacter', 'Contacté', 'Diagnostic prévu', 'Diagnostic fait', 'Devis envoyé', 'Pilote', 'Client', 'Perdu'];
var CIBLES = ['Artisan bâtiment', 'Artisan services', 'TPE de services', 'Autre'];
var CANAUX = ['Terrain', 'Réseau', 'Email', 'LinkedIn', 'Google Maps', 'Site web'];
var BLOCS = ['Devis et ventes', 'Emails et leads', 'Facturation et compta', 'Réunions et suivi', 'Documents et onboarding', 'Pilotage et suivi'];

/** À lancer une fois pour accorder les autorisations (Sheets et email). Ne modifie rien. */
function autoriser() {
  SpreadsheetApp.getActiveSpreadsheet().getName();
  MailApp.getRemainingDailyQuota();
}

/** Seulement pour un classeur vide : crée les colonnes, les listes et l'onglet Bilan. Inutile si le tableur est déjà prêt. */

function installer() {
  var classeur = SpreadsheetApp.getActiveSpreadsheet();
  var feuille = classeur.getSheetByName(ONGLET) || classeur.getActiveSheet().setName(ONGLET);
  feuille.getRange(1, 1, 1, ENTETES.length).setValues([ENTETES]).setFontWeight('bold').setBackground('#f3f3f3');
  feuille.setFrozenRows(1);
  feuille.getRange('I2:J1000').setNumberFormat('dd/MM/yyyy');
  [['E', CIBLES], ['F', CANAUX], ['G', BLOCS], ['H', STATUTS]].forEach(function (c) {
    feuille.getRange(c[0] + '2:' + c[0] + '1000').setDataValidation(
      SpreadsheetApp.newDataValidation().requireValueInList(c[1], true).setAllowInvalid(true).build()
    );
  });
  feuille.getRange('K2:L1000').setWrap(true);
  feuille.setColumnWidths(1, 8, 130);
  feuille.setColumnWidth(11, 320);
  feuille.setColumnWidth(12, 320);

  var bilan = classeur.getSheetByName('Bilan') || classeur.insertSheet('Bilan');
  bilan.getRange('A1:B7').setValues([
    ['Indicateur', 'Valeur'],
    ['Prospects au total', '=COUNTA(Prospects!A2:A500)'],
    ['Relances à faire aujourd\'hui', '=COUNTIFS(Prospects!J2:J500,"<="&TODAY(),Prospects!H2:H500,"<>Client",Prospects!H2:H500,"<>Perdu",Prospects!A2:A500,"<>")'],
    ['Diagnostics faits', '=COUNTIF(Prospects!H2:H500,"Diagnostic fait")'],
    ['Devis envoyés', '=COUNTIF(Prospects!H2:H500,"Devis envoyé")'],
    ['Pilotes', '=COUNTIF(Prospects!H2:H500,"Pilote")'],
    ['Clients', '=COUNTIF(Prospects!H2:H500,"Client")']
  ]);
  bilan.getRange('A1:B1').setFontWeight('bold');
  bilan.setColumnWidth(1, 240);
}

/** Point d'entrée du formulaire du site. */
function doPost(e) {
  var verrou = LockService.getScriptLock();
  try {
    var d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var erreur = valider(d);
    if (erreur) return repondre({ ok: false, erreur: erreur });

    var cache = CacheService.getScriptCache();
    var empreinte = 'd' + Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, d.email + '|' + d.besoin)
    ).slice(0, 40);
    if (cache.get(empreinte)) return repondre({ ok: true, doublon: true });

    verrou.waitLock(10000);
    var feuille = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(ONGLET);
    var ligne = construireLigne(d, new Date());
    feuille.appendRow(ligne);
    cache.put(empreinte, '1', 600);
    prevenir(d);
    return repondre({ ok: true });
  } catch (err) {
    return repondre({ ok: false, erreur: 'serveur' });
  } finally {
    try { verrou.releaseLock(); } catch (x) {}
  }
}

/** Ouvrir l'URL /exec dans un navigateur affiche ce message : le déploiement fonctionne. */
function doGet() {
  return repondre({ ok: true, message: 'Réception des demandes active.' });
}

function repondre(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet)).setMimeType(ContentService.MimeType.JSON);
}

function nettoyer(valeur, max) {
  var t = String(valeur == null ? '' : valeur).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim();
  if (t.length > max) t = t.slice(0, max);
  // Empêche qu'un texte saisi soit interprété comme une formule par le tableur.
  if (/^[=+\-@]/.test(t)) t = "'" + t;
  return t;
}

function valider(d) {
  if (!d || typeof d !== 'object') return 'format';
  if (d.website) return 'robot';
  if (!d.nom || !d.entreprise || !d.besoin) return 'champs';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(d.email || ''))) return 'email';
  return '';
}

/** Prochain jour ouvré après la date donnée (réponse sous 24 h ouvrées). */
function jourOuvreSuivant(date) {
  var r = new Date(date.getTime());
  do { r.setDate(r.getDate() + 1); } while (r.getDay() === 0 || r.getDay() === 6);
  return r;
}

function construireLigne(d, maintenant) {
  var brut = nettoyer(d.cible, 160);
  var cible = /^(Artisan du bâtiment|Bâtiment et travaux)/.test(brut) ? 'Artisan bâtiment'
    : /^(Artisan de services|Services de proximité)/.test(brut) ? 'Artisan services'
    : /^(TPE de services|Services aux entreprises)/.test(brut) ? 'TPE de services' : 'Autre';
  var notes = [
    d.priorite ? 'Priorité : ' + nettoyer(d.priorite, 80) : '',
    d.volume_devis ? 'Devis par semaine : ' + nettoyer(d.volume_devis, 40) : '',
    d.messagerie ? 'Messagerie : ' + nettoyer(d.messagerie, 40) : '',
    d.logiciels ? 'Autres outils : ' + nettoyer(d.logiciels, 200) : '',
    d.delai ? 'Délai : ' + nettoyer(d.delai, 60) : '',
    d.premier_echange ? 'Premier échange : ' + nettoyer(d.premier_echange, 40) : ''
  ].filter(Boolean).join('\n');
  var contact = nettoyer(d.nom, 120) + (d.fonction ? ' (' + nettoyer(d.fonction, 120) + ')' : '');
  var offre = nettoyer(d.offre, 600).replace(/\s*—\s*Chiffrage sur devis$/, '').replace('Réunions et suivi client', 'Réunions et suivi');
  return [
    nettoyer(d.entreprise, 160),            // Entreprise
    '',                                     // Métier (à préciser au premier contact)
    nettoyer(d.ville, 80),                  // Ville
    nettoyer(d.taille, 60),                 // Salariés
    cible,                                  // Cible
    'Site web',                             // Canal
    offre,                                  // Bloc visé
    'À contacter',                          // Statut
    maintenant,                             // Premier contact
    jourOuvreSuivant(maintenant),           // Relance
    nettoyer(d.besoin, 2000),               // Douleur identifiée
    notes,                                  // Notes
    contact,                                // Contact
    nettoyer(d.email, 160),                 // Email
    nettoyer(d.telephone, 40)               // Téléphone
  ];
}

/** Email de notification envoyé au propriétaire du script. */
function prevenir(d) {
  try {
    var destinataire = Session.getEffectiveUser().getEmail();
    if (!destinataire) return;
    MailApp.sendEmail({
      to: destinataire,
      subject: 'Nouvelle demande du site : ' + nettoyer(d.entreprise, 80),
      body: [
        'Nom : ' + nettoyer(d.nom, 120),
        'Email : ' + nettoyer(d.email, 160),
        'Téléphone : ' + (nettoyer(d.telephone, 40) || '-'),
        'Entreprise : ' + nettoyer(d.entreprise, 160) + ' (' + nettoyer(d.ville, 80) + ')',
        '',
        nettoyer(d.besoin, 2000),
        '',
        'La demande est dans l\'onglet Prospects.'
      ].join('\n')
    });
  } catch (x) {}
}
