import assert from 'node:assert/strict';
import test from 'node:test';
import { differenceTerminal, sortieErreur } from './terminal.mjs';

test('a terminal receives only the text added to a growing journal', () => {
  assert.equal(differenceTerminal('bonjour', 'bonjour monde'), ' monde');
});

test('a bounded journal appends the tail after its beginning is trimmed', () => {
  const ancien = `début\n${'une ligne\n'.repeat(30)}fin`;
  const nouveau = `${'une ligne\n'.repeat(30)}fin\nsuite`;
  assert.equal(differenceTerminal(ancien, nouveau), '\nsuite');
});

test('a replaced journal asks for a complete terminal refresh', () => {
  assert.equal(differenceTerminal('ancienne sortie\n', 'autre sortie\n'), null);
});

test('an error is terminal text with a red, bold style and a reset', () => {
  assert.equal(
    sortieErreur('sortie\n', 'Traceback\n'),
    'sortie\n\u001b[0;1;31mTraceback\n\u001b[0m',
  );
  assert.equal(sortieErreur('sortie\n', ''), 'sortie\n');
});
