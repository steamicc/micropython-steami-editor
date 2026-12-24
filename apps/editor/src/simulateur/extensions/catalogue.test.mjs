import assert from 'node:assert/strict';
import test from 'node:test';
import { estUtile, ordonner, placeDe } from './catalogue.mjs';

const A = { id: 'a', nom: 'A', utile: { modules: ['xiaomi_ble'] } };
const B = { id: 'b', nom: 'B', utile: { classes: ['Radio'] } };
const C = { id: 'c', nom: 'C' };

test('useful: a class of steami or a module that the program names', () => {
  assert.ok(estUtile(A, { modules: ['time', 'xiaomi_ble'], classes: [] }));
  assert.ok(estUtile(B, { modules: ['steami'], classes: ['Radio'] }));
  assert.ok(!estUtile(B, { modules: ['Radio'], classes: [] }));
  assert.ok(!estUtile(C, { modules: ['time'], classes: ['Radio'] }));
  assert.ok(!estUtile(B, null), 'nobody read the program');
  const D = { id: 'd', utile: { fonctions: ['register_services'] } };
  assert.ok(estUtile(D, { modules: [], classes: [], fonctions: ['print', 'register_services'] }));
  assert.ok(!estUtile(D, { modules: ['aioble'], classes: [], fonctions: ['scan'] }));
});

test('the kinds that the program needs come first in the menu, marked', () => {
  assert.deepEqual(
    ordonner([A, C, B], { modules: [], classes: ['Radio'] }).map((e) => [e.id, e.utile]),
    [
      ['b', true],
      ['a', false],
      ['c', false],
    ],
  );
});

test('a device with Jacdac modules is among them, its radio with it; the others are neighbours', () => {
  const lus = [['radio'], ['jacdac'], ['radio', 'jacdac'], ['jacdac', 'radio'], []].map(
    (branchements) => placeDe({ branchements }),
  );
  assert.deepEqual(lus, ['voisins', 'jacdac', 'jacdac', 'jacdac', 'voisins']);
});
