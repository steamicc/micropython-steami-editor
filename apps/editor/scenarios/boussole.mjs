// Scenarios of the examples of the compass (LIS2MDL): the pupil turns the board from the panel
// (regler cap, 0 when the top of the screen points north), brings a magnet near it (regler
// aimant), or turns it in every direction for a calibration (declencher tourner, 25 s).
import { TEXTES } from '../src/textes/fr.mjs';

const SON = TEXTES.simulateurSonCoupe;

export default {
  'boussole/cap': [
    { texte: 'N\n' },
    { ecran: 'change' },
    { regler: { cap: 90 } },
    { texte: '\nE\n' },
    { regler: { cap: 225 } },
    { texte: '\nSW\n' },
    { ecran: 'change' },
  ],
  'boussole/inclinee': [
    { texte: 'Boussole prête' },
    { texte: 'à plat : 0 °   compensé : 0 °' },
    { appuyer: 'MENU' },
    { texte: 'Calibration : tourner' },
    { declencher: 'tourner' },
    { texte: 'Calibration terminée', delai: 16000 },
    // Held again (which stops the turning), to the east and tilted: only the compensated
    // heading stays right.
    { regler: { cap: 90, tangage: 30, roulis: -20 } },
    { texte: 'compensé : 90 °' },
  ],
  'ecran/boussole': [
    { ecran: 'fige' },
    { regler: { cap: 90 } },
    { ecran: 'change' },
    { appuyer: 'MENU' },
    { texte: 'Calibration : tourner' },
    { declencher: 'tourner' },
    { texte: 'Calibration terminée', delai: 16000 },
    { regler: { cap: 180 } },
    { ecran: 'change' },
  ],
  'lis2mdl/compass-display': [
    { texte: 'pendant environ 25 secondes' },
    { declencher: 'tourner' },
    { texte: 'Calibration terminée.', delai: 30000 },
    { texte: 'cap_deg,direction' },
    // Held again to the east: the heading, filtered, comes to it.
    { regler: { cap: 90 } },
    { texte: ',E\n' },
    { ecran: 'change' },
  ],
  'lis2mdl/metal-detector': [
    // The reference is taken far from any magnet.
    { texte: 'Intensité de référence : 47.' },
    { texte: 'CALME' },
    { regler: { aimant: 30 } },
    { texte: 'ALERTE' },
    { texte: SON },
    { regler: { aimant: 0 } },
    { texte: 'CALME' },
  ],
  'steami-board/weather-station': [
    { texte: 'LIS2MDL 0x1E OK' },
    { ecran: 'change' },
    // A three times: the page of the compass, which follows the panel.
    { appuyer: 'A' },
    { appuyer: 'A' },
    { appuyer: 'A' },
    { attendre: 500 },
    { regler: { cap: 90 } },
    { ecran: 'change' },
  ],
  'activites/calibration-verifier-cap': [
    { ecran: 'fige' },
    { declencher: 'tourner' },
    { ecran: 'change', delai: 16000 },
    { regler: { cap: 90 } },
    { ecran: 'change' },
  ],
  'stockage/calibration-appliquee': [
    { texte: 'Champ magnétique :' },
    { texte: 'LIS2MDL 0x1E OK' },
    { fin: true },
  ],
};
