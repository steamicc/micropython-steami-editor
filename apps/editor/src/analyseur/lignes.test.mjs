import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { titreDesEchanges } from './lignes.mjs';

const de = (...lignes) => lignes.map((ligne) => (ligne ? { pendant: { ligne, passage: 1 } } : {}));

test('exchanges of one line, or none', () => {
  assert.deepEqual(titreDesEchanges([], 5), { titre: T.echangesLignes([5]), plusieurs: false });
  assert.deepEqual(titreDesEchanges(de(5, 5), 5).titre, 'Échanges de la ligne 5');
  // All made by a function that the line has called.
  assert.deepEqual(titreDesEchanges(de(4), 5).titre, 'Échanges de la ligne 4');
});

test('exchanges of several lines: their numbers, in order', () => {
  assert.deepEqual(titreDesEchanges(de(5, 4, 5), 5), {
    titre: 'Échanges des lignes 4 et 5',
    plusieurs: true,
  });
  assert.equal(titreDesEchanges(de(10, 9, 3), 10).titre, 'Échanges des lignes 3, 9 et 10');
});

test('exchanges that no line is known to have made', () => {
  assert.deepEqual(titreDesEchanges(de(5, null), 5), { titre: T.echangesDepuis, plusieurs: true });
});
