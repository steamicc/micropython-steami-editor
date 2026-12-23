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
  nomsDuModule,
  venuDAilleurs,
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
    time: {
      source: 'micropython',
      classes: {},
      fonctions: { sleep: [] },
      constantes: [],
      noms: ['sleep', 'strftime'],
    },
    machine: {
      source: 'micropython',
      classes: { Pin: { ...vecteur, proprietes: [] } },
      fonctions: {},
      constantes: [],
      noms: ['Pin', 'mem8'],
    },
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

test('a name that a module has on a computer, or on another board', () => {
  for (const [module, nom, remplacement] of [
    ['time', 'monotonic', 'chronoMs'],
    ['time', 'perf_counter', 'chronoMs'],
    ['time', 'process_time', 'chronoMs'],
    ['time', 'monotonic_ns', 'chronoUs'],
    ['time', 'perf_counter_ns', 'chronoUs'],
    ['time', 'process_time_ns', 'chronoUs'],
    ['math', 'hypot', 'hypotenuse'],
    ['math', 'isqrt', 'racineEntiere'],
    ['math', 'gcd', 'pgcd'],
    ['random', 'choices', 'tirages'],
    ['random', 'shuffle', 'unParUn'],
    ['random', 'sample', 'unParUn'],
    ['random', 'gauss', null],
    ['time', 'ctime', null],
  ])
    assert.deepEqual(venuDAilleurs(module, nom), { lieu: 'ordinateur', remplacement }, nom);
  for (const nom of ['DAC', 'SDCard', 'TouchPad', 'I2S'])
    assert.deepEqual(venuDAilleurs('machine', nom), { lieu: 'autreCarte', remplacement: null });
  for (const [module, nom] of [
    ['time', 'sleep'],
    ['time', 'slep'],
    ['time', 'constructor'],
    ['json', 'gauss'],
    ['constructor', 'gauss'],
  ])
    assert.equal(venuDAilleurs(module, nom), null, `${module}.${nom}`);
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
    ['time', null, 'complet'],
    ['machine', 'Pin', 'partiel'],
    // Without all its names in the file.
    ['random', null, 'partiel'],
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
  const duProjet = apiDuProjet(api, fichiers, 'main.py');
  assert.equal(etatDe(duProjet, 'time'), 'complet');
  assert.deepEqual(nomsDuModule(duProjet, 'time'), ['dormir']);
});

test('all the names of a module, once each, described or not', () => {
  assert.deepEqual(nomsDuModule(api, 'time').sort(), ['sleep', 'strftime']);
  assert.deepEqual(nomsDuModule(api, 'machine').sort(), ['Pin', 'mem8']);
  assert.deepEqual(nomsDuModule(api, 'random'), ['randint']);
  assert.deepEqual(nomsDuModule(api, 'numpy'), []);
});

test('a name that exists somewhere on the board', () => {
  for (const nom of ['sleep', 'upper', 'on', 'RED', 'gattc_read', 'getvalue', 'mem8'])
    assert.ok(existeSurLaCarte(api, nom), nom);
  assert.ok(!existeSurLaCarte(api, 'onn'));
});

test('the modules of the board, described or not', () => {
  for (const nom of ['os', 'json', 're', 'time', 'steami', 'aioble'])
    assert.ok(moduleExiste(api, nom));
  assert.ok(!moduleExiste(api, 'numpy'));
});
