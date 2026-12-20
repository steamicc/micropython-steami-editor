import assert from 'node:assert/strict';
import test from 'node:test';
import { etatEssai } from './etatEssai.mjs';
import { fausseApi, fausseApiTypee } from './fausseApi.mjs';
import { aideParametres, parametresANommer } from './parametres.mjs';
import { portee, resoudre } from './portee.mjs';

const api = fausseApi();

// What each name of the program is at the cursor, in a few words.
function noms(texte) {
  const etat = etatEssai(texte);
  const resultat = {};
  for (const [nom, v] of portee(etat, etat.selection.main.head, api)) {
    resultat[nom] = v && [v.genre, v.classe ?? v.nom ?? v.module].filter(Boolean).join(' ');
  }
  return resultat;
}

function survol(texte) {
  const etat = etatEssai(texte);
  const r = resoudre(etat, etat.selection.main.head, api);
  return r?.membre ? [r.module, r.classe, r.membre.nom].filter(Boolean).join('.') : null;
}

test('the imports, with their other names', () => {
  assert.deepEqual(noms('import steami\nimport random as r, steami as s\n|'), {
    steami: 'module steami',
    r: 'module random',
    s: 'module steami',
  });
  assert.deepEqual(noms('from steami import Distance as D, Steami\n|').D, 'classe Distance');
  assert.deepEqual(noms('from steami import (\n    Led,\n    tone as bip,\n)\n|'), {
    Led: 'classe Led',
    bip: 'membre tone',
  });
  assert.equal(noms('from steami import Steami\n|').Steami, 'objet Steami');
});

test('import * gives every public name of the module', () => {
  const n = noms('from steami import *\n\nd = Distance()\n|');
  assert.equal(n.d, 'objet Distance');
  assert.equal(n.Led, 'classe Led');
  assert.equal(n.PAD_P24, 'membre PAD_P24');
});

test('a file of the project, or an unknown name, stays unknown', () => {
  assert.deepEqual(
    noms('import outils\nimport steami.led\nfrom outils import Led\nfrom steami import Robot\n|'),
    { outils: null, steami: 'module steami', Led: null, Robot: null },
  );
  // Nobody knows what this file brings over the names known before it.
  const n = noms(
    'from steami import *\nLED = Led()\nfrom outils import *\nfrom steami import Pad as P\n|',
  );
  assert.equal(n.Led, null);
  assert.equal(n.LED, null);
  assert.equal(n.P, 'classe Pad');
});

test('the objects made from a class', () => {
  const debut = 'import steami\nfrom steami import Led, Pad as P\n';
  const cas = {
    'x = Led()': 'objet Led',
    'x = P(24)': 'objet Pad',
    'x = steami.Screen()': 'objet Screen',
    'x: Led = Led()': 'objet Led',
    'a = x = Led()': 'objet Led',
    'a, x = P(1), Led()': 'objet Led',
    '(x := Led())': 'objet Led',
    'y = Led()\nx = y': 'objet Led',
    'x = Led\n': 'classe Led',
    'x = steami.Steami': 'objet Steami',
    'if a:\n    x = Led()\nelse:\n    x = Led()': 'objet Led',
  };
  for (const [code, attendu] of Object.entries(cas)) {
    assert.equal(noms(`${debut}${code}\n|`).x, attendu, code);
  }
});

test('in doubt, a name is nothing', () => {
  const debut = 'from steami import Led, Pad\nx = Led()\n';
  for (const suite of [
    'x = Pad()',
    'x = 3',
    'x = x.on()',
    'x += 1',
    'del x',
    'for x in range(3):\n    pass',
    'for i, (x, y) in z:\n    pass',
    'with open("a") as x:\n    pass',
    'try:\n    pass\nexcept OSError as x:\n    pass',
    'def x():\n    pass',
    'class x:\n    pass',
    'import x',
    'a, x = f()',
    'a, *x = 1, 2',
    '[a, x] = 1, 2',
    '(x := 3)',
    'match a:\n    case x:\n        pass',
    'def f():\n    global x\n    x = 3',
    'Led = 3',
  ]) {
    const vu = noms(`${debut}${suite}\n|`).x;
    assert.ok(vu === null || vu.startsWith('sienne'), `${suite}: ${vu}`);
  }
  assert.equal(noms('a = b\nb = a\n|').a, null);
  // The star brings another class of this name.
  const deux = 'from steami import RED\nfrom steami_screen import *\n|';
  assert.equal(noms(deux).RED, null);
});

