// What the console shows. It lives above the layout, like the session of the
// board: hiding the console unmounts it, and its text must stay. Kept apart
// from the output of the session, which cannot be cleared while a program runs.
// Its text: journalTexte.mjs.
import { listeAncienne, oublierProgramme } from './passages.mjs';

export { LIMITE_LIGNES, creerJournal } from './journalTexte.mjs';

// The session of the package, whose output also goes to the journal: emptied
// when a run starts, then fed by that run only. Everything else (state, REPL,
// questions) is the session itself, whose state also holds, for the editor:
// - tache: null for a run (Essayer), or { type, programme } for another action
//   (tache.mjs); programme: it is now a program of the board that runs;
// - flash: { liste, aJour }, the files of the board, null when they are not
//   known; aJour: false once something may have changed them;
// - remis: the names of the files of the board put back in place, or null;
// - boucle, reprise, repriseRatee: the program of the board restarts in a loop
//   (boucle.mjs);
// - saisie: what is typed in the console (saisie.mjs); traceConsole: the Python
//   error of its last line, or null;
// - lancement: the last project run on the board (essayerProjet), or null.
// surOubli(): the REPL of a connection is forgotten.
// courbes: the store of the curves (courbes.mjs of @steamicc/board-connection), fed by the output of
// the program only, never by what the editor writes in the journal itself.
export function sessionAvecJournal(session, journal, { surOubli = () => {}, courbes = null } = {}) {
  return Object.create(session, {
    commencer: {
      // vider: false keeps the console, with its error, for an action that
      // prints nothing.
      value(id, { tache = null, vider = true } = {}) {
        const { traceback, traceConsole, flash } = session.etat;
        if (vider) {
          journal.vider();
          courbes?.vider();
        }
        const jeton = session.commencer(id);
        session.retenir({
          installationCoupee: false,
          programmeParti: false,
          tache,
          saisie: null,
          remis: null,
          traceback: vider ? null : traceback,
          traceConsole: vider ? null : traceConsole,
          flash: ['lecture', 'capture'].includes(tache?.type) ? flash : listeAncienne(flash),
        });
        return jeton;
      },
    },
    ajouterSortie: {
      value(jeton, texte) {
        if (jeton === session.jeton) {
          journal.ajouter(texte);
          courbes?.ajouter(texte);
        }
        session.ajouterSortie(jeton, texte);
      },
    },
    retirerSortie: {
      value(jeton, fin) {
        if (jeton === session.jeton) {
          journal.retirerFin(fin);
          courbes?.retirerFin(fin);
        }
      },
    },
    // The board left: what was known of it goes too.
    oublierRepl: {
      value() {
        surOubli();
        session.oublierRepl();
        oublierProgramme(session, { saisie: null });
      },
    },
  });
}
