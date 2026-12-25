import assert from 'node:assert/strict';
import test from 'node:test';
import { EditorState } from '@codemirror/state';
import { extensionObservee, ligneMarquee, poserObservee } from './observee.mjs';

const CODE = 'a = 1\n    v = t.read()\nb = 2\n';

function marque(nom = 'main.py', ligne = 2, doc = CODE) {
  const etat = EditorState.create({ doc, extensions: extensionObservee(nom) });
  return etat.update({ effects: poserObservee.of(ligne) }).state;
}
const apres = (etat, changes) => ligneMarquee(etat.update({ changes }).state);

test('the mark is put on a line, moved and removed', () => {
  const etat = marque();
  assert.equal(ligneMarquee(etat), 2);
  const deplacee = etat.update({ effects: poserObservee.of(3) }).state;
  assert.equal(ligneMarquee(deplacee), 3);
  assert.equal(ligneMarquee(etat.update({ effects: poserObservee.of(null) }).state), null);
  assert.equal(ligneMarquee(marque('main.py', 40)), null);
});

test('it follows its line when text comes above, or around', () => {
  const etat = marque();
  const debut = CODE.indexOf('    v');
  assert.equal(apres(etat, { from: 0, insert: '# x\n\n' }), 4);
  // Enter at the start of the line, and before its first character.
  assert.equal(apres(etat, { from: debut, insert: '\n' }), 3);
  assert.equal(apres(etat, { from: debut + 4, insert: '\n    ' }), 3);
  assert.equal(apres(etat, { from: debut, insert: '    ' }), 2);
  assert.equal(apres(etat, { from: debut + 4, to: debut + 5, insert: 'w' }), 2);
});

test('it goes away with its line', () => {
  const etat = marque();
  const debut = CODE.indexOf('    v');
  const fin = CODE.indexOf('\nb');
  assert.equal(apres(etat, { from: debut, to: fin + 1 }), null);
  assert.equal(apres(etat, { from: debut - 1, to: fin }), null);
  assert.equal(apres(etat, { from: debut + 4, to: fin }), null);
  assert.equal(apres(etat, { from: 0, to: CODE.length }), null);
});

test('only main.py has it', () => {
  assert.equal(ligneMarquee(marque('robot.py')), null);
});
