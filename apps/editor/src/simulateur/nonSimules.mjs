// What the simulator does not simulate yet, in steami and in the modules of the firmware:
// the only list of it, for the build (scripts/simulateur.mjs), the message of the error, the
// page and the trial of the examples (scripts/essai-simulateur.mjs). What machine lacks is in
// python/machine.py, and the keyboard in python/_carte.py; they give the same message.
import { TEXTES } from '../textes/fr.mjs';

// The functions of steami that raise an OSError when they are created. Not here:
// - tone and no_tone, silent, which never raise (PHRASE_SON, once per run);
// - Light, Color and Gesture: the V1c does not have their sensor, and the library
//   answers as on the board.
export const NON_SIMULES = Object.freeze([]);

// The modules of the board that have no chip to talk to here, or that the engine does not
// have -> the name in the message. They raise when the program imports them, unless its
// project has a file of this name. Not here: the drivers of the chips that the V1c does not
// have (apds9960, wsen_hids...), whose error is that of the board.
export const MODULES_NON_SIMULES = Object.freeze({
  stm: 'stm',
  dht: 'dht',
  onewire: 'onewire',
});

// What the Bluetooth connections lack, pairing and L2CAP: the functions of bluetooth.BLE that
// raise (python/bluetooth.py), each with its own name in the message.
export const CONNEXIONS = Object.freeze([
  'gap_pair',
  'gap_passkey',
  'l2cap_listen',
  'l2cap_connect',
  'l2cap_disconnect',
  'l2cap_send',
  'l2cap_recvinto',
]);

// The same behind aioble, by the methods of a connection that a program names.
export const CONNEXIONS_AIOBLE = Object.freeze(['pair', 'l2cap_accept']);

// The examples that wait for a phone, which the simulator does not have (step 8c): they start,
// advertise and wait. The trial of the examples does not play them.
export const AVEC_TELEPHONE = Object.freeze([
  'communication/ble-telephone',
  'communication/ble-temperature',
]);

// The modules of a project that talk to a device that the simulator does not have (step 8c),
// for the trial of the examples: the program runs, and finds nothing.
export const APPAREILS_NON_SIMULES = Object.freeze({
  xiaomi_ble: 'Xiaomi',
});

// The key of a name in TEXTES.simulateurNonSimule.noms: the functions of pairing share one,
// those of L2CAP too.
export function familleDe(nom) {
  if (!CONNEXIONS.includes(nom)) return nom;
  return nom.startsWith('l2cap') ? 'l2cap' : 'appairage';
}

// The name in the message for a module, null for one that works. module: its first name
// (bq27441 for bq27441.const).
export function moduleNonSimule(module) {
  return Object.hasOwn(MODULES_NON_SIMULES, module) ? MODULES_NON_SIMULES[module] : null;
}

export const PHRASE_SON = TEXTES.simulateurSansSon;

// The message of the OSError, for a name above or another one (PWM of machine).
export const messageNonSimule = (nom) => TEXTES.simulateurFonctionAbsente(nom);

// The name in the message of an OSError, null for any other error.
export function nomNonSimule(message) {
  const [debut, fin] = messageNonSimule('\n').split('\n');
  const nom = message.slice(debut.length, message.length - fin.length);
  return /^\w+$/.test(nom) && message === messageNonSimule(nom) ? nom : null;
}
