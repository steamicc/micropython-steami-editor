// The unknown names that the editor shows, whole: Pyright, then the help over the API of the
// board. The real types of the build: corpus.essai.mjs.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { fausseApi } from '../reference/fausseApi.mjs';
import { completerApi } from '../reference/micropython.mjs';
import { membres } from '../reference/modele.mjs';
import { REMPLACEMENTS } from '../reference/nomsDeLaCarte.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { ouvrirBanc } from '../verification/banc.mjs';
import { messageDe } from '../verification/message.mjs';
import { traduire } from '../verification/traduire.mjs';
import { creerNomsInconnus } from './nomsInconnus.mjs';

const petite = fausseApi();
// noms: all those of the module, as the firmware gives them.
const deMicroPython = (fonctions, noms) => ({
  source: 'micropython',
  classes: {},
  instances: {},
  fonctions,
  constantes: [],
  noms: [...Object.keys(fonctions), ...noms.split(' ')],
});
const lue = {
  ...petite,
  modules: {
    ...petite.modules,
    time: deMicroPython(
      { sleep: [['seconds', null]], time_ns: [] },
      'localtime strftime ticks_ms ticks_us',
    ),
    machine: deMicroPython({ reset: [] }, 'Pin I2C freq mem8 mem32'),
    random: { ...petite.modules.random, noms: ['randint', 'choice', 'randrange', 'random'] },
    math: deMicroPython({ sqrt: [] }, 'log10 exp pi'),
  },
};
const banc = ouvrirBanc({ api: lue });
after(() => banc.arreter());
const api = completerApi(lue);
const { duProgramme } = creerNomsInconnus(lue);

async function lire(texte, autres = {}, ouvert = 'main.py') {
  const fichiers = Object.entries({ ...autres, [ouvert]: texte }).map(([nom, contenu]) => ({
    nom,
    contenu,
  }));
  const demande = { nom: ouvert, contenu: texte, fichiers };
  const constats = await banc.analyser(demande);
  // None of these programs is badly written.
  assert.equal(traduire(texte, constats), null);
  return duProgramme(constats, demande);
}
const message = ({ nom, ...reste }) => messageDe({ cause: 'nomInconnu', detail: nom, ...reste });

