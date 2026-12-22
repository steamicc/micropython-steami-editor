import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { ouvrirBanc } from './bancPyright.mjs';
import { creerCompilateur } from './compilation.mjs';
import { enCours } from './enCours.mjs';
import { traduire } from './traduire.mjs';
import { trancher } from './trancher.mjs';

const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
const banc = ouvrirBanc();
after(() => banc.arreter());

// The mistake that the editor shows.
async function lire(texte) {
  const erreurs = await banc.analyser({ nom: 'main.py', contenu: texte, fichiers: [] });
  return trancher(texte, traduire(texte, erreurs, 'main.py').ecriture, compiler);
}

// | is the cursor.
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
  test(`being written, ${attendu}: ${JSON.stringify(marque)}`, async () => {
    const curseur = marque.indexOf('|');
    const texte = marque.replace('|', '');
    const faute = await lire(texte);
    assert.ok(faute);
    assert.equal(enCours(texte, faute, curseur, compiler), attendu);
  });
}

for (const mot of ['except OSError:', 'finally:']) {
  test(`${mot} typed one letter at a time below a try`, async () => {
    for (let n = 0; n <= mot.length; n += 1) {
      const debut = `def f():\n    try:\n        x = 1\n    ${mot.slice(0, n)}`;
      for (const suite of ['', '\n    return x\n\nf()\n']) {
        const faute = await lire(debut + suite);
        assert.ok(faute);
        assert.ok(enCours(debut + suite, faute, debut.length, compiler), debut + suite);
      }
    }
  });
}

test('a few compilations, however long the text is', async () => {
  for (const [debut, suite] of [
    [`${'f(\n'.repeat(200)}try:\n    e`, 'x = 1\n'.repeat(200)],
    ['if x > 2\n    pass\nt = [\n    f(1', `${'    3,\n'.repeat(200)}]\n`],
  ]) {
    const texte = `${debut}\n${suite}`;
    const faute = await lire(texte);
    let essais = 0;
    enCours(texte, faute, debut.length, (copie) => {
      essais += 1;
      return compiler(copie);
    });
    assert.ok(essais <= 15, `${essais}`);
  }
});
