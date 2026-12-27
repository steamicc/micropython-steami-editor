import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NOM_MARQUE,
  ligneObservable,
  marquer,
  nomPris,
  nomsAffectes,
  marquage,
  marquagePas,
  suiteApresErreur,
} from './marques.mjs';
import { CODE_VALEURS } from './valeurs.mjs';

const ligne = (source, n) => marquer(source, [n]).split('\n')[n - 1];

test('a mark before and after the statements of the line', () => {
  assert.equal(NOM_MARQUE, '_steami_pt');
  assert.equal(
    ligne('v = t.read()  # note', 1),
    '_steami_pt(1); v = t.read(); _steami_pt(-1, v)  # note',
  );
  assert.equal(ligne('a = 1; b = 2', 1), '_steami_pt(1); a = 1; b = 2; _steami_pt(-1, a, b)');
  assert.equal(ligne('v = a;', 1), '_steami_pt(1); v = a; _steami_pt(-1, v);');
  assert.equal(ligne('if x: lire()', 1), 'if x: _steami_pt(1); lire(); _steami_pt(-1)');
  assert.equal(ligne('if x: a(); b()\n', 1), 'if x: _steami_pt(1); a(); b(); _steami_pt(-1)');
  assert.equal(ligne('global k; k = 1', 1), 'global k; _steami_pt(1); k = 1; _steami_pt(-1, k)');
});

test('a statement that leaves the line has the entry mark only', () => {
  assert.equal(ligne('def f():\n    return t.read()', 2), '    _steami_pt(2); return t.read()');
  assert.equal(ligne('raise ValueError(1)', 1), '_steami_pt(1); raise ValueError(1)');
  assert.equal(ligne('while 1:\n    break', 2), '    _steami_pt(2); break');
  assert.equal(ligne('while 1:\n    continue  # c', 2), '    _steami_pt(2); continue  # c');
  assert.equal(ligne('def f():\n    v = 1; return v', 2), '    _steami_pt(2); v = 1; return v');
});

test('a yield is a statement of its own', () => {
  assert.equal(ligne('def g():\n    yield 1', 2), '    _steami_pt(2); yield 1; _steami_pt(-2)');
  assert.deepEqual(ligneObservable('def g():\n    yield x\n\nv = 1', 2), { ligne: 2 });
  assert.deepEqual(ligneObservable('def g():\n    yield from x', 2), { ligne: 2 });
});

test('a statement over several lines', () => {
  assert.equal(
    marquer('v = f(\n  1,\n)\nw = 2', [1]),
    '_steami_pt(1); v = f(\n  1,\n); _steami_pt(-1, v)\nw = 2',
  );
  assert.equal(
    marquer('s = """a\nb\n"""', [1]),
    '_steami_pt(1); s = """a\nb\n"""; _steami_pt(-1, s)',
  );
  assert.equal(
    marquer('v = f(\n); w = 2', [1, 2]),
    '_steami_pt(1); v = f(\n); _steami_pt(-1, v); _steami_pt(2); w = 2; _steami_pt(-2, w)',
  );
});

test('several lines marked at once do not move each other', () => {
  assert.equal(
    marquer('a = 1\nif a:\n    b = 2\nc = 3', [4, 1, 3, 1]),
    '_steami_pt(1); a = 1; _steami_pt(-1, a)\nif a:\n    _steami_pt(3); b = 2; _steami_pt(-3, b)\n_steami_pt(4); c = 3; _steami_pt(-4, c)',
  );
});

test('the lines of a Windows file are kept', () => {
  assert.equal(
    marquer('a = 1  # c\r\nif a:\r\n    b()\r\n', [1, 3]),
    '_steami_pt(1); a = 1; _steami_pt(-1, a)  # c\r\nif a:\r\n    _steami_pt(3); b(); _steami_pt(-3)\r\n',
  );
  assert.equal(
    marquer('v = (1,\r\n  2)\r\n', [1]),
    '_steami_pt(1); v = (1,\r\n  2); _steami_pt(-1, v)\r\n',
  );
  assert.deepEqual(ligneObservable('v = 1\r\n\r\nw = 2\r\n', 2), { ligne: 3 });
});