// [program, [name, objet, proposition] of the first one after a dot, or null]
const CAS = [
  ['from steami import Led\nled = Led()\nled.onn(1)\n', ['onn', 'led', 'on']],
  ['from steami import Led\nled = Led()\nled.allumer()\n', ['allumer', 'led', null]],
  ['from steami import Led\nled = Led()\nled.on(Led.RDE)\n', ['RDE', 'Led', 'RED']],
  ['from steami import Screen\necran = Screen()\necran.Show()\n', ['Show', 'ecran', 'show']],
  ['import time\ntime.slep(1)\n', ['slep', 'time', 'sleep']],
  ['x = "a"\nprint(x.uper())\n', ['uper', 'x', 'upper']],
  ['t = [1]\nt.ajouter(2)\n', ['ajouter', 't', null]],
  ['print("a,b".splitt(","))\n', ['splitt', null, 'split']],
  // All the names of these modules are known.
  ['import time\ntime.attendre()\n', ['attendre', 'time', null]],
  ['import utime\nutime.attendre()\n', ['attendre', 'utime', null]],
  ['import random\nrandom.choic([1])\n', ['choic', 'random', 'choice']],
  ['import machine\nmachine.Trucmuche(1)\n', ['Trucmuche', 'machine', null]],
  ['import machine\nmachine.Pinn(1)\n', ['Pinn', 'machine', 'Pin']],
  // Those that no signature describes, those of a class, and those of something else.
  ['import machine\nprint(machine.mem8[0])\n', null],
  ['import time\nprint(time.strftime("%H", time.localtime()))\n', null],
  ['import machine\nmachine.Pin(1).truc()\n', null],
  ['import random\nrandom.sleep(1)\n', null],
  // Not sure: nothing.
  ['import machine\nmachine.mem32[0] = 1\n', null],
  ['def f(led):\n    led.onn()\n', null],
  ['from steami import Led\nled = Led()\nled = 3\nled.onn()\n', null],
  [
    'from steami import Screen\nclass E(Screen):\n    def f(self):\n        self.titel("a")\nE().titel("a")\n',
    ['titel', 'self', 'title'],
  ],
  ['from steami import Led\nled = Led()\nled.compteur = 0\nprint(led.compteur)\n', null],
  ['from steami import Led\nled = Led()\nif hasattr(led, "bleu"):\n    led.bleu()\n', null],
  ['from steami import Led\nled = Led()\nled._pin()\n', null],
  [
    'from steami import Led\nled = Led()\ntry:\n    led.bleu()\nexcept AttributeError:\n    pass\n',
    null,
  ],
  ['x = 3\nx.bit_length()\nb = b"a"\nb.hex()\n', null],
  ['ecran.titel("a")\n', null],
  ['from capteurs import *\nx = "a"\nx.uper()\n', null],
  ['x = "a"\nexec("x = 3")\nx.uper()\n', null],
  ['from steami import Led\nled = Led()\nled.on.bleu()\n', ['bleu', 'led.on', null]],
  ['from steami import Screen\necran = Screen()\necran.title("a").onn()\n', null],
  // What a class of the program holds: its base may change it (an Enum gives .value to a text).
  [
    'class E(Base):\n    A = "a"\nclass B:\n    def f(self):\n        self.e = E.A\n        print(self.e.value)\n',
    null,
  ],
  ['class E(Base):\n    A = "a"\nprint(E.A.value)\ne = E.A\nprint(e.value)\n', null],
  // An object of the board stays what it is.
  [
    'from steami import Led\nclass B:\n    def __init__(self):\n        self.led = Led()\n        self.led.onn()\n',
    ['onn', 'self.led', 'on'],
  ],
  ['import bluetooth\nble = bluetooth.BLE()\nble.gattc_read(0, 12)\n', null],
  ['x = ("a" + "b")\nx.upperr()\n', ['upperr', 'x', 'upper']],
  [
    'class R:\n    nom: str\n    def f(self):\n        self.nom.uper()\n',
    ['uper', 'self.nom', null],
  ],
  ['l = []\nwhile len(l := input()) > 0:\n    print(l.uper())\n', ['uper', 'l', null]],
  ['class V:\n    pass\nw = V() * [3]\nw.norme()\nt = V() + "b"\nt.montrer()\n', null],
  ['n = "a"\nfor i in range(3):\n    n = N(n) if isinstance(n, str) else n.suivant()\n', null],
  ['import steami.radio\nsteami.radio.Radio()\n', null],
  ['from steami import Led\nx = "a"\nx.uper\nx = Led()\n', null],
  ['x = "a"\nfor x in y:\n    x.uper()\n', null],
  ['from steami import Led\nled = Led()\ntry:\n    led.bleu()\nexcept:\n    pass\n', null],
  [
    'from steami import Led\nled = Led()\ntry:\n    led.bleu()\nexcept (OSError,\n        Exception):\n    pass\n',
    null,
  ],
  ['from steami import Led\nled = Led()\nif "bleu" in dir(led):\n    led.bleu()\n', null],
  ['from steami import Led\nled = Led()\nsetattr(led, n, f)\nled.bleu()\n', null],
  [
    'from steami import Led, Screen\nclass A:\n    s = Led()\n    def f(self):\n        self.s.title("a")\nclass B(A):\n    s = Screen()\n',
    null,
  ],
  [
    'from steami import Led, Screen\nclass A:\n    def f(self):\n        self.s = Led()\n        self.s.title("a")\na = A()\na.s = Screen()\n',
    null,
  ],
  // Sure, though another function has a parameter with this name, or a copy.
  [
    'from steami import Led\nled = Led()\ndef f(led):\n    led.bleu()\nled.onn()\n',
    ['onn', 'led', 'on'],
  ],
  ['from steami import Led\nled = Led()\nl2 = led\nl2.onn()\n', ['onn', 'l2', 'on']],
  ['x: str = "a"\nx.uper()\n', ['uper', 'x', 'upper']],
  ['x = "a".upper()\nx.lowerr()\n', ['lowerr', 'x', 'lower']],
  ['class E(Base):\n    pass\nx = "a"\nx.uper()\n', ['uper', 'x', 'upper']],
  // A short name is close to too many others.
  ['d = {}\nd.set("a", 1)\n', null],
  ['l = []\nl.top()\n', ['top', 'l', null]],
];

for (const [texte, attendu] of CAS) {
  test(`${JSON.stringify(texte)}: ${attendu ? attendu[0] : 'nothing'}`, async () => {
    const [trouve] = (await lire(texte)).filter((n) => n.aide === 'membre');
    if (!attendu) return assert.equal(trouve, undefined);
    const { nom, objet, proposition, de, a } = trouve;
    assert.deepEqual([nom, objet, proposition], attendu);
    assert.equal(texte.slice(de, a), nom);
  });
}

