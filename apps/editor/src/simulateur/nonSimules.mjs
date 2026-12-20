// What the simulator does not simulate yet, in steami and in the modules of the firmware:
// the only list of it, for the build (scripts/simulateur.mjs), the message of the error, the
// page and the trial of the examples (scripts/essai-simulateur.mjs). What machine lacks is in
// python/machine.py, and the keyboard in python/_carte.py; they give the same message.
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

// The modules of the board that have no chip to talk to here, or that the engine does not
// have -> the name in the message. They raise when the program imports them, unless its
// project has a file of this name. Not here: the drivers of the chips that the V1c does not
// have (apds9960, wsen_hids...), whose error is that of the board.
export const MODULES_NON_SIMULES = Object.freeze({
  vl53l1x: 'Distance',
  bq27441: 'Battery',
  ism330dl: 'Accelerometer',
  lis2mdl: 'Magnetometer',
  im34dt05: 'Microphone',
  daplink_flash: 'UsbFile',
  // The settings kept by the DAPLink chip.
  daplink_bridge: 'config',
  steami_config: 'config',
  aioble: 'bluetooth',
  bluetooth: 'bluetooth',
  ubluetooth: 'bluetooth',
  jacdac: 'jacdac',
  pyb: 'pyb',
  stm: 'stm',
  dht: 'dht',
  onewire: 'onewire',
});

// The methods of Steami that give one of these drivers. They raise when they are called.
export const METHODES_NON_SIMULEES = Object.freeze({
  vl53l1x: 'Distance',
  bq27441: 'Battery',
  ism330dl: 'Accelerometer',
  lis2mdl: 'Magnetometer',
  imp34dt05: 'Microphone',
  daplink_flash: 'UsbFile',
  daplink_bridge: 'config',
  config: 'config',
});

// The name in the message for a module, null for one that works. module: its first name
// (bq27441 for bq27441.const). Each Jacdac module has its own: jacdac_slider...
export function moduleNonSimule(module) {
  const racine = module.startsWith('jacdac_') ? 'jacdac' : module;
  return Object.hasOwn(MODULES_NON_SIMULES, racine) ? MODULES_NON_SIMULES[racine] : null;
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
