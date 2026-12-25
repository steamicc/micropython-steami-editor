import assert from 'node:assert/strict';
import test from 'node:test';
import { creerFiltre } from './messages.mjs';

const MESSAGE = '\x1e{"type": "i2c", "n": 1}\n';
const LU = { type: 'i2c', n: 1 };

// The pieces given one after the other: what each call shows, the end, and the messages.
function filtrer(...morceaux) {
  const messages = [];
  const filtre = creerFiltre((m) => messages.push(m));
  const montres = morceaux.map((m) => filtre.ajouter(m));
  const reste = filtre.finir();
  return { montres, reste, texte: montres.join('') + reste, messages };
}

test('ordinary output comes out at once', () => {
  const { montres, messages } = filtrer('a', ' {"type": 1}\n', 'b');
  assert.deepEqual(montres, ['a', ' {"type": 1}\n', 'b']);
  assert.deepEqual(messages, []);
});

test('a message is taken out of the output', () => {
  const seul = filtrer(MESSAGE);
  assert.equal(seul.texte, '');
  assert.deepEqual(seul.messages, [LU]);
  const colle = filtrer(`a${MESSAGE}b`);
  assert.equal(colle.texte, 'ab');
  assert.deepEqual(colle.messages, [LU]);
  const deux = filtrer(`${MESSAGE}\x1e{"type": "fin"}\r\nc`);
  assert.equal(deux.texte, 'c');
  assert.deepEqual(deux.messages, [LU, { type: 'fin' }]);
});

test('a message cut anywhere between two pieces', () => {
  const tout = `a${MESSAGE.replace('\n', '\r\n')}b`;
  for (let i = 0; i <= tout.length; i++) {
    const { montres, texte, messages } = filtrer(tout.slice(0, i), tout.slice(i));
    assert.equal(texte, 'ab', `cut at ${i}`);
    assert.deepEqual(messages, [LU], `cut at ${i}`);
    if (i > 0) assert.ok(montres[0].startsWith('a'), `'a' is held back, cut at ${i}`);
  }
  const lettres = filtrer(...tout);
  assert.equal(lettres.texte, 'ab');
  assert.deepEqual(lettres.messages, [LU]);
});

test('what is not a message comes out unchanged', () => {
  for (const texte of [
    '\x1eabc\n',
    '\x1e\n',
    '\x1e[1]\n',
    '\x1e{"n": 1}\n',
    '\x1e{"type": 1\n',
    '\x1e{a}\r\nb',
    '\x1e\x1e',
  ]) {
    const { texte: sorti, messages } = filtrer(texte);
    assert.equal(sorti, texte, JSON.stringify(texte));
    assert.deepEqual(messages, []);
  }
  assert.deepEqual(filtrer('\x1eabc').montres, ['\x1eabc']);
});

test('a message right after a lone separator is still read', () => {
  for (const avant of ['\x1e', '\x1e{', '\x1e{"type']) {
    const { texte, messages } = filtrer(`${avant}${MESSAGE}`);
    assert.equal(texte, avant, JSON.stringify(avant));
    assert.deepEqual(messages, [LU]);
  }
});

test('a very long line without an end is not held back', () => {
  const long = `\x1e{"type": "${'x'.repeat(4096)}`;
  assert.deepEqual(filtrer(long).montres, [long]);
  const fini = `${long}"}\n`;
  for (const morceaux of [[fini], [long, '"}\n']]) {
    const { texte, messages } = filtrer(...morceaux);
    assert.equal(texte, fini);
    assert.deepEqual(messages, []);
  }
});

test('the end drops the start of a message and gives any other rest', () => {
  assert.equal(filtrer('a\x1e{"type": "i2c", "d').texte, 'a');
  assert.equal(filtrer('\x1e{"type"').reste, '');
  for (const reste of ['\x1e', '\x1e{', '\x1e{"ty', '\x1e{"n": 1']) {
    assert.equal(filtrer(reste).reste, reste);
  }
  const filtre = creerFiltre(() => {});
  filtre.ajouter('\x1e{');
  assert.equal(filtre.finir(), '\x1e{');
  assert.equal(filtre.finir(), '');
  assert.equal(filtre.ajouter('b'), 'b');
});
