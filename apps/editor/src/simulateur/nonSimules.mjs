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

// The Bluetooth connections (GATT, L2CAP, pairing), for step 8b: the functions of
// bluetooth.BLE that raise (python/bluetooth.py), each with its own name in the message.
// Advertising and scanning are simulated.
export const CONNEXIONS = Object.freeze([
  'gap_connect',
  'gap_disconnect',
  'gap_pair',
  'gap_passkey',
  'gatts_register_services',
  'gatts_read',
  'gatts_write',
  'gatts_notify',
  'gatts_indicate',
  'gatts_set_buffer',
  'gattc_discover_services',
  'gattc_discover_characteristics',
  'gattc_discover_descriptors',
  'gattc_read',
  'gattc_write',
  'gattc_exchange_mtu',
  'l2cap_listen',
  'l2cap_connect',
  'l2cap_disconnect',
  'l2cap_send',
  'l2cap_recvinto',
]);

// What a program names of aioble for a connection, for the trial of the examples
// (scripts/essai-simulateur.mjs), which does not run it: it would wait for ever for a board
// that cannot connect. connect: Device.connect() of a scan result.
export const CONNEXIONS_AIOBLE = Object.freeze([
  'Service',
  'Characteristic',
  'BufferedCharacteristic',
  'Descriptor',
  'register_services',
  'connect',
]);

// The modules of a project that talk to a device that the simulator does not have (step 8c),
// for the trial of the examples: the program runs, and finds nothing.
export const APPAREILS_NON_SIMULES = Object.freeze({
  xiaomi_ble: 'Xiaomi',
});

// The key of a name in TEXTES.simulateurNonSimule.noms: the connections share one.
export const familleDe = (nom) => (CONNEXIONS.includes(nom) ? 'connexion' : nom);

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
