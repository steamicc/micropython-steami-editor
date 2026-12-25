import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerChoix } from './variablesPas.mjs';

const suite = (n, texte = '0') => Array.from({ length: n }, (_, i) => [`v${i}`, texte]);
const noms = (choisies) => choisies.map(([nom]) => nom);

test('few variables: all of them, with those that have changed since the stop before', () => {
  const choisir = creerChoix(3);
  assert.deepEqual(choisir([['a', '1']]), [['a', '1', true]]);
  assert.deepEqual(
    choisir([
      ['a', '1'],
      ['b', '2'],
    ]),
    [
      ['a', '1', false],
      ['b', '2', true],
    ],
  );
  assert.deepEqual(choisir([['a', '3']]), [['a', '3', true]]);
  // One that went away and comes back has changed.
  assert.deepEqual(choisir([['b', '2']]), [['b', '2', true]]);
});

test('too many: the first ones, and one that has just changed always', () => {
  const choisir = creerChoix(3);
  assert.deepEqual(noms(choisir(suite(5))), ['v0', 'v1', 'v2']);
  assert.deepEqual(
    choisir(suite(5).map(([nom, t]) => [nom, nom === 'v4' ? '1' : t])).map(([nom, , c]) => [
      nom,
      c,
    ]),
    [
      ['v0', false],
      ['v1', false],
      ['v4', true],
    ],
  );
  // v2 is back, and is not said to have changed.
  assert.deepEqual(
    choisir(suite(5).map(([nom, t]) => [nom, nom === 'v4' ? '1' : t])).map(([nom, , c]) => [
      nom,
      c,
    ]),
    [
      ['v0', false],
      ['v1', false],
      ['v2', false],
    ],
  );
});

test('more changed ones than there is room for: the first of them', () => {
  const choisir = creerChoix(3);
  choisir(suite(6));
  assert.deepEqual(noms(choisir(suite(6).map(([nom, t], i) => [nom, i > 1 ? '1' : t]))), [
    'v2',
    'v3',
    'v4',
  ]);
});
