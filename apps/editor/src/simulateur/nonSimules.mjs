// What the simulator does not simulate yet: the only place that names it, for the
// build (scripts/simulateur.mjs), the message of the error and the page.
import { TEXTES } from '../textes/fr.mjs';

// The functions of steami that raise an OSError when they are created. Not here:
// - tone and no_tone, silent, which never raise (PHRASE_SON, once per run);
// - Light, Color and Gesture: the V1c does not have their sensor, and the library
//   answers as on the board.
export const NON_SIMULES = Object.freeze([
  'Distance',
  'Proximity',
  'Battery',
  'Accelerometer',
  'Gyroscope',
  'Magnetometer',
  'Compass',
  'Pad',
  'UsbFile',
  'Microphone',
  'Radio',
]);

export const PHRASE_SON = TEXTES.simulateurSansSon;

// The message of the OSError, for a name above or another one (PWM of machine).
export const messageNonSimule = (nom) => TEXTES.simulateurFonctionAbsente(nom);

// The name in the message of an OSError, null for any other error.
export function nomNonSimule(message) {
  const [debut, fin] = messageNonSimule('\n').split('\n');
  const nom = message.slice(debut.length, message.length - fin.length);
  return /^\w+$/.test(nom) && message === messageNonSimule(nom) ? nom : null;
}
