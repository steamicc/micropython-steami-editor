import assert from 'node:assert/strict';
import test from 'node:test';
import { ATTENTE_FRONT_S } from '../analyseur/script.mjs';
import { capturer } from './capture.mjs';
import { listerCarte } from './fichiersCarte.mjs';
import { differee, jusqua, preparerCarte } from './fauxFlash.mjs';
import { arreterEssai } from './essai.mjs';
import { peutArreterEssai } from './situation.mjs';
import { TEXTES } from '../textes/fr.mjs';

const reglages = { broches: ['P1', 'P3'], frequence: 1000, echantillons: 2000 };
// The capture asked for 2000 samples; the board is faked and sends 4.
const VALIDE = 'LA:DEBUT 4 0 0 0\r\nIQAB\r\nLA:FIN\r\n'.replace('IQAB', btoa('\x21\x03'));

test('a valid output gives the capture, and the console is left alone', async () => {
  const { dependances, journal, session } = preparerCarte({ captures: [{ sortie: VALIDE }] });
  journal.ajouter('sortie\n');
  session.retenir({ traceback: 'Traceback' });
  const { fin, valeur, erreur } = await capturer(reglages, dependances);
  assert.notEqual(fin, 'occupe');
  assert.equal(session.etat.etape, 'fini');
  assert.equal(erreur, null);
  assert.deepEqual([...valeur.echantillons], [1, 2, 3, 0]);
  assert.deepEqual(valeur.broches, ['P1', 'P3']);
  assert.equal(valeur.frequence, 1000);
  assert.equal(valeur.declenchement, null);
  assert.equal(journal.texte, 'sortie\n');
  assert.equal(session.etat.traceback, 'Traceback');
  assert.equal(session.etat.erreur, null);
});

test('the files of the board stay up to date after a capture', async () => {
  const { dependances, session } = preparerCarte({
    fichiers: { 'main.py': 'a' },
    captures: [{ sortie: VALIDE }],
  });
  await listerCarte(dependances);
  await capturer(reglages, dependances);
  assert.equal(session.etat.flash.aJour, true);
});

test('no edge on the trigger pin: the message names the pin and the wait', async () => {
  const { dependances, session } = preparerCarte({
    captures: [{ sortie: 'LA:AUCUN_FRONT\r\n' }],
  });
  const declenchement = { broche: 'P1', niveau: 1 };
  const { valeur, erreur } = await capturer({ ...reglages, declenchement }, dependances);
  const texte = TEXTES.analyseurAucunFront('P1', ATTENTE_FRONT_S);
  assert.equal(valeur, null);
  assert.equal(erreur, texte);
  assert.equal(session.etat.erreur, texte);
});

test('a MemoryError says the memory is too small', async () => {
  const { dependances, session } = preparerCarte({
    captures: [{ erreur: 'Traceback (most recent call last):\r\nMemoryError: \r\n' }],
  });
  const { erreur } = await capturer(reglages, dependances);
  assert.equal(erreur, TEXTES.analyseurMemoire);
  assert.equal(session.etat.erreur, TEXTES.analyseurMemoire);
  // A failed capture must not set the traceback: the panel would flip to the Console.
  assert.equal(session.etat.traceback, null);
});

test('a DMA error or any other broken output says it did not work out', async () => {
  for (const sortie of ['LA:ERREUR_DMA 3\r\n', 'LA:DEBUT 4 0 0 0\r\nAA==\r\n', '']) {
    const { dependances } = preparerCarte({ captures: [{ sortie }] });
    const { valeur, erreur } = await capturer(reglages, dependances);
    assert.equal(valeur, null);
    assert.equal(erreur, TEXTES.analyseurEchec);
  }
  const { dependances } = preparerCarte({
    captures: [{ erreur: 'Traceback (most recent call last):\r\nOSError: 5\r\n' }],
  });
  assert.equal((await capturer(reglages, dependances)).erreur, TEXTES.analyseurEchec);
});

test('a busy board is not touched', async () => {
  const { dependances, repl, session } = preparerCarte({ captures: [{ sortie: VALIDE }] });
  session.commencer('editeur'); // an action holds the board
  const resultat = await capturer(reglages, dependances);
  assert.equal(resultat.fin, 'occupe');
  assert.equal(resultat.valeur, null);
  assert.equal(resultat.erreur, null);
  assert.deepEqual(repl.journal, []);
});

test('Arreter reaches a capture that waits: nothing is kept, nothing is said', async () => {
  const attente = differee();
  let enCours = false;
  const { dependances, repl, session } = preparerCarte({
    captures: [{ arrete: true }],
    avant: async (action) => {
      if (action !== 'capturer') return;
      enCours = true;
      await attente.promesse;
    },
  });
  const promesse = capturer(reglages, dependances);
  await jusqua(() => enCours);
  assert.equal(peutArreterEssai(session), true);
  await arreterEssai(session);
  assert.ok(repl.journal.includes('arreter'));
  attente.resoudre();
  const { valeur, erreur } = await promesse;
  assert.equal(valeur, null);
  assert.equal(erreur, null);
});

test('a second capture while one runs is refused', async () => {
  const attente = differee();
  let enCours = false;
  const { dependances, session } = preparerCarte({
    captures: [{ sortie: VALIDE }],
    avant: async (action) => {
      if (action !== 'capturer') return;
      enCours = true;
      await attente.promesse;
    },
  });
  const premiere = capturer(reglages, dependances);
  await jusqua(() => enCours);
  const seconde = await capturer(reglages, dependances);
  assert.equal(seconde.fin, 'occupe');
  attente.resoudre();
  assert.notEqual((await premiere).valeur, null);
  assert.equal(session.etat.erreur, null);
});