test('a name of a function or a class stays in it', () => {
  const code = 'from steami import Led, Pad\nx = Led()\ndef f(a, b=Led(), *c):\n    x = Pad()\n';
  assert.equal(noms(`${code}|`).x, 'objet Led');
  const dans = noms(`${code}    x.|`);
  assert.equal(dans.x, 'objet Pad');
  assert.equal(dans.a, null);
  assert.equal(dans.b, null);
  assert.equal(dans.c, null);
  assert.equal(dans.Led, 'classe Led');
  assert.equal(noms(`${code}|`).a, undefined);
  // On a blank line, the indentation says where the cursor is.
  assert.equal(noms(`${code}    |`).x, 'objet Pad');
  assert.equal(noms(`${code}\n\n    |\ny = 1`).x, 'objet Pad');
  // A class body is seen from itself, not from its methods.
  const classe = 'from steami import Led\nclass A:\n    y = Led()\n    def f(self):\n        y.|';
  assert.equal(noms(classe).y, undefined);
  assert.equal(noms('from steami import Led\nclass A:\n    y = Led()\n    y.|').y, 'objet Led');
  // A name read in a function may be set later in the program.
  assert.equal(noms('from steami import Led\ndef f():\n    x.|\nx = Led()').x, 'objet Led');
  assert.equal(noms('from steami import Led\nx = Led()\n[x.| for x in y]').x, null);
  assert.equal(noms('from steami import Led\nx = Led()\nf(x.| for x in y)').x, null);
  assert.equal(noms('from steami import Led\nx = Led()\nf = lambda x: x.|').x, null);
});

test('global and nonlocal reach the name outside', () => {
  const un = 'from steami import Led\nx = None\ndef f():\n    global x\n    x = Led()\n    x.|';
  // None does not count.
  assert.equal(noms(un).x, 'objet Led');
  const deux = 'from steami import Led\ndef f():\n    global x\n    x = Led()\n|';
  assert.equal(noms(deux).x, 'objet Led');
  const trois =
    'from steami import Led\ndef g():\n    x = Led()\n    def f():\n        nonlocal x\n        x = 3\n    x.|';
  assert.equal(noms(trois).x, null);
  // Not the one of the function around.
  const quatre =
    'from steami import Led, Pad\nx = Led()\ndef g():\n    x = Pad()\n    def f():\n        global x\n        y = x\n        ';
  assert.equal(noms(`${quatre}|`).x, 'objet Led');
  assert.equal(noms(`${quatre}|`).y, 'objet Led');
  assert.equal(noms(`${quatre}|`.replace('x = Led()\n', '')).x, null);
  assert.equal(noms(`${quatre}pass\n    |`).x, 'objet Pad');
});

test('what is being written does not hide what was there', () => {
  assert.equal(noms('from steami import Led\nx = Led()\nx = x.|').x, 'objet Led');
  assert.equal(noms('from steami import Led\nmesure = mes|').mesure, undefined);
});

test('an unfinished line above hides nothing', () => {
  for (const ligne of [
    'ecran.text(',
    "ecran.text('abc",
    "ecran.text('abc'",
    'ecran.value(x.',
    'ecran.text([1, 2',
    "ecran.text('abc', # (",
    'print(str(3)',
    'if a ==',
    'while True',
    'y =',
    'y = x.',
    'for i in',
    'for i',
    'for',
    'if x.',
    'while',
    'if x.on(',
    'with',
    'def',
    'def f',
    'class A',
    'def f(',
    'def f()',
    "y = 'abc",
    '@',
  ]) {
    const code = `from steami import Led, Pad\nx = Led()\n${ligne}\nz = Pad()\nwhile True:\n    x.|`;
    const n = noms(code);
    assert.equal(n.x, 'objet Led', ligne);
    assert.equal(n.z, 'objet Pad', ligne);
  }
});

