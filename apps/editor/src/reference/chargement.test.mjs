import assert from 'node:assert/strict';
import test from 'node:test';
import { creerChargeurAide } from './chargement.mjs';

const module = {
  creerAide: (api) => ({ de: api.version }),
  apiValide: (api) => Boolean(api.version),
};
const reponse = (corps, ok = true) => ({ ok, json: async () => corps });

function essai(reponses) {
  const appels = [];
  const avis = [];
  const chargeur = creerChargeurAide({
    base: '/reference/',
    importer: async () => module,
    recuperer: async (...args) => {
      appels.push(args);
      const suite = reponses.shift();
      if (suite instanceof Error) throw suite;
      return suite;
    },
    avertir: (...args) => avis.push(args),
  });
  return { chargeur, appels, avis };
}

test('the help is asked for once, and kept', async () => {
  const { chargeur, appels } = essai([reponse({ version: 'v1' })]);
  const [un, deux] = await Promise.all([chargeur.charger(), chargeur.charger()]);
  assert.deepEqual(un, { de: 'v1' });
  assert.equal(un, deux);
  assert.equal(await chargeur.charger(), un);
  assert.deepEqual(appels, [['/reference/api.json', { cache: 'no-cache' }]]);
});

test('a module that did not come is not asked for again, nor the file without it', async () => {
  let imports = 0;
  let demandes = 0;
  const avis = [];
  const chargeur = creerChargeurAide({
    base: '/reference/',
    importer: async () => {
      imports += 1;
      throw new Error('404');
    },
    recuperer: async () => {
      demandes += 1;
      return reponse({ version: 'v1' });
    },
    avertir: (...args) => avis.push(args),
  });
  for (let i = 0; i < 3; i += 1) assert.equal(await chargeur.charger(), null);
  assert.deepEqual([imports, demandes, avis.length], [1, 0, 1]);
});

test('a failure gives null, one warning, and another call tries again', async () => {
  const { chargeur, appels, avis } = essai([
    new Error('offline'),
    reponse('', false),
    reponse({ autre: 'format' }),
    reponse({ version: 'v2' }),
  ]);
  for (let i = 0; i < 3; i += 1) assert.equal(await chargeur.charger(), null);
  assert.deepEqual(await chargeur.charger(), { de: 'v2' });
  assert.equal(appels.length, 4);
  assert.equal(avis.length, 1);
});
