// The board is shared by the editor and « Préparer les cartes » (#preparer):
// one of them at a time. Without DOM nor WebUSB: useCarte.js wires the session
// and the follow-up of the board (radio.mjs) to it.
import { carteOccupee, programmeTourne } from './essai.mjs';

const CARTE_LIBRE = Object.freeze({ occupee: false });

// The editor holds the board: a run being prepared, a question, files on their
// way (Envoyer, the files of the board), a line typed in the console. A program
// that runs is not counted: it can be stopped.
export const sessionOccupee = (etatSession) =>
  carteOccupee({ etatCarte: CARTE_LIBRE, etatSession });

// The first Essayer or Envoyer of the connection reads the radio (radio.mjs).
export const radioEnLecture = (etatSuivi) =>
  Boolean(etatSuivi?.radioDemandee) && etatSuivi.radio === undefined;

// Time left to the editor to leave the board (ms): a reading of the radio ends
// within DELAI_RADIO_MS, a stopped program within a second or two.
export const DELAI_LIBERATION_MS = 5000;

// Waits until libre() is true, told by abonner(fn) (fn called on each change);
// false past delai.
function attendre(libre, abonner, delai) {
  if (libre()) return Promise.resolve(true);
  return new Promise((resoudre) => {
    let desabonner = null;
    let minuterie = null;
    let fini = false;
    const finir = (valeur) => {
      if (fini) return;
      fini = true;
      clearTimeout(minuterie);
      desabonner?.();
      resoudre(valeur);
    };
    desabonner = abonner(() => {
      if (libre()) finir(true);
    });
    minuterie = setTimeout(() => finir(libre()), delai);
    if (fini) desabonner();
  });
}

// Before a preparation: the editor must leave the board. Refused at once (false)
// while it holds it; otherwise a reading of the radio is let finish, the program
// of the student is stopped, and the editor must be at rest within delai.
// session: { etat, abonner }; suivi: { etat, abonner }; peutArreter() and
// arreter(): the Arrêter of the editor.
export async function libererEditeur({
  session,
  suivi,
  peutArreter,
  arreter,
  delai = DELAI_LIBERATION_MS,
}) {
  if (sessionOccupee(session.etat)) return false;
  const abonner = (fn) => {
    const a = session.abonner(fn);
    const b = suivi.abonner(fn);
    return () => {
      a();
      b();
    };
  };
  if (!(await attendre(() => !radioEnLecture(suivi.etat), abonner, delai))) return false;
  if (sessionOccupee(session.etat)) return false;
  if (peutArreter()) await arreter();
  return attendre(
    () =>
      !sessionOccupee(session.etat) &&
      !programmeTourne(session.etat) &&
      !radioEnLecture(suivi.etat),
    abonner,
    delai,
  );
}