test('the line that can be observed', () => {
  assert.deepEqual(ligneObservable('v = 1', 1), { ligne: 1 });
  assert.deepEqual(ligneObservable('while True:\n    v = 1', 1), { ligne: 2 });
  assert.deepEqual(ligneObservable('v = f(\n  1,\n)', 2), { ligne: 1 });
  assert.deepEqual(ligneObservable('v = f(\n  1,\n)', 3), { ligne: 1 });
  assert.deepEqual(ligneObservable('s = """a\nb\n"""\nw = 2', 2), { ligne: 1 });
  assert.deepEqual(ligneObservable('v = f(\n); w = 2', 2), { ligne: 2 });
  assert.deepEqual(ligneObservable('def f():\n    global k\n    k = 1', 2), { ligne: 3 });
});

test('a docstring is not observed: the next statement is, and it stays the first of its body', () => {
  assert.deepEqual(ligneObservable('def f():\n    """a\n    b"""\n    return 1', 3), { ligne: 4 });
  assert.deepEqual(ligneObservable('"""Doc."""\nv = 1', 1), { ligne: 2 });
  assert.deepEqual(ligneObservable('v = 1\n"fin"', 2), { refus: 'aucune' });
  assert.equal(
    marquer('"""Doc."""; v = 1', [1]),
    '"""Doc."""; _steami_pt(1); v = 1; _steami_pt(-1, v)',
  );
  assert.equal(marquer('"""Doc."""\nv = 1', [1]), '"""Doc."""\nv = 1');
});

test('a line with nothing to observe, or a program that cannot be read', () => {
  assert.deepEqual(ligneObservable('v = 1\n\n# fin', 3), { refus: 'aucune' });
  assert.deepEqual(ligneObservable('', 1), { refus: 'aucune' });
  assert.deepEqual(ligneObservable('v = (1', 1), { refus: 'syntaxe' });
  assert.deepEqual(ligneObservable('v = 1\nif v:\nw = 2', 1), { refus: 'syntaxe' });
});

test('the name of the mark is taken when a file of the project has it', () => {
  const principal = { nom: 'main.py', contenu: 'print(1)' };
  assert.equal(nomPris([principal]), false);
  assert.equal(nomPris([principal, { nom: 'outils.py', contenu: '_steami_pt = 0' }]), true);
});

test('marquage: the marked source, its line, and whether the line has an end', () => {
  assert.deepEqual(marquage('a = 1\nwhile True:\n    b()\n', 2), {
    source: 'a = 1\nwhile True:\n    _steami_pt(3); b(); _steami_pt(-3)\n',
    ligne: 3,
    sortie: true,
    suite: false,
    noms: [],
    affecte: false,
    lecture: CODE_VALEURS,
  });
  const affectation = marquage('v = 1', 1);
  assert.equal(affectation.sortie, true);
  assert.deepEqual(affectation.noms, ['v']);
  assert.deepEqual(marquage('v = 1; raise v', 1).noms, [], 'no end mark, no name');
  assert.equal(marquage('with a() as b:\n    c()\n', 2).suite, true);
  const autre = [{ nom: 'outils.py', contenu: 'try:\n    a()\nfinally:\n    b()\n' }];
  assert.equal(marquage('a()\n', 1, autre).suite, true, 'another file of the project');
  assert.equal(marquage('def f():\n    return 1\n', 2).sortie, false);
  assert.equal(marquage('if x\n', 1), null);
  assert.equal(marquage('', 1), null);
});

