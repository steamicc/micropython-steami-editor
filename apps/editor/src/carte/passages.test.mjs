import assert from 'node:assert/strict';
import test from 'node:test';
import {
  effacerErreurs,
  finirBoucle,
  listeAncienne,
  oublierCarte,
  oublierMessages,
  oublierProgramme,
} from './passages.mjs';

// A session that keeps what is written, and counts the REPLs forgotten.
function session(etat = {}) {
  return {
    etat: { ...etat },
    oublis: 0,
    retenir(partie) {
      this.etat = { ...this.etat, ...partie };
    },
    oublierRepl() {
      this.oublis += 1;
    },
  };
}

test('passages: a board connected again is unknown, its messages and choices are over', () => {
  const s = session({
    programmeLance: false,
    installationReportee: true,
    message: 'm',
    erreur: 'e',
    remis: ['a.py'],
    boucle: true,
  });
  oublierCarte(s);
  assert.equal(s.oublis, 1);
  assert.deepEqual(s.etat, {
    programmeLance: true,
    installationReportee: false,
    message: null,
    erreur: null,
    remis: null,
    boucle: true,
  });
});

test('passages: messages, errors, program and loop, each set as a whole', () => {
  const s = session({ message: 'm', erreur: 'e', remis: ['a'], traceback: 't', traceConsole: 'c' });
  oublierMessages(s);
  assert.deepEqual([s.etat.message, s.etat.erreur, s.etat.remis], [null, null, null]);
  effacerErreurs(s);
  assert.deepEqual([s.etat.traceback, s.etat.traceConsole], [null, null]);
  s.retenir({
    flash: { liste: [], aJour: true },
    boucle: true,
    repriseRatee: true,
    saisie: 'prete',
  });
  oublierProgramme(s, { saisie: null });
  assert.deepEqual(
    [s.etat.flash, s.etat.boucle, s.etat.repriseRatee, s.etat.saisie],
    [null, false, false, null],
  );
  s.retenir({ boucle: true, repriseRatee: true });
  finirBoucle(s, { programmeLance: true });
  assert.deepEqual(
    [s.etat.boucle, s.etat.repriseRatee, s.etat.programmeLance],
    [false, false, true],
  );
});

test('passages: a list of the files becomes old, no list stays none', () => {
  assert.deepEqual(listeAncienne({ liste: ['a'], aJour: true }), { liste: ['a'], aJour: false });
  assert.equal(listeAncienne(null), null);
  assert.equal(listeAncienne(undefined), undefined);
});
