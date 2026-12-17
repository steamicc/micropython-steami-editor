import assert from 'node:assert/strict';
import test from 'node:test';
import { lienSerie } from './lien.mjs';

test('once cut, an old exchange neither writes nor hears the next connection', async () => {
  const ecrits = [];
  const ecouteurs = new Set();
  const carte = {
    ecrireSerie: async (o) => ecrits.push(o),
    ecouterSerie: (fn) => {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    },
  };
  const lien = lienSerie(carte);
  const recus = [];
  lien.ecouter((o) => recus.push(o));
  await lien.ecrire('a');
  for (const fn of ecouteurs) fn('1');
  lien.couper();
  await assert.rejects(lien.ecrire('b'), { name: 'ErreurLecteur' });
  for (const fn of ecouteurs) fn('2');
  assert.deepEqual(ecrits, ['a']);
  assert.deepEqual(recus, ['1']);
});
