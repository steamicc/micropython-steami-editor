// What the editor writes in the session (deroulement.mjs, with its own fields,
// journal.mjs) when several fields change together: written here once, so that
// none of them is forgotten at one of the places. What these fields mean is in
// journal.mjs; what they allow, in situation.mjs.

// The messages of the last action are over.
export const oublierMessages = (session) =>
  session.retenir({ message: null, erreur: null, remis: null });

// The errors of the console (the last program, the last line typed) are cleared.
export const effacerErreurs = (session) => session.retenir({ traceback: null, traceConsole: null });

// A board connected again, or changed by « Préparer les cartes »: its state is
// unknown, the next run starts from a reset with a new REPL. The messages of
// the last run are over, and so is « Continuer sans mettre à jour » (another
// board, maybe).
export function oublierCarte(session) {
  session.oublierRepl();
  session.retenir({
    programmeLance: true,
    installationReportee: false,
    message: null,
    erreur: null,
    remis: null,
  });
}

// What was known of the files and of the program of the board, before a flash
// that erases it all, or when the board leaves (journal.mjs).
export const oublierProgramme = (session, autres = {}) =>
  session.retenir({ flash: null, boucle: false, repriseRatee: false, ...autres });

// The program of the board no longer restarts in a loop (boucle.mjs).
export const finirBoucle = (session, autres = {}) =>
  session.retenir({ boucle: false, repriseRatee: false, ...autres });

// The list of the files of the board, if it is shown, may no longer be right:
// the value to write in `flash`.
export const listeAncienne = (flash) => flash && { ...flash, aJour: false };