test('code may run after an error: a word of any .py file of the project says it', () => {
  const projet = (contenu, nom = 'outils.py') => [
    { nom: 'main.py', contenu: 'a()\n' },
    { nom, contenu },
  ];
  for (const contenu of [
    'try:\n    a()\nexcept OSError:\n    raise\n',
    'try: a()\nfinally: b()\n',
    'with a() as b:\n    c()\n',
    'import asyncio\n',
    'import uasyncio\n',
    'from machine import Timer\n',
    'broche.irq(handler=f)\n',
    'micropython.schedule(f, 0)\n',
    'bouton.callback(f)\n',
    'import _thread\n',
    'exp.interrupt_on_change(0, f)\n',
    'exp.interrupt_on_falling(0, f)\n',
    'exp.watch_changes(0, f)\n',
  ]) {
    assert.equal(suiteApresErreur(projet(contenu)), true, contenu);
  }
  assert.equal(suiteApresErreur(projet('timers = 1\nwithout = 2\n')), false);
  assert.equal(suiteApresErreur(projet('finally', 'notes.txt')), false, 'not a .py file');
});

for (const [ligne, noms] of [
  ['v = t.read()', ['v']],
  ['a, b = lire()', ['a', 'b']],
  ['[a, (b, *r)] = lire()', ['a', 'b', 'r']],
  ['a = b = 0', ['a', 'b']],
  ['n += 1', ['n']],
  ['v: int = 3', ['v']],
  ['v: int', []],
  ['x = 1; y = x', ['x', 'y']],
  ['x = 1; del x', []],
  ['x = 1; x = 2', ['x']],
  ['a, b, c, d, e = lire()', ['a', 'b', 'c', 'd']],
  ['self.v = 1', []],
  ['t[0] = 1', []],
  ['a, self.v = 1, 2', ['a']],
  ['print((y := 3))', []],
  ['f(v=1)', []],
  ['import time', []],
  ['if ok: v = 1', ['v']],
  ['del x; x = 1', []],
  ['a = b = 1; del (a), [c]', ['b']],
  ['self.n += 1', []],
  ['t[i] = x = y', ['x']],
  ['x = yield 1', ['x']],
]) {
  test(`names set by « ${ligne} »`, () => assert.deepEqual(nomsAffectes(ligne, 1), noms));
}

test('the end mark is given the names', () => {
  assert.equal(marquer('v = t.read()', [1]), '_steami_pt(1); v = t.read(); _steami_pt(-1, v)');
  assert.equal(marquer('print(1)', [1]), '_steami_pt(1); print(1); _steami_pt(-1)');
  assert.equal(marquer('x = 1; return', [1]), '_steami_pt(1); x = 1; return');
});

test('a name that some del of the program names is never given to the end mark', () => {
  for (const [source, ligne, noms] of [
    ['def f():\n    global x\n    del x\nx = 1; f()\n', 4, []],
    [
      'def g():\n    y = 0\n    def h():\n        nonlocal y\n        del (y)\n    y = 1; h()\n',
      6,
      [],
    ],
    ['a = b = c = 1\ndel (a, b)\ndel [c]\n', 1, []],
    ['x = 1\nif x:\n    del x\n', 1, []],
    ['t = x = [1]\ndel t[0], x.a\n', 1, ['t', 'x']],
    // Left out before the cut to four names.
    ['a, b, c, d, e = lire()\ndel a\n', 1, ['b', 'c', 'd', 'e']],
  ]) {
    assert.deepEqual(nomsAffectes(source, ligne), noms, source);
    assert.deepEqual(marquage(source, ligne).noms, noms, source);
    const fin = [-ligne, ...noms].join(', ');
    assert.ok(marquer(source, [ligne]).includes(`${NOM_MARQUE}(${fin})`), source);
  }
});

