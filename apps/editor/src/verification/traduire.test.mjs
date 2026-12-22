import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { ouvrirBanc } from './banc.mjs';
import { messageDe } from './message.mjs';
import { traduire } from './traduire.mjs';

const banc = ouvrirBanc();
after(() => banc.arreter());
const lire = async (texte, nom = 'main.py') =>
  traduire(texte, await banc.analyser({ nom, contenu: texte, fichiers: [] }), nom);

// [program, cause, detail], with ‹ and › around the place that is expected; or
// [program, null]: no sentence is sure.
const CAS = [
  // [program, cause, detail]
  ['x = 3\nif x > 2‹›\n    print(x)\n', 'deuxPoints', null],
  ['if x[1:2] == 3‹›\n    pass\n', 'deuxPoints', null],
  ['if x > 2‹›  # grand\n    pass\n', 'deuxPoints', null],
  ['def f()‹›', 'deuxPoints', null],
  ["from time import sleep\nprint‹(›'a'\nsleep(1)\nx = 2\n", 'ouvert', '('],
  ['t = ‹[›1, 2, 3\nfor i in t:\n    print(i)\n', 'ouvert', '['],
  ["d = ‹{›'a': 1\nx = 2\n", 'ouvert', '{'],
  ["print('a')‹)›\nx = 1\n", 'fermeEnTrop', ')'],
  ["nom = ‹'Lea›\nprint(nom)\n", 'guillemet', "'"],
  ['x = 1\n‹"""abc›\nx = 1\n', 'guillemet', '"""'],
  ['if x ‹=› 3:\n    print(x)\n', 'egal', null],
  ['for i in range(3):\n‹print›(i)\n', 'blocVide', null],
  ['for i in range(3)‹:›\n', 'blocVideFin', null],
  ['‹try›:\n    x = 1\nprint(x)\n', 'trySeul', null],
  ['x = 1\n‹  ›y = 2\n', 'tropDecale', null],
  ['if x:\n    a = 1\n\n# c\n\n‹  ›b = 2\n', 'decalageInconnu', null],
  ['x = 1\n‹else›:\n    pass\n', 'orphelin', 'else'],
  ['x = 1\n‹return› x\n', 'horsFonction', 'return'],
  ['‹break›\n', 'horsBoucle', 'break'],
  ["print('a' 3)\n", null],
  ['retrun x\n', null],
  ["print 'a'\n", null],
  // Two mistakes: one at a time.
  ["print‹(›'a'\nif x > 2\n    pass\n", 'ouvert', '('],
  ['if x ‹=› 3\n    pass\n', 'egal', null],
  ['x = 1\n‹return› x\nif x\n    pass\n', 'horsFonction', 'return'],
  // The place, after accents, an emoji and a tab.
  ["é = '😀'\nif é:\n\tprint‹(›'a'\n", 'ouvert', '('],

  // Other mistakes of beginners.
  ['if (x > 2)‹›\n    pass\n', 'deuxPoints', null],
  ['if x:\n    pass\nelse‹›\n    pass\n', 'deuxPoints', null],
  ['if ‹(›x > 2:\n    pass\n', 'ouvert', '('],
  ['if ‹(›x > 2\n    pass\n', 'ouvert', '('],
  ['x = 1\nprint‹(›int(x\nx = 2\n', 'ouvert', '('],
  ['print(t‹[›0)\n', 'ouvert', '['],
  ['t = ‹[›\n    1,\n    2,\n\nprint(t)\n', 'ouvert', '['],
  ["d = {\n    'a': f‹(›1,\n    'b': 2,\n}\n", 'ouvert', '('],
  ['x = ‹(›1, 2]\n', 'ouvert', '('],
  ["print('a')‹)›))\n", 'fermeEnTrop', ')'],
  ["if x == ‹'a:›\n    pass\n", 'guillemet', "'"],
  ["COULEURS = (\n    ('rouge', 1),\n    (‹'bleu, 2),›\n    ('vert', 3),\n)\n", 'guillemet', "'"],
  // A """ forgotten above, seen at the next one.
  ['"""Doc\ndef f():\n    """Autre‹"""›\n    pass\n', 'guillemet', '"""'],
  ['if x ‹=› 3 and y = 4:\n    pass\n', 'egal', null],
  ['if (x ‹=› 3):\n    pass\n', 'egal', null],
  ['if f(a = 3) ‹=› 4:\n    pass\n', 'egal', null],
  ['class A:\n‹def› f(self):\n    pass\n', 'blocVide', null],
  // Shifting the next line would not help.
  ['if x‹:›\nelse:\n    a = 1\n', 'blocVideFin', null],
  ['def f():\n    if x‹:›\nprint(1)\n', 'blocVideFin', null],
  // A comment is not a block.
  ['if x‹:›\n    # rien\nprint(1)\n', 'blocVideFin', 'commentaire'],
  ['if x‹:›\n    # rien\nelse:\n    pass\n', 'blocVideFin', 'commentaire'],
  ['if x‹:›\n\n    # rien\n', 'blocVideFin', 'commentaire'],
  ['if x‹:›  # rien\n', 'blocVideFin', null],
  ['if x:\n# rien\n‹print›(1)\n', 'blocVide', null],
  ['try‹:›\n', 'blocVideFin', null],
  ['‹try›:\n    x = 1\n', 'trySeul', null],
  ['def f():\n    ‹try›:\n        x\nexcept OSError:\n    y\n', 'trySeul', null],
  ['if x:\n    a = 1\n‹  ›else:\n    a = 2\n', 'decalageInconnu', null],
  ['‹except› OSError as e:\n    pass\n', 'orphelin', 'except'],
  ['‹else›\n    pass\n', 'orphelin', 'else'],
  ['for i in t:\n    def f():\n        continue\n', null],
  ["x = 1\nprint(x end='')\n", null],
  ["d = {\n    'a': 1\n    'b': 2,\n}\n", null],

  // Not sure: the general message, and not an explanation that may be wrong.
  ["print('l'arbre‹')›\n", 'guillemet', "'"],
  ["print(Lea‹')›\n", 'guillemet', "'"],
  ["print(a, b‹')›\n", 'guillemet', "'"],
  ["x = ‹'C:\\'›\n", 'guillemet', "'"],
  ["print('a', end=‹')›\n", 'guillemet', "'"],
  ['print(il fait beau)\n', null],
  ['print(bonjour monde)\n', null],
  ['sleep_ms(1 000)\n', null],
  ["x = {'a' 1}\n", null],
  ['x = 1\ny = (x x) * 2\n', null],
  ["print('a'\nprint('b'))\n", null],
  ['if x:\n    pass\nelse:\n    pass\nelse:\n    pass\n', null],
  ['if x:\n    pass\nelse if y:\n    pass\n', null],
  // After a ) too many, the end of a list is not a line too far right.
  ['t = (\n    (1, 2)),\n    (3, 4),\n)\n', null],

  // A string cut by Enter: its bracket is closed, on the next line.
  ["print(‹'Bonjour›\n')\nx = 1\n", 'guillemet', "'"],
  ["ecran.text(‹'Bonjour›\n', 10, 20)\n", 'guillemet', "'"],
  ['while True:\n    print(‹"a›\n", x)\n', 'guillemet', '"'],
  ['print(f‹"{x}›\n")\n', 'guillemet', '"'],
  ["print(‹'Bonjour›\n\n')\n", 'guillemet', "'"],
  ["print(‹'Bonjour›\nle monde')\n", 'guillemet', "'"],
  // A colon forgotten in a dictionary that has others.
  ["d = {\n    'a': 1,\n    'b' 2,\n}\n", null],
  ["d = {'a': 1, 'b' 2}\n", null],
  ["vert = 1\nd = {'rouge': 1, vert 2}\n", null],
  ["d = {'a' 0, 'b': 0}\n", null],
  // The try has its except: the line between them is at fault.
  ['try:\n    a()\nb()\nexcept OSError:\n    c()\n', null],
  ['try:\n    a()\nb()\nfinally:\n    c()\n', null],
  ['while x:\n    try:\n        a()\n    b()\n    # c\n    except OSError:\n        c()\n', null],
  // This except is the one of another try, or of another block.
  ['‹try›:\n    a()\nb()\ntry:\n    c()\nexcept OSError:\n    d()\n', 'trySeul', null],
  ['try:\n    ‹try›:\n        a()\n    b()\nexcept OSError:\n    c()\n', 'trySeul', null],
  // A row of a table without its end: not the bracket of the whole table.
  ['t = [\n    [0, 1],\n    ‹[›1, 0\n    [0, 1],\n]\nprint(t)\n', 'ouvert', '['],
  ["t = (\n    ('do', 262),\n    ‹(›'re', 294\n    ('mi', 330),\n)\nprint(t)\n", 'ouvert', '('],
  ['t = [\n    [0, 1],\n    ‹[›1, 0\n]\nprint(t)\n', 'ouvert', '['],
  ['t = [\n    [0, 1],\n    ‹[›1, 0\n    [0, 1]]\nprint(t)\n', 'ouvert', '['],
  ["d = {\n    'a': ‹{›'x': 1,\n    'b': {'x': 2},\n}\nprint(d)\n", 'ouvert', '{'],
  // The same, with rows that MicroPython cannot read as an index: the comma is missing too.
  [
    "quiz = [\n    {'q': 'a', 'r': 'b'},\n    ‹{›'q': 'c', 'r': 'd'\n    {'q': 'e', 'r': 'f'},\n]\nprint(quiz)\n",
    'ouvert',
    '{',
  ],
  ["t = [\n    ‹{›'x': 1, 'y': 2\n    {'x': 3, 'y': 4},\n]\n", 'ouvert', '{'],
  ["t = [\n    ‹{›'x': f(1)\n    {'x': 2},\n]\n", 'ouvert', '{'],
  ["t = [\n    ‹{›\n        'x': 1\n    {\n        'x': 2,\n    },\n]\n", 'ouvert', '{'],
  ['t = [\n    ‹{›1, 2\n    {3, 4},\n]\n', 'ouvert', '{'],
  ["def f():\n    return [\n        ‹{›'x': 1\n        {'x': 2},\n    ]\n", 'ouvert', '{'],
  // Closing the row is not enough here: no comma is asked for inside it.
  ["t = [\n    ‹{›'x': 1\n    {'x' 2},\n]\n", 'ouvert', '{'],
  // A unit, or a sign between two comparisons.
  ['sleep_ms(500 ms)\n', null],
  ['tone(440 Hz, 500)\n', null],
  ['print(3 cm)\n', null],
  ['x = y = 1\nprint(x == 3 y == 4)\n', null],

  // Tabs mixed with spaces: a tab is 8 columns for MicroPython, 4 in the editor.
  ['while True:\n\tx = 1\n‹    ›y = 2\n', 'decalageInconnu', 'tabulation'],
  ['while True:\n    x = 1\n‹\t›y = 2\n', 'decalageInconnu', 'tabulation'],
  ['while True:\n    x = 1\n‹  \t›y = 2\n', 'decalageInconnu', 'tabulation'],
  [
    'class A:\n\tdef f(self):\n\t\ta = 1\n‹    ›def g(self):\n\t\tb = 1\n',
    'decalageInconnu',
    'tabulation',
  ],
  // The margin of a blank line or of a comment does not count.
  ['if a:\n\tx = 1\n\n    # c\n    \n‹    ›y = 2\n', 'decalageInconnu', 'tabulation'],
  ['if a:\n    x = 1\n\t\n\t# c\n‹      ›y = 2\n', 'tropDecale', null],
  ['if a:\n\tx = 1\n    # c\n‹\t\t›y = 2\n', 'tropDecale', null],
  // It looks aligned with the if, not with the line just above.
  ['if a:\n\tif b:\n\t\tx()\n        y()\n‹    ›else:\n\t\tz()\n', 'decalageInconnu', 'tabulation'],
  // A line that looks like the block of its header, or a word that looks aligned with its own.
  ['def f():\n\tif x:\n‹        ›a = 1\n', 'decalageInconnu', 'tabulation'],
  [
    'class A:\n\tdef f(self):\n‹        ›def g(self):\n\t\tb = 1\n',
    'decalageInconnu',
    'tabulation',
  ],
  ['def f():\n    if x:\n\ta = 1\n\t‹else›:\n\tb = 1\n', 'orphelin', 'else'],
  ['def f():\n    ‹try›:\n        a()\n\texcept OSError:\n        b()\n', 'trySeul', null],
  [
    'for i in t:\n    with y:\n\tif x:\n\t\ta()\n‹    ›else:\n\t\tb()\n',
    'decalageInconnu',
    'tabulation',
  ],
  [
    'with y:\n    a()\n    with z:\n‹\t›try:\n\t\ta()\n    except OSError:\n\t\tb()\n',
    'decalageInconnu',
    'tabulation',
  ],
  // A word that looks inside its function, or its loop.
  ['class A:\n\tdef f(self):\n\t\tx = 1\n‹        ›return x\n', 'decalageInconnu', 'tabulation'],
  ['def f():\n\tfor i in t:\n\t\tx = 1\n‹        ›break\n', 'decalageInconnu', 'tabulation'],
  [
    'class A:\n\tdef f(self):\n\t\tx = 1\n        y = 2\n‹        ›return x\n',
    'decalageInconnu',
    'tabulation',
  ],
  ['def f():\n\tfor i in t:\n\t\tx = 1\n‹        ›if x: break\n', 'decalageInconnu', 'tabulation'],
  // All in tabs, a real mistake: its own sentence.
  ['class A:\n\tdef f(self):\n\t\tx = 1\n\t‹return› x\n', 'horsFonction', 'return'],
  ['def f():\n\tfor i in t:\n\t\tx = 1\n\t‹break›\n', 'horsBoucle', 'break'],
  ['for i in t:\n\tdef f():\n\t\tbreak\n', null],
  ['if a:\n\t\tx = 1\n‹\t›y = 2\n', 'decalageInconnu', null],
  ['if a:\n\tx = 1\n‹\t\t›y = 2\n', 'tropDecale', null],
  ['if a:\n\tif b:\n\t‹x› = 1\n', 'blocVide', null],
  ['def f():\n\tif x‹:›\n\telse:\n\t\ty = 1\n', 'blocVideFin', null],
  ['if a:\n\tx = 1\n\t‹else›:\n\t\ty = 1\n', 'orphelin', 'else'],
  ['def f():\n\t‹try›:\n\t\ta()\n\tb()\n', 'trySeul', null],
  // One margin starts as the other: the lines are where they look.
  ['if a:\n    x = 1\n‹    \t›y = 2\n', 'tropDecale', null],
  ['if a:\n\t  x = 1\n‹\t›y = 2\n', 'decalageInconnu', 'tabulation'],
  // A mixed margin that MicroPython accepts, far from another mistake.
  ['if a:\n\tif b:\n\t\tx = 1\n‹        ›return x\n', 'decalageInconnu', 'tabulation'],
  ['def f():\n    if x:\n\ta = 1\n\nif y:\n    ‹break›\n', 'horsBoucle', 'break'],
  ['def f():\n    if x:\n\ta = 1\n\nif y:\n    a = 1\n‹  ›b = 2\n', 'decalageInconnu', null],
  ['def f():\n    if x:\n\ta = 1\n        b = 1\n‹      ›c = 2\n', 'decalageInconnu', 'tabulation'],
  ['def f():\n    if x:\n\ta = 1\n\nif y‹›\n    a = 1\n', 'deuxPoints', null],
  ['def f():\n    if x:\n\ta = 1\n\n‹try›:\n    a = 1\nb = 1\n', 'trySeul', null],
  ['class A:\n    def f(self):\n\tx = 1\n\t‹else›:\n\t\tx = 2\n', 'orphelin', 'else'],
];

