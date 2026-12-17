import assert from 'node:assert/strict';
import test from 'node:test';
import {
  HISTORIQUE_VIDE,
  LIMITE_HISTORIQUE,
  ajouter,
  descendre,
  monter,
  proposer,
} from './historique.mjs';

const avec = (...lignes) => lignes.reduce(ajouter, HISTORIQUE_VIDE);

test('up goes back through the lines, and stops at the first one', () => {
  let h = monter(avec('a', 'b'), '');
  assert.equal(h.texte, 'b');
  h = monter(h.historique, h.texte);
  assert.equal(h.texte, 'a');
  h = monter(h.historique, h.texte);
  assert.equal(h.texte, 'a');
});

test('down comes back to what was being typed', () => {
  let h = monter(avec('a', 'b'), 'en cours');
  h = monter(h.historique, h.texte);
  h = descendre(h.historique, h.texte);
  assert.equal(h.texte, 'b');
  h = descendre(h.historique, h.texte);
  assert.equal(h.texte, 'en cours');
  h = descendre(h.historique, h.texte);
  assert.equal(h.texte, 'en cours');
});

test('nothing typed yet: the arrows change nothing', () => {
  assert.equal(monter(HISTORIQUE_VIDE, 'x').texte, 'x');
  assert.equal(descendre(HISTORIQUE_VIDE, 'x').texte, 'x');
});

test('empty lines and repeats are not kept, and the history is bounded', () => {
  assert.deepEqual(avec('a', 'a', '', '  ', 'b').lignes, ['a', 'b']);
  let h = HISTORIQUE_VIDE;
  for (let i = 0; i < LIMITE_HISTORIQUE + 10; i++) h = ajouter(h, `l${i}`);
  assert.equal(h.lignes.length, LIMITE_HISTORIQUE);
  assert.equal(h.lignes.at(-1), `l${LIMITE_HISTORIQUE + 9}`);
});

test('a line sent from the history starts again from the end', () => {
  const h = monter(avec('a', 'b'), '');
  const suite = ajouter(monter(h.historique, h.texte).historique, 'a');
  assert.equal(monter(suite, '').texte, 'a');
  assert.deepEqual(suite.lignes, ['a', 'b', 'a']);
});

test('the indentation proposed comes in the field, and leaves with the block', () => {
  const vide = { historique: HISTORIQUE_VIDE, texte: '', proposition: null };
  const a = { texte: '    ' };
  const propose = proposer(vide, a);
  assert.equal(propose.texte, '    ');
  assert.equal(propose.proposition, a);
  // Ctrl-C, or the end of the block.
  assert.equal(proposer(propose, null).texte, '');
  assert.equal(proposer({ ...propose, texte: '    x = 1' }, null).texte, '    x = 1');
  // Typed before the prompt came.
  assert.equal(proposer({ ...vide, texte: 'x = 1' }, a).texte, '    x = 1');
  assert.equal(proposer({ ...vide, texte: '  x = 1' }, a).texte, '  x = 1');
  assert.equal(proposer({ ...vide, texte: 'a\nb' }, a).texte, 'a\nb');
});