const LED = 'from steami import Led\nled = Led()\n';
for (const [texte, attendu] of [
  [`${LED}led.onn(1)\n`, 'Nom inconnu après led : onn. Peut-être on ?'],
  [
    `${LED}led.allumer()\n`,
    'Nom inconnu après led : allumer. Effacer jusqu’au point et le retaper montre ce qui existe.',
  ],
  ['x = 3\nstr(x).uper()\n', 'Nom inconnu après le point : uper. Peut-être upper ?'],
  ['from steami import Ledd\n', 'Nom inconnu dans steami : Ledd. Peut-être Led ?'],
  [
    'from steami import Robot\n',
    'Nom inconnu dans steami : Robot. Effacer ce nom et le retaper montre ce qui existe.',
  ],
  ['from time import slep\n', 'Nom inconnu dans time : slep. Peut-être sleep ?'],
  // A name without a description is proposed too.
  ['from machine import mme8\n', 'Nom inconnu dans machine : mme8. Peut-être mem8 ?'],
  [
    'from time import attendre\n',
    'Nom inconnu dans time : attendre. Effacer ce nom et le retaper montre ce qui existe.',
  ],
  [
    'class A:\n    def f(self):\n        self.compteru = 1\n        print(self.compteur)\n',
    'Nom inconnu après self : compteur. Peut-être compteru ?',
  ],
  [
    'class A:\n    def __init__(self):\n        self._pas = 1\n    def f(self):\n        return self._pa\n',
    'Nom inconnu après self : _pa. Peut-être _pas ?',
  ],
]) {
  test(`message: ${JSON.stringify(texte)}`, async () => {
    assert.deepEqual((await lire(texte)).map(message), [attendu]);
  });
}

// The names that a module has on a computer, or on another board.
const PORTABLE = 'try:\n    import numpy\nexcept ImportError:\n    pass\n';
for (const [texte, ...attendu] of [
  ['import time\ntime.monotonic()\n', 'ordinateur', 'time', 'time.', 'chronoMs'],
  ['import time as t\nt.perf_counter()\n', 'ordinateur', 'time', 't.', 'chronoMs'],
  ['import utime\nutime.monotonic()\n', 'ordinateur', 'time', 'utime.', 'chronoMs'],
  // Written as the program does, however long: time is not there.
  [
    'import time as chronometre_de_la_partie\nchronometre_de_la_partie.monotonic()\n',
    ...['ordinateur', 'time', 'chronometre_de_la_partie.', 'chronoMs'],
  ],
  ['import time as t\n(t).monotonic()\n', 'ordinateur', 'time', 't.', 'chronoMs'],
  ['from time import monotonic\n', 'ordinateur', 'time', '', 'chronoMs'],
  ['from utime import monotonic\n', 'ordinateur', 'time', '', 'chronoMs'],
  ['import math\nmath.log1p(1)\n', 'ordinateur', 'math', 'math.', null],
  ['import random\nrandom.gauss(0, 1)\n', 'ordinateur', 'random', 'random.', null],
  ['import random\nrandom.choices([1])\n', 'ordinateur', 'random', 'random.', 'tirages'],
  ['import machine\nmachine.DAC(1)\n', 'autreCarte', 'machine', 'machine.', null],
  ['from machine import DAC\n', 'autreCarte', 'machine', '', null],
]) {
  test(`from elsewhere: ${JSON.stringify(texte)}`, async () => {
    const trouves = await lire(texte);
    assert.deepEqual(
      trouves.map(({ aide, objet, avant, proposition }) => [aide, objet, avant, proposition]),
      [attendu],
    );
    // The program also runs elsewhere, or asks: it is right.
    assert.deepEqual(await lire(PORTABLE + texte), []);
  });
}

for (const [texte, attendu] of [
  [
    'import time\ntime.monotonic()\n',
    'monotonic n’existe pas dans MicroPython. Utiliser time.ticks_ms() à la place : le temps est en millisecondes, pas en secondes. Pour une durée : time.ticks_diff(fin, debut).',
  ],
  [
    'from time import perf_counter_ns\n',
    'perf_counter_ns n’existe pas dans MicroPython. Utiliser ticks_us() à la place : le temps est en microsecondes, pas en nanosecondes. Pour une durée : ticks_diff(fin, debut).',
  ],
  [
    'import math\nmath.hypot(3, 4)\n',
    'hypot n’existe pas dans MicroPython. Écrire math.sqrt(x**2 + y**2).',
  ],
  ['import math as m\nm.isqrt(3)\n', 'isqrt n’existe pas dans MicroPython. Écrire int(m.sqrt(n)).'],
  [
    'import math\nmath.gcd(4, 6)\n',
    'gcd n’existe pas dans MicroPython. Écrire une fonction qui calcule le PGCD.',
  ],
  [
    'import random\nrandom.choices([1])\n',
    'choices n’existe pas dans MicroPython. Utiliser random.choice, une fois par tirage.',
  ],
  [
    'import random\nrandom.shuffle([1])\n',
    'shuffle n’existe pas dans MicroPython. Tirer les éléments un par un avec random.randrange et pop.',
  ],
  ['import random\nrandom.gauss(0, 1)\n', 'gauss n’existe pas dans MicroPython.'],
  ['from machine import DAC\n', 'machine.DAC n’existe pas sur cette carte.'],
]) {
  test(`message: ${JSON.stringify(texte)}`, async () => {
    assert.deepEqual((await lire(texte)).map(message), [attendu]);
  });
}

