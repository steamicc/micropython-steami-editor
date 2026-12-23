import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fausseApi } from '../reference/fausseApi.mjs';
import { completerApi } from '../reference/micropython.mjs';
import { conseilDuNom, nomDuProgramme } from './conseilDuNom.mjs';
import { analyserTexte } from '../reference/portee.mjs';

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
    random: deMicroPython({ randint: petite.modules.random.fonctions.randint, random: [] }),
    time: deMicroPython({ sleep: [['seconds', null]], sleep_ms: [['ms', null]] }),
    machine: deMicroPython({ reset: [], Pin: [['id', null]] }),
  },
});

// The help for the first place of this name.
function aider(texte, nom) {
  const analyse = analyserTexte(texte);
  let de = null;
  analyse.arbre.iterate({
    enter({ name, node }) {
      if (de === null && name === 'VariableName' && analyse.lire(node) === nom)
        de = analyse.depuis(node.from);
    },
  });
  return conseilDuNom(analyse, api, { nom, de });
}

// [program, [name, aide, proposition]]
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
  // Never a function of Python for an object, nor for a short name.
  ['led.on()\n', ['led', null, null]],
  ['print(sec)\n', ['sec', null, null]],
  ['lenn("a")\n', ['lenn', 'proche', 'len']],
  // A colour of the LED is not one of the screen.
  ['from steami import Led\nled = Led()\nled.on(RED)\n', ['RED', 'module', 'Led.RED']],
  ['ecran.title("a", RED)\n', ['ecran', null, null]],
  ['x = RED\n', ['RED', 'import', 'from steami_screen import RED']],
  [
    'from steami import Led, Screen\nled = Led()\necran = Screen()\necran.title("a", RED)\n',
    ['RED', 'import', 'from steami_screen import RED'],
  ],
  [
    'from steami import Led, Screen\nled = Led()\necran = Screen()\necran.title("a", color=RED)\n',
    ['RED', 'import', 'from steami_screen import RED'],
  ],
  [
    'from steami import Led, Screen\nled = Led()\necran = Screen()\nc = RED\n',
    ['RED', 'import', 'from steami_screen import RED'],
  ],
  [
    'from steami import Led, Screen\nled = Led()\necran = Screen()\nled.on(color=RED)\n',
    ['RED', 'module', 'Led.RED'],
  ],
  // No other module gives it.
  ['from steami import Led\nc = GREEN\n', ['GREEN', 'module', 'Led.GREEN']],
  // A module is not called.
  ['x = random()\n', ['random', 'import', 'from random import random']],
  ['a = array("h", [1])\n', ['array', 'import', 'from array import array']],
  ['import asyncio\nasync def f():\n    pass\nrun(f())\n', ['run', 'module', 'asyncio.run']],
  // A French word is not a function of Python, unless it is called.
  ['for x in liste:\n    pass\n', ['liste', null, null]],
  ['print(maxi, objet)\n', ['maxi', null, null]],
  ['for i in rang(3):\n    pass\n', ['rang', 'proche', 'range']],
  ['prnt("a")\n', ['prnt', 'proche', 'print']],
  ['try:\n    x = 1\nexcept Exeption:\n    pass\n', ['Exeption', 'proche', 'Exception']],
  // A function still to be written.
  ['x = distance()\n', ['distance', null, null]],
  // What the statement creates for itself is a good answer.
  ['x = [nombr for nombre in range(3)]\n', ['nombr', 'proche', 'nombre']],
  ['f = lambda valeur: valeu + 1\n', ['valeu', 'proche', 'valeur']],
  ['while temprature < 3:\n    temperature = 2\n', ['temprature', 'proche', 'temperature']],
  // The name that this very line creates is not the right one.
  ['led = LED()\n', ['LED', 'import', 'from steami import Led']],
  ['compte = COMPTE + 1\n', ['COMPTE', null, null]],
  ['from steami import Led\nled = LED()\n', ['LED', 'proche', 'Led']],
  // The modules that the API does not describe.
  ['print(os.listdir())\n', ['os', 'import', 'import os']],
  ['data = json.loads("[]")\n', ['json', 'import', 'import json']],
  ['print(e)\n', ['e', null, null]],
  // await is needed there.
  ['import asyncio\nsleep(1)\n', ['sleep', 'import', 'from time import sleep']],
  ['import asyncio\nasync def f():\n    await sleep(1)\n', ['sleep', 'module', 'asyncio.sleep']],
  ['class A:\n    def f():\n        self.x = 1\n', ['self', 'soi', 'def f(self)']],
  ['class A:\n    def f(x, y=2):\n        self.x = x\n', ['self', 'soi', 'def f(self, x, y=2)']],
  // self is there, misspelt.
  [
    'class A:\n    def __init__(sefl, nom):\n        self.nom = nom\n',
    ['self', 'proche', 'def __init__(self, nom)'],
  ],
  ['class A:\n    def f(this):\n        self.x = 1\n', ['self', 'proche', 'def f(self)']],
  ['class A:\n    async def f(x):\n        self.x = x\n', ['self', 'soi', 'async def f(self, x)']],
  ['class A:\n    def f(x, # a\n          y):\n        self.x = x\n', ['self', null, null]],
];
for (const [texte, [nom, aide, proposition]] of CAS) {
  test(`${JSON.stringify(texte)}: ${proposition}`, () => {
    assert.deepEqual(aider(texte, nom), { aide, proposition });
  });
}

