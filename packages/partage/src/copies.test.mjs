import assert from 'node:assert/strict';
import { test } from 'node:test';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { ouvrirCopies } from './copies.mjs';

const copie = (id, projet, creeLe = 1, etat = 'en-ligne') => ({
  id,
  slug: `slug-${id}`,
  jeton: `jeton-${id}`,
  projet,
  creeLe,
  etat,
});

test('the copies of a project come back, the most recent first, without those of another', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  await copies.garder(copie('a', 'p1', 1));
  await copies.garder(copie('b', 'p1', 3));
  await copies.garder(copie('c', 'p2', 2));
  assert.deepEqual(await copies.duProjet('p1'), [copie('b', 'p1', 3), copie('a', 'p1', 1)]);
  assert.deepEqual(await copies.duProjet('absent'), []);
});

test('keeping the same copy again replaces it', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  await copies.garder(copie('a', 'p1', 1, 'attente'));
  await copies.garder(copie('a', 'p1', 1));
  assert.deepEqual(await copies.duProjet('p1'), [copie('a', 'p1', 1)]);
});

test('oublier removes one copy, oublierProjet those of one project only', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  for (const id of ['a', 'b', 'c']) await copies.garder(copie(id, 'p1'));
  await copies.garder(copie('d', 'p2'));
  await copies.oublier('a');
  assert.equal((await copies.duProjet('p1')).length, 2);
  await copies.oublierProjet('p1');
  assert.deepEqual(await copies.duProjet('p1'), []);
  assert.equal((await copies.duProjet('p2')).length, 1);
});

test('the copies to delete after their project are marked, and found without it', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  await copies.garder(copie('a', 'p1'));
  await copies.garder(copie('b', 'p2'));
  assert.deepEqual(await copies.aSupprimer(), []);
  await copies.marquerProjet('p1');
  assert.deepEqual(
    (await copies.aSupprimer()).map((c) => c.id),
    ['a'],
  );
  assert.equal(await copies.choixDe('p1'), 'supprimer');
  assert.equal(await copies.choixDe('p2'), null);
  await copies.effacerChoix('p1');
  assert.equal(await copies.choixDe('p1'), null);
});

test('the copies of every project come back together, the most recent first', async () => {
  const copies = await ouvrirCopies(new IDBFactory());
  await copies.garder({ ...copie('a', 'p1', 1), nom: 'Un' });
  await copies.garder({ ...copie('b', 'p2', 2), nom: 'Deux' });
  await copies.marquerProjet('p1');
  assert.deepEqual(
    (await copies.toutes()).map((c) => [c.nom, c.projetSupprime]),
    [
      ['Deux', undefined],
      ['Un', true],
    ],
  );
});

test('a refused or blocked base rejects, without waiting for ever', async () => {
  await assert.rejects(ouvrirCopies(null));
  const muette = { open: () => new IDBRequest() };
  await assert.rejects(ouvrirCopies(muette, 10), /timed out/);
});
