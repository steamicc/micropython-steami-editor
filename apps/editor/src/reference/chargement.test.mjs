import assert from 'node:assert/strict';
import test from 'node:test';
import {
  creerChargeurAide,
  creerChargeurApi,
  creerChargeurNoms,
  creerChargeurReference,
} from './chargement.mjs';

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

function essaiOnglet(reponses, importer = async () => module) {
  const appels = [];
  const lireApi = creerChargeurApi({
    base: '/reference/',
    recuperer: async (...args) => {
      appels.push(args);
      const suite = reponses.shift();
      if (suite instanceof Error) throw suite;
      return suite;
    },
  });
  const aide = creerChargeurAide({ lireApi, importer: async () => module, avertir: () => {} });
  return { onglet: creerChargeurReference({ lireApi, importer }), aide, appels };
}

test('the help and the tab share one request', async () => {
  const { onglet, aide, appels } = essaiOnglet([reponse({ version: 'v1' })]);
  const [{ api }, extensions] = await Promise.all([onglet.charger(), aide.charger()]);
  assert.equal(api.version, 'v1');
  assert.deepEqual(extensions, { de: 'v1' });
  await onglet.charger();
  assert.equal(appels.length, 1);
});

test('the tab says why it failed, and what to do', async () => {
  const { onglet } = essaiOnglet([
    new Error('offline'),
    reponse('', false),
    reponse({ autre: 'format' }),
    reponse({ version: 'v2' }),
  ]);
  await assert.rejects(onglet.charger(), { recharger: false });
  await assert.rejects(onglet.charger(), { recharger: false });
  await assert.rejects(onglet.charger(), { recharger: true });
  assert.equal((await onglet.charger()).api.version, 'v2');
  const sans = essaiOnglet([], async () => {
    throw new Error('404');
  });
  await assert.rejects(sans.onglet.charger(), { recharger: true });
  assert.equal(sans.appels.length, 0);
});

const nomsDe = (reponses) => {
  let demandes = 0;
  const lireApi = creerChargeurApi({
    base: '/reference/',
    recuperer: async () => {
      demandes += 1;
      const suite = reponses.shift();
      if (suite instanceof Error) throw suite;
      return suite;
    },
  });
  const importer = async () => ({ ...module, creerNomsInconnus: (api) => ({ de: api.version }) });
  return { chargeur: creerChargeurNoms({ lireApi, importer }), demandes: () => demandes };
};

test('the unknown names: asked for once, and there without waiting then', async () => {
  const { chargeur, demandes } = nomsDe([reponse({ version: 'v1' })]);
  assert.equal(chargeur.deja(), null);
  const [un, deux] = await Promise.all([chargeur.charger(), chargeur.charger()]);
  assert.deepEqual(un, { de: 'v1' });
  assert.equal(un, deux);
  assert.equal(chargeur.deja(), un);
  assert.equal(demandes(), 1);
});

test('the unknown names: a failure gives null, and another call tries again', async () => {
  const { chargeur, demandes } = nomsDe([
    new Error('offline'),
    reponse({ autre: 'format' }),
    reponse({ version: 'v2' }),
  ]);
  for (let i = 0; i < 2; i += 1) {
    assert.equal(await chargeur.charger(), null);
    assert.equal(chargeur.deja(), null);
  }
  assert.deepEqual(await chargeur.charger(), { de: 'v2' });
  assert.equal(demandes(), 3);
});
