/**
 * Standard téléphonique : formulaire « Votre demande » + tableur + envoi vers Make.
 *
 * Chaîne complète :
 *   appel sans réponse → le téléphone (MacroDroid, Android uniquement) prévient Make
 *   → Make note l'appel dans Supabase et renvoie le texte du SMS (avec le lien prérempli)
 *   → le téléphone envoie le SMS depuis le vrai numéro de l'artisan
 *   → l'appelant remplit le formulaire (nom, besoin, urgence, créneau de rappel)
 *   → la réponse arrive dans le Google Sheet (lien natif du formulaire)
 *   → ce script l'envoie à Make : Claude la classe (urgent, devis, normal), Supabase l'enregistre,
 *     l'artisan reçoit un mail d'alerte, et la priorité revient dans l'onglet « Demandes triées ».
 *
 * Installation (une seule fois, dans le compte Google de l'artisan) :
 *  1. script.google.com > Nouveau projet, coller ce fichier, enregistrer.
 *  2. Modifier NOM_ENTREPRISE et MESSAGE_EXCUSE ci-dessous.
 *  3. Exécuter « installer », accepter les autorisations.
 *  4. Paramètres du projet > Propriétés du script : ajouter
 *       WEBHOOK_MAKE = l'adresse du webhook du scénario Make du client
 *       CLE_MAKE     = la clé partagée réglée dans Make (module « Clé partagée »)
 *     Ces deux valeurs ne sont jamais écrites dans ce fichier.
 *  5. Exécuter « afficherLiens » : copier le lien prérempli et le coller dans la fiche client
 *     (Supabase, colonne lien_demande_appel). Le texte NUMERO y est remplacé par le numéro de l'appelant.
 *  6. Exécuter « testerEnvoi » une fois le scénario Make activé (fausse demande, alerte sur la boîte de test).
 */

var NOM_ENTREPRISE = 'Plomberie Démo';
// Message d'excuse, réglable par l'artisan. Reprendre le même texte dans la fiche client
// (Supabase, colonne message_absence) pour qu'il figure aussi dans le SMS.
var MESSAGE_EXCUSE = 'Désolé, je ne suis pas disponible. Quelle est votre demande ?';

var QUESTIONS = {
  nom: 'Votre nom et prénom',
  telephone: 'Votre numéro de téléphone',
  commune: 'Commune de l\'intervention',
  besoin: 'Décrivez votre besoin',
  urgence: 'Est-ce urgent ?',
  rappel: 'Quand pouvons-nous vous rappeler ?'
};
var CHOIX_URGENCE = [
  'Oui, c\'est urgent (fuite, panne, danger)',
  'Non, cela peut attendre quelques jours',
  'Je souhaite un devis'
];
var CHOIX_RAPPEL = ['Le matin', 'Entre 12 h et 14 h', 'Après 17 h', 'Peu importe'];
var ONGLET_TRIE = 'Demandes triées';

function installer() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('FORM_ID')) {
    throw new Error('Déjà installé. Lancez « afficherLiens » pour retrouver les liens.');
  }

  var form = FormApp.create('Votre demande – ' + NOM_ENTREPRISE);
  form.setTitle('Votre demande – ' + NOM_ENTREPRISE)
    .setDescription(MESSAGE_EXCUSE + '\n\n' +
      'Décrivez votre besoin en une minute : votre demande arrive directement chez ' + NOM_ENTREPRISE + '.\n\n' +
      'Vos informations servent uniquement à traiter votre demande et ne sont pas utilisées à d\'autres fins.')
    .setConfirmationMessage('Merci, votre demande est bien reçue. Je vous rappelle dès que possible.')
    .setCollectEmail(false)
    .setAllowResponseEdits(false)
    .setShowLinkToRespondAgain(false);

  form.addTextItem().setTitle(QUESTIONS.nom).setRequired(true);
  var tel = form.addTextItem().setTitle(QUESTIONS.telephone).setRequired(true);
  tel.setValidation(FormApp.createTextValidation()
    .requireTextMatchesPattern('^[+0-9 .()-]{10,20}$')
    .setHelpText('Exemple : 06 12 34 56 78')
    .build());
  form.addTextItem().setTitle(QUESTIONS.commune).setRequired(true);
  form.addParagraphTextItem().setTitle(QUESTIONS.besoin)
    .setHelpText('Exemple : fuite sous l\'évier depuis ce matin, eau coupée.')
    .setRequired(true);
  form.addMultipleChoiceItem().setTitle(QUESTIONS.urgence)
    .setChoiceValues(CHOIX_URGENCE).setRequired(true);
  form.addMultipleChoiceItem().setTitle(QUESTIONS.rappel)
    .setChoiceValues(CHOIX_RAPPEL).setRequired(false);

  var classeur = SpreadsheetApp.create('Demandes après appel manqué – ' + NOM_ENTREPRISE);
  form.setDestination(FormApp.DestinationType.SPREADSHEET, classeur.getId());

  // Onglet lisible par l'artisan : une ligne par demande, avec la priorité donnée par Claude.
  var triees = classeur.getSheetByName('Feuille 1') || classeur.getSheets()[0];
  triees.setName(ONGLET_TRIE);
  triees.getRange(1, 1, 1, 10).setValues([[
    'Reçue le', 'Priorité', 'Résumé', 'Nom', 'Téléphone', 'Commune', 'Besoin',
    'Urgence (client)', 'Rappel souhaité', 'Rappelé ?'
  ]]).setFontWeight('bold');
  triees.setFrozenRows(1);
  triees.getRange('J2:J1000').insertCheckboxes();

  ScriptApp.newTrigger('envoyerAMake').forForm(form).onFormSubmit().create();

  props.setProperties({ FORM_ID: form.getId(), SHEET_ID: classeur.getId() });
  afficherLiens();
}

