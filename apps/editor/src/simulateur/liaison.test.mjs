import assert from 'node:assert/strict';
import test from 'node:test';
import { decoder, encoder } from './liaison.mjs';

const ADRESSE = Uint8Array.of(0xc1, 2, 3, 4, 5, 6);

test('a message is the same after the memory', () => {
  const message = {
    type: 'lu',
    lien: 0xfedcba98,
    a: 0xffff,
    b: 0x102,
    c: 3,
    octets: Uint8Array.of(1, 2, 255),
  };
  assert.deepEqual(decoder(encoder(ADRESSE, message)), { adresse: ADRESSE, message });
  // Out of a larger buffer too.
  const large = new Uint8Array(100);
  const trame = encoder(ADRESSE, message);
  large.set(trame, 5);
  assert.deepEqual(decoder(large.subarray(5, 5 + trame.length)).message, message);
});

test('what a message leaves out is zero or empty', () => {
  assert.deepEqual(decoder(encoder(ADRESSE, { type: 'connecter', lien: 7 })).message, {
    type: 'connecter',
    lien: 7,
    a: 0,
    b: 0,
    c: 0,
    octets: new Uint8Array(0),
  });
  assert.throws(() => encoder(ADRESSE, { type: 'chanter', lien: 7 }), /unknown message "chanter"/);
});
