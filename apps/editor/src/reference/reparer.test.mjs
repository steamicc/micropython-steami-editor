import assert from 'node:assert/strict';
import test from 'node:test';
import { reparer, toutFerme } from './reparer.mjs';

test('reparer closes what is open at the end of its call, and nothing else', () => {
  const texte = (t) => reparer(t).texte;
  assert.equal(texte('f(a, g(b)\nx = 1'), 'f(a, g(b))\nx = 1');
  assert.equal(texte('f([1, {2 # a (\nx = 1'), 'f([1, {2 }])# a (\nx = 1');
  // After the spaces, where the cursor may be.
  assert.equal(texte('if a ==  # b\n  c'), 'if a ==  :# b\n  c');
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

test('toutFerme: a bracket typed here closes nothing inside', () => {
  for (const t of ['', '440', "'a)'", 'str(3)', '[1, (2)]', "'a', # b\n 3"]) {
    assert.ok(toutFerme(t), t);
  }
  for (const t of ['str(3', '[1', "'abc", "'''abc\n", '3 # a']) assert.ok(!toutFerme(t), t);
});
