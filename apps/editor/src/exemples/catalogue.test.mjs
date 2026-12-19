import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TEXTES } from '../textes/fr.mjs';
import {
  chercher,
  creerChargeur,
  ErreurExemple,
  exempleAOuvrir,
  exempleDeLAdresse,
  ID_EXEMPLE,
  retirerExemple,
} from './catalogue.mjs';

const ex = (id, groupe, titre, description = '', materiel = '') => ({
  id,
  groupe,
  titre,
  description,
  materiel,
  fichiers: ['main.py'],
  lien: { url: 'https://wiki.steami.cc/x', page: 'P', site: 'wiki STeaMi' },
});

const index = {
  version: 'v1',
  debut: ['ecran/montre', 'capteurs/meteo'],
  groupes: [
    { cle: 'ecran', nom: 'Écran' },
    { cle: 'capteurs', nom: 'Capteurs' },
    { cle: 'vide', nom: 'Vide' },
  ],
  exemples: [
    ex('capteurs/meteo', 'capteurs', 'Station météo', 'Lit la Température.', 'BME280'),
    ex('capteurs/distance', 'capteurs', 'Mesure', 'Affiche la distance sur l’écran.'),
    ex('ecran/montre', 'ecran', 'Montre'),
  ],
};

test('an empty search gives the starting section first, in the order of debut', () => {
  const r = chercher(index, '  ');
  assert.deepEqual(
    r.map((g) => g.cle),
    ['debut', 'ecran', 'capteurs'],
  );
  assert.equal(r[0].nom, TEXTES.exemplesDebut);
  assert.deepEqual(
    r[0].exemples.map((e) => e.id),
    ['ecran/montre', 'capteurs/meteo'],
  );
  assert.deepEqual(
    r[2].exemples.map((e) => e.id),
    ['capteurs/meteo', 'capteurs/distance'],
  );
});

test('a search ignores accents and case and looks in every field', () => {
  assert.deepEqual(
    chercher(index, 'TEMPERATURE')[0].exemples.map((e) => e.id),
    ['capteurs/meteo'],
  );
  assert.equal(chercher(index, 'bme280').length, 1);
  assert.equal(chercher(index, 'capteurs/dist').length, 1);
  assert.equal(chercher(index, 'ecran')[0].cle, 'ecran');
});

test('every word must match, and the starting section is not repeated', () => {
  const r = chercher(index, 'distance ecran');
  assert.deepEqual(
    r.map((g) => [g.cle, g.exemples.map((e) => e.id)]),
    [['capteurs', ['capteurs/distance']]],
  );
  assert.deepEqual(chercher(index, 'distance volcan'), []);
  assert.deepEqual(chercher(index, 'zzz'), []);
});

const reponse = (corps, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => {
    if (corps instanceof Error) throw corps;
    return corps;
  },
});
const BASE = '/exemples/';
const exemple = { id: 'ecran/montre', fichiers: [{ nom: 'main.py', contenu: 'x' }] };

test('the loader reads the index and an example at their addresses and remembers them', async () => {
  const urls = [];
  const c = creerChargeur({
    base: BASE,
    recuperer: async (url) => {
      urls.push(url);
      return reponse(url.endsWith('index.json') ? index : exemple);
    },
  });
  assert.equal(await c.index(), index);
  assert.equal(await c.index(), index);
  assert.deepEqual(await c.exemple('ecran/montre'), exemple);
  await c.exemple('ecran/montre');
  assert.deepEqual(urls, ['/exemples/index.json', '/exemples/ecran/montre.json']);
});

test('two simultaneous calls share one request', async () => {
  let n = 0;
  const c = creerChargeur({
    base: BASE,
    recuperer: async (url) => {
      n++;
      return reponse(url.endsWith('index.json') ? index : exemple);
    },
  });
  await Promise.all([c.index(), c.index(), c.exemple('ecran/montre'), c.exemple('ecran/montre')]);
  assert.equal(n, 2);
});

const type = (t) => (e) => e instanceof ErreurExemple && e.type === t;