for (const [marque, cause, detail] of CAS) {
  test(`${cause}: ${JSON.stringify(marque)}`, async () => {
    const texte = marque.replace(/[‹›]/g, '');
    const { ecriture } = await lire(texte);
    if (cause === null) return assert.equal(ecriture, null);
    const de = marque.indexOf('‹');
    const a = marque.indexOf('›') - 1;
    const ligne = texte.slice(0, de).split('\n').length;
    assert.deepEqual(ecriture, { cause, detail, de, a, ligne });
    assert.ok(messageDe(ecriture));
  });
}

// Each cut is a program being written.
test('a correct program cut at any point: a known cause, inside the text', async () => {
  const texte = `"""Doc."""
from time import sleep

def f(x, t=[1, 2]):
    """L'aide à 20 °C 😀."""
    try:
        if x == 'a' and (t[0] > 1):
            print('l\\'eau', f'{x:.1f}', {'a': 1})
        else:
            return x
    except OSError as e:
        pass

while True:
    f("b")
    break
`;
  assert.deepEqual(await lire(texte), { ecriture: null, noms: [] });
  const jamais = ['fermeEnTrop', 'egal', 'blocVide', 'tropDecale', 'orphelin'];
  for (let n = 0; n < texte.length; n += 1) {
    const debut = texte.slice(0, n);
    const { ecriture } = await lire(debut);
    if (!ecriture) continue;
    const { cause, de, a, ligne } = ecriture;
    assert.ok(cause in TEXTES.verification && !jamais.includes(cause), `${cause}: ${debut}`);
    assert.ok(0 <= de && de <= a && a <= n, `${cause} ${de} ${a}: ${debut}`);
    assert.equal(ligne, debut.slice(0, de).split('\n').length);
  }
});

