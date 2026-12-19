import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ongletVise } from './clavierOnglets.mjs';

test('the arrows go round the tabs, Home and End to the ends', () => {
  assert.equal(ongletVise('ArrowRight', 0, 3), 1);
  assert.equal(ongletVise('ArrowRight', 2, 3), 0);
  assert.equal(ongletVise('ArrowLeft', 1, 3), 0);
  assert.equal(ongletVise('ArrowLeft', 0, 3), 2);
  assert.equal(ongletVise('Home', 2, 3), 0);
  assert.equal(ongletVise('End', 0, 3), 2);
});

test('any other key is left alone', () => {
  for (const touche of ['ArrowDown', 'Tab', 'a']) assert.equal(ongletVise(touche, 0, 3), null);
});
