// The text of a value (observation/valeurs.mjs), with the real engine.
import assert from 'node:assert/strict';
import test from 'node:test';
import { CODE_VALEURS } from '../observation/valeurs.mjs';
import { lancer } from './banc.mjs';

// What these expressions give, after the definitions of the program.
async function textes(expressions, avant = '') {
  const appels = expressions.map((e) => `print(_texte(${e}))`).join('\n');
  const { fin, texte } = await lancer(`${CODE_VALEURS}\n${avant}\n${appels}\n`);
  assert.equal(fin, 'normale', texte);
  return texte.trimEnd().split('\n');
}

async function verifier(cas, avant) {
  assert.deepEqual(
    await textes(
      cas.map(([e]) => e),
      avant,
    ),
    cas.map(([, attendu]) => attendu),
  );
}

test('numbers, texts and bytes are given as repr() does', async () => {
  await verifier([
    ['26.4', '26.4'],
    ['-3', '-3'],
    ['True', 'True'],
    ['None', 'None'],
    ["'bonjour'", "'bonjour'"],
    ["b'\\x01A'", "b'\\x01A'"],
    ['1 << 64', '18446744073709551616'],
    ['-(1 << 64)', '-18446744073709551616'],
    ['(1 << 64) + 1', '<int>'],
    ['1 << 5000', '<int>'],
    ['-(1 << 5000)', '<int>'],
  ]);
});

test('a long text is cut, never more than 48 characters', async () => {
  const [texte, octets, court, echappe] = await textes([
    "'x' * 10000",
    'bytes(10000)',
    "'x' * 40",
    "'\\x01' * 20",
  ]);
  assert.equal(texte, `'${'x'.repeat(40)}…`);
  assert.equal(octets, `b'${'\\x00'.repeat(11)}\\…`);
  assert.equal(court, `'${'x'.repeat(40)}'`);
  assert.equal(echappe, `'${'\\x01'.repeat(11)}\\x…`);
  for (const t of [texte, octets, court, echappe]) assert.ok(t.length <= 48, t);
});

test('a tuple or a list: the first eight, one level only', async () => {
  const avant = 'class Robot:\n    pass';
  await verifier(
    [
      ['(1, 2.5)', '(1, 2.5)'],
      ["[1, 'a']", "[1, 'a']"],
      ['(1,)', '(1,)'],
      ['()', '()'],
      ['[]', '[]'],
      ['list(range(8))', '[0, 1, 2, 3, 4, 5, 6, 7]'],
      ['list(range(5000))', '[0, 1, 2, 3, 4, 5, 6, 7, …]'],
      ['tuple(range(9))', '(0, 1, 2, 3, 4, 5, 6, 7, …)'],
      ['[Robot()]', '[<Robot>]'],
      ['[[1]]', '[<list>]'],
      ["((1,), {'a': 1}, bytearray(2))", '(<tuple>, <dict>, <bytearray>)'],
      ['[1 << 5000]', '[<int>]'],
      ['[1000000] * 100', `[${'1000000, '.repeat(5)}1…`],
      ["['x' * 10000] * 100", `['${'x'.repeat(40)}…, 'x…`],
    ],
    avant,
  );
});

test('a dict or a bytearray: its type and its length', async () => {
  await verifier([
    ["{'a': 1}", '<dict, 1>'],
    ['bytearray(4)', '<bytearray, 4>'],
  ]);
});

test('no code of the program runs', async () => {
  const avant = `class Robot:
    def __repr__(self):
        raise ValueError('repr')
    __str__ = __repr__
    def __len__(self):
        print('len')
        return 1
    def __iter__(self):
        print('iter')
        return iter(())
class Compteur(int):
    def __repr__(self):
        print('repr')
        return '0'
class Pile(list):
    def __len__(self):
        print('len')
        return 0
class ${'N'.repeat(60)}:
    pass`;
  await verifier(
    [
      ['Robot()', '<Robot>'],
      ['[Robot()]', '[<Robot>]'],
      ['Compteur(3)', '<Compteur>'],
      ['Pile()', '<Pile>'],
      ['Robot', '<type>'],
      [`${'N'.repeat(60)}()`, `<${'N'.repeat(46)}…`],
    ],
    avant,
  );
});
