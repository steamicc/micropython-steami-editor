import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAppuis } from './appuis.mjs';

function banc() {
  const vus = [];
  const appuis = creerAppuis({
    appuyer: (nom) => vus.push(`+${nom}`),
    relacher: (nom) => vus.push(`-${nom}`),
  });
  return { appuis, vus };
}

test('a button held by a finger and by a key is released when both are gone', () => {
  const { appuis, vus } = banc();
  appuis.appuyer('A', 1);
  appuis.appuyer('A', 'clavier');
  appuis.appuyer('A', 'clavier'); // the key repeats
  appuis.relacher('A', 1);
  assert.deepEqual(vus, ['+A']);
  appuis.relacher('A', 'clavier');
  appuis.relacher('A', 'clavier');
  assert.deepEqual(vus, ['+A', '-A']);
});

test('several buttons are held at once, and all are released together', () => {
  const { appuis, vus } = banc();
  appuis.appuyer('A', 1);
  appuis.appuyer('UP', 2);
  appuis.relacher('B', 3);
  appuis.toutRelacher();
  appuis.toutRelacher();
  assert.deepEqual(vus, ['+A', '+UP', '-A', '-UP']);
  appuis.appuyer('A', 1);
  assert.equal(vus.at(-1), '+A');
});

test('the page knows which buttons are held', () => {
  const { appuis } = banc();
  assert.equal(appuis.tient('A'), false);
  appuis.appuyer('A', 1);
  assert.equal(appuis.tient('A'), true);
});

test('let go: released whoever holds it', () => {
  const { appuis, vus } = banc();
  appuis.appuyer('A', 1);
  appuis.appuyer('A', 'clavier');
  appuis.appuyer('B', 2);
  appuis.lacher('A');
  appuis.lacher('A');
  // The finger and the key leave after: nothing more.
  appuis.relacher('A', 1);
  appuis.relacher('A', 'clavier');
  assert.deepEqual(vus, ['+A', '+B', '-A']);
  assert.equal(appuis.tient('A'), false);
});
