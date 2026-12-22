import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { creerCompilateur } from './compilation.mjs';
import { diagnostiquer, enCours } from './diagnostic.mjs';

const mp = await loadMicroPython({ stdout() {}, stderr() {} });
const compiler = creerCompilateur(mp);

// ‹ and › are around the place that is expected.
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
  ['print(‹“›bonjour”)\n', 'guillemetCourbe', '“'],
  ["print('a'‹› 3)\n", 'virgule', null],
  ['‹retrun x›\n', 'autre', null],
  ["‹print 'a'›\n", 'autre', null],
  // Two mistakes: one at a time.
  ["print‹(›'a'\nif x > 2\n    pass\n", 'ouvert', '('],
  ['if x ‹=› 3\n    pass\n', 'egal', null],
  ['x = 1\nreturn x\nif x‹›\n    pass\n', 'deuxPoints', null],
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
  ['x = (1, 2‹]›\n', 'fermeEnTrop', ']'],
  ["print('a')‹)›))\n", 'fermeEnTrop', ')'],
  ["if x == ‹'a:›\n    pass\n", 'guillemet', "'"],
  ["COULEURS = (\n    ('rouge', 1),\n    (‹'bleu, 2),›\n    ('vert', 3),\n)\n", 'guillemet', "'"],
  // A """ forgotten above, seen at the next one.
  ['‹"""Doc›\ndef f():\n    """Autre"""\n    pass\n', 'guillemet', '"""'],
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
  ['for i in t:\n    def f():\n        ‹continue›\n', 'horsBoucle', 'continue'],
  ["x = 1\nprint(x‹› end='')\n", 'virgule', null],
  ["d = {\n    'a': 1‹›\n    'b': 2,\n}\n", 'virgule', null],

  // Not sure: the general message, and not an explanation that may be wrong.
  ["‹print('l'arbre')›\n", 'autre', null],
  ["‹print(Lea')›\n", 'autre', null],
  ["‹print(a, b')›\n", 'autre', null],
  ["‹x = 'C:\\'›\n", 'autre', null],
  ["‹print('a', end=')›\n", 'autre', null],
  ['‹print(il fait beau)›\n', 'autre', null],
  ['‹print(bonjour monde)›\n', 'autre', null],
  ['‹sleep_ms(1 000)›\n', 'autre', null],
  ["‹x = {'a' 1}›\n", 'autre', null],
  ['x = 1\n‹y = (x x) * 2›\n', 'autre', null],
  ["print('a'\n‹print('b'))›\n", 'autre', null],
  ['if x:\n    pass\nelse:\n    pass\n‹else:›\n    pass\n', 'autre', null],
  ['if x:\n    pass\n‹else if y:›\n    pass\n', 'autre', null],
  // After a ) too many, the end of a list is not a line too far right.
  ['t = (\n    (1, 2)),\n    ‹(3, 4),›\n)\n', 'autre', null],

  // A string cut by Enter: its bracket is closed, on the next line.
  ["print(‹'Bonjour›\n')\nx = 1\n", 'guillemet', "'"],
  ["ecran.text(‹'Bonjour›\n', 10, 20)\n", 'guillemet', "'"],
  ['while True:\n    print(‹"a›\n", x)\n', 'guillemet', '"'],
  ['print(f‹"{x}›\n")\n', 'guillemet', '"'],
  ["print(‹'Bonjour›\n\n')\n", 'guillemet', "'"],
  ["print(‹'Bonjour›\nle monde')\n", 'guillemet', "'"],
  // A colon forgotten in a dictionary that has others.
  ["d = {\n    'a': 1,\n    ‹'b' 2,›\n}\n", 'autre', null],
  ["‹d = {'a': 1, 'b' 2}›\n", 'autre', null],
  ["vert = 1\n‹d = {'rouge': 1, vert 2}›\n", 'autre', null],
  ["‹d = {'a' 0, 'b': 0}›\n", 'autre', null],
  // The try has its except: the line between them is at fault.
  ['try:\n    a()\n‹b()›\nexcept OSError:\n    c()\n', 'autre', null],
  ['try:\n    a()\n‹b()›\nfinally:\n    c()\n', 'autre', null],
  [
    'while x:\n    try:\n        a()\n    ‹b()›\n    # c\n    except OSError:\n        c()\n',
    'autre',
    null,
  ],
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
  ["t = [\n    {'x': 1\n    ‹{'x' 2},›\n]\n", 'autre', null],
  // A unit, or a sign between two comparisons.
  ['‹sleep_ms(500 ms)›\n', 'autre', null],
  ['‹tone(440 Hz, 500)›\n', 'autre', null],
  ['‹print(3 cm)›\n', 'autre', null],
  ['x = y = 1\n‹print(x == 3 y == 4)›\n', 'autre', null],

  // French quotes: MicroPython takes « for a letter, so it accepts the first one.
  ['print(‹«›a»)\n', 'guillemetCourbe', '«'],
  ['print(‹«› il fait beau »)\n', 'guillemetCourbe', '«'],
  ["print('a', b‹»›)\n", 'guillemetCourbe', '»'],

  // Tabs mixed with spaces: a tab is 8 columns for MicroPython, 4 in the editor.
  ['while True:\n\tx = 1\n‹    ›y = 2\n', 'decalageInconnu', 'tabulation'],
  ['while True:\n    x = 1\n‹\t›y = 2\n', 'tropDecale', 'tabulation'],
  ['while True:\n    x = 1\n‹  \t›y = 2\n', 'tropDecale', 'tabulation'],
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
  ['def f():\n\tif x:\n‹        ›a = 1\n', 'blocVide', 'tabulation'],
  ['class A:\n\tdef f(self):\n‹        ›def g(self):\n\t\tb = 1\n', 'blocVideFin', 'tabulation'],
  ['def f():\n    if x:\n\ta = 1\n‹\t›else:\n\tb = 1\n', 'orphelin', 'tabulation'],
  ['def f():\n    try:\n        a()\n‹\t›except OSError:\n        b()\n', 'orphelin', 'tabulation'],
  ['for i in t:\n    with y:\n\tif x:\n\t\ta()\n‹    ›else:\n\t\tb()\n', 'orphelin', 'tabulation'],
  [
    'with y:\n    a()\n    with z:\n\ttry:\n\t\ta()\n‹    ›except OSError:\n\t\tb()\n',
    'trySeul',
    'tabulation',
  ],
  // A word that looks inside its function, or its loop.
  ['class A:\n\tdef f(self):\n\t\tx = 1\n‹        ›return x\n', 'horsFonction', 'tabulation'],
  ['def f():\n\tfor i in t:\n\t\tx = 1\n‹        ›break\n', 'horsBoucle', 'tabulation'],
  [
    'class A:\n\tdef f(self):\n\t\tx = 1\n        y = 2\n‹        ›return x\n',
    'horsFonction',
    'tabulation',
  ],
  ['def f():\n\tfor i in t:\n\t\tx = 1\n‹        ›if x: break\n', 'horsBoucle', 'tabulation'],
  // All in tabs, a real mistake: its own sentence.
  ['class A:\n\tdef f(self):\n\t\tx = 1\n\t‹return› x\n', 'horsFonction', 'return'],
  ['def f():\n\tfor i in t:\n\t\tx = 1\n\t‹break›\n', 'horsBoucle', 'break'],
  ['for i in t:\n\tdef f():\n\t\t‹break›\n', 'horsBoucle', 'break'],
  ['if a:\n\t\tx = 1\n‹\t›y = 2\n', 'decalageInconnu', null],
  ['if a:\n\tx = 1\n‹\t\t›y = 2\n', 'tropDecale', null],
  ['if a:\n\tif b:\n\t‹x› = 1\n', 'blocVide', null],
  ['def f():\n\tif x‹:›\n\telse:\n\t\ty = 1\n', 'blocVideFin', null],
  ['if a:\n\tx = 1\n\t‹else›:\n\t\ty = 1\n', 'orphelin', 'else'],
  ['def f():\n\t‹try›:\n\t\ta()\n\tb()\n', 'trySeul', null],
  // One margin starts as the other: the lines are where they look.
  ['if a:\n    x = 1\n‹    \t›y = 2\n', 'tropDecale', null],
  ['if a:\n\t  x = 1\n‹\t›y = 2\n', 'decalageInconnu', null],
  // A mixed margin that MicroPython accepts, far from another mistake.
  ['if a:\n\tif b:\n\t\tx = 1\n        ‹return› x\n', 'horsFonction', 'return'],
  ['def f():\n    if x:\n\ta = 1\n\nif y:\n    ‹break›\n', 'horsBoucle', 'break'],
  ['def f():\n    if x:\n\ta = 1\n\nif y:\n    a = 1\n‹  ›b = 2\n', 'decalageInconnu', null],
  ['def f():\n    if x:\n\ta = 1\n        b = 1\n‹      ›c = 2\n', 'decalageInconnu', null],
  ['def f():\n    if x:\n\ta = 1\n\nif y‹›\n    a = 1\n', 'deuxPoints', null],
  ['def f():\n    if x:\n\ta = 1\n\n‹try›:\n    a = 1\nb = 1\n', 'trySeul', null],
  ['class A:\n    def f(self):\n\tx = 1\n\t‹else›:\n\t\tx = 2\n', 'orphelin', 'else'],
];