// [program]: no sentence is sure, or none is true.
const SANS_PHRASE = [
  'if y:\n    x = 1 else:\n    x = 2\n',
  'x = 1\nprint(x) else:\n',
  'y = 1\nx = else\n',
  'if x => 3:\n    pass\n',
  'if x =< 3:\n    pass\n',
  'if x =! 3:\n    pass\n',
  'def f(x) = x*2\n',
  'class A = 3\n',
  'for i in t = 3:\n    pass\n',
  'print(f"{t")\n',
  'print(f"T = {t C")\n',
];
for (const texte of SANS_PHRASE) {
  test(`not sure: ${JSON.stringify(texte)}`, async () => {
    assert.equal((await lire(texte)).ecriture, null);
  });
}

test('an error in a comment is not the mistake', async () => {
  const { ecriture } = await lire("t = 2  # type: température en degrés\nprint('a'\n");
  assert.deepEqual([ecriture.cause, ecriture.ligne], ['ouvert', 2]);
});

test('a string cut below does not explain a bracket above', async () => {
  const { ecriture } = await lire("print('a'\nx = 1\ny = 'b\n");
  assert.deepEqual([ecriture.cause, ecriture.ligne], ['ouvert', 1]);
});

// Lines joined, characters lost or doubled, as in any edit.
test('any edit: no exception, and a place inside the text', async () => {
  const texte = `import time
def f(x, t=[1, 2]):
    try:
        if x == 'é' and (t[0] > 1):
            print("a", f'{x:.1f}', {'a': 1})
        else:
            return x
    except OSError as e:
        pass
while True:
    f("b")
`;
  const copies = [];
  for (let i = 0; i < texte.length; i += 1) {
    copies.push(texte.slice(0, i) + texte.slice(i + 1));
    if (i % 3 === 0) copies.push(texte.slice(0, i) + texte.slice(i + 6));
    if (texte[i] === '\n') copies.push(texte.slice(0, i) + texte.slice(i + 1).trimStart());
  }
  for (const copie of copies) {
    const { ecriture } = await lire(copie);
    if (!ecriture) continue;
    const { de, a } = ecriture;
    assert.ok(0 <= de && de <= a && a <= copie.length, JSON.stringify(copie));
  }
});

