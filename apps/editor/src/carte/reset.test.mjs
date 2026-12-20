import assert from 'node:assert/strict';
import test from 'node:test';
import { creerSession } from '@steamicc/board-connection/deroulement';
import { TEXTES } from '../textes/fr.mjs';
import { surveillerReset } from './reset.mjs';

// A board whose core flag gives, at each read, the next of `lectures`
// (then false); and a clock whose waits end when the test says so.
function preparer(lectures = []) {
  const journal = [];
  const carte = {
    etat: { connectee: true },
    async lireResetCoeur() {
      journal.push('lire');
      return lectures.length ? lectures.shift() : false;
    },
  };
  const attentes = [];
  const attendre = () =>
    new Promise((resoudre) => {
      attentes.push(resoudre);
    });
  const session = creerSession({ planifier: (fn) => fn() });
  const arreter = surveillerReset({ carte, session, attendre });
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
  return { carte, session, journal, attentes, avancer, lancer, arreter };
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
