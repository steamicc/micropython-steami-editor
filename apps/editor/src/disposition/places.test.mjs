import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LARGEUR_DROITE,
  LARGEUR_DROITE_PRESENTATION,
  LARGEUR_GAUCHE,
  aSaPlace,
  placer,
} from './places.mjs';

const places = (largeur, prefs = {}, dessus = null) => {
  const { gauche, droite } = placer({
    libres: { gauche: aSaPlace(largeur, 'gauche'), droite: aSaPlace(largeur, 'droite') },
    prefs: { gauche: true, droite: true, ...prefs },
    dessus,
  });
  return [gauche, droite];
};

test('a wide window shows the panels that the student keeps', () => {
  for (const largeur of [LARGEUR_DROITE + 1, 1920]) {
    assert.deepEqual(places(largeur), ['cote', 'cote']);
    assert.deepEqual(places(largeur, { gauche: false }), ['masque', 'cote']);
    assert.deepEqual(places(largeur, { droite: false }), ['cote', 'masque']);
  }
});

test('the right panel goes first, then the left one', () => {
  assert.deepEqual(places(LARGEUR_DROITE), ['cote', 'masque']);
  assert.deepEqual(places(LARGEUR_GAUCHE), ['cote', 'masque']);
  assert.deepEqual(places(LARGEUR_GAUCHE, { gauche: false }), ['masque', 'masque']);
  assert.deepEqual(places(LARGEUR_GAUCHE - 1), ['masque', 'masque']);
  assert.deepEqual(places(320), ['masque', 'masque']);
});

test('the left panel without room opens over the code, whatever the preference', () => {
  for (const prefs of [{}, { gauche: false, droite: false }]) {
    assert.deepEqual(places(700, prefs, 'gauche'), ['dessus', 'masque']);
  }
});

test('the left panel that has its room again follows the preference', () => {
  assert.deepEqual(places(1000, { gauche: false }, 'gauche'), ['masque', 'masque']);
});

test('the bottom panel always has its room', () => {
  assert.equal(aSaPlace(320, 'bas'), true);
  assert.equal(aSaPlace(320, 'gauche'), false);
  assert.equal(aSaPlace(1000, 'gauche'), true);
  assert.equal(aSaPlace(1000, 'droite'), false);
  assert.throws(() => aSaPlace(1000, 'haut'), RangeError);
});

test('the presentation mode gives the right panel its room from 1024 px', () => {
  assert.equal(LARGEUR_DROITE_PRESENTATION, 1024);
  assert.equal(aSaPlace(1024, 'droite', { presentation: true }), true);
  assert.equal(aSaPlace(1023, 'droite', { presentation: true }), false);
  assert.equal(aSaPlace(1100, 'droite'), false);
  assert.equal(aSaPlace(1101, 'droite', { presentation: false }), true);
  assert.equal(aSaPlace(1000, 'gauche', { presentation: true }), true);
});
