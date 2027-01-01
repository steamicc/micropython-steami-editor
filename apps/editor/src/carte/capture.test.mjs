import assert from 'node:assert/strict';
import test from 'node:test';
import { fausseSortie } from '../analyseur/fausseSortie.mjs';
import { ATTENTE_FRONT_S } from '../analyseur/script.mjs';
import { capturer } from './capture.mjs';
import { listerCarte } from './fichiersCarte.mjs';
import { differee, jusqua, preparerCarte } from './fauxFlash.mjs';
import { arreterEssai } from './essai.mjs';
import { peutArreterEssai } from './situation.mjs';
import { TEXTES } from '../textes/fr.mjs';

const reglages = { broches: ['P1', 'P3'], frequence: 1000, echantillons: 2000 };
// The capture asked for 2000 samples; the board is faked and sends 4.
const VALIDE = fausseSortie({ octets: [0x21, 0x03] });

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

test('a DMA error or stall gets its own message, and broken outputs say it did not work out', async () => {
  for (const sortie of ['LA:ERREUR_DMA 3\r\n', 'LA:DMA_FIGE\r\n']) {
    const phases = [];
    const { dependances, repl } = preparerCarte({ captures: [{ sortie }] });
    const { valeur, erreur } = await capturer(reglages, dependances, {
      surPhase: (p) => phases.push(p),
    });
    assert.equal(valeur, null);
    assert.equal(erreur, TEXTES.analyseurErreurDma);
    assert.deepEqual(phases, ['acquerir']);
    assert.deepEqual(actions(repl), ['capturer']);
  }
  for (const sortie of [fausseSortie({ octets: [0], n: 4 }), '']) {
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

// --- Lines lost in an overflow of the DAPLink ----------------------------------------------------
const octets = Uint8Array.from({ length: 1000 }, (_, i) => (i * 7) & 0xff);
const envoi = (options) => ({ sortie: fausseSortie({ octets, ...options }) });
const premiers = (valeur) => [...valeur.echantillons.slice(478, 484)];
const actions = (repl) => repl.journal.filter((a) => /^(capturer|renvoyer|liberer)/.test(a));

test('the lines that are missing are asked for until all are here, then released', async () => {
  const phases = [];
  const { dependances, repl, session } = preparerCarte({
    captures: [envoi({ lignes: [0, 3] })],
    renvois: [envoi({ lignes: [2], entete: false }), envoi({ lignes: [1, 4] })],
  });
  const { valeur, erreur } = await capturer(reglages, dependances, {
    surPhase: (p) => phases.push(p),
  });
  assert.equal(erreur, null);
  assert.equal(session.etat.erreur, null);
  assert.equal(valeur.echantillons.length, 2000);
  assert.deepEqual(premiers(valeur), [9, 8, 0, 9, 7, 9]);
  assert.deepEqual(phases, ['acquerir', 'retransmettre', 'liberer']);
  assert.deepEqual(actions(repl), [
    'capturer',
    'renvoyer _la([1, 2, 4])',
    'renvoyer _la([1, 4])',
    'liberer',
  ]);
});

test('a whole capture asks for nothing more, and is released', async () => {
  const phases = [];
  const { dependances, repl } = preparerCarte({ captures: [envoi()] });
  assert.notEqual(
    (await capturer(reglages, dependances, { surPhase: (p) => phases.push(p) })).valeur,
    null,
  );
  assert.deepEqual(phases, ['acquerir', 'liberer']);
  assert.deepEqual(actions(repl), ['capturer', 'liberer']);
});

test('given up after three answers in a row that bring nothing, and released', async () => {
  const { dependances, repl } = preparerCarte({
    captures: [envoi({ lignes: [0, 1, 2] })],
    renvois: [{}, {}, envoi({ lignes: [3] }), {}, {}, {}, envoi()],
  });
  const { valeur, erreur } = await capturer(reglages, dependances);
  assert.equal(valeur, null);
  assert.equal(erreur, TEXTES.analyseurEchec);
  assert.equal(actions(repl).filter((a) => a.startsWith('renvoyer')).length, 6);
  assert.equal(actions(repl).at(-1), 'liberer');
});

test('after an error of the board, nothing is asked for again', async () => {
  const erreur = 'Traceback (most recent call last):\r\nMemoryError: \r\n';
  const { dependances, repl } = preparerCarte({ captures: [{ erreur }] });
  assert.equal((await capturer(reglages, dependances)).erreur, TEXTES.analyseurMemoire);
  assert.deepEqual(actions(repl), ['capturer']);
});

test('Arreter while the lines are sent again: nothing more is asked or said', async () => {
  const { dependances, repl } = preparerCarte({
    captures: [envoi({ lignes: [0] })],
    renvois: [{ arrete: true }],
  });
  const { valeur, erreur } = await capturer(reglages, dependances);
  assert.equal(valeur, null);
  assert.equal(erreur, null);
  assert.equal(actions(repl).length, 2);
});

test('a board lost once the capture is here does not lose the capture', async () => {
  const { dependances } = preparerCarte({
    captures: [envoi()],
    avant: async (action) => {
      if (action === 'liberer') throw new Error('unplugged');
    },
  });
  assert.notEqual((await capturer(reglages, dependances)).valeur, null);
});
