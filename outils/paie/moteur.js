// Entrée du fichier js/vendor/paie-moteur.min.js : moteur de calcul de
// l'Urssaf (publicodes) et ses règles (modele-social).
import Engine from 'publicodes';
import regles from 'modele-social';
const muet = { log() {}, warn() {}, error() {} };
window.PaieMoteur = {
  version: __VERSION__,
  creer() { const e = new Engine(regles, { logger: muet }); e.__version = __VERSION__; return e; }
};
