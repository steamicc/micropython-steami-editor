import assert from 'node:assert/strict';
import test from 'node:test';
import { NON_SIMULES, messageNonSimule, nomNonSimule } from './nonSimules.mjs';

test('the message names the function, and the page finds the name back', () => {
  assert.equal(messageNonSimule('Radio'), 'La fonction Radio n’est pas encore simulée');
  assert.equal(nomNonSimule('La fonction Radio n’est pas encore simulée'), 'Radio');
  for (const nom of [...NON_SIMULES, 'PWM']) assert.equal(nomNonSimule(messageNonSimule(nom)), nom);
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
  for (const nom of ['tone', 'no_tone', 'Light', 'Color', 'Gesture', 'Proximity', 'Screen']) {
    assert.ok(!NON_SIMULES.includes(nom), nom);
  }
  assert.equal(NON_SIMULES.length, 10);
});