// Each name doubled the time of the one before it.
test('a long chain of names is read at once', () => {
  let code = 'from steami import Led\nx0 = Led()\n';
  for (let i = 1; i <= 60; i += 1) code += `x${i} = x${i - 1}\nx${i} = x${i - 1}\n`;
  const depart = performance.now();
  assert.equal(noms(`${code}|`).x60, 'objet Led');
  assert.ok(performance.now() - depart < 2000);
});

test('resoudre says what is under the pointer', () => {
  const debut = 'import steami as s\nfrom steami import Led, Steami, tone as bip\nled = Led()\n';
  const cas = {
    'led.o|n(Led.RED)': 'steami.Led.on',
    'led.on(Led.R|ED)': 'steami.Led.RED',
    'L|ed()': 'steami.Led',
    'b|ip(440)': 'steami.tone',
    's.Scr|een().show()': 'steami.Screen',
    's.Screen().sh|ow()': 'steami.Screen.show',
    'Steami.be|gin()': 'steami.Steami.begin',
    "print(f'{led.o|n()}')": 'steami.Led.on',
    'l|ed.on()': null,
    'led.inc|onnu': null,
    'led.on().o|n': null,
    'bip(dur|ation_ms=3)': null,
    '# led.o|n()': null,
    "'led.o|n()'": null,
    'inconnu.o|n()': null,
    'pr|int()': null,
  };
  for (const [code, attendu] of Object.entries(cas)) {
    assert.equal(survol(debut + code), attendu, code);
  }
  assert.equal(survol('from steami import Le|d as L'), 'steami.Led');
  assert.equal(survol('from stea|mi import Led'), null);
  // The program may end anywhere.
  assert.equal(survol(`${debut}print(led.o|n(\nx = 1`), 'steami.Led.on');
});

// ---- What the functions give.

const TYPEE = fausseApiTypee();
const CAPTEURS =
  'import random\nfrom steami import *\nfrom steami_screen import RED\nimu = Accelerometer()\n' +
  'radio = Radio()\ngeste = Gesture()\nboutons = Buttons()\ndistance = Distance()\n' +
  'boussole = Compass()\ncouleur = Color()\necran = Screen()\nled = Led()\n';

// What x is at the end of the program.
function type(code, donnees = TYPEE) {
  const etat = etatEssai(`${CAPTEURS}${code}\n|`);
  const x = portee(etat, etat.selection.main.head, donnees).get('x');
  return x?.type ?? x?.classe ?? x?.genre ?? x;
}
const typer = (cas) => {
  for (const [code, attendu] of Object.entries(cas)) assert.equal(type(code), attendu, code);
};

test('the values of Python, and the simple calculations', () => {
  typer({
    'x = 3': 'int',
    'x = -0x1f': 'int',
    'x = 3.5': 'float',
    'x = 1e3': 'float',
    "x = 'a'": 'str',
    "x = 'a' 'b'": 'str',
    'x = f"{3}"': 'str',
    "x = b'a'": 'bytes',
    'x = True': 'bool',
    'x = not led': 'bool',
    'x = 3 > 2': 'bool',
    'x = 3 not in [1]': 'bool',
    'x = [1, 2]': 'list[int]',
    'x = [1, 2.5]': 'list[float]',
    "x = [1, 'a']": 'list',
    'x = []': 'list',
    'x = (1, 2)': 'tuple[int, int]',
    "x = 1, 'a'": 'tuple[int, str]',
    'x = ()': 'tuple',
    "x = {'a': 1}": 'dict[str, int]',
    'x = {}': 'dict',
    'x = {1, 2}': null,
    'x = [2 * i for i in range(3)]': 'list[int]',
    'x = 2 * 3 + 1': 'int',
    'x = 2 ** 3': 'int',
    'x = 2.5 ** 3': 'float',
    'x = 2 ** -1': 'float',
    'n = -1\nx = 10 ** n': 'float',
    'x = 10 ** inconnu': null,
    'x = 2\nx **= -1': 'float',
    'x = 7 // 2': 'int',
    'x = 7 / 2': 'float',
    'x = 2 * 3.5': 'float',
    "x = 'a' + str(3)": 'str',
    "x = 'a' + inconnu": 'str',
    "x = '%d' % 3": 'str',
    "x = '-' * 3": 'str',
    'x = [0] * 3': 'list[int]',
    'x = [1] + [2]': 'list[int]',
    'x = 3 + inconnu': null,
    'x = (3)': 'int',
    'x = 1 if led else 2.5': 'float',
    "x = 1 if led else 'a'": null,
    "x = 'abc'[0]": 'str',
    "x = 'abc'[1:]": 'str',
    'x = [1, 2][0]': 'int',
    "x = (1, 'a')[1]": 'str',
    "d = {'a': 1.5}\nx = d['a']": 'float',
    'x = (y := 3)': 'int',
    'x = lambda: 3': null,
  });
});

