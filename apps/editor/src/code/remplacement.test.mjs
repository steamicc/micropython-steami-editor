import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Text } from '@codemirror/state';
import { deplacer } from './remplacement.mjs';

const texte = (t) => Text.of(t.split('\n'));
const ANCIEN = "x = 1\nprint('a'\ny = 2";
const FAUTE = { cause: 'ouvert', detail: '(', de: 11, a: 12, ligne: 2, ligneMoteur: 3 };
const dans = (nouveau) => deplacer(FAUTE, texte(ANCIEN), texte(nouveau));

test('a change below or above: the mistake keeps its place on its line', () => {
  assert.deepEqual(dans(ANCIEN), FAUTE);
  assert.deepEqual(dans("x = 1\nprint('a'\ny = 23\nz = 4"), FAUTE);
  assert.deepEqual(dans(`# a\n${ANCIEN}`), { ...FAUTE, de: 15, a: 16, ligne: 3, ligneMoteur: 4 });
  assert.deepEqual(dans("print('a'\ny = 2"), { ...FAUTE, de: 5, a: 6, ligne: 1, ligneMoteur: 2 });
});

test('its line changed, or changes on both sides: null', () => {
  for (const nouveau of [
    "x = 1\nprint('a')\ny = 2",
    "x = 1\n print('a'\ny = 2",
    "# a\nx = 1\nprint('a'\ny = 3",
    'x = 1',
    '',
  ])
    assert.equal(dans(nouveau), null, nouveau);
});

// MicroPython counts from line 1: lines removed above never take it lower.
test('the line of MicroPython stays at 1 at least', () => {
  const faute = { ...FAUTE, ligne: 3, ligneMoteur: 2, de: 9, a: 10 };
  const r = deplacer(faute, texte(`a\nb\n${"print('a'"}\ny = 2`), texte("print('a'\ny = 2"));
  assert.equal(r.ligne, 1);
  assert.equal(r.ligneMoteur, 1);
});
