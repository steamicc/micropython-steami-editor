import assert from 'node:assert/strict';
import test from 'node:test';
import { history, undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { ecrite, parenthesesEcrites, saute } from './parenthese.mjs';

// The program after tone(|) was accepted.
function accepte() {
  const etat = EditorState.create({ doc: 'to', extensions: [parenthesesEcrites, history()] });
  return etat.update({
    changes: { from: 0, to: 2, insert: 'tone()' },
    selection: { anchor: 5 },
    effects: ecrite.of(5),
  }).state;
}
const taper = (etat, texte) => etat.update(etat.replaceSelection(texte)).state;

test('only the parenthesis written by the completion is typed over', () => {
  assert.ok(saute(accepte()));
  assert.ok(saute(taper(accepte(), '440')));
  assert.ok(saute(taper(accepte(), 'str(3)')));
  assert.ok(!saute(taper(accepte(), 'str(3')));
  assert.ok(!saute(taper(accepte(), "'abc")));
  const autre = EditorState.create({ doc: 'f()', selection: { anchor: 2 } });
  assert.ok(!saute(autre));
  assert.ok(!saute(autre.update({ effects: ecrite.of(2) }).state));
});

test('it is forgotten when the cursor leaves the call', () => {
  const sorti = accepte().update({ selection: { anchor: 6 } }).state;
  assert.ok(!saute(sorti.update({ selection: { anchor: 5 } }).state));
  const avant = accepte().update({ selection: { anchor: 2 } }).state;
  assert.ok(!saute(avant.update({ selection: { anchor: 5 } }).state));
  // Moved by what is written above.
  const pousse = accepte().update({ changes: { from: 0, insert: 'x\n' } }).state;
  assert.ok(saute(pousse));
});

test('one call in another', () => {
  let etat = taper(accepte(), 'a');
  const { head } = etat.selection.main;
  etat = etat.update({
    changes: { from: head, insert: 'bs()' },
    selection: { anchor: head + 3 },
    effects: ecrite.of(head + 3),
  }).state;
  assert.equal(etat.doc.toString(), 'tone(abs())');
  assert.ok(saute(etat));
  etat = etat.update({ selection: { anchor: head + 4 } }).state;
  assert.ok(saute(etat));
});

test('undo takes the parenthesis back', () => {
  let etat = accepte();
  undo({ state: etat, dispatch: (tr) => (etat = tr.state) });
  assert.equal(etat.doc.toString(), 'to');
  assert.ok(!saute(etat));
});