test('what the functions, the methods and the properties give', () => {
  typer({
    'x = distance.read()': 'int',
    'x = distance.cm() * 2': 'float',
    'x = distance.read() / 2': 'float',
    'x = imu.read()': 'Vector',
    'x = imu.read().x': 'float',
    'v = imu.read()\nx = v.y + 1': 'float',
    'x = radio.devices()': 'list[str]',
    'x = radio.devices()[0]': 'str',
    'x = radio.devices()[0].upper()': 'str',
    'x = radio.value("a")': null,
    'x = radio.gain()': 'int',
    'x = radio.flou()': null,
    'x = radio.rond()': null,
    'x = boutons.wait_for_press()': 'ButtonName',
    'x = geste.read()': 'GestureName',
    'x = Gesture.LEFT': 'GestureName',
    'x = led.RED': 'LedColor',
    'x = RED': 'ScreenColor',
    'x = ecran.width': 'int',
    'x = ecran.center[0]': 'int',
    'x = led.on': 'Led',
    'x = led.on(Led.RED)': 'None',
    'x = random.randint(1, 6)': 'int',
    "x = random.choice(['a', 'b'])": 'str',
    'x = int(input())': 'int',
    'x = input()': 'str',
    'x = len(inconnu)': 'int',
    'x = round(3.2)': 'int',
    'x = round(3.2, 1)': 'float',
    'x = abs(-3)': 'int',
    'x = max(1, 2.5)': 'float',
    'x = min([1, 2])': 'int',
    'x = sum([1.5])': 'float',
    "x = 'a b'.split()": 'list[str]',
    "x = sorted('ab')": 'list[str]',
    'x = [1, 2].pop()': 'int',
    "x = {'a': 1}.get('a')": 'int',
    'x = [1].copy()': 'list[int]',
    'x = inconnu()': null,
    'def len(a):\n    return a\nx = len(3)': null,
    'def f():\n    return 3\nx = f()': null,
  });
  // Without types, only what Python says.
  assert.equal(type('x = distance.read()', api), null);
  assert.equal(type("x = 'a'.split()", api), 'list[str]');
});

test('the variables of a for, and several at once', () => {
  typer({
    'for x in radio.devices():\n    pass': 'str',
    'for x in range(3):\n    pass': 'int',
    "for x in 'abc':\n    pass": 'str',
    'for i, x in enumerate(radio.devices()):\n    pass': 'str',
    'for x, n in enumerate(radio.devices()):\n    pass': 'int',
    "for a, x in zip('ab', [1.5]):\n    pass": 'float',
    "d = {'a': 1}\nfor k, x in d.items():\n    pass": 'int',
    "d = {'a': 1}\nfor x in d:\n    pass": 'str',
    'for x in 1, 2:\n    pass': null,
    'for x in inconnu:\n    pass': null,
    'for i, (a, x) in enumerate(inconnu):\n    pass': null,
    'r, x, b = couleur.rgb()': 'int',
    'a, x = 1, 2.5': 'float',
    'a, x = b, c = 1, 2.5': 'float',
    'a, *x = 1, 2': null,
    // Used again for something else.
    "for x in range(3):\n    pass\nx = 'a'": null,
    "for x in range(3):\n    pass\nfor x in 'ab':\n    pass": null,
  });
});

