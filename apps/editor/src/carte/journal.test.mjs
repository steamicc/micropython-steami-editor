import assert from 'node:assert/strict';
import test from 'node:test';
import * as PAQUET from '@steamicc/board-connection/deroulement';
import { LIMITE_LIGNES, creerJournal, sessionAvecJournal } from './journal.mjs';
import { LIMITE_SORTIE, texteConsole } from './journalTexte.mjs';

const { creerSession } = PAQUET;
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

test('very short lines: the journal keeps 2 000 lines, the last ones', () => {
  const journal = creerJournal(direct);
  for (let i = 0; i < 5000; i++) journal.ajouter(`${i % 10}\r\n`);
  const lignes = journal.texte.split('\n');
  assert.equal(lignes.pop(), '');
  assert.equal(lignes.length, LIMITE_LIGNES);
  assert.equal(LIMITE_LIGNES, 2000);
  assert.equal(lignes.at(-1), '9');
  assert.equal(lignes[0], '0');
});

test('the line limit also holds for one large chunk and an unfinished last line', () => {
  const journal = creerJournal({ ...direct, limiteLignes: 3 });
  journal.ajouter('a\nb\nc\nd\nfin');
  assert.equal(journal.texte, 'c\nd\nfin');
  journal.vider();
  journal.ajouter('a\nb\nc\n');
  assert.equal(journal.texte, 'a\nb\nc\n');
  journal.ajouter('\n');
  assert.equal(journal.texte, 'b\nc\n\n');
});

test('the text of an output is that of the package', () => {
  assert.equal(LIMITE_SORTIE, PAQUET.LIMITE_SORTIE);
  for (const texte of ['a\r\nb', 'a\rb\n', '\r\r\n', 'a\n'])
    assert.equal(texteConsole(texte), PAQUET.texteConsole(texte));
});