/** Lien du formulaire, lien prérempli (à mettre dans la fiche client) et lien du tableur. */
function afficherLiens() {
  var props = PropertiesService.getScriptProperties();
  var form = FormApp.openById(props.getProperty('FORM_ID'));
  var itemTel = trouverQuestion_(form, QUESTIONS.telephone);
  var prerempli = form.createResponse()
    .withItemResponse(itemTel.asTextItem().createResponse('NUMERO'))
    .toPrefilledUrl();
  Logger.log('Formulaire : ' + form.getPublishedUrl());
  Logger.log('Lien prérempli (à copier dans la fiche client, NUMERO sera remplacé) : ' + prerempli);
  Logger.log('Tableur : ' + SpreadsheetApp.openById(props.getProperty('SHEET_ID')).getUrl());
}

/** Déclenché à chaque réponse : envoie la demande à Make, puis range la priorité dans le tableur. */
function envoyerAMake(e) {
  var props = PropertiesService.getScriptProperties();
  var r = {};
  e.response.getItemResponses().forEach(function (ir) {
    r[ir.getItem().getTitle()] = String(ir.getResponse()).slice(0, 2000);
  });
  var demande = {
    type: 'demande',
    cle: props.getProperty('CLE_MAKE') || '',
    date: e.response.getTimestamp().toISOString(),
    nom: r[QUESTIONS.nom] || '',
    telephone: r[QUESTIONS.telephone] || '',
    commune: r[QUESTIONS.commune] || '',
    besoin: r[QUESTIONS.besoin] || '',
    urgence: r[QUESTIONS.urgence] || '',
    rappel: r[QUESTIONS.rappel] || ''
  };

  var priorite = '', resume = '';
  var url = props.getProperty('WEBHOOK_MAKE');
  if (!url) {
    priorite = prioriteDeSecours_(demande.urgence);
    resume = 'Make non relié : demande non classée par l\'IA.';
  } else {
    var rep = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json',
      payload: JSON.stringify(demande), muteHttpExceptions: true
    });
    var texte = rep.getContentText() || '';
    if (rep.getResponseCode() < 300 && texte.indexOf('\n') > 0) {
      priorite = texte.split('\n')[0].trim();
      resume = texte.split('\n').slice(1).join(' ').trim();
    } else {
      priorite = prioriteDeSecours_(demande.urgence);
      resume = 'Non classée par l\'IA (Make : ' + rep.getResponseCode() + ', ' + texte.slice(0, 60) + ').';
      // Rien n'est perdu : la réponse est dans le tableur. On prévient le propriétaire du script.
      MailApp.sendEmail(Session.getEffectiveUser().getEmail(),
        'Standard : une demande n\'a pas été transmise à Make',
        'La demande de ' + demande.nom + ' (' + demande.telephone + ') est dans le tableur, ' +
        'mais Make a répondu ' + rep.getResponseCode() + '. Vérifiez que le scénario est actif.');
    }
  }

  var feuille = SpreadsheetApp.openById(props.getProperty('SHEET_ID')).getSheetByName(ONGLET_TRIE);
  feuille.appendRow([e.response.getTimestamp(), priorite].concat(
    [resume, demande.nom, demande.telephone, demande.commune, demande.besoin, demande.urgence, demande.rappel].map(texteSansFormule_),
    [false]));
  var ligne = feuille.getLastRow();
  var couleur = /URGENT/i.test(priorite) ? '#fde2e1' : (/devis/i.test(priorite) ? '#e3f5ec' : null);
  if (couleur) feuille.getRange(ligne, 1, 1, 9).setBackground(couleur);
}

/** Priorité sans l'IA : on se fie au choix de l'appelant. */
function prioriteDeSecours_(urgence) {
  if (/urgent/i.test(urgence)) return 'URGENT';
  if (/devis/i.test(urgence)) return 'Demande de devis';
  return 'À rappeler';
}

/** Test sans formulaire : envoie une fausse demande (alerte sur la boîte du client de test). */
function testerEnvoi() {
  var faux = {
    response: {
      getTimestamp: function () { return new Date(); },
      getItemResponses: function () {
        return [
          [QUESTIONS.nom, 'Test Démo'], [QUESTIONS.telephone, '06 00 00 00 00'],
          [QUESTIONS.commune, 'Chalon-sur-Saône'],
          [QUESTIONS.besoin, 'TEST : fuite sous l\'évier depuis ce matin, eau coupée.'],
          [QUESTIONS.urgence, CHOIX_URGENCE[0]], [QUESTIONS.rappel, CHOIX_RAPPEL[3]]
        ].map(function (p) {
          return { getItem: function () { return { getTitle: function () { return p[0]; } }; },
                   getResponse: function () { return p[1]; } };
        });
      }
    }
  };
  envoyerAMake(faux);
}

function trouverQuestion_(form, titre) {
  var items = form.getItems();
  for (var i = 0; i < items.length; i++) if (items[i].getTitle() === titre) return items[i];
  throw new Error('Question introuvable : ' + titre);
}

// Empêche qu'un texte saisi par l'appelant soit interprété comme une formule par le tableur.
function texteSansFormule_(valeur) {
  return typeof valeur === 'string' && /^\s*[=+\-@]/.test(valeur) ? "'" + valeur : valeur;
}