test('what to write instead: a sentence for each key, right on the board', async () => {
  const phrases = TEXTES.verification.remplacements;
  assert.deepEqual(Object.keys(phrases).sort(), Object.keys(REMPLACEMENTS).sort());
  // The sentence names what the build looks for on the board.
  for (const [cle, utiles] of Object.entries(REMPLACEMENTS))
    for (const ecrit of utiles) {
      const [module, nom] = ecrit.split('.');
      assert.match(phrases[cle](`${module}.`), new RegExp(`\\b${module}\\.${nom}\\b`));
    }
  let sortie = '';
  const mp = await loadMicroPython({ stdout: (t) => (sortie += `${t}\n`), stderr() {} });
  mp.runPython(`
import math, random, time
print(math.sqrt(3**2 + 4**2) == 5)
print(all(int(math.sqrt(n))**2 <= n < (int(math.sqrt(n)) + 1)**2 for n in range(2000)))
a = [1, 2, 3, 4]
b = []
while a:
    b.append(a.pop(random.randrange(len(a))))
print(sorted(b) == [1, 2, 3, 4], random.choice([1, 2]) in (1, 2))
print(time.ticks_ms() >= 0, time.ticks_us() >= 0)
# Also when the counter has gone back to zero in between.
debut = time.ticks_add(0, -5)
print(time.ticks_diff(3, debut) == 8, 3 - debut != 8)
`);
  assert.deepEqual(sortie.trim().split(/\s+/), Array(8).fill('True'));
});

test('a name of elsewhere is one of a module of the board only', async () => {
  // Not of its classes.
  assert.deepEqual(await lire('import machine\nmachine.Pin.DAC\n'), []);
  // Not of a file of the project with the same name.
  const [trouve] = await lire('import time\ntime.monotonic()\n', {
    'time.py': 'def lire(): pass\n',
  });
  assert.equal(trouve.aide, 'membre');
});

test('a name of elsewhere that the project gives', async () => {
  for (const [texte, autres] of [
    ['import time\ntime.monotonic = time.ticks_ms\ntime.monotonic()\n'],
    ['import time\ntime.monotonic()\n', { 'time.py': 'def monotonic():\n    return 1\n' }],
    ['import math\nmath.gcd(4, 6)\n', { 'b.py': 'import math\nmath.gcd = max\n' }],
    ['import time\ntry:\n    t = time.monotonic()\nexcept AttributeError:\n    t = 0\n'],
    ['import time\nif hasattr(time, "monotonic"):\n    time.monotonic()\n'],
  ])
    assert.deepEqual(await lire(texte, autres), [], texte);
});

// The names of Python on a computer.
const OUVRIR = (erreur) => `try:\n    f = open('a.txt')\nexcept ${erreur}:\n    pass\n`;
for (const [texte, attendu] of [
  [
    OUVRIR('FileNotFoundError'),
    'FileNotFoundError n’existe pas dans MicroPython. Utiliser OSError à la place.',
  ],
  [OUVRIR('IOError'), 'IOError n’existe pas dans MicroPython. Utiliser OSError à la place.'],
  [
    OUVRIR('(ValueError, RecursionError)'),
    'RecursionError n’existe pas dans MicroPython. Utiliser RuntimeError à la place.',
  ],
  [
    'exit()\n',
    'exit n’existe pas dans MicroPython. Utiliser sys.exit à la place, avec import sys.',
  ],
  ['print(vars())\n', 'vars n’existe pas dans MicroPython.'],
]) {
  test(`message: ${JSON.stringify(texte)}`, async () => {
    assert.deepEqual((await lire(texte)).map(message), [attendu]);
  });
}

test('a program that gives one of them itself', async () => {
  for (const texte of [
    'class FileNotFoundError(OSError):\n    pass\ntry:\n    pass\nexcept FileNotFoundError:\n    pass\n',
    'try:\n    FileNotFoundError\nexcept NameError:\n    FileNotFoundError = OSError\n',
    'def vars():\n    return 1\nvars()\n',
  ])
    assert.deepEqual(await lire(texte), []);
});