test('several assignments: the same type, None and the numbers; otherwise nothing', () => {
  typer({
    'x = 3\nx = distance.read()': 'int',
    'x = 0\nx = distance.cm()': 'float',
    'x = None\nx = 3': 'int',
    'x = None': 'None',
    'x = 3 if led else None': 'int',
    'x = Gesture.NONE\nx = geste.read()': 'GestureName',
    "x = 3\nx = 'a'": null,
    "x = 3\nif led:\n    x = 'a'": null,
    'x = 3\nx = inconnu': null,
    'x = []\nx = radio.devices()': 'list[str]',
    'x = inconnu()\nx = []\nx = radio.devices()': null,
    'x = list(inconnu)\nx = radio.devices()': 'list',
    'x = [1]\nx = [2.5]': 'list[float]',
    'x = (1, 2)\nx = (1, 2.5)': 'tuple[int, float]',
    'x = 3\ndel x': null,
  });
});

test('a text that is one of the values of a type agrees with it', () => {
  typer({
    "x = ''\nx = boussole.direction()": 'CompassDirection',
    "x = boussole.direction()\nx = ''": 'CompassDirection',
    "x = ''\nx = 'N'\nx = boussole.direction()": 'CompassDirection',
    "x = ''\nx = boussole.direction()\nx = 'N'": 'CompassDirection',
    "x = 'A'\nx = boutons.wait_for_press()": 'ButtonName',
    "x = 'A' if led else boutons.wait_for_press()": 'ButtonName',
    "x = 'Bonjour'\nx = boutons.wait_for_press()": 'str',
    "x = 'A'\nx = 'Bonjour'\nx = boutons.wait_for_press()": 'str',
    "x = boutons.wait_for_press()\nx = 'A'\nx = 'Bonjour'": 'str',
    "x = 'A'\nx = boutons.wait_for_press()\nx = 'Bonjour'": 'str',
    'x = input()\nx = boutons.wait_for_press()': 'str',
    'x = boussole.direction()\nx = boutons.wait_for_press()': 'str',
    "x = ''\nx = geste.read()": null,
    "x = ''\nx = boussole.direction()\nx = 3": null,
  });
});