test('marquage: whether the line sets a simple name, read by its mark or not', () => {
  const affecte = (source, ligne = 1) => marquage(source, ligne).affecte;
  for (const source of [
    'v = 1',
    'v += 1',
    'a, b = t',
    'data = 1\ndel data',
    'print((y := 3))',
    'for i in range(3): pass',
    'with open(n) as f: pass',
    'if (y := 3): pass',
  ]) {
    assert.equal(affecte(source), true, source);
  }
  assert.equal(affecte('def f():\n    v = 1; return v\n', 2), true, 'no end mark');
  assert.equal(affecte('print(\n    (y := 3))\n'), true, 'a statement of two lines');
  for (const source of [
    "print('a')",
    'a.x = 1',
    'a[0] += 1',
    'v: int',
    'x == 1',
    'del v',
    'import time',
    'from config import SEUIL',
  ]) {
    assert.equal(affecte(source), false, source);
  }
  // Not what another line sets.
  assert.equal(affecte('for i in r:\n    print(i)\n', 2), false);
});

// In viper code, a variable may be a native integer: giving it to the mark makes an object of
// it, which raises with the memory locked (seen on a V1b and a V1c).
test('the mark of the end reads no variable of a viper function', () => {
  const source = `import micropython
from micropython import viper

@micropython.viper
def a(p: int):
    x = p + 1
    def b():
        y = 2

@viper
def c():
    z = 3

@micropython.native
def d():
    n = 4

def e():
    f = 5

g = 6
`;
  assert.deepEqual(nomsAffectes('@mp.viper\ndef f(p: int):\n    x = p\n', 3), []);
  const lignes = [6, 8, 12, 16, 19, 21];
  assert.deepEqual(
    lignes.map((l) => [l, nomsAffectes(source, l)]),
    [
      [6, []],
      [8, []],
      [12, []],
      [16, ['n']],
      [19, ['f']],
      [21, ['g']],
    ],
  );
  const viper = marquage(source, 6);
  assert.deepEqual([viper.noms, viper.affecte, viper.sortie], [[], true, true]);
  assert.match(viper.source, /_steami_pt\(-6\)/);
});

for (const [avant, apres] of [
  [
    'while n < 5:\n    n += 1',
    'while _steami_pt(1) or (n < 5):\n    _steami_pt(2); n += 1; _steami_pt(-2, n)',
  ],
  [
    'if a:\n    b()\nelif c:\n    d()',
    'if _steami_pt(1) or (a):\n    _steami_pt(2); b(); _steami_pt(-2)\nelif _steami_pt(3) or (c):\n    _steami_pt(4); d(); _steami_pt(-4)',
  ],
  [
    'for i in range(3):\n    f(i)',
    'for i in range(_steami_pt(1) or (3)):\n    _steami_pt(2); f(i); _steami_pt(-2)',
  ],
]) {
  test(`every line marked: ${avant.split('\n')[0]}`, () =>
    assert.equal(marquagePas(avant).source, apres));
}

test('nothing to mark with a syntax error', () => assert.equal(marquagePas('v = ('), null));

test('nothing to mark in a program without a statement', () => {
  assert.equal(marquagePas(''), null);
  assert.equal(marquagePas('# rien\n'), null);
  assert.equal(marquagePas('"""Doc."""\n'), null);
});

const pas = (source) => marquagePas(source)?.source;
// What the marking says of the source itself.
const sourceEtLignes = (s) => {
  const { source, lignes } = marquagePas(s);
  return { source, lignes };
};

test('step: a condition over several lines has the line of its keyword', () => {
  assert.deepEqual(sourceEtLignes('if (a and\n    b):\n    c()'), {
    source: 'if _steami_pt(1) or ((a and\n    b)):\n    _steami_pt(3); c(); _steami_pt(-3)',
    lignes: [1, 3],
  });
});

test('step: a space when the condition touches its keyword', () => {
  assert.equal(
    pas('if(a):\n    pass\nelif(b):\n    pass'),
    'if _steami_pt(1) or ((a)):\n    _steami_pt(2); pass; _steami_pt(-2)\nelif _steami_pt(3) or ((b)):\n    _steami_pt(4); pass; _steami_pt(-4)',
  );
  assert.equal(
    pas('for i in(1, 2):\n    break'),
    'for i in _steami_pt(1) or ((1, 2)):\n    _steami_pt(2); break',
  );
});

