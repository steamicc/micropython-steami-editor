import assert from 'node:assert/strict';
import test from 'node:test';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { TEXTES } from '../textes/fr.mjs';
import { BOUCLE_MATERIELLE } from './boucle.mjs';
import { surveillerReset } from './reset.mjs';

// A board whose core flag gives, at each read, the next of `lectures`
// (then false); and a clock whose waits end when the test says so.
function preparer(lectures = []) {
  const journal = [];
  const ecouteurs = new Set();
  const carte = {
    etat: { connectee: true },
    async lireResetCoeur() {
      journal.push('lire');
      return lectures.length ? lectures.shift() : false;
    },
    ecouterSerie(fn) {
      ecouteurs.add(fn);
      return () => ecouteurs.delete(fn);
    },
  };
  // What the board sends on its serial port.
  const envoyer = (texte) => {
    for (const fn of [...ecouteurs]) fn(new TextEncoder().encode(texte));
  };
  const attentes = [];
  const attendre = () =>
    new Promise((resoudre) => {
      attentes.push(resoudre);
    });
  const session = creerSession({ planifier: (fn) => fn() });
  // Arrêter, as the package does it once the board answers.
  const arrets = [];
  const arreterProgramme = async ({ session: s }) => {
    arrets.push(s.jeton);
    s.changer(s.jeton, { etape: 'fini', message: 'Programme arrêté.', erreur: null });
    return true;
  };
  const arreter = surveillerReset({ carte, session, attendre, arreter: arreterProgramme });
  const tour = async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };
  const avancer = async () => {
    attentes.shift()?.();
    await tour();
  };
  const lancer = async () => {
    const jeton = session.commencer('editeur');
    session.changer(jeton, { etape: 'programme' });
    await tour();
    return jeton;
  };
  return {
    carte,
    session,
    journal,
    attentes,
    avancer,
    lancer,
    arreter,
    envoyer,
    arrets,
    ecouteurs,
  };
}

test('reset : la première lecture oublie un reset ancien, la suivante le repère', async () => {
  const { session, journal, avancer, lancer, arreter } = preparer([true, false, true]);
  await lancer();
  session.retenir({ lancement: { projet: 'p', fichiers: ['main.py'] } });
  assert.deepEqual(journal, ['lire']);
  assert.equal(session.etat.message, null);
  await avancer();
  assert.equal(session.etat.message ?? null, null);
  await avancer();
  assert.equal(session.etat.message, TEXTES.resetDetecte);
  assert.equal(session.etat.lancement, null);
  assert.equal(session.etat.etape, 'programme');
  // Told once: nothing is read any more for this run.
  assert.deepEqual(journal, ['lire', 'lire', 'lire']);
  arreter();
});

test('reset : rien n’est lu sans programme, ni après sa fin ou sans carte', async () => {
  const { carte, session, journal, attentes, avancer, lancer, arreter } = preparer();
  session.retenir({ message: 'x' });
  assert.deepEqual(journal, []);
  const jeton = await lancer();
  session.changer(jeton, { etape: 'termine' });
  await avancer();
  assert.deepEqual(journal, ['lire']);
  assert.equal(attentes.length, 0);

  const second = await lancer();
  carte.etat.connectee = false;
  await avancer();
  assert.deepEqual(journal, ['lire', 'lire']);
  assert.equal(session.jeton, second);
  arreter();
});

test('reset : rien n’est lu avant l’étape « programme » : bibliothèques, puis fichiers d’Essayer', async () => {
  const { session, journal, avancer, arreter } = preparer();
  const jeton = session.commencer('editeur');
  for (const etape of ['dependances', 'fichiers']) {
    session.changer(jeton, { etape });
    await avancer();
    assert.deepEqual(journal, [], etape);
  }
  // The program itself starts: followed from now on.
  session.changer(jeton, { etape: 'programme' });
  await avancer();
  assert.deepEqual(journal, ['lire']);
  arreter();
});

test('reset : une lecture impossible (null) n’est pas un reset', async () => {
  const { session, avancer, lancer, arreter } = preparer([null, null, null]);
  await lancer();
  await avancer();
  await avancer();
  assert.notEqual(session.etat.message, TEXTES.resetDetecte);
  arreter();
});

