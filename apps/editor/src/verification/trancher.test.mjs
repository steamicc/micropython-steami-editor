import assert from 'node:assert/strict';
import test from 'node:test';
import { loadMicroPython } from '../../moteur/micropython.mjs';
import { creerCompilateur } from './compilation.mjs';
import { trancher } from './trancher.mjs';

const compiler = creerCompilateur(await loadMicroPython({ stdout() {}, stderr() {} }));
const candidate = { cause: 'ouvert', detail: '(', de: 5, a: 6, ligne: 1 };

test('refused: the cause that was found, with the line of MicroPython', () => {
  assert.deepEqual(trancher("print('a'\nx = 1\n", candidate, compiler), {
    ...candidate,
    ligneMoteur: 2,
  });
});

test('accepted: nothing, whatever was found', () => {
  assert.equal(trancher("x = 1\nprint(t'{x}')\n", candidate, compiler), null);
  assert.equal(trancher('x = 1\n', null, compiler), null);
});

test('accepted with a curly quote, a letter for MicroPython: always a mistake', () => {
  const courbe = (detail, de) => ({ cause: 'guillemetCourbe', detail, de, a: de + 1, ligne: 1 });
  assert.deepEqual(trancher('x = “a”\n', null, compiler), {
    ...courbe('“', 4),
    ligneMoteur: null,
  });
  assert.deepEqual(trancher("print('a', b»)\n", candidate, compiler), {
    ...courbe('»', 12),
    ligneMoteur: null,
  });
  for (const texte of ['# “a”\n', "print('“a”')\n", '"""« a »"""\n'])
    assert.equal(trancher(texte, null, compiler), null);
});

test('refused, and nothing was found: the whole line of MicroPython', () => {
  const general = { cause: 'autre', detail: null };
  assert.deepEqual(trancher('x = 1\ny = 0777  # a\n', null, compiler), {
    ...general,
    ...{ de: 6, a: 19, ligne: 2, ligneMoteur: 2 },
  });
  assert.deepEqual(trancher("print('a' 3)", null, compiler), {
    ...general,
    ...{ de: 0, a: 12, ligne: 1, ligneMoteur: 1 },
  });
  // An empty line.
  const { de, a, ligne } = trancher('if x:\n', null, compiler);
  assert.ok(0 <= de && de <= a && a <= 6 && ligne >= 1);
});

test('a word out of its place, that only MicroPython sees', () => {
  const texte = 'for i in t:\n    def f():\n        break\n';
  const { cause, detail, ligne } = trancher(texte, null, compiler);
  assert.deepEqual([cause, detail, ligne], ['horsBoucle', 'break', 3]);
});

test('mixed tabs that MicroPython accepts do not explain a mistake elsewhere', () => {
  const texte = 'def f():\n    if 1:\n\ta = 1\nz = 0777\n';
  const tabulation = { cause: 'decalageInconnu', detail: 'tabulation', de: 23, a: 24, ligne: 3 };
  const { cause, ligne } = trancher(texte, tabulation, compiler);
  assert.deepEqual([cause, ligne], ['autre', 4]);
  const refuse = 'if 1:\n\ta = 1\n        b = 1\n\t  c = 1\n';
  const vraie = { ...tabulation, de: 28, a: 31, ligne: 4 };
  assert.equal(trancher(refuse, vraie, compiler).detail, 'tabulation');
});

test('the result goes through postMessage', () => {
  const faute = trancher("print('a'\nx = 1\n", null, compiler);
  assert.deepEqual(structuredClone(faute), faute);
});
