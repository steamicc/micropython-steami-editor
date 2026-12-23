// The mistakes of writing of the beginners, and what the editor says of them: for the tests, and
// to judge another checker (scripts/controler-verificateur.mjs).
// [program, cause, detail], with ‹ and › around the place that is expected; or
// [program, null]: no sentence is sure.
export const CAS = [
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
  // Its block on its line, and nothing below.
  ['‹try›: x = 1\n', 'trySeul', null],
  ['‹try›: x = 1', 'trySeul', null],
  ['def f():\n    ‹try›: x = 1  # essai\n', 'trySeul', null],
  // The = of a lambda gives a default value; the one after it compares.
  ['if (lambda x=1: x) ‹=› 2:\n    pass\n', 'egal', null],
  ['if ((lambda x=1: x) ‹=› y):\n    pass\n', 'egal', null],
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
