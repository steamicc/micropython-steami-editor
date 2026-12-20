import assert from 'node:assert/strict';
import test from 'node:test';
import { donneesComptees } from './reseau.mjs';

const fenetre = (connection, reduites = false) => ({
  navigator: { connection },
  matchMedia: (requete) => ({
    matches: reduites && requete === '(prefers-reduced-data: reduce)',
  }),
});

test('the engine waits for the first run where the data count', () => {
  assert.equal(donneesComptees(fenetre(undefined)), false);
  assert.equal(donneesComptees(fenetre({ effectiveType: '4g', saveData: false })), false);
  assert.equal(donneesComptees(fenetre({ effectiveType: '4g', saveData: true })), true);
  assert.equal(donneesComptees(fenetre({ effectiveType: '3g' })), true);
  assert.equal(donneesComptees(fenetre(undefined, true)), true);
});
