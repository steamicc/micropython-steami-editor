import assert from 'node:assert/strict';
import test from 'node:test';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { creerJournal, sessionAvecJournal } from './journal.mjs';

const direct = { planifier: (fn) => fn() };

test('the output is added, with plain line ends', () => {
  const journal = creerJournal(direct);
  journal.ajouter('a\r\n');
  journal.ajouter('b\r\n');
  assert.equal(journal.texte, 'a\nb\n');
});

test('a line end cut between two chunks gives a single line', () => {
  const journal = creerJournal(direct);
  journal.ajouter('a\r');
  journal.ajouter('\nb');
  assert.equal(journal.texte, 'a\nb');
});

test('the updates are grouped', () => {
  const attente = [];
  const journal = creerJournal({ planifier: (fn) => attente.push(fn) });
  let appels = 0;
  journal.abonner(() => appels++);
  journal.ajouter('a');
  journal.ajouter('b');
  assert.equal(attente.length, 1);
  assert.equal(journal.texte, '');
  attente[0]();
  assert.equal(journal.texte, 'ab');
  assert.equal(appels, 1);
});

test('cleared while a very long output goes on: the old text never comes back', () => {
  const journal = creerJournal({ ...direct, limite: 20 });
  for (let i = 0; i < 10; i++) journal.ajouter('avant\n');
  journal.vider();
  assert.equal(journal.texte, '');
  for (let i = 0; i < 10; i++) journal.ajouter('apres\n');
  assert.ok(journal.texte.length <= 20);
  assert.ok(!journal.texte.includes('avant'));
  assert.ok(journal.texte.startsWith('apres\n'));
});

test('a run empties the journal, and a replaced run no longer writes in it', () => {
  const journal = creerJournal(direct);
  const base = creerSession(direct);
  const session = sessionAvecJournal(base, journal);
  const premier = session.commencer('editeur');
  session.ajouterSortie(premier, 'un\n');
  assert.equal(journal.texte, 'un\n');
  assert.equal(session.etat.sortie, 'un\n');
  const second = session.commencer('editeur');
  assert.equal(journal.texte, '');
  session.ajouterSortie(premier, 'trop tard\n');
  session.ajouterSortie(second, 'deux\n');
  assert.equal(journal.texte, 'deux\n');
  // The getters follow the real session.
  assert.equal(session.jeton, base.jeton);
  assert.equal(session.etat, base.etat);
});
