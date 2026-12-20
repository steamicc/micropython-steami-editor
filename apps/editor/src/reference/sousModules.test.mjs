// The const modules of the drivers: from bme280.const import OSRS_X2.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CompletionContext } from '@codemirror/autocomplete';
import { compterUsages } from '../../scripts/usages.mjs';
import { completer } from './completion.mjs';
import { etatEssai } from './etatEssai.mjs';
import { fausseApi } from './fausseApi.mjs';
import { apiDuProjet } from './fichiers.mjs';
import { listeMontree } from './liste.mjs';
import { apiValide, importables, modules, sousModules } from './modele.mjs';

const vide = { source: 'lib', classes: {}, instances: {}, fonctions: {}, constantes: [] };
const puce = (nom) => ({
  ...vide,
  classes: { [nom]: { init: [], methodes: { read: [] }, proprietes: [], constantes: [] } },
});
const api = fausseApi();
api.modules.bme280 = puce('BME280');
api.modules.ssd1327 = puce('SSD1327');
api.sous_modules = {
  'bme280.const': {
    ...vide,
    constantes: ['FILTER_16', 'FILTER_SHIFT', 'OSRS_X1', 'OSRS_X2', 'REG_ID', 'WAIT_MS'],
  },
};

const labels = (texte, { explicite = false, dans = api, usages } = {}) => {
  const etat = etatEssai(texte);
  const lu = completer(
    dans,
    usages,
  )(new CompletionContext(etat, etat.selection.main.head, explicite));
  return listeMontree(lu, etat)?.options.map((o) => o.label) ?? null;
};

test('after the dot of a package: its modules', () => {
  for (const debut of ['from', 'import', 'import steami,']) {
    assert.deepEqual(labels(`${debut} bme280.|`), ['const'], debut);
    assert.deepEqual(labels(`${debut} bme280.co|`), ['const'], debut);
    assert.equal(labels(`${debut} ssd1327.|`), null, debut);
    assert.equal(labels(`${debut} inconnu.|`), null, debut);
    assert.equal(labels(`${debut} bme280.const.|`), null, debut);
  }
  assert.deepEqual(labels('from bme280.const |', { explicite: true }), ['import']);
});

test('a module with a dot is not among those to import, nor are its names', () => {
  assert.ok(!modules(api).includes('bme280.const'));
  assert.ok(!labels('from |').includes('bme280.const'));
  assert.ok(!importables(api).some((i) => i.module === 'bme280.const'));
});

const TOUS = ['FILTER_16', 'OSRS_X1', 'OSRS_X2', 'WAIT_MS', 'FILTER_SHIFT', 'REG_ID'];

test('its names, the most used first, the registers last', () => {
  assert.deepEqual(labels('from bme280.const import |'), TOUS);
  const usages = { 'module bme280.const': { OSRS_X2: 3, FILTER_SHIFT: 1 } };
  assert.deepEqual(labels('from bme280.const import |', { usages }).slice(0, 2), [
    'OSRS_X2',
    'FILTER_SHIFT',
  ]);
  assert.deepEqual(labels('from bme280.const import OSRS_X1, os|'), ['OSRS_X2']);
  assert.deepEqual(labels('from bme280.const import (\n    FILTER_16,\n    OS|'), [
    'OSRS_X1',
    'OSRS_X2',
  ]);
});

test('the settings before what the driver keeps for itself, in their order', () => {
  const avec = structuredClone(api);
  avec.sous_modules['bme280.const'].choix = ['OSRS_X2', 'OSRS_X1'];
  assert.ok(apiValide(avec));
  const ordre = ['OSRS_X2', 'OSRS_X1', 'FILTER_16', 'WAIT_MS', 'FILTER_SHIFT', 'REG_ID'];
  assert.deepEqual(labels('from bme280.const import |', { dans: avec }), ordre);
  assert.deepEqual(labels('import bme280.const as c\nc.|', { dans: avec }), ordre);
  // The used ones stay above.
  const usages = { 'module bme280.const': { WAIT_MS: 1 } };
  assert.equal(labels('from bme280.const import |', { dans: avec, usages })[0], 'WAIT_MS');
  avec.sous_modules['bme280.const'].choix = 'OSRS_X2';
  assert.ok(!apiValide(avec));
});

test('by every way to name it', () => {
  for (const code of [
    'import bme280.const\nbme280.const.|',
    'import bme280.const as c\nc.|',
    'from bme280 import const\nconst.|',
    'from bme280 import const as c\nc.|',
    'import bme280\nbme280.const.|',
  ]) {
    assert.deepEqual(labels(code), TOUS, code);
    assert.deepEqual(labels(code, { explicite: true }), TOUS, code);
  }
});

test('next to the names of its package, after them', () => {
  assert.deepEqual(labels('from bme280 import |'), ['BME280', 'const']);
  assert.deepEqual(labels('from bme280 import BME280, |'), ['const']);
  assert.deepEqual(labels('from bme280 import const, |'), ['BME280']);
  assert.deepEqual(labels('import bme280\nbme280.|'), ['BME280', 'const']);
  // import a.b gives a.
  assert.deepEqual(labels('import bme280.const\nbme280.|'), ['BME280', 'const']);
  assert.deepEqual(labels('import bme280.const\ncapteur = bme280.BME280()\ncapteur.|'), ['read']);
});

test('a name imported from it is known in the program', () => {
  assert.deepEqual(labels('from bme280.const import OSRS_X2\nx = osr|'), ['OSRS_X2']);
});

test('a file of the project hides the package and its modules', () => {
  const projet = apiDuProjet(api, [{ nom: 'bme280.py', contenu: 'A = 1\n' }], 'main.py');
  assert.deepEqual(sousModules(projet, 'bme280'), []);
  assert.equal(labels('from bme280.|', { dans: projet }), null);
  assert.equal(labels('from bme280.const import |', { dans: projet }), null);
  const autre = apiDuProjet(api, [{ nom: 'a.py', contenu: 'A = 1\n' }], 'main.py');
  assert.deepEqual(labels('from bme280.|', { dans: autre }), ['const']);
});

test('the file of a library made before them stays valid, a wrong one is refused', () => {
  assert.ok(apiValide(fausseApi()));
  assert.ok(apiValide(api));
  assert.ok(!apiValide({ ...api, sous_modules: { 'bme280.const': { constantes: ['A'] } } }));
  assert.equal(labels('from bme280.|', { dans: fausseApi() }), null);
});

test('the examples that use it are counted', () => {
  const usages = compterUsages(
    [
      'from bme280.const import OSRS_X2\n',
      'import bme280.const as c\nprint(c.OSRS_X2, c.ABSENT)\n',
    ],
    api,
  );
  assert.deepEqual(usages['module bme280.const'], { OSRS_X2: 2 });
});
