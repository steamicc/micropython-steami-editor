import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ligneAMarquer } from './erreur.mjs';

const erreur = { fichier: 'main.py', ligne: 12, jeton: 1 };

test('nothing to mark without an error', () => {
  assert.deepEqual(ligneAMarquer(null, 'main.py', 20), { ligne: null, placer: false });
});

test('the line is marked only in the file of the error', () => {
  assert.deepEqual(ligneAMarquer(erreur, 'capteurs.py', 20), { ligne: null, placer: false });
  assert.deepEqual(ligneAMarquer(erreur, 'main.py', 20), { ligne: 12, placer: true });
});

test('a line outside the file is ignored', () => {
  assert.equal(ligneAMarquer(erreur, 'main.py', 5).ligne, null);
  assert.equal(ligneAMarquer({ ...erreur, ligne: 0 }, 'main.py', 5).ligne, null);
});

test('the cursor moves once per token, also on the same line', () => {
  assert.equal(ligneAMarquer(erreur, 'main.py', 20, 1).placer, false);
  assert.equal(ligneAMarquer({ ...erreur, jeton: 2 }, 'main.py', 20, 1).placer, true);
});