// Another checker stops elsewhere: on the line below, or at the end. One finding only.
const SORTES = {
  ouvert: 'signeOuvert',
  guillemet: 'texteSansFin',
  deuxPoints: 'deuxPoints',
  blocVideFin: 'bloc',
  trySeul: 'trySeul',
};
for (const [marque, cause] of CAS.filter(([, c]) => c in SORTES)) {
  test(`${cause}, found further: ${JSON.stringify(marque)}`, () => {
    const texte = marque.replace(/[‹›]/g, '');
    const attendu = { cause, de: marque.indexOf('‹'), a: marque.indexOf('›') - 1 };
    const dessous = texte.indexOf('\n', attendu.a);
    const ligneSuivante =
      dessous < 0 ? texte.length : dessous + 1 + /^\s*/.exec(texte.slice(dessous + 1))[0].length;
    for (const de of [ligneSuivante, texte.length]) {
      const { ecriture } = traduire(texte, [{ sorte: SORTES[cause], de, a: de }], 'main.py');
      // At the end, it may be too far: the general message, on the line of MicroPython.
      if (ecriture === null && de !== ligneSuivante) continue;
      assert.ok(ecriture, `nothing at ${de}`);
      const { cause: vue, de: ici, a } = ecriture;
      assert.deepEqual({ cause: vue, de: ici, a }, attendu, `at ${de}`);
    }
  });
}

