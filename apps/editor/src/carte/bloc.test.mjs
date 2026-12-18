import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reculDeNiveau } from './bloc.mjs';

test('Backspace in an indentation takes back to the level before', () => {
  assert.equal(reculDeNiveau('    '), 4);
  assert.equal(reculDeNiveau('        '), 4);
  assert.equal(reculDeNiveau('for i in x:\n    '), 4);
  // Not on a level: to the one just before.
  assert.equal(reculDeNiveau('      '), 2);
  assert.equal(reculDeNiveau('  '), 2);
});

test('anywhere else, Backspace is the one of the browser', () => {
  for (const avant of ['', 'x', '    x', '    x    ', '    \n', '\t']) {
    assert.equal(reculDeNiveau(avant), 0, JSON.stringify(avant));
  }
});