const BANNIERE =
  'MPY: soft reboot\r\nMicroPython v1.27.0 on 2026-12-01; STeaMi\r\nType "help()" for more information.\r\n>>> ';

test('reset : la carte revient à son invite (pas de main.py) : l’essai finit, et le dit', async () => {
  const { session, avancer, lancer, arreter, envoyer, arrets, ecouteurs } = preparer([false, true]);
  const jeton = await lancer();
  await avancer();
  // The board restarts, and shows its prompt before the reset is read.
  envoyer(BANNIERE);
  await avancer();
  assert.deepEqual(arrets, [jeton]);
  assert.equal(session.etat.etape, 'fini');
  assert.equal(session.etat.message, TEXTES.resetFini);
  assert.equal(ecouteurs.size, 0);
  arreter();
});

test('reset : un main.py qui tourne après le reset n’arrête pas l’essai, sa fin oui', async () => {
  const { session, avancer, lancer, arreter, envoyer, arrets } = preparer([false, true]);
  const jeton = await lancer();
  await avancer();
  envoyer('MPY: soft reboot\r\nMicroPython v1.27.0\r\ntour 1\r\n');
  await avancer();
  assert.equal(session.etat.message, TEXTES.resetDetecte);
  assert.equal(session.etat.etape, 'programme');
  assert.deepEqual(arrets, []);
  envoyer('tour 2\r\n');
  await avancer();
  assert.deepEqual(arrets, []);
  // main.py ends: the prompt comes.
  envoyer('fin\r\n>>> ');
  await avancer();
  assert.deepEqual(arrets, [jeton]);
  assert.equal(session.etat.message, TEXTES.resetFini);
  arreter();
});

test('reset : stopped by Arrêter before the prompt, nothing more is done', async () => {
  const { session, avancer, lancer, arreter, envoyer, arrets, ecouteurs } = preparer([false, true]);
  const jeton = await lancer();
  await avancer();
  envoyer('MPY: soft reboot\r\ntour 1\r\n');
  await avancer();
  session.changer(jeton, { etape: 'fini', message: 'Programme arrêté.' });
  await avancer();
  envoyer('\r\n>>> ');
  await avancer();
  assert.deepEqual(arrets, []);
  assert.equal(session.etat.message, 'Programme arrêté.');
  assert.equal(ecouteurs.size, 0);
  arreter();
});

test('reset : le cœur redémarre encore avant l’invite : boucle de resets, Essayer finit', async () => {
  const { session, avancer, lancer, arreter, arrets, ecouteurs } = preparer([
    false,
    true,
    false,
    true,
  ]);
  const jeton = await lancer();
  await avancer();
  assert.equal(session.etat.message, TEXTES.resetDetecte);
  // One turn without a reset, then another one: main.py resets the board.
  await avancer();
  assert.equal(session.etat.boucle ?? false, false);
  await avancer();
  assert.equal(session.etat.boucle, BOUCLE_MATERIELLE);
  assert.equal(session.etat.programmeLance, true);
  assert.equal(session.etat.message, null);
  // Nothing is sent to the board: boucle.mjs takes it back when asked.
  assert.deepEqual(arrets, []);
  assert.notEqual(session.jeton, jeton);
  assert.equal(session.etat.etape, 'fini');
  assert.equal(ecouteurs.size, 0);
  arreter();
});

test('reset : boucle de resets pendant un envoi : dite, l’envoi finit de lui-même', async () => {
  const { session, avancer, arreter, arrets } = preparer([false, true, true]);
  const jeton = session.commencer('editeur');
  session.changer(jeton, { etape: 'programme', tache: { type: 'envoi', programme: true } });
  for (let i = 0; i < 3; i++) await avancer();
  assert.equal(session.etat.boucle, BOUCLE_MATERIELLE);
  // suivi.mjs ends the send once boucle is set: the run stays its own.
  assert.equal(session.jeton, jeton);
  assert.deepEqual(arrets, []);
  arreter();
});
