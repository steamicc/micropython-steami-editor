import assert from 'node:assert/strict';
import test from 'node:test';
import { creerSaisie } from './saisie.mjs';
import { arreterEssai, etatBoutons, signalerPerte } from './essai.mjs';
import { BANNIERE, jusqua, preparerCarte } from './fauxFlash.mjs';
import { TEXTES } from '../textes/fr.mjs';

function preparer(options) {
  const p = preparerCarte(options);
  const saisie = creerSaisie({
    ...p.dependances,
    journal: p.journal,
    attendre: async () => {},
  });
  return { ...p, saisie };
}

test('the first line opens the prompt, then its answer is shown', async () => {
  const { ecrits, emettre, journal, repl, saisie, session } = preparer();
  assert.equal(await saisie.envoyerLigne('1+1'), true);
  assert.deepEqual(repl.journal, ['interrompre']);
  assert.equal(ecrits.join(''), '1+1\r');
  assert.equal(session.etat.saisie, 'commande');
  emettre('1+1\r\n2\r\n>>> ');
  assert.equal(journal.texte, '>>> 1+1\n2\n>>> ');
  assert.equal(session.etat.saisie, 'prete');
  // The prompt is already there for the next one.
  await saisie.envoyerLigne('"é"');
  assert.deepEqual(repl.journal, ['interrompre']);
  assert.equal(ecrits.join(''), '1+1\r"é"\r');
});

test('a block in progress ends at its prompt, indented or not', async () => {
  const { emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('for i in range(3):');
  emettre('for i in range(3):\r\n...     ');
  assert.equal(session.etat.saisie, 'prete');
});

test('a long line goes by small pieces', async () => {
  const { carte, ecrits, saisie } = preparer();
  const tailles = [];
  const { ecrireSerie } = carte;
  carte.ecrireSerie = (o) => {
    tailles.push(o.length);
    return ecrireSerie(o);
  };
  await saisie.envoyerLigne('x'.repeat(100));
  assert.ok(Math.max(...tailles) <= 32);
  assert.equal(ecrits.join(''), `${'x'.repeat(100)}\r`);
});

test('the error of the last program goes above what is typed', async () => {
  const { journal, saisie, session } = preparer();
  journal.ajouter('sortie');
  session.retenir({ traceback: 'Traceback\r\n' });
  await saisie.envoyerLigne('x');
  assert.equal(journal.texte, 'sortie\nTraceback\n>>> ');
  assert.equal(session.etat.traceback, null);
});

test('Ctrl-C interrupts the line that runs', async () => {
  const { ecrits, emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('while True: pass');
  await saisie.interrompre();
  assert.equal(ecrits.at(-1), '\x03');
  emettre('\r\nKeyboardInterrupt: \r\n>>> ');
  assert.equal(session.etat.saisie, 'prete');
});

test('Ctrl-D restarts the board and follows its main.py; Arrêter stops it', async () => {
  const { ecouteurs, journal, repl, saisie, session } = preparer({ sortie: 'tour\r\n' });
  const fin = saisie.redemarrer();
  await jusqua(() => repl.journal.includes('redemarrer'));
  assert.equal(session.etat.etape, 'programme');
  assert.equal(journal.texte, 'tour\n');
  assert.equal(await saisie.envoyerLigne('x'), false);
  assert.equal(await arreterEssai(session, { delai: 0 }), true);
  await fin;
  assert.equal(session.etat.message, 'Programme arrêté.');
  assert.equal(ecouteurs.size, 0);
});

test('Ctrl-D, and main.py ends by itself', async () => {
  const { saisie, session } = preparer({ sortie: BANNIERE });
  await saisie.redemarrer();
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, 'Programme terminé.');
});

test('no answer: said, and the line is not taken', async () => {
  const { ecrits, saisie, session } = preparer({ muette: true });
  assert.equal(await saisie.envoyerLigne('1+1'), false);
  assert.deepEqual(ecrits, []);
  assert.equal(session.etat.erreur, TEXTES.carteSansReponse);
  assert.equal(session.etat.saisie, null);
});

test('nothing is sent without a board, or during a program', async () => {
  const { carte, ecrits, repl, saisie, session } = preparer({ connectee: false });
  assert.equal(await saisie.envoyerLigne('x'), false);
  carte.etat = { ...carte.etat, connectee: true };
  session.retenir({ etape: 'programme' });
  assert.equal(await saisie.envoyerLigne('x'), false);
  await saisie.interrompre();
  await saisie.redemarrer();
  assert.deepEqual([...ecrits, ...repl.journal], []);
});

test('another action ends the typing: its exchanges never reach the console', async () => {
  const { ecouteurs, emettre, journal, saisie, session } = preparer();
  await saisie.envoyerLigne('x');
  const avant = journal.texte;
  session.commencer('editeur', { vider: false });
  emettre('raw REPL; CTRL-B to exit\r\n>');
  assert.equal(journal.texte, avant);
  assert.equal(ecouteurs.size, 0);
  assert.equal(session.etat.saisie, null);
});

test('a line that runs keeps the files away, not Essayer', async () => {
  const { carte, saisie, session } = preparer();
  await saisie.envoyerLigne('while True: pass');
  const b = etatBoutons({ webusb: true, etatCarte: carte.etat, etatSession: session.etat });
  assert.equal(b.fichiers, false);
  assert.equal(b.essayer, true);
  assert.equal(b.saisie, true);
});

test('the board leaves: the typing is over', async () => {
  const { carte, ecouteurs, emettre, saisie, session } = preparer();
  await saisie.envoyerLigne('x');
  carte.etat = { ...carte.etat, connectee: false };
  signalerPerte(session);
  assert.equal(session.etat.saisie, null);
  emettre('reste');
  assert.equal(ecouteurs.size, 0);
});