test('a list or a dictionary changed in place: its elements, only when they agree', () => {
  const liste = {
    // The same type, or two numbers.
    'm = [0] * 5\nm[1] = 3': 'int',
    'm = [0] * 5\nm[1] = distance.cm()': 'float',
    'm = [0]\nm.append(distance.cm())': 'float',
    'm = [0]\nm.append(m[0] + 1)': 'int',
    'm = [0, 0]\nm[0] = m[1] / 2\nm[1] = m[0]': 'float',
    'm = [0, 0]\nm[0], m[1] = m[1], m[0]': 'int',
    'm = [0, 0]\nm[0], m[1] = 1, 2.5': 'float',
    'm = [0]\nm[0] += 1': 'int',
    'm = [0]\nm[0] += distance.cm()': 'float',
    'm = [0]\nm += [2.5]': 'float',
    'm = [0]\nm.extend([2.5])': 'float',
    'm = [0]\nm.insert(0, 2)': 'int',
    'm = [0]\nm[1:] = [2.5]': 'float',
    "m = ['a']\nm.append('b')": 'str',
    'm = [0]\ndef f():\n    m[0] = 2.5': 'float',
    'm = [0]\ndef f():\n    m = []\n    m.append(inconnu)': 'int',
    'def f():\n    global m\n    m = [0]\nm.append(2.5)': 'float',
    // Empty at first.
    "m = []\nm.append('a')": 'str',
    'm = []\nfor v in range(3):\n    m.append(v)': 'int',
    'm = []': null,
    "m = []\nm.append('a')\nm.append(3)": null,
    "m = []\nm.append('a')\nm.append(inconnu)": null,
    // Something else.
    "m = [0]\nm[0] = 'a'": null,
    'm = [0]\nm[0] = inconnu': null,
    "m = [0]\nm.append('a')": null,
    "m = [0]\nm.insert(0, 'a')": null,
    "m = [0]\nm.extend('ab')": null,
    "m = [0]\nm += ['a']": null,
    'm = [0]\nm[0] += inconnu': null,
    'm = [0]\nm[0], *a = inconnu': null,
    'm = [0]\nfor m[0] in inconnu:\n    pass': null,
    "m = [0]\ndef f():\n    m[0] = 'a'": null,
    // Read only.
    'm = [0]\nprint(m, len(m), max(m), f"{m}")': 'int',
    'm = [0]\nif m and m[0] > 3 and 3 in m:\n    pass': 'int',
    'm = [0]\nfor v in m:\n    pass\nb = [2 * v for v in m if m]': 'int',
    'm = [0]\nm.sort()\nm.pop()\nm.reverse()\ndel m[0]': 'int',
    'm = [0]\nn = m + [2.5]\nn.append(3)\nm == n': 'int',
    'm = [0]\nn = m[1:]\nn.append(2.5)\nn.extend(m)': 'int',
    "m = ['a']\nprint(', '.join(m))\nradio.value(m)\nrandom.choice(m)": 'str',
    // It escapes: somebody else may change it.
    'm = [0]\nn = m': null,
    'm = [0]\nn = [m]': null,
    'm = [0]\nn = {1: m}': null,
    'm = [0]\nn = (m)': null,
    'm = [0]\nn = m or []': null,
    'm = [0]\nn = m if led else 3': null,
    'm = n = [0]': null,
    'm = [0]\na = m.append': null,
    'm = [0]\nn = []\nn.append(m)': null,
    'm = [0]\ninconnu(m)': null,
    'm = [0]\ninconnu(n=m)': null,

    'm = [0]\ndef f(a):\n    pass\nf(m)': null,
    'm = [0]\ndef f(a=m):\n    pass': null,
    'm = [0]\ndef f(m=m):\n    pass': null,
    'm = [0]\ndef f():\n    return m': null,
    'm = [0]\nf = lambda: m': null,
    'm = [0]\ndef len(a):\n    pass\nlen(m)': null,
    'm = [0]\nclass C:\n    def extend(self, a):\n        pass\nC().extend(m)': null,
    'm = [0]\nwith m as n:\n    pass': null,
  };
  for (const [code, attendu] of Object.entries(liste)) {
    assert.equal(type(`${code}\nx = m[0]`), attendu, code);
    // Its methods stay.
    assert.match(type(`${code}\nx = m.copy()`), /^list/, code);
  }
  typer({
    "d = {'a': 1}\nd['n'] = 2.5\nx = d['a']": 'float',
    "d = {'a': 1}\nd['n'] = 'Zoé'\nx = d['a']": null,
    "x = {'a': 1}\nx['n'] = 'Zoé'": 'dict[str, ?]',
    "d = {'a': 1}\nd.update({'n': 2.5})\nx = d['a']": 'float',
    "d = {'a': 1}\nd.update(inconnu)\nx = d['a']": null,
    "d = {'a': 1}\nd.setdefault('n', 'Zoé')\nx = d['a']": null,
    "d = {'a': 1}\nd.setdefault('n')\nx = d['a']": null,
    "x = {}\nx['n'] = 'Zoé'": 'dict[str, str]',
    "x = {}\nfor c in 'abc':\n    x[c] = x.get(c, 0) + 1": 'dict[str, int]',
    "d = {'a': 1}\nx = d.get('n', 2.5)": 'float',
    "d = {'a': 1}\nx = d.get('n', 'Zoé')": null,
    // A list in it may be changed under another name.
    "m = [[0], [0]]\nn = m[0]\nn.append('a')\nx = m[1]": 'list',
    "d = {'a': [1]}\nx = d['a']": 'list',
    "d = {'a': [1]}\nd['a'].append('b')\nfor c, x in d.items():\n    pass": 'list',
    'd = [0]\nx = d[0]\nd.append(x)': null,
  });
  // What is being written does not count.
  const ici = (code) => {
    const etat = etatEssai(code);
    return portee(etat, etat.selection.main.head, TYPEE).get('m').type;
  };
  assert.equal(ici('m = [0]\nm[0] = |'), 'list[int]');
  assert.equal(ici('m = [0]\nm.append(|'), 'list[int]');
  assert.equal(ici('m = [0]\nn = m|'), 'list[int]');
  assert.equal(ici('m = [0]\nfor v in m:\n    f(m)\n    |'), 'list');
});