// Correct programs that Pyright alone would report.
for (const texte of [
  "class A:\n    def __init__(self):\n        self.v = 0\n    def f(self):\n        self.v = 'a'\n    def g(self):\n        return self.v.upper()\n",
  "x = 0\ndef f():\n    global x\n    x = 'a'\ndef g():\n    return x.upper()\n",
  "def f(x=0):\n    return x.upper()\nf('a')\n",
  "def f():\n    return 1 if x else 'a'\nx = 1\nf().upper()\n",
  `${LED}led.compte = 1\nprint(led.compte)\n`,
  'class A:\n    pass\na = A()\na.x = 1\nprint(a.x)\n',
  'class A:\n    def f(self):\n        return self.nom()\nclass B(A):\n    def nom(self):\n        return 1\n',
  'class A:\n    def f(self):\n        self.poser(3)\n        return self.n\n    def poser(self, n):\n        setattr(self, "n", n)\n',
  'from steami import Led\nclass L(Led):\n    def f(self):\n        return self._pin\n',
  'class A:\n    pass\ndef f():\n    a = A()\n    return a._n\n',
  'try:\n    from steami import Robot\nexcept ImportError:\n    Robot = None\n',
  'try:\n    from time import sleep_us\nexcept:\n    pass\n',
]) {
  test(`correct: ${JSON.stringify(texte)}`, async () => assert.deepEqual(await lire(texte), []));
}

// Correct projects: [{ name: text }], the first one is shown.
const JEU = 'class Jeu:\n    def lancer(self):\n        self.dessiner()\n';
const ROBOT =
  'class Robot:\n    def __init__(self):\n        self.x = 0\n    def f(self):\n        print(self.couleur)\n';