test('two close names: none is proposed', () => {
  const texte = 'pas1 = 1\npas2 = 2\nprint(pas3)\n';
  assert.deepEqual(aider(texte, 'pas3'), { aide: null, proposition: null });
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
  assert.equal(chercher('y', 1), null);
  // Read before it is created: to be created first.
  assert.deepEqual([chercher('x', 2).ligne, chercher('x', 2).aide], [2, null]);
  assert.equal(nomDuProgramme({}, { fichiers, fichier: 'main.py', nom: 'pritn', ligne: 2 }), null);
});

test('nomDuProgramme: after a dot, and in an import', () => {
  const contenu =
    'from steami import Led, Ledd\nled = Led()\nled.onn(1)\nprint(led.offf, led.offf)\nled.on\n';
  const fichiers = [{ nom: 'main.py', contenu }];
  const chercher = (nom, genre, ligne) =>
    nomDuProgramme(fausseApi(), { fichiers, fichier: 'main.py', nom, genre, ligne });
  const onn = chercher('onn', 'membre', 3);
  assert.deepEqual([onn.aide, onn.objet, onn.proposition], ['membre', 'led', 'on']);
  assert.equal(contenu.slice(onn.de, onn.a), 'onn');
  // Twice on the line: nobody knows which one.
  assert.equal(chercher('offf', 'membre', 4), null);
  // It is there: the object is not what one thinks, but no other name is better.
  assert.equal(chercher('on', 'membre', 5).proposition, null);
  // steami raises an AttributeError for a name that it does not have.
  for (const genre of ['import', 'membre']) {
    const ledd = chercher('Ledd', genre, 1);
    assert.deepEqual([ledd.aide, ledd.objet, ledd.proposition], ['importe', 'steami', 'Led']);
  }
});

test('nomDuProgramme: the drivers, of which some names may be missing', () => {
  const pilote = {
    source: 'lib',
    classes: {
      BME280: { init: [], methodes: { temperature: [] }, proprietes: [], constantes: [] },
    },
    instances: {},
    fonctions: {},
    constantes: [],
  };
  const lue = fausseApi();
  lue.modules.bme280 = pilote;
  const contenu =
    'from bme280 import BME280\nc = BME280(1)\nc.temperatur()\nfrom bme280 import BME28\n';
  const chercher = (nom, genre, ligne) =>
    nomDuProgramme(lue, {
      fichiers: [{ nom: 'main.py', contenu }],
      fichier: 'main.py',
      nom,
      genre,
      ligne,
    });
  assert.equal(chercher('temperatur', 'membre', 3).proposition, 'temperature');
  assert.equal(chercher('BME28', 'import', 4).proposition, 'BME280');
});
