import assert from 'node:assert/strict';
import test from 'node:test';
import { A_LA_MASSE, ANALOGIQUES, BORD, bordDe, brocheMcu } from './broches.mjs';

test('a pin has the names of the board and that of the MCU', () => {
  assert.equal(brocheMcu('A_BUTTON'), 'A7');
  assert.equal(brocheMcu('P5'), 'A7');
  assert.equal(brocheMcu('A7'), 'A7');
  for (const nom of ['P99', 'A16', 'PA7', '', 'toString']) assert.equal(brocheMcu(nom), null, nom);
});

test('the pins of the edge connector, their ADC and their wire to GND', () => {
  assert.equal(BORD.length, 19);
  assert.equal(bordDe('C5'), 'P2');
  assert.equal(bordDe('C12'), null);
  // P8 (A15), P12 (C6), P13 to P16 (port B, E4) have no ADC.
  assert.deepEqual(ANALOGIQUES, [
    ...['P0', 'P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P9', 'P10', 'P11', 'P19', 'P20'],
  ]);
  // P5 and P11: the buttons A and B.
  assert.ok(!A_LA_MASSE.includes('P5') && !A_LA_MASSE.includes('P11'));
  assert.equal(A_LA_MASSE.length, 17);
});
