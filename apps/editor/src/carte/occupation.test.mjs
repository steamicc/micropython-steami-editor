import assert from 'node:assert/strict';
import test from 'node:test';
import { SESSION_INITIALE } from '@steamicc/board-connection/deroulement';
import { libererEditeur, radioEnLecture } from './occupation.mjs';
import { sessionOccupee } from './situation.mjs';

// A store as the session and the follow-up of the board: etat, abonner.
function magasin(etat) {
  const abonnes = new Set();
  return {
    etat,
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },
    changer(partie) {
      this.etat = { ...this.etat, ...partie };
      for (const fn of [...abonnes]) fn();
    },
    get abonnes() {
      return abonnes.size;
    },
  };
}

const REPOS = SESSION_INITIALE;
const ENVOI = { ...REPOS, etape: 'programme', tache: { type: 'envoi' } };
const PROGRAMME = { ...REPOS, etape: 'programme', tache: null };
const SUIVI_LIBRE = { radioDemandee: false, radio: undefined };
const RADIO_LUE = { radioDemandee: true, radio: null };

function deps({ session = REPOS, suivi = SUIVI_LIBRE, arret = null, delai = 50 } = {}) {
  const s = magasin(session);
  const r = magasin(suivi);
  const arrets = [];
  return {
    s,
    r,
    arrets,
    liberer: () =>
      libererEditeur({
        session: s,
        suivi: r,
        peutArreter: () => s.etat.etape === 'programme' && !s.etat.tache,
        arreter: async () => {
          arrets.push(s.etat.etape);
          arret?.(s);
        },
        delai,
      }),
  };
}

test('the editor holds the board during a send, a question, a run being prepared or a line typed', () => {
  assert.equal(sessionOccupee(REPOS), false);
  assert.equal(sessionOccupee(PROGRAMME), false);
  assert.equal(sessionOccupee(ENVOI), true);
  assert.equal(sessionOccupee({ ...REPOS, etape: 'question' }), true);
  assert.equal(sessionOccupee({ ...REPOS, etape: 'connexion' }), true);
  assert.equal(sessionOccupee({ ...REPOS, saisie: 'ecriture' }), true);
  assert.equal(radioEnLecture({ radioDemandee: true, radio: undefined }), true);
  assert.equal(radioEnLecture(RADIO_LUE), false);
  assert.equal(radioEnLecture(SUIVI_LIBRE), false);
});

test('an editor at rest is left as it is', async () => {
  const d = deps();
  assert.equal(await d.liberer(), true);
  assert.deepEqual(d.arrets, []);
});

test('a send, a file operation or a question of the editor: refused, nothing stopped (final review I-2)', async () => {
  for (const session of [
    ENVOI,
    { ...REPOS, etape: 'programme', tache: { type: 'suppression' } },
    { ...REPOS, etape: 'question' },
  ]) {
    const d = deps({ session });
    assert.equal(await d.liberer(), false);
    assert.deepEqual(d.arrets, []);
  }
});

test('a program of the student: stopped, then the editor at rest', async () => {
  const d = deps({
    session: PROGRAMME,
    arret: (s) => setTimeout(() => s.changer({ etape: 'fini' }), 5),
  });
  assert.equal(await d.liberer(), true);
  assert.deepEqual(d.arrets, ['programme']);
  assert.equal(d.s.abonnes, 0);
  assert.equal(d.r.abonnes, 0);
});

test('a program that does not stop in time: refused', async () => {
  const d = deps({ session: PROGRAMME });
  assert.equal(await d.liberer(), false);
  assert.equal(d.s.abonnes, 0);
});

test('the reading of the radio by the first Essayer ends before anything else (final review I-2)', async () => {
  const d = deps({
    session: PROGRAMME,
    suivi: { radioDemandee: true, radio: undefined },
    arret: (s) => s.changer({ etape: 'fini' }),
  });
  const libere = d.liberer();
  await new Promise((r) => setTimeout(r, 10));
  // Not stopped during the reading.
  assert.deepEqual(d.arrets, []);
  d.r.changer({ radio: null });
  assert.equal(await libere, true);
  assert.deepEqual(d.arrets, ['programme']);
});

test('a reading of the radio that never ends: refused, nothing stopped', async () => {
  const d = deps({ session: PROGRAMME, suivi: { radioDemandee: true, radio: undefined } });
  assert.equal(await d.liberer(), false);
  assert.deepEqual(d.arrets, []);
});
