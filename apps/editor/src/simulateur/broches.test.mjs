import assert from 'node:assert/strict';
import test from 'node:test';
import { brocheMcu } from './broches.mjs';

test('a pin has the names of the board and that of the MCU', () => {
  assert.equal(brocheMcu('A_BUTTON'), 'A7');
  assert.equal(brocheMcu('P5'), 'A7');
  assert.equal(brocheMcu('A7'), 'A7');
  for (const nom of ['P99', 'A16', 'PA7', '', 'toString']) assert.equal(brocheMcu(nom), null, nom);
});