test('404 is introuvable; network failure, 500 and a body that is not JSON are reseau', async () => {
  const essai = (recuperer) => creerChargeur({ base: BASE, recuperer }).exemple('ecran/montre');
  await assert.rejects(
    essai(async () => reponse({}, 404)),
    type('introuvable'),
  );
  await assert.rejects(
    essai(async () => reponse({}, 500)),
    type('reseau'),
  );
  await assert.rejects(
    essai(async () => {
      throw new TypeError('offline');
    }),
    type('reseau'),
  );
  await assert.rejects(
    essai(async () => reponse(new SyntaxError('<html>'))),
    type('reseau'),
  );
  await assert.rejects(
    essai(async () => reponse({ id: 'ecran/montre' })),
    type('reseau'),
  );
  await assert.rejects(
    creerChargeur({ base: BASE, recuperer: async () => reponse('<html>') }).index(),
    type('reseau'),
  );
});

test('a failure is not remembered: the next call asks again', async () => {
  let n = 0;
  const c = creerChargeur({
    base: BASE,
    recuperer: async () => {
      n++;
      return n === 1 ? reponse({}, 500) : reponse(exemple);
    },
  });
  await assert.rejects(c.exemple('ecran/montre'), type('reseau'));
  assert.deepEqual(await c.exemple('ecran/montre'), exemple);
  assert.equal(n, 2);
});

test('an invalid identifier is introuvable without any request', async () => {
  const c = creerChargeur({
    base: BASE,
    recuperer: async () => assert.fail('no request expected'),
  });
  for (const id of ['../x', 'a/../b', 'ecran', 'Ecran/Montre', 'a/b/c', '', 'a/b?x', undefined]) {
    await assert.rejects(c.exemple(id), type('introuvable'));
  }
  assert.match('ecran/montre', ID_EXEMPLE);
});

const adresse = (search, hash = '') => ({ pathname: '/', search, hash });

test('exempleDeLAdresse reads the raw value, whether encoded or not', () => {
  assert.equal(exempleDeLAdresse(adresse('?exemple=ecran%2Fmontre')), 'ecran/montre');
  assert.equal(exempleDeLAdresse(adresse('?exemple=ecran/montre')), 'ecran/montre');
  assert.equal(exempleDeLAdresse(adresse('?a=1&exemple=io%2Fled&exemple=autre')), 'io/led');
  assert.equal(exempleDeLAdresse(adresse('?exemple=')), '');
  assert.equal(exempleDeLAdresse(adresse('?exemples=x')), null);
  assert.equal(exempleDeLAdresse(adresse('')), null);
  assert.equal(exempleDeLAdresse(undefined), null);
});

test('retirerExemple removes every exemple parameter and keeps the rest and the fragment', () => {
  const appels = [];
  const history = { state: { s: 1 }, replaceState: (...a) => appels.push(a) };
  retirerExemple(adresse('?a=1&exemple=io%2Fled&b=2&exemple=x', '#projet=Zz'), history);
  assert.deepEqual(appels, [[{ s: 1 }, '', '/?a=1&b=2#projet=Zz']]);
  appels.length = 0;
  retirerExemple(adresse('?exemple=io/led'), history);
  assert.deepEqual(appels, [[{ s: 1 }, '', '/']]);
  appels.length = 0;
  retirerExemple(adresse('?a=1', '#x'), history);
  retirerExemple(adresse(''), history);
  assert.equal(appels.length, 0);
});

test('exempleAOuvrir: an id, one that cannot exist, or nothing; a share link comes first', () => {
  assert.deepEqual(exempleAOuvrir(adresse('?exemple=ecran%2Fmontre')), { id: 'ecran/montre' });
  assert.deepEqual(exempleAOuvrir(adresse('?exemple=ecran/montre', '#preparer')), {
    id: 'ecran/montre',
  });
  for (const valeur of ['', 'montre', '../x', 'ecran/../x', 'Ecran/Montre', '%E9']) {
    assert.deepEqual(exempleAOuvrir(adresse(`?exemple=${valeur}`)), { introuvable: true }, valeur);
  }
  assert.equal(exempleAOuvrir(adresse('?exemple=ecran/montre', '#projet=Zz')), null);
  assert.equal(exempleAOuvrir(adresse('?a=1')), null);
});
