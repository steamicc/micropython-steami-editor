import assert from 'node:assert/strict';
import test from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import {
  APPAREILS_NON_SIMULES,
  AVEC_TELEPHONE,
  CONNEXIONS,
  CONNEXIONS_AIOBLE,
  NON_SIMULES,
  familleDe,
  messageNonSimule,
  moduleNonSimule,
  nomNonSimule,
} from './nonSimules.mjs';

test('the message names the function, and the page finds the name back', () => {
  assert.equal(messageNonSimule('Radio'), 'La fonction Radio n’est pas encore simulée');
  assert.equal(nomNonSimule('La fonction Radio n’est pas encore simulée'), 'Radio');
  for (const nom of [...NON_SIMULES, ...CONNEXIONS, 'PWM']) {
    assert.equal(nomNonSimule(messageNonSimule(nom)), nom);
  }
});

test('another error is not a function that is not simulated', () => {
  for (const message of [
    '',
    '[Errno 19] ENODEV',
    'La fonction',
    'La fonction a b n’est pas encore simulée',
    'x La fonction Radio n’est pas encore simulée',
  ]) {
    assert.equal(nomNonSimule(message), null, message);
  }
});

test('the sound and the sensors that the V1c does not have are not in the list', () => {
  for (const nom of ['tone', 'no_tone', 'Light', 'Color', 'Gesture', 'Screen', 'Radio']) {
    assert.ok(!NON_SIMULES.includes(nom), nom);
  }
  assert.equal(NON_SIMULES.length, 0);
});

test('the radio is simulated with its connections, not pairing nor L2CAP', () => {
  for (const module of ['aioble', 'bluetooth', 'ubluetooth']) {
    assert.equal(moduleNonSimule(module), null, module);
  }
  for (const nom of ['gap_advertise', 'gap_connect', 'gatts_register_services', 'gattc_read']) {
    assert.ok(!CONNEXIONS.includes(nom), nom);
  }
  assert.equal(familleDe('gap_pair'), 'appairage');
  assert.equal(familleDe('l2cap_connect'), 'l2cap');
  assert.equal(familleDe('PWM'), 'PWM');
  for (const nom of CONNEXIONS) assert.ok(TEXTES.simulateurNonSimule.noms[familleDe(nom)], nom);
  assert.ok(CONNEXIONS_AIOBLE.includes('pair') && !CONNEXIONS_AIOBLE.includes('connect'));
});

test('the examples that wait for a phone', () => {
  assert.ok(AVEC_TELEPHONE.includes('communication/ble-temperature'));
});

test('the modules of a project that talk to a device that is not simulated', () => {
  assert.ok(Object.hasOwn(APPAREILS_NON_SIMULES, 'xiaomi_ble'));
});

test('a module that is not simulated has its name, the others have none', () => {
  assert.equal(moduleNonSimule('stm'), 'stm');
  // The last two: not on the V1c, they fail as on the board.
  for (const module of [
    'bme280',
    'daplink_flash',
    'daplink_bridge',
    'jacdac',
    'jacdac_slider',
    'mcp23009e',
    'bq27441',
    'vl53l1x',
    'im34dt05',
    'steami',
    'toString',
    'apds9960',
    'wsen_hids',
  ]) {
    assert.equal(moduleNonSimule(module), null, module);
  }
});