for (const [texte, autres] of [
  [
    JEU,
    { 'mon_jeu.py': 'from jeu import Jeu\nclass M(Jeu):\n    def dessiner(self):\n        pass\n' },
  ],
  [
    'import config\nprint(config.vitesse)\n',
    { 'config.py': 'x = 1\n', 'b.py': 'import config\nconfig.vitesse = 3\n' },
  ],
  [ROBOT, { 'b.py': 'from robot import Robot\nr = Robot()\nr.couleur = "rouge"\n' }],
  [ROBOT, { 'b.py': 'def f(r, n):\n    setattr(r, n, 1)\n' }],
  [
    'class J:\n    def __init__(self):\n        self.nom = 0\n    def f(self):\n        return self.nom.upper()\n',
    { 'b.py': 'from main import J\nj = J()\nj.nom = "Zoe"\n' },
  ],
  ['from regl import seuil\nprint(seuil)\n', { 'regl.py': 'globals()["seuil"] = 3\n' }],
  ['import regl\nprint(regl.seuil)\n', { 'regl.py': 'exec("seuil = 3")\n' }],
  ['from tout import lire\nlire()\n', { 'tout.py': 'from ailleurs import *\n' }],
  // What a variable holds may come from anywhere: these names exist for something else.
  [
    'class B:\n    def __init__(self):\n        self.v = []\n        self.prep()\n    def prep(self):\n        pass\n    def f(self):\n        d = self.v\n        return d.items()\nclass F(B):\n    def prep(self):\n        self.v = {"a": 1}\nF().f()\n',
  ],
  [
    'class B:\n    def __init__(self):\n        self.v = []\n        self.prep()\n    def prep(self):\n        pass\n    def f(self):\n        return (self.v).items()\nclass F(B):\n    def prep(self):\n        self.v = {"a": 1}\nF().f()\n',
  ],
  [
    'class B:\n    def __init__(self):\n        self.v = []\n        self.prep()\n    def prep(self):\n        pass\n    def f(self):\n        return self.v.copy().items()\nclass F(B):\n    def prep(self):\n        self.v = {"a": 1}\nF().f()\n',
  ],
  [
    'class B:\n    def __init__(self):\n        self.v = []\n        self.prep()\n    def prep(self):\n        pass\n    def f(self):\n        return [d.items() for d in [self.v]]\nclass F(B):\n    def prep(self):\n        self.v = {"a": 1}\nF().f()\n',
  ],
  [
    'class B:\n    def __init__(self):\n        self.v = [[1]]\n    def f(self):\n        for x in self.v:\n            x.upper()\n',
    { 'b.py': 'from main import B\nb = B()\nb.v.clear()\nb.v.append("a")\nb.f()\n' },
  ],
  ['mode = []\ndef f():\n    return mode.items()\n', { 'b.py': 'import main\nmain.mode = {}\n' }],
  [
    'from jeu import score\nprint(score)\n',
    { 'jeu.py': 'x = 1\n', 'b.py': 'import jeu\njeu.score = 3\n' },
  ],
  ['def f(l):\n    l = [1]\n    l.add(2)\ntry:\n    f(0)\nexcept AttributeError:\n    pass\n'],
  [
    'import sys\ns = "abc"\nif sys.implementation.name == "cpython":\n    s = s.removeprefix("a")\n',
  ],
  [ROBOT, { 'b.py': 'def f(r, n):\n    object.__setattr__(r, n, 1)\n' }],
  [ROBOT, { 'b.py': 'poser = setattr\n' }],
  [
    'import config\nprint(config.gain)\n',
    { 'config.py': 'x = 1\n', 'b.py': 'import config\nconfig.__dict__["gain"] = 3\n' },
  ],
  // Alone.
  [
    'class A:\n    def __init__(self):\n        self.d = 0\n        self.prep()\n    def prep(self):\n        pass\n    def f(self):\n        return self.d.items()\nclass B(A):\n    def prep(self):\n        self.d = {}\n',
  ],
  ['import time\nd = time.ticks_us()\nd.to_bytes(4, "big")\n'],
  ['x = b"{}".format(3)\n'],
  // The names that a computer has are asked for on a computer only.
  ['import sys, time\nif sys.implementation.name != "micropython":\n    time.perf_counter()\n'],
  ['from machine import mem8, Pin\n'],
  ['try:\n    from time import monotonic\nexcept ImportError:\n    pass\n'],
  ['import time\nhasattr(time, "monotonic") and time.monotonic()\n'],
  // The program also runs on a computer, or on another board: nothing tells which place is for it.
  ['try:\n    from utime import ticks_ms\nexcept ImportError:\n    from time import monotonic\n'],
  [
    'import time\ntry:\n    t = time.ticks_ms()\nexcept AttributeError:\n    t = time.monotonic()\n',
  ],
  ['import time\ntry:\n    t = time.ticks_ms()\nexcept:\n    t = time.monotonic()\n'],
  [
    'import time\ntry:\n    t = time.ticks_ms()\nexcept (OSError,\n        AttributeError):\n    t = time.monotonic()\n',
  ],
  [
    'try:\n    import utime\nexcept ImportError:\n    import time\ndef ms():\n    return time.perf_counter()\n',
  ],
  ['import os, machine\nif os.uname().sysname == "esp32":\n    machine.TouchPad(4)\n'],
  ['import os, machine\nif os.uname().sysname == "esp8266":\n    print(machine.FREQ)\n'],
  ['import os\nif os.uname().sysname == "esp8266":\n    from machine import FREQ\n'],
  ['import time, sys as s\nif s.implementation.name != "micropython":\n    time.monotonic()\n'],
  ['import os, time\nif os.name == "nt":\n    time.monotonic()\n'],
  [
    'import time\ndef f():\n    return time.monotonic()\ntry:\n    f()\nexcept AttributeError:\n    pass\n',
  ],
  [
    'import time\nfrom lieu import PC\nif PC:\n    time.monotonic()\n',
    { 'lieu.py': 'import os\nPC = os.uname().sysname == "Linux"\n' },
  ],
  // It asks what a module has: its names may be right elsewhere.
  [
    'import time\nif hasattr(time, "time_ns"):\n    t = time.time_ns()\nelse:\n    t = time.time_ms()\n',
  ],
  ['import time as t, sys\nif not hasattr(t, "time_ns"):\n    t.time_ms()\n'],
  ['import time\nimport time as t\nhasattr(time, "time_ns")\nt.time_ms()\n'],
  ['import time\nfrom time import time_ms\nhasattr(time, "time_ns")\n'],
  ['import time\nf = getattr(time, "time_ns", None) or time.time_ms\n'],
  ['import time\nf = getattr(time, "time_ns", lambda: 0)\ntime.time_ms()\n'],
  ['import time\nf = getattr(time, "time_ns", not 1)\ntime.time_ms()\n'],
  ['import sys, \\\n    time\nhasattr(time, "time_ns")\ntime.time_ms()\n'],
  ['import time\nhasattr((time), "time_ns")\n(time).time_ms()\n'],
  [
    'try:\n    import time as t\nexcept ImportError:\n    import utime as t\nhasattr(t, "time_ns")\nfrom time import time_ms\n',
  ],
  ['import steami.radio\nhasattr(steami, "Lidar")\nsteami.Ledd()\n'],
]) {
  test(`correct project: ${JSON.stringify([texte, autres])}`, async () => {
    assert.deepEqual(await lire(texte, autres), []);
  });
}

