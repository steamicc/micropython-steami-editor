import assert from 'node:assert/strict';
import test from 'node:test';
import { CAPTEURS, cranDe } from './capteurs.mjs';

test('the magnet: small values one by one, up to a real one against the board', () => {
  const { crans } = CAPTEURS.find((c) => c.id === 'aimant');
  assert.deepEqual([crans[0], crans[50], crans.at(-1)], [0, 50, 3000]);
  assert.ok(crans.every((v, i) => i === 0 || v > crans[i - 1]));
  assert.equal(cranDe(crans, 50), 50);
  assert.equal(crans[cranDe(crans, 702)], 700);
  assert.equal(crans[cranDe(crans, 9000)], 3000);
});
