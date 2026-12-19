import assert from 'node:assert/strict';
import test from 'node:test';
import { etatEssai } from './etatEssai.mjs';
import { fausseApi } from './fausseApi.mjs';
import { portee, reparer, resoudre } from './portee.mjs';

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
  return r && [r.module, r.classe, r.membre.nom].filter(Boolean).join('.');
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
    { outils: null, steami: null, Led: null, Robot: null },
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
    'x = Led() if a else None',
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
  assert.equal(noms(un).x, null);
  const deux = 'from steami import Led\ndef f():\n    global x\n    x = Led()\n|';
  assert.equal(noms(deux).x, 'objet Led');
  const trois =
    'from steami import Led\ndef g():\n    x = Led()\n    def f():\n        nonlocal x\n        x = 3\n    x.|';
  assert.equal(noms(trois).x, null);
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

test('reparer closes what is open at the end of its call, and nothing else', () => {
  const texte = (t) => reparer(t).texte;
  assert.equal(texte('f(a, g(b)\nx = 1'), 'f(a, g(b))\nx = 1');
  assert.equal(texte('f([1, {2 # a (\nx = 1'), 'f([1, {2}]) # a (\nx = 1');
  assert.equal(texte("f('abc\nx = 1"), "f('abc')\nx = 1");
  assert.equal(texte('f(a,\n  b,\n  \nx = 1'), 'f(a,\n  b,\n  )\nx = 1');
  assert.equal(texte('f({\n  1: 2,\n}, \nx = 1'), 'f({\n  1: 2,\n}, )\nx = 1');
  assert.equal(texte('if a ==\n  b'), 'if a ==:\n  b');
  assert.equal(texte('if f(a\n  b'), 'if f(a):\n  b');
  for (const juste of [
    'if a:\n  b',
    'if f(\n  a):\n  b',
    '"""\nfor a\nb"""',
    'if',
    'x = [\n  a\n  for a in b\n]',
    'f(\na\n)',
    "'(' # (",
    "'''(\n(",
    "x = 'it\\'s('",
    "f'{a(1)}'",
    'a)',
    '',
  ]) {
    assert.equal(texte(juste), juste);
    assert.deepEqual(reparer(juste).ajouts, []);
  }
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
