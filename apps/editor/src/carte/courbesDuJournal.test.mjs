import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerCourbes } from '@steamicc/board-connection/courbes';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { creerJournal, sessionAvecJournal } from './journal.mjs';

const TRACE = 'Traceback (most recent call last):\r\n  File "<stdin>", line 3\r\nOSError: 110\r\n';

test('only the output of the program reaches the curves', () => {
  const c = creerCourbes({ planifier: (fn) => fn() });
  const journal = creerJournal({ planifier: (fn) => fn() });
  const session = sessionAvecJournal(creerSession({ planifier: (fn) => fn() }), journal, {
    courbes: c,
  });
  const jeton = session.commencer('editeur');
  session.ajouterSortie(jeton, 'x: 1\n');
  session.ajouterSortie(jeton, TRACE);
  session.retirerSortie(jeton, TRACE);
  assert.deepEqual(
    c.etat.graphiques.map((g) => g.nom),
    ['x'],
  );
  // The editor writes the traceback again in the journal: not a curve.
  journal.ajouter(TRACE);
  assert.equal(c.etat.graphiques.length, 1);
  assert.equal(
    journal.texte,
    'x: 1\n' + 'Traceback (most recent call last):\n  File "<stdin>", line 3\nOSError: 110\n',
  );
  session.ajouterSortie(session.commencer('editeur'), 'y: 1\n');
  assert.deepEqual(
    c.etat.graphiques.map((g) => g.nom),
    ['y'],
  );
  // A stale run does not plot.
  session.ajouterSortie(jeton, 'z: 1\n');
  assert.equal(c.etat.graphiques.length, 1);
});
