import assert from 'node:assert/strict';
import test from 'node:test';
import { fermetures, lire } from './lecture.mjs';

const mots = (texte) => lire(texte).jetons.map((j) => j.texte);
const lignes = (texte) => lire(texte).instructions.map(({ ligne, fin }) => [ligne, fin]);

test('words, numbers, signs, and no comment', () => {
  assert.deepEqual(mots('é2 = 1.5e-3 # (\nx**=a[1:]'), [
    'é2',
    '=',
    '1.5e-3',
    'x',
    '**=',
    'a',
    '[',
    '1',
    ':',
    ']',
  ]);
});

test('strings: quotes, prefix, escape', () => {
  assert.deepEqual(mots(`'a"#(' rb"\\"" ''`), [`'a"#('`, 'rb"\\""', "''"]);
  assert.deepEqual(mots(`f"{d["a"]}{{" x`), ['f"{d["a"]}{{"', 'x']);
  assert.deepEqual(lire(`x = '('\n`).ouverts, []);
});

test('a string without its quote ends with its line', () => {
  const { jetons, texteOuvert } = lire("a = 'b\nc");
  assert.deepEqual(
    jetons.map((j) => [j.texte, !!j.ouvert]),
    [
      ['a', false],
      ['=', false],
      ["'b", true],
      ['c', false],
    ],
  );
  assert.equal(texteOuvert, null);
  assert.equal(lire("a = 'b").texteOuvert.de, 4);
  assert.equal(lire("a = 'b\\").texteOuvert.a, 7);
});

test('triple quotes: several lines, and up to the end of the text', () => {
  assert.deepEqual(lignes('"""a\n\'"b"\n"""\nx'), [
    [1, 3],
    [4, 4],
  ]);
  const { texteOuvert } = lire('x\n"""a\nb');
  assert.deepEqual([texteOuvert.guillemet, texteOuvert.ligne, texteOuvert.fin], ['"""', 2, 3]);
});

test('instructions: brackets and \\ join the lines', () => {
  assert.deepEqual(lignes('x = (1,\n2)\n\ny = 1 + \\\n  2\nz'), [
    [1, 2],
    [4, 5],
    [6, 6],
  ]);
  // Not a bracket that is never closed.
  assert.deepEqual(lignes('f(1\ng(2)'), [
    [1, 1],
    [2, 2],
  ]);
  const { marge, colonne, debut } = lire('x\n \ty').instructions[1];
  assert.deepEqual([marge, colonne, debut], [' \t', 8, 2]);
});

test('nested brackets: those never closed, those that close nothing', () => {
  const { ouverts, enTrop } = lire('f(a[1], {(\n)})}');
  assert.deepEqual(
    ouverts.map((o) => [o.de, o.coupePar?.texte]),
    [],
  );
  assert.deepEqual(
    enTrop.map((j) => j.de),
    [14],
  );
});

test('a bracket cut by the one around it', () => {
  const { ouverts, enTrop } = lire('f(t[0)\n');
  assert.deepEqual(
    ouverts.map((o) => [o.texte, o.coupePar.de]),
    [['[', 5]],
  );
  assert.deepEqual(enTrop, []);
});

test('what closes the brackets', () => {
  assert.equal(fermetures(lire('f([{').ouverts), '}])');
});

test('a row of a table that is never closed is not the whole table', () => {
  const ouverts = (texte) => lire(texte).ouverts.map((o) => o.ligne);
  assert.deepEqual(ouverts('t = [\n  [1, 2],\n  [3, 4\n]\n'), [3]);
  assert.deepEqual(ouverts('t = [\n  [1, 2\n  [3, 4]]\n'), [2]);
  assert.deepEqual(ouverts('t = [\n  [1, 2],\n  [3, 4]\nx = 1\n'), [1]);
  // Odd, but every bracket is closed.
  const { ouverts: aucun, enTrop } = lire('t = [\n  [1,\n  [2]\n],\n  3\n]\n');
  assert.deepEqual([aucun, enTrop], [[], []]);
});

test('a row that is never closed is cut by the next one', () => {
  const [rangee] = lire('t = [\n  {1\n  {2},\n]\n').ouverts;
  assert.deepEqual([rangee.ligne, rangee.coupePar?.texte, rangee.coupePar?.ligne], [2, '{', 3]);
});
