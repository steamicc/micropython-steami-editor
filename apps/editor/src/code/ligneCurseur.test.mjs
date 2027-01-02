import assert from 'node:assert/strict';
import test from 'node:test';
import { creerLigneCurseur } from './ligneCurseur.mjs';

test('notifies subscribers only when the cursor line actually changes', () => {
  const store = creerLigneCurseur(1);
  assert.equal(store.lire(), 1);
  const vues = [];
  const quitter = store.abonner(() => vues.push(store.lire()));
  store.definir(1);
  assert.deepEqual(vues, []);
  store.definir(4);
  store.definir(4);
  store.definir(9);
  assert.deepEqual(vues, [4, 9]);
  quitter();
  store.definir(12);
  assert.deepEqual(vues, [4, 9]);
});