test('a value that depends on itself', () => {
  typer({
    'x = 0\nx = x + 1': 'int',
    'x = 0\nx = x + 1\nx = x - 1': 'int',
    'x = 0\nx += 1\nx -= 1': 'int',
    'x = 0\nx /= 2': 'float',
    "x = ''\nx += 'a'": 'str',
    "x = 0\nx += 'a'": null,
    'x = 0\nx = (x + 1) % 3': 'int',
    'x = 0\ndef f():\n    global x\n    x += 1': 'int',
    'x = False\nx = not x': 'bool',
    "x = 'a b'\nx = x.split()": null,
    'x = str(x)': 'str',
    'x = x': null,
    'x += 1': null,
    'x = f(x)': null,
    'x = 0\nx = f(x)': null,
    'x = [x]': 'list',
    'x = 1\nx = [x]': null,
    'x = [x for x in range(3)]': 'list[int]',
    'a = b\nx = a\nb = x': null,
    'a = 0\na = x\nx = a': null,
    'a, x = 0, 1\na, x = x, a + x': 'int',
    'a, x = 0, 1\na, x = x, a + x\na, x = x, a + x': 'int',
    // Two names of one statement, that depend on each other.
    'x, mesure = 0, 0\nwhile led:\n    x, mesure = mesure, distance.cm()': 'float',
    'mesure, x = 0, 0\nwhile led:\n    mesure, x = distance.cm(), mesure': 'float',
    'x = 0\nmesure = 0\nwhile led:\n    x, mesure = mesure, inconnu()': null,
    "x = 0\nmesure = 0\nwhile led:\n    x, mesure = mesure, 'a'": null,
    'a, b, x = 0, 0, 0\nwhile led:\n    a, b, x = distance.cm(), a, b': 'float',
    'a, x = x, a': null,
  });
  // The assignment being written does not count, and the ones that depend on it do.
  const etat = etatEssai('x = 0\nx = x + 1\nx = |');
  assert.equal(portee(etat, etat.selection.main.head, api).get('x').type, 'int');
});

test('no endless time, whatever depends on what', () => {
  let croise = 'a = 0\nb = 0\nc = 0\n';
  for (let i = 0; i < 40; i += 1)
    croise += 'a, b, c = b + c, c + a, a + b\na = a + b\nb += c + a\n';
  let chaine = 'x0 = 0\n';
  for (let i = 1; i < 60; i += 1) {
    chaine += `x${i} = x${i - 1} + x${i - 1}\nx${i} = x${i} + x${i - 1}\nx${i} += x${i - 1}\n`;
  }
  let doubles = 't0 = (1, 1)\n';
  for (let i = 1; i < 60; i += 1) doubles += `t${i} = (t${i - 1}, t${i - 1})\n`;
  let listes = 'l0 = [0]\n';
  for (let i = 1; i < 60; i += 1) {
    listes += `l${i} = [0]\nl${i}.append(l${i - 1}[0])\nl${i}[0] += l${i}[-1]\nl${i - 1}[0] = l${i}[0]\n`;
    listes += `l${i}.extend(l${i - 1})\nf(l${i})\na, l${i} = l${i}, l${i - 1}\n`;
  }
  const longue = `x = ${'1 + '.repeat(1000)}1\n`;
  const profonde = `x = ${'['.repeat(500)}${']'.repeat(500)}\n`;
  for (const code of [croise, chaine, doubles, listes, longue, profonde]) {
    const depart = performance.now();
    const etat = etatEssai(`${code}|`);
    portee(etat, etat.doc.length, TYPEE);
    assert.ok(performance.now() - depart < 2000, code.slice(0, 40));
  }
  const etat = etatEssai(`${chaine}|`);
  assert.equal(portee(etat, etat.doc.length, TYPEE).get('x59').type, 'int');
});

