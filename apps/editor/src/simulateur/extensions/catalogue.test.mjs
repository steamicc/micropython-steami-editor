import assert from 'node:assert/strict';
import test from 'node:test';
import { avecCompagnons, estNomme, estUtile, lieuDe, ordonner, placeDe } from './catalogue.mjs';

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

test('useful: a class that the program takes from jacdac, for a module only', () => {
  const module = { utile: { classes: ['Servo'] }, branchements: ['jacdac'] };
  const voisin = { utile: { classes: ['Servo'] }, branchements: ['radio'] };
  const noms = { classes: [], fonctions: [], modules: ['jacdac'], jacdac: ['Servo', 'devices'] };
  assert.deepEqual([estUtile(module, noms), estUtile(voisin, noms)], [true, false]);
  assert.deepEqual([estNomme(module, noms.jacdac), estNomme(voisin, noms.jacdac)], [true, false]);
  assert.equal(estUtile(module, { ...noms, jacdac: ['Slider'] }), false);
  // One of a radio too may serve a class of steami.
  const deux = { utile: { classes: ['Radio'] }, branchements: ['radio', 'jacdac'] };
  assert.equal(
    estUtile(deux, { classes: ['Radio'], fonctions: [], modules: [], jacdac: [] }),
    true,
  );
  // For the menu only: such a module is plugged for its class.
  const large = { utile: { modules: ['jacdac'] }, branchements: ['jacdac'] };
  assert.deepEqual([estUtile(large, noms), estNomme(large, noms.jacdac)], [true, false]);
});

test('a module that goes with others: useful with their classes, that bring its own', () => {
  const power = {
    utile: { classes: ['PowerModule'], avec: ['Relay'] },
    branchements: ['jacdac'],
  };
  const noms = { classes: [], fonctions: [], modules: ['jacdac'], jacdac: ['Relay', 'Slider'] };
  assert.equal(estUtile(power, noms), true);
  assert.equal(estNomme(power, noms.jacdac), false);
  assert.equal(estUtile(power, { ...noms, jacdac: ['Slider'] }), false);
  assert.deepEqual(avecCompagnons([C, power], noms.jacdac), ['Relay', 'Slider', 'PowerModule']);
  assert.deepEqual(avecCompagnons([C, power], ['Slider']), ['Slider']);
  assert.deepEqual(avecCompagnons([power], undefined), []);
  assert.deepEqual(avecCompagnons([{ ...power, branchements: ['radio'] }], ['Relay']), ['Relay']);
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

test('where a device shows: with both connections, among the modules, else among the neighbours', () => {
  const deux = { place: 'jacdac', adresse: 'x' };
  const lieux = (appareil) =>
    [
      { jacdac: true, radio: true },
      { jacdac: true, radio: false },
      { jacdac: false, radio: true },
      { jacdac: false, radio: false },
    ].map((usage) => lieuDe(appareil, usage));
  assert.deepEqual(lieux(deux), ['jacdac', 'jacdac', 'voisins', null]);
  assert.deepEqual(lieux({ place: 'jacdac', adresse: null }), ['jacdac', 'jacdac', null, null]);
  // One of the radio only keeps its title, as long as it is there.
  assert.deepEqual(lieux({ place: 'voisins', adresse: 'x' }), Array(4).fill('voisins'));
});