function verifier([marque, cause, detail]) {
  const de = marque.indexOf('‹');
  const a = marque.indexOf('›') - 1;
  const texte = marque.replace(/[‹›]/g, '');
  const { ligneMoteur, ...faute } = diagnostiquer(texte, compiler);
  const ligne = texte.slice(0, de).split('\n').length;
  assert.deepEqual(faute, { cause, detail, de, a, ligne });
  assert.equal(ligneMoteur, compiler(texte)?.ligne ?? null);
}

for (const cas of CAS) test(`${cas[1]}: ${JSON.stringify(cas[0])}`, () => verifier(cas));

test('nothing is said of a correct text', () => {
  for (const t of [
    '',
    'x = 1',
    '# “a”\n',
    "print('“a”')\n",
    "print('« a »')  # « a »\n",
    'def f():\n    if x:\n\ta = 1\n        b = 1\n    c = 1\n',
    'print(end = 3)\n',
    'if (y := 3) == 3:\n    pass\n',
  ])
    assert.equal(diagnostiquer(t, compiler), null, t);
});

test('a curly quote below a string that never ends may be in a string', () => {
  const texte = '"""Doc\ndef f():\n    """Dire “a”."""\n';
  assert.equal(diagnostiquer(texte, compiler).cause, 'guillemet');
});

