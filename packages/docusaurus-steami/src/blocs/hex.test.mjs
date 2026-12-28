import test from 'node:test';
import assert from 'node:assert/strict';
import { octetsDuHex } from './hex.mjs';

const trame = (adresse, type, octets) => {
  const o = [octets.length, adresse >> 8, adresse & 255, type, ...octets];
  const somme = -o.reduce((a, b) => a + b, 0) & 255;
  return `:${[...o, somme].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
};
const FLASH = trame(0, 4, [0x08, 0x00]);
const FIN = trame(0, 1, []);

test('octetsDuHex : les octets à leur place, 0xff entre eux', () => {
  const hex = [FLASH, trame(0, 0, [1, 2]), trame(4, 0, [3]), FIN].join('\r\n');
  assert.deepEqual([...octetsDuHex(hex)], [1, 2, 0xff, 0xff, 3]);
});

test('octetsDuHex : la suite du fichier et ce qui suit la fin ne comptent pas', () => {
  const hex = [FLASH, trame(0, 0, [1]), FIN, trame(1, 0, [9])].join('\n');
  assert.deepEqual([...octetsDuHex(hex)], [1]);
});

test('octetsDuHex : refuse un fichier hors de la mémoire ou sans son début', () => {
  assert.throws(() => octetsDuHex([trame(0, 0, [1]), FIN].join('\n')), /pas pour cette carte/);
  assert.throws(() => octetsDuHex([FLASH, trame(8, 0, [1])].join('\n')), /pas pour cette carte/);
  assert.throws(() => octetsDuHex(''), /pas pour cette carte/);
});