// Those that an object of MicroPython has, the description of the board or not: a list here may
// be anything elsewhere.
test('a name of MicroPython is never reported', async () => {
  const noms = (
    'appendleft popleft hline vline ellipse poly group span match search sub digest getvalue ' +
    'register unregister modify ipoll step itemsize difference_update pend_throw gattc_read ' +
    'gattc_write gattc_discover_services l2cap_listen gatts_indicate gap_pair readexactly drain ' +
    'wait_closed set_exception_handler state data coro board cpu channel callback counter period ' +
    'pulse_width_percent intensity measure readbyte to_bytes readinto discard'
  ).split(' ');
  const signales = [];
  for (const nom of noms) {
    const texte = `class File:\n    def __init__(self):\n        self.file = []\n        self.creer()\n    def creer(self):\n        pass\n    def f(self):\n        f = self.file\n        return f${'.'}${nom}()\n`;
    if ((await lire(texte)).length > 0) signales.push(nom);
  }
  assert.deepEqual(signales, []);
});

test('a program that asks what a module has: the others are still checked', async () => {
  for (const [texte, attendu] of [
    [
      'import time\nimport random\nhasattr(time, "time_ns")\nrandom.randin(1, 6)\n',
      ['randin', 'randint'],
    ],
    // An object is not a module.
    [`${LED}hasattr(led, "bleu")\nled.onn()\n`, ['onn', 'on']],
    // Without a default value, the name has to be there.
    ['import time\ngetattr(time, "sleep",)(1)\ntime.slep(1)\n', ['slep', 'sleep']],
    ['import time\ngetattr(time, "sleep")(1)\ntime.slep(1)\n', ['slep', 'sleep']],
    ['import time\ndef hasattr_(m):\n    pass\nhasattr_(time)\ntime.slep(1)\n', ['slep', 'sleep']],
  ])
    assert.deepEqual(
      (await lire(texte)).map(({ nom, proposition }) => [nom, proposition]),
      [attendu],
      texte,
    );
});

test('a program that also runs elsewhere: a misspelt name is still reported', async () => {
  const ailleurs = 'import time\ntry:\n    import neopixel\nexcept ImportError:\n    pass\n';
  assert.deepEqual((await lire(`${ailleurs}time.slep(1)\n`)).map(message), [
    'Nom inconnu après time : slep. Peut-être sleep ?',
  ]);
  // Our library is on this board only: nothing changes for it.
  const [trouve] = await lire(`${ailleurs}from steami import Robot\n`);
  assert.equal(trouve.nom, 'Robot');
});

test('other errors, and a comment, say nothing of another board', async () => {
  for (const texte of [
    'import time\ntry:\n    x = 1\nexcept OSError:\n    pass\ntime.monotonic()\n',
    'import time\n# except ImportError, sys.platform\ntime.monotonic()\n',
  ])
    assert.deepEqual(
      (await lire(texte)).map(({ nom }) => nom),
      ['monotonic'],
      texte,
    );
});

test('a program that asks, cut at any point: no exception', () => {
  const texte =
    'import time as t, \\\n  steami.radio\nf = getattr((t), "x", lambda: 0)\nif hasattr(t, "y"):\n    t.z(((t)).z)\n';
  for (let n = 0; n <= texte.length; n += 1) {
    const contenu = texte.slice(0, n);
    // As if the checker knew no name of it.
    const constats = [...contenu.matchAll(/\w+/g)].flatMap(({ 0: nom, index: de }) =>
      ['membre', 'import'].map((sorte) => ({ sorte, nom, de, a: de + nom.length, existe: false })),
    );
    duProgramme(constats, { nom: 'main.py', contenu, fichiers: [] });
  }
});

test('a name written in a text may exist: namedtuple("P", ("largeur", "hauteur"))', async () => {
  const texte =
    'from collections import namedtuple\nP = namedtuple("P", ("largeur", "hauteur"))\nx = []\nx.hauteur\n';
  assert.deepEqual(await lire(texte), []);
});

test('a file of the project with the name of a module of the board', async () => {
  const autres = { 'time.py': 'def dormir():\n    pass\n' };
  assert.deepEqual(await lire('import time\ntime.dormir()\n', autres), []);
});

test('the names of another file of the project', async () => {
  const autres = { 'mesure.py': 'def lire():\n    return 1\nSEUIL = 3\n' };
  const texte = 'import mesure\nfrom mesure import SEUIl\nmesure.lir()\nmesure.lire()\n';
  assert.deepEqual((await lire(texte, autres)).map(message), [
    'Nom inconnu dans mesure : SEUIl. Peut-être SEUIL ?',
    'Nom inconnu après mesure : lir. Peut-être lire ?',
  ]);
});

test('the methods of Python are those of MicroPython', async () => {
  let sortie = '';
  const mp = await loadMicroPython({ stdout: (t) => (sortie += t), stderr() {} });
  for (const [type, valeur] of Object.entries({ str: "''", list: '[]', dict: '{}', tuple: '()' })) {
    sortie = '';
    mp.runPython(`print(' '.join(n for n in dir(${valeur}) if n[0] != '_'))`);
    const connus = membres(api, null, type).map(({ nom }) => nom);
    assert.deepEqual(connus.sort(), sortie.trim().split(/\s+/).sort(), type);
  }
});