test('the result goes through postMessage', () => {
  const faute = diagnostiquer("print('a'\nx = 1\n", compiler);
  assert.deepEqual(structuredClone(faute), faute);
});

// Each cut is a program being written. A cause that needs a sign that is there, or many
// compilations, would show here.
test('a correct program cut at any point', () => {
  const texte = `"""Doc."""
from time import sleep

def f(x, t=[1, 2]):
    """L'aide."""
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
  assert.equal(diagnostiquer(texte, compiler), null);
  const jamais = ['fermeEnTrop', 'egal', 'blocVide', 'tropDecale', 'orphelin', 'virgule'];
  for (let n = 0; n < texte.length; n += 1) {
    let essais = 0;
    const compter = (copie) => {
      essais += 1;
      return compiler(copie);
    };
    const debut = texte.slice(0, n);
    const faute = diagnostiquer(debut, compter);
    assert.ok(!jamais.includes(faute?.cause), `${faute?.cause}: ${JSON.stringify(debut)}`);
    assert.ok(essais <= 40, `${essais}: ${JSON.stringify(debut)}`);
  }
});

test('at most 40 compilations for one text', () => {
  let essais = 0;
  const faute = diagnostiquer('if (x\n'.repeat(1000), (texte) => {
    essais += 1;
    return compiler(texte);
  });
  assert.equal(faute.cause, 'autre');
  assert.ok(essais <= 40, `${essais}`);
});

// --- The line being written: | is the cursor ---

const EN_COURS = [
  ["if x > 2:\n    |\nprint('fin')\n", true],
  ['t = [\n    1,\n    |', true],
  ['def f():\n    """Une doc\n    |', true],
  ['try:\n    x = 1\n|', true],
  ['if x > 2|\n    pass\n', true],
  ["print('a'\n|\nsleep(1)\n", true],
  ["print('a'\nsleep(1)\nx = 2|", false],
  ['if x > 2\n    pass\ny = 1|\n', false],
  ["nom = 'Lea\nprint(nom)|\n", false],
  // Inside brackets and strings.
  ["t = [\n    ('a', {'b': [1,\n    |\nx = 1\n", true],
  ["print('a',\n      'b|\nx = 1\n", true],
  ['t = [\n    (1,|\n]\nx = 1\n', true],
  ['if (x > 2 and\n        y|\n    pass\n', true],
  ['def f(a,\n      b=|', true],
  ["d = {\n    'a': 1,\n    'b'|\nx = 1\n", true],
  ['x = (a +\n     b.|\ny = 1\n', true],
  ['t = [\n    1,  # un|\nx = 1\n', true],
  ['t = [\n    1,\n    a.b|\n    3,\n]\n', true],
  ["d = {\n    a|\n    'b': 2,\n}\n", true],
  ['def f():\n    """Une doc\n    "|', true],
  ['def f():\n    """Une doc\n    ""|\n    return 1\n', true],
  // Inside a bracket that is closed below: an element is added.
  ["d = {\n    'a': 1,\n    'b'|\n}\n", true],
  ['scan(\n    a=1,\n    c|\n)\n', true],
  ['scan(\n    a=1,\n    c|\n    d=2,\n)\n', true],
  ["show([\n    f'T: {t|\n    f'H: {h}',\n])\n", true],
  ["show([\n    f'T: {|\n    f'H: {h}',\n])\n", true],
  ["show([\n    'a|\n    3,\n])\n", true],
  ['t = [\n    f(1|\n    3,\n]\n', true],
  ['d = {\n    "do": (262, 1|\n    "re": (294, 1),\n}\n', true],
  ['f(\n    a,\n    g(\n        |\n    c,\n)\n', true],
  ['t = [\n    {"a": 1},\n    {\n        |\n    {"c": 6},\n]\n', true],
  ['text(\n    "a" +\n    |\n)\n', true],
  ['d = {\n    "a":\n    |\n}\n', true],
  ['f(\n    a,\n    b=\n    |\n)\n', true],
  ['f(\n    a,\n    [x for x|\n    c,\n)\n', true],
  ['if (a or|\n):\n    b()\n', true],
  // A comma forgotten on the row above.
  ['t = [\n    1\n    |\n    3,\n]\n', false],
  ["d = {\n    'a': 1\n    |\n    'b': 3,\n}\n", false],
  ['f(\n    a\n    |\n    c,\n)\n', false],
  // An element being added, below a real mistake.
  ['if x\n    pass\nt = [\n    f(1|\n    3,\n]\n', false],
  ['f() = 1\nt = [\n    1,\n    |\n]\n', false],
  ['return x\nt = [\n    1,\n    |\n]\n', false],
  // Blocks, with correct code below.
  ['if x:\n|\ny = 1\n', true],
  ['def f():\n    for i in t:\n        |\n    return 1\n', true],
  ['class A:\n    def f(self):\n        |\n\n    def g(self):\n        pass\n', true],
  ['while True:\n    if x:\n        # rien|\n    y = 1\n', true],
  ['@property\n|', true],
  ['x = 1\nwh|\n    y = 1\n', true],
  ['x = 1|\n    y = 1\n', false],
  // try, except, finally, elif.
  ['try:\n    |\nx = 1\n', true],
  ['try:\n    x = 1\n    y = 2|\nz = 1\n', true],
  ['try:\n    if x:\n        |\nexcept OSError:\n    pass\n', true],
  ['def f():\n    try:\n        x = 1\n        |\n    return x\n', true],
  ['try:\n    try:\n        x = 1\n    exc|\ny = 1\n', true],
  ['if x:\n    y = 1\nel|\nelse:\n    y = 2\n', true],
  ['try:\n    x = 1\nprint(x)\ny = 1|\n', false],
  ['t = [\n    1,\ndef f():|', false],
  // The mistake is elsewhere: what is open at the cursor is closed below.
  ['t = [\n    1,\n    |\n]\nif x\n    pass\n', false],
  ['"""Une\n|\ndoc"""\nif x\n    pass\n', false],
  ['try:\n    x = 1|\n    y = 2\nexcept OSError:\n    pass\nif x\n    pass\n', false],
  ['|x = 1\nif x\n    pass\n', false],
  ['if x\n    pass\ny = 1\n|', false],
  // The meaning, a cause that MicroPython does not give, and « autre ».
  ['return x\nif x:\n    y = 1\ne|', false],
  ['x = “a”\nif y:\n    z = 1|\n', false],
  ['x = “a”\nif y:\n    |', false],
  ['x = “|a”\n', true],
  ['retr|un x\n', true],
  ['retrun x\ny = 1|\n', false],
];

for (const [marque, attendu] of EN_COURS) {
  test(`being written, ${attendu}: ${JSON.stringify(marque)}`, () => {
    const curseur = marque.indexOf('|');
    const texte = marque.replace('|', '');
    const faute = diagnostiquer(texte, compiler);
    assert.ok(faute);
    assert.equal(enCours(texte, faute, curseur, compiler), attendu);
  });
}

for (const mot of ['except OSError:', 'finally:']) {
  test(`${mot} typed one letter at a time below a try`, () => {
    for (let n = 0; n <= mot.length; n += 1) {
      const debut = `def f():\n    try:\n        x = 1\n    ${mot.slice(0, n)}`;
      for (const suite of ['', '\n    return x\n\nf()\n']) {
        const faute = diagnostiquer(debut + suite, compiler);
        assert.ok(faute);
        assert.ok(enCours(debut + suite, faute, debut.length, compiler), debut + suite);
      }
    }
  });
}

test('a few compilations, however long the text is', () => {
  for (const [debut, suite] of [
    [`${'f(\n'.repeat(200)}try:\n    e`, 'x = 1\n'.repeat(200)],
    ['if x > 2\n    pass\nt = [\n    f(1', `${'    3,\n'.repeat(200)}]\n`],
  ]) {
    const texte = `${debut}\n${suite}`;
    const faute = diagnostiquer(texte, compiler);
    let essais = 0;
    enCours(texte, faute, debut.length, (copie) => {
      essais += 1;
      return compiler(copie);
    });
    assert.ok(essais <= 15, `${essais}`);
  }
});