test('step: a one-line if, while or elif stops once', () => {
  assert.deepEqual(sourceEtLignes('if x: v = 1'), {
    source: 'if _steami_pt(1) or (x): v = 1; _steami_pt(-1, v)',
    lignes: [1],
  });
  assert.equal(
    pas('while x: a(); b()\n'),
    'while _steami_pt(1) or (x): a(); b(); _steami_pt(-1)\n',
  );
  assert.equal(
    pas('if x: return\nelif y: v = 2\nelse: v = 3'),
    'if _steami_pt(1) or (x): return _steami_ptr(1)\nelif _steami_pt(2) or (y): v = 2; _steami_pt(-2, v)\nelse: _steami_pt(3); v = 3; _steami_pt(-3, v)',
  );
});

test('step: a one-line for keeps the mark of its body, not of its header', () => {
  assert.deepEqual(sourceEtLignes('for i in x: f(i)'), {
    source: 'for i in x: _steami_pt(1); f(i); _steami_pt(-1)',
    lignes: [1],
  });
});

test('step: walrus, several targets, a tuple without parentheses', () => {
  assert.equal(
    pas('while (n := lire()):\n    pass'),
    'while _steami_pt(1) or ((n := lire())):\n    _steami_pt(2); pass; _steami_pt(-2)',
  );
  assert.equal(
    pas('for a, b in x:\n    pass'),
    'for a, b in _steami_pt(1) or (x):\n    _steami_pt(2); pass; _steami_pt(-2)',
  );
  assert.equal(
    pas('for i in 1, 2:\n    pass'),
    'for i in _steami_pt(1) or (1, 2):\n    _steami_pt(2); pass; _steami_pt(-2)',
  );
});

test('step: comprehension, lambda and conditional expression are not marked', () => {
  assert.equal(
    pas('v = [i for i in r if i]\nf = lambda: 1\nw = a if b else c'),
    '_steami_pt(1); v = [i for i in r if i]; _steami_pt(-1, v)\n_steami_pt(2); f = lambda: 1; _steami_pt(-2, f)\n_steami_pt(3); w = a if b else c; _steami_pt(-3, w)',
  );
});

test('step: a docstring is not marked', () => {
  assert.deepEqual(sourceEtLignes('"""Doc."""\ndef f():\n    "a" "b"\n    return 1'), {
    source: '"""Doc."""\ndef f():\n    "a" "b"\n    _steami_pt(4); return _steami_ptr(4, (1))',
    lignes: [4],
  });
  assert.equal(pas('"d"; v = 1'), '"d"; _steami_pt(1); v = 1; _steami_pt(-1, v)');
});

test('step: no condition is marked in viper code', () => {
  const source = `@micropython.viper
def f(n: int):
    for i in range(n):
        if i: pass
    while n:
        n -= 1
if a:
    pass`;
  assert.deepEqual(sourceEtLignes(source), {
    source: `@micropython.viper
def f(n: int):
    for i in range(n):
        if i: _steami_pt(4); pass; _steami_pt(-4)
    while n:
        _steami_pt(6); n -= 1; _steami_pt(-6)
if _steami_pt(7) or (a):
    _steami_pt(8); pass; _steami_pt(-8)`,
    lignes: [4, 6, 7, 8],
  });
});

// The inline assembler takes its instructions only: a mark would not compile.
test('step: nothing is marked in an assembler function', () => {
  for (const decorateur of ['@micropython.asm_thumb', '@asm_thumb', '@micropython.asm_rv32']) {
    const source = `${decorateur}\ndef f(r0):\n    mov(r0, 1)\n    label(FIN)\nv = 1`;
    assert.deepEqual(sourceEtLignes(source), {
      source: `${decorateur}\ndef f(r0):\n    mov(r0, 1)\n    label(FIN)\n_steami_pt(5); v = 1; _steami_pt(-5, v)`,
      lignes: [5],
    });
  }
});

