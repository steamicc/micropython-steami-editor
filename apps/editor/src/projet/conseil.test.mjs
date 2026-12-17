import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CLE_CONSEIL, conseilDejaVu, marquerConseilVu } from './conseil.mjs';

function faux() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
}

test('the tip is new, then seen once marked', () => {
  const s = faux();
  assert.equal(conseilDejaVu(s), false);
  marquerConseilVu(s);
  assert.equal(conseilDejaVu(s), true);
  assert.equal(CLE_CONSEIL, 'steami-editeur.conseil.v1');
});

test('with a blocked storage the tip is not shown', () => {
  const casse = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(conseilDejaVu(casse), true);
  assert.doesNotThrow(() => marquerConseilVu(casse));
});