// ---- Those that are reported, whatever their advice.

// [program, the names that are reported]
const NOMS = [
  // On the board, neither linux nor a recent Python: both branches count.
  ["import sys\nif sys.platform == 'pyboard':\n    nom = 1\nprint(nom)\n", []],
  ["import sys\nif sys.platform == 'linux':\n    z = 2\nelse:\n    w = 3\nprint(w)\n", []],
  ['import sys\nif sys.version_info < (3, 5):\n    c = 1\nprint(c)\n', []],
  ['import sys\nif sys.version_info < (3, 5):\n    c = 1\nprint(d)\n', ['d']],
  // Pyright reads the types of these comments.
  ['t = 21.5  # type: température en degrés\n', []],
  ['m = []  # type: List[int]\ndef f(a):\n    # type: (Truc) -> Machin\n    pass\n', []],
  ['pritn(3)\n', ['pritn']],
  ['b\na\nb\n', ['b', 'a', 'b']],
  ['basee += 1\n', ['basee']],
  ["é = '😀'\nif é:\n\tpritn(é)\n", ['pritn']],
  // Python gives it to nobody outside f.
  ['def f():\n    y = 1\nprint(y)\n', ['y']],
  ['', []],
  ['température = 3\nprint(température)\n', []],
  ['def f():\n    g()\ndef g():\n    pass\n', []],
  ['def f(a, *b, **c):\n    return [a + i for i in b], c, lambda z: z\n', []],
  ['try:\n    x = 1\nexcept OSError as e:\n    print(e)\n', []],
  ['class A:\n    n = 1\n    def f(self):\n        return A.n\n', []],
  ['f = print\nf(end="")\n', []],
  ['class A:\n    print(__qualname__, __module__)\nprint(__debug__)\n', []],
  // Nobody knows.
  ['from inconnu import *\nmachin()\n', []],
  ['from machine import *\nmem32[0x40] = 1\nmachin()\n', []],
  ['exec("x = 1")\nprint(x)\n', []],
  ['try:\n    tour\nexcept NameError:\n    tour = 0\n', []],
  ['try:\n    pass\nexcept NameError:\n    tour()\n', ['tour']],
  // A type is not read.
  ['def f(i2c: "I2C", n: Nombre = 3) -> "Bus":\n    x: Nombre = n\n', []],
  ['def f(n: Nombre = trois):\n    pass\n', ['trois']],
  // What the compiler gives.
  ['@micropython.viper\ndef f(b: ptr8) -> uint:\n    return uint(b[0])\n', []],
  ['@micropython.asm_thumb\ndef f(r0):\n    label(LOOP)\n    add(r0, r2)\n', []],
  ['@rp2.asm_pio()\ndef f():\n    pull(block)\n', ['rp2']],
  ['_X = const(3)\nprint(_X)\n', []],
  ['machine.reset()\npyb.delay(1)\n', []],
];
for (const [texte, attendus] of NOMS) {
  test(`names, ${attendus.join(' ') || 'none'}: ${JSON.stringify(texte)}`, async () => {
    const noms = await lire(texte);
    assert.deepEqual(
      noms.map(({ nom }) => nom),
      attendus,
    );
    for (const { nom, de, a } of noms) assert.equal(texte.slice(de, a), nom);
  });
}

test('machine and pyb: imported by the board for main.py only', async () => {
  const noms = await lire('machine.reset()\n', {}, 'capteurs.py');
  assert.deepEqual(
    noms.map(({ nom }) => nom),
    ['machine'],
  );
});

test('the names of MicroPython', async () => {
  let sortie = '';
  const mp = await loadMicroPython({ stdout: (t) => (sortie += `${t}\n`), stderr() {} });
  mp.runPython("import builtins\nprint(' '.join(dir(builtins)))");
  const duMoteur = sortie.trim().split(/\s+/);
  assert.ok(duMoteur.length > 80);
  // execfile() alone would hide the others.
  const lus = duMoteur.filter((nom) => !/^(exec|execfile|globals|locals)$/.test(nom));
  assert.deepEqual(await lire(`${lus.join('\n')}\n`), []);
});

test('the kind of each name, in the order of the text', async () => {
  const texte = 'import time\nfrom steami import Ledd\nfoo()\ntime.slep(1)\n';
  assert.deepEqual(
    (await lire(texte)).map(({ nom, aide }) => [nom, aide]),
    [
      ['Ledd', 'importe'],
      ['foo', null],
      ['slep', 'membre'],
    ],
  );
});