// for in range() is a counting loop for MicroPython: it must stay one. The mark goes in the end,
// which that loop reads first.
test('step: the mark of a range is in its end argument', () => {
  const en = (entete) => pas(`${entete}\n    pass`).split('\n')[0];
  assert.equal(en('for i in range(a / b):'), 'for i in range(_steami_pt(1) or (a / b)):');
  assert.equal(en('for i in range(0, n):'), 'for i in range(0, _steami_pt(1) or (n)):');
  assert.equal(en('for i in range(a, b, 2,):'), 'for i in range(a, _steami_pt(1) or (b), 2,):');
  assert.equal(en('for i in((range(n))):'), 'for i in((range(_steami_pt(1) or (n)))):');
  // Not that loop: the whole is marked.
  for (const sur of ['range()', 'range(*a)', 'range(a, b, c, d)', 'range(n for n in a)', 'r(3)']) {
    assert.equal(en(`for i in ${sur}:`), `for i in _steami_pt(1) or (${sur}):`);
  }
});

// MicroPython does not compile the body of a condition that is false as written: marked, it
// would, and a yield or a return there would change the program.
test('step: a constant false condition is not marked', () => {
  for (const faux of ['False', '0', 'None', '(False)', 'DEBUG']) {
    const source = `DEBUG = const(0)\nif ${faux}:\n    a()\nwhile ${faux}:\n    b()`;
    assert.deepEqual(sourceEtLignes(source).lignes, [1, 3, 5], faux);
    assert.doesNotMatch(marquagePas(source).source, /or \(/, faux);
  }
  assert.match(pas('D = micropython.const(False)\nif D: a()'), /if D: _steami_pt\(2\); a\(\)/);
  assert.match(pas('D = const(1)\nif D:\n    a()'), /if _steami_pt\(2\) or \(D\):/);
});

test('step: a condition that starts after its keyword has the line of the keyword', () => {
  assert.deepEqual(sourceEtLignes('if \\\n  a:\n    b()').lignes, [1, 3]);
});

test('step: a line that starts with a string is not a docstring', () => {
  assert.equal(pas('"a", f()'), '_steami_pt(1); "a", f(); _steami_pt(-1)');
});

test('step: observing one line is unchanged', () => {
  assert.equal(marquer('if x: v = 1', [1]), 'if x: _steami_pt(1); v = 1; _steami_pt(-1, v)');
  assert.equal(marquer('"d", 1', [1]), '_steami_pt(1); "d", 1; _steami_pt(-1)');
});

test('step: the variables of each line with an end mark, and the names in their order', () => {
  const marque = marquagePas('b = 0\ndef f(x):\n    z, a = x\n    return z\nf((b, 2))');
  assert.deepEqual(marque.noms, { 1: ['b'], 3: ['z', 'a'] });
  assert.deepEqual(marque.ordre, ['b', 'f', 'x', 'z', 'a']);
  assert.equal(marque.lecture, CODE_VALEURS);
});

test('step: what a return gives goes through a mark that says the function is left', () => {
  const source = 'def f(a):\n    if a:\n        return\n    return(a), 2';
  const marque = marquagePas(source);
  assert.equal(
    marque.source,
    'def f(a):\n    if _steami_pt(2) or (a):\n        _steami_pt(3); return _steami_ptr(3)\n' +
      '    _steami_pt(4); return _steami_ptr(4, ((a), 2))',
  );
  assert.deepEqual(marque.portees, { 2: 1, 3: 1, 4: 1 });
});

test('step: a return of viper code, whose value may be a native integer, is left as it is', () => {
  const source = '@micropython.viper\ndef f() -> int:\n    return 1';
  assert.doesNotMatch(marquagePas(source).source, /_steami_ptr/);
});
