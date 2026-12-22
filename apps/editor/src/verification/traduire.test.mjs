import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { ouvrirBanc } from './banc.mjs';
import { CAS } from './cas.mjs';
import { messageDe } from './message.mjs';
import { traduire } from './traduire.mjs';

const banc = ouvrirBanc();
after(() => banc.arreter());
const lire = async (texte, nom = 'main.py') =>
  traduire(texte, await banc.analyser({ nom, contenu: texte, fichiers: [] }), nom);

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
