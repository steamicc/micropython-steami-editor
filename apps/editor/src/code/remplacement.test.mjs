import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EditorState } from '@codemirror/state';
import { remplacement } from './remplacement.mjs';

test('only what differs is replaced', () => {
  for (const [ancien, nouveau, changement] of [
    ['x = 1\ny = 2', 'x = 1\n# a\ny = 2', { from: 6, to: 6, insert: '# a\n' }],
    ['aaa', 'aa', { from: 2, to: 3, insert: '' }],
    ['aa', 'aaa', { from: 2, to: 2, insert: 'a' }],
    ['', 'abc', { from: 0, to: 0, insert: 'abc' }],
    ['abc', '', { from: 0, to: 3, insert: '' }],
    ['print(1)', 'print(23)', { from: 6, to: 7, insert: '23' }],
  ]) {
    const etat = EditorState.create({ doc: ancien });
    const transaction = remplacement(etat, nouveau);
    assert.deepEqual(transaction.changes, changement);
    assert.equal(etat.update(transaction).state.doc.toString(), nouveau);
  }
});
