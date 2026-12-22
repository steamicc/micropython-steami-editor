import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { fausseApi } from './fausseApi.mjs';
import { apiDuProjet } from './fichiers.mjs';
import { completerApi } from './micropython.mjs';
import {
  aLaPlaceDe,
  connuSansImport,
  etatDe,
  existeDansPython,
  existeSurLaCarte,
  moduleExiste,
} from './nomsDeLaCarte.mjs';

const petite = fausseApi();
const vecteur = { init: [], methodes: {}, proprietes: ['x'], constantes: [] };
const api = completerApi({
  ...petite,
  modules: {
    ...petite.modules,
    steami: {
      ...petite.modules.steami,
      classes: { ...petite.modules.steami.classes, Vector: vecteur },
    },
    bme280: { source: 'lib', classes: {}, fonctions: {}, constantes: [] },
    time: { source: 'micropython', classes: {}, fonctions: { sleep: [] }, constantes: [] },
  },
});

test('the names of Python are those of this MicroPython', async () => {
  let sortie = '';
  const mp = await loadMicroPython({ stdout: (t) => (sortie += `${t}\n`), stderr() {} });
  mp.runPython("import builtins\nprint(' '.join(dir(builtins)))");
  const duMoteur = sortie.trim().split(/\s+/);
  assert.ok(duMoteur.length > 80);
  assert.deepEqual(
    duMoteur.filter((nom) => !existeDansPython(nom)),
    [],
  );
  assert.equal(existeDansPython('FileNotFoundError'), false);
});

test('what to write instead of a name of a computer', () => {
  for (const nom of ['FileNotFoundError', 'IOError', 'EnvironmentError'])
    assert.equal(aLaPlaceDe(nom), 'OSError');
  assert.equal(aLaPlaceDe('vars'), null);
  for (const nom of ['pritn', 'OSError', 'constructor']) assert.equal(aLaPlaceDe(nom), undefined);
});

test('known without an import', () => {
  for (const nom of ['const', 'ptr8', 'uint', 'NotImplemented', '__name__'])
    assert.ok(connuSansImport(nom, 'capteurs.py'), nom);
  assert.ok(connuSansImport('machine', 'main.py') && connuSansImport('pyb', 'main.py'));
  assert.ok(!connuSansImport('machine', 'capteurs.py') && !connuSansImport('pritn', 'main.py'));
});

test('how much is known of a module, or of a class', () => {
  for (const [module, classe, etat] of [
    ['steami', null, 'complet'],
    ['steami', 'Led', 'complet'],
    ['steami', 'Vector', 'present'],
    ['time', null, 'partiel'],
    ['asyncio', null, 'partiel'],
    ['bme280', null, 'present'],
    ['aioble', null, 'present'],
    ['bluetooth', 'BLE', 'present'],
    ['os', null, 'present'],
    ['numpy', null, 'present'],
  ])
    assert.equal(etatDe(api, module, classe), etat, `${module} ${classe}`);
  assert.equal(etatDe({ modules: {} }, 'time'), 'present');
});

test('a file of the project comes before the module of the board', () => {
  const fichiers = [{ nom: 'time.py', contenu: 'def dormir():\n    pass\n' }];
  assert.equal(etatDe(apiDuProjet(api, fichiers, 'main.py'), 'time'), 'complet');
});

test('a name that exists somewhere on the board', () => {
  for (const nom of ['sleep', 'upper', 'on', 'RED', 'gattc_read', 'getvalue'])
    assert.ok(existeSurLaCarte(api, nom), nom);
  assert.ok(!existeSurLaCarte(api, 'onn'));
});

test('the modules of the board, described or not', () => {
  for (const nom of ['os', 'json', 're', 'time', 'steami', 'aioble'])
    assert.ok(moduleExiste(api, nom));
  assert.ok(!moduleExiste(api, 'numpy'));
});