test('on hover: what a function gives, and what a variable is', () => {
  const phrase = (code) => {
    const etat = etatEssai(CAPTEURS + code);
    return resoudre(etat, etat.selection.main.head, TYPEE)?.phrase;
  };
  for (const [code, attendue] of Object.entries({
    'me|sure = distance.read()': 'Nombre entier.',
    'mesure = distance.cm()\nprint(me|sure)': 'Nombre.',
    'n|om = input()': 'Texte.',
    'n|oms = radio.devices()': 'Liste de textes.',
    'o|k = True': 'True ou False.',
    'p|lace = ecran.center': 'Deux nombres entiers.',
    'v| = imu.read()': 'Objet Vector.',
    'v| = radio.vue()': 'Objet Vector, ou None.',
    'v| = None\nv = imu.read()': 'Objet Vector, ou None.',
    'v| = None\nv = 3': 'Nombre entier, ou None.',
    "d = {'a': 1}\nv| = d.get('a')": 'Nombre entier, ou None.',
    "d = {'a': 1}\nv| = d.get('a', 2)": 'Nombre entier.',
    'g| = geste.read()': 'Gesture.LEFT, Gesture.RIGHT, Gesture.UP…',
    'b| = boutons.wait_for_press()': "Texte : 'A', 'B', 'MENU'…, ou None.",
    'm| = [0]\nm[0] = 2.5': 'Liste de nombres.',
    "m| = [0]\nm[0] = 'a'": 'Liste.',
    'n| = 0\nn += 1': 'Nombre entier.',
    'c| = Led.RED': 'Led.RED, Led.GREEN ou Led.BLUE.',
    'for n|om in radio.devices():\n    pass': 'Texte.',
    'i|mu.read()': 'Objet Accelerometer.',
    'x| = inconnu': undefined,
    "x| = 3\nx = 'a'": undefined,
    'x| = None': undefined,
    'radio.v|ue()': 'Donne un objet Vector, ou None.',
    // A sentence of the cards comes first.
    'imu.r|ead()': 'Donne l’accélération sur les trois axes, en g.',
    'radio.li|ste()': 'Donne une liste de textes.',
    'radio.bou|ton()': "Donne un texte : 'A', 'B', 'MENU'…, ou None.",
    'radio.ga|in()': 'Donne un nombre entier.',
    'radio.plu|sieurs()': null,
    'radio.ri|en()': 'Ne donne rien.',
    "'a'.is|upper()": 'Donne True ou False.',
    "'a'.up|per()": 'Donne le texte en majuscules.',
    "{}.set|default('a')": null,
    'imu.read().x|': 'Nombre.',
  })) {
    assert.equal(phrase(code), attendue, code);
  }
});

test('nothing is said of an object of a class of the program, nor of its names', () => {
  const classe =
    'from steami import Led\nclass Robot(Led):\n    def __init__(self):\n        self.n = 1\n' +
    '    def avancer(self, v):\n        return self\n\n';
  const a = (texte) => {
    const etat = etatEssai(texte);
    return [etat, etat.selection.main.head, fausseApi()];
  };
  for (const fin of ['ro|bot = Robot()', 'robot = Robot()\nrobot.av|ancer(3)', 'Robot().n|']) {
    assert.equal(resoudre(...a(classe + fin)), null, fin);
  }
  for (const fin of [
    'Robot().avancer(|)',
    'Robot(|)',
    'robots = [Robot()]\nrobots[0].avancer(|)',
  ]) {
    assert.equal(aideParametres(...a(classe + fin)), null, fin);
    assert.deepEqual(parametresANommer(...a(classe + fin)), [], fin);
  }
  // What it has from a class of the API is described as it is there.
  assert.equal(resoudre(...a(`${classe}Robot().o|n()`)).classe, 'Led');
});
