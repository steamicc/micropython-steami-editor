import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { fausseApi } from './fausseApi.mjs';
import { completerApi } from './micropython.mjs';
import { aideDuNom, nomAMontrer, nomDuProgramme, nomsInconnus } from './nomsInconnus.mjs';
import { analyserTexte } from './portee.mjs';
import { NATIFS } from './python.mjs';

// The small API of the tests, with the two modules that students use most.
const petite = fausseApi();
const deMicroPython = (fonctions) => ({
  source: 'micropython',
  classes: {},
  instances: {},
  fonctions,
  constantes: [],
});
const api = completerApi({
  ...petite,
  modules: {
    ...petite.modules,
    time: deMicroPython({ sleep: [['seconds', null]], sleep_ms: [['ms', null]] }),
    machine: deMicroPython({ reset: [] }),
  },
});
const lire = (texte, fichier = 'main.py') => nomsInconnus(analyserTexte(texte), api, fichier);
const noms = (texte, fichier) => lire(texte, fichier).map(({ nom }) => nom);

// [program, [name, aide, proposition] of the first one, or null]
const CAS = [
  ['pritn(3)\n', ['pritn', 'proche', 'print']],
  ['x = 1\nif x > 5:\n    pritn(x)\n', ['pritn', 'proche', 'print']],
  ['temprature = 3\nprint(temperature)\n', ['temperature', 'proche', 'temprature']],
  ['compteur = 0\nprint(Compteur)\n', ['Compteur', 'proche', 'compteur']],
  ['allume = true\n', ['true', 'proche', 'True']],
  ['sleep(1)\n', ['sleep', 'import', 'from time import sleep']],
  ['import time\nsleep(1)\n', ['sleep', 'module', 'time.sleep']],
  ['import time as t\nsleep(1)\n', ['sleep', 'module', 't.sleep']],
  ['print(randint(1, 6))\n', ['randint', 'import', 'from random import randint']],
  ['ecran = Screen()\n', ['Screen', 'import', 'from steami import Screen']],
  ['print(random.randint(1, 6))\n', ['random', 'import', 'import random']],
  ['print(bonjour)\n', ['bonjour', null, null]],
  ['basee += 1\n', ['basee', null, null]],
  // Known, or not sure: nothing.
  ['', null],
  ['def f():\n    g()\ndef g():\n    pass\n', null],
  ['print(x)\nx = 1\n', null],
  ['def f(a, *b, **c):\n    return [a + i for i in b], c, lambda z: z\n', null],
  ['try:\n    x = 1\nexcept OSError as e:\n    print(e)\n', null],
  ['with open("a") as f:\n    print(f.read())\n', null],
  ['class A:\n    n = 1\n    def f(self):\n        return A.n\n', null],
  ['f = print\nf(end="")\n', null],
  ['from inconnu import *\nmachin()\n', null],
  ['exec("x = 1")\nprint(x)\n', null],
  ['try:\n    tour\nexcept NameError:\n    tour = 0\n', null],
  ['@micropython.viper\ndef f(b: ptr8):\n    pass\n', null],
];
for (const [texte, attendu] of CAS) {
  test(`${JSON.stringify(texte)}: ${attendu ? attendu[0] : 'nothing'}`, () => {
    const [trouve] = lire(texte);
    if (!attendu) return assert.equal(trouve, undefined);
    const [nom, aide, proposition] = attendu;
    assert.equal(trouve?.nom, nom);
    assert.equal(texte.slice(trouve.de, trouve.a), nom);
    assert.deepEqual(aideDuNom(analyserTexte(texte), api, nom), { aide, proposition });
  });
}

test('machine and pyb: imported by the board for main.py only', () => {
  assert.deepEqual(noms('machine.reset()\npyb.delay(1)\n', 'main.py'), []);
  assert.deepEqual(noms('machine.reset()\n', 'capteurs.py'), ['machine']);
});

test('the place, after an accent, an emoji and a tab', () => {
  const texte = "é = '😀'\nif é:\n\tpritn(é)\n";
  const [{ de, a }] = lire(texte);
  assert.deepEqual([de, a], [texte.indexOf('pritn'), texte.indexOf('pritn') + 5]);
});

test('in the order of the text, each time it is read', () => {
  assert.deepEqual(noms('b\na\nb\n'), ['b', 'a', 'b']);
});

test('two close names: none is proposed', () => {
  const texte = 'pas1 = 1\npas2 = 2\nprint(pas3)\n';
  assert.deepEqual(aideDuNom(analyserTexte(texte), api, 'pas3'), { aide: null, proposition: null });
});

test('a file of the project gives its names', () => {
  const texte = 'from steami_screen import *\nprint(RED, WHITE)\n';
  assert.deepEqual(noms(texte), []);
});

test('the names of MicroPython', async () => {
  let sortie = '';
  const mp = await loadMicroPython({ stdout: (t) => (sortie += `${t}\n`), stderr() {} });
  mp.runPython("import builtins\nprint(' '.join(dir(builtins)))");
  const duMoteur = sortie.trim().split(/\s+/);
  assert.ok(duMoteur.length > 80);
  assert.deepEqual(
    duMoteur.filter((nom) => !NATIFS.has(nom)),
    [],
  );
});

test('nomAMontrer: the first one, or the one shown while it is still unknown', () => {
  const texte = 'pritn(1)\nx = foo\npritn(2)\n';
  const montrer = (montree) => nomAMontrer(analyserTexte(texte), api, 'main.py', montree);
  const premier = montrer(null);
  assert.deepEqual(premier, {
    cause: 'nomInconnu',
    detail: 'pritn',
    aide: 'proche',
    proposition: 'print',
    de: 0,
    a: 5,
    ligne: 1,
    ligneMoteur: null,
  });
  assert.equal(montrer({ cause: 'nomInconnu', detail: 'foo', de: 13 }).detail, 'foo');
  assert.equal(montrer({ cause: 'nomInconnu', detail: 'pritn', de: 17 }).ligne, 3);
  assert.equal(montrer({ cause: 'nomInconnu', detail: 'bar', de: 13 }).ligne, 1);
  assert.equal(montrer({ cause: 'ouvert', detail: '(', de: 13 }).ligne, 1);
  assert.equal(nomAMontrer(analyserTexte('x = 1\n'), api, 'main.py', premier), null);
});

test('nomDuProgramme: the name of an error, on its line, with the files of the project', () => {
  const fichiers = [
    { nom: 'main.py', contenu: 'x = 1\npritn(x)\npritn(2)\nmesurer()\n' },
    { nom: 'capteurs.py', contenu: 'def mesurer():\n    return 1\n' },
  ];
  const chercher = (nom, ligne) =>
    nomDuProgramme(fausseApi(), { fichiers, fichier: 'main.py', nom, ligne });
  assert.equal(chercher('pritn', 3).ligne, 3);
  assert.equal(chercher('pritn', 3).proposition, 'print');
  assert.equal(chercher('mesurer', 4).proposition, 'from capteurs import mesurer');
  assert.equal(chercher('pritn', 1), null);
  assert.equal(chercher('x', 1), null);
  assert.equal(nomDuProgramme({}, { fichiers, fichier: 'main.py', nom: 'pritn', ligne: 2 }), null);
});
