import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseApi } from '../src/reference/fausseApi.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { juger, mesurer, raisonDe } from './controler-verificateur.mjs';

const api = completerApi(fausseApi());
const JUSTE = { nom: 'main.py', contenu: 'x = 1\nprint(x)\n', fichiers: [] };
const corpus = {
  api,
  types: {},
  justes: [JUSTE],
  exterieurs: [{ ...JUSTE, chemin: 'depot/a.py' }],
  cas: [['if x‹›\n    pass\n', 'deuxPoints', null]],
  fautes: [{ fichier: 'main.py', contenu: 'pritn(1)\n', fichiers: [], nom: 'print', mis: 'pritn' }],
  raisons: [],
};
const adaptateur = (analyser) => ({
  demarrer: () => ({ preparer: async () => {}, analyser: async (d) => analyser(d), arreter() {} }),
  poids: 1000,
});
const BON = adaptateur(({ contenu }) => {
  if (contenu.startsWith('if')) return [{ sorte: 'deuxPoints', de: 4, a: 4 }];
  return contenu.includes('pritn') ? [{ sorte: 'nom', nom: 'pritn', de: 0, a: 5 }] : [];
});
const tenues = async (a) => {
  const conditions = juger(await mesurer(a, corpus), await mesurer(BON, corpus));
  return Object.fromEntries(conditions.map(({ cle, tenue }) => [cle, tenue]));
};

test('a good one', async () => {
  assert.ok(Object.values(await tenues(BON)).every(Boolean));
});

test('one that says nothing: the mistakes are not seen', async () => {
  const { justes, exterieurs, fautes, ecriture, explications } = await tenues(adaptateur(() => []));
  assert.deepEqual([justes, exterieurs], [true, true]);
  assert.deepEqual([fautes, ecriture, explications], [false, false, false]);
});

test('one that does not answer is not a good one', async () => {
  const { justes, exterieurs } = await tenues(adaptateur(() => null));
  assert.deepEqual([justes, exterieurs], [false, false]);
});

test('one that reports everything: correct programs are reported', async () => {
  const bavard = adaptateur(() => [{ sorte: 'nom', nom: 'x', de: 0, a: 1 }]);
  const { justes, exterieurs } = await tenues(bavard);
  assert.deepEqual([justes, exterieurs], [false, false]);
});

test('one that is too heavy', async () => {
  assert.equal((await tenues({ ...BON, poids: 2_000_000 })).poids, false);
});

test('a file reported for a known reason is not a failure', async () => {
  const raisons = [{ depot: 'depot', fichiers: '^a\\.py$', raison: 'known' }];
  assert.equal(raisonDe('depot/a.py', raisons), 'known');
  assert.equal(raisonDe('depot/b.py', raisons), null);
  const bavard = adaptateur(() => [{ sorte: 'nom', nom: 'x', de: 0, a: 1 }]);
  const { exterieurs } = await mesurer(bavard, { ...corpus, raisons });
  assert.deepEqual(exterieurs.fautifs, []);
});

test('it says which mistakes of writing are badly explained', async () => {
  const { ecriture } = await mesurer(
    adaptateur(() => [{ sorte: 'autre', de: 0, a: 1 }]),
    corpus,
  );
  assert.equal(ecriture.vues, 1);
  assert.deepEqual(ecriture.fautifs, ['"if x‹›\\n    pass\\n": nothing']);
});