// [program, finding]: only the general message is right.
const PHRASES_FAUSSES = [
  // Its except is there, below the line with a wrong margin.
  ['def f():\n    try:\n        a = 1\nb = 2\n    except OSError:\n        pass\n', 'trySeul', 'b'],
  // The colon is there too: a string or a bracket hides it.
  ['if tou"t:\n    pass\n', 'deuxPoints', 'pass'],
  ['if a[0:\n    pass\n', 'deuxPoints', 'pass'],
];
for (const [texte, sorte, mot] of PHRASES_FAUSSES) {
  test(`no false sentence: ${JSON.stringify(texte)}`, () => {
    const de = texte.indexOf(mot);
    assert.equal(traduire(texte, [{ sorte, de, a: de + 1 }], 'main.py').ecriture, null);
  });
}

test('a finding of an unknown kind, or out of the text: the general message', () => {
  for (const constat of [
    { sorte: 'inconnue', de: 0, a: 1 },
    { sorte: 'autre', de: 0, a: 1 },
    { sorte: 'signeOuvert', de: 99, a: 99 },
  ])
    assert.equal(traduire('x = 1\n', [constat], 'main.py').ecriture, null);
});

// ---- The names.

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
    const { ecriture, noms } = await lire(texte);
    assert.equal(ecriture, null);
    assert.deepEqual(
      noms.map(({ nom }) => nom),
      attendus,
    );
    for (const { nom, de, a } of noms) assert.equal(texte.slice(de, a), nom);
  });
}

test('machine and pyb: imported by the board for main.py only', async () => {
  const { noms } = await lire('machine.reset()\n', 'capteurs.py');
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
  assert.deepEqual((await lire(`${lus.join('\n')}\n`)).noms, []);
});

test('the kind of each name, in the order of the text', async () => {
  const texte = 'import time\nfrom steami import Ledd\nfoo()\ntime.slep(1)\n';
  assert.deepEqual(
    (await lire(texte)).noms.map(({ nom, genre }) => [nom, genre]),
    [
      ['Ledd', 'import'],
      ['foo', 'nom'],
      ['slep', 'membre'],
    ],
  );
});
