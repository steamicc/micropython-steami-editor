import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { CATALOGUE, appareilsUtiles, menuDesAppareils } from './catalogue.mjs';

const FAUX = [
  { id: 'a', nom: 'A', utile: ({ modules }) => modules.includes('a') },
  { id: 'b', nom: 'B', utile: ({ classes }) => classes.includes('B') },
  { id: 'c', nom: 'C', utile: () => false },
];

test('each entry has a name, its own id, and a module in its folder', () => {
  for (const { id, nom, utile, charger } of CATALOGUE) {
    assert.ok(nom && utile && charger);
    assert.ok(existsSync(new URL(`./${id}/index.js`, import.meta.url)), id);
  }
  assert.equal(new Set(CATALOGUE.map((e) => e.id)).size, CATALOGUE.length);
});

test('the kinds that the program needs come first in the menu, marked', () => {
  assert.deepEqual(appareilsUtiles({ modules: ['time'], classes: ['B'] }, FAUX), ['b']);
  const menu = menuDesAppareils(['b'], FAUX);
  assert.deepEqual(
    menu.map((e) => [e.id, e.utile]),
    [
      ['b', true],
      ['a', false],
      ['c', false],
    ],
  );
});

test('the radio board is for a program that names steami.Radio', () => {
  assert.deepEqual(appareilsUtiles({ modules: ['steami'], classes: ['Radio'] }), ['carte-radio']);
  assert.deepEqual(appareilsUtiles({ modules: ['aioble'], classes: [] }), []);
});
