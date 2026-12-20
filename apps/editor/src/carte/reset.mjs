// The Reset button of the board restarts its core, which then runs the main.py
// saved on it; the serial link (DAPLink) survives, and a program started from the
// editor stays "running" for the package, which waits for its end. The serial
// port says nothing of it: the core does, by a flag of its debug unit
// (carte.lireResetCoeur), read while a program is followed: from the stage
// 'programme' on, not while the files of Essayer are written.
import { TEXTES } from '../textes/fr.mjs';
import { programmeEnMarche } from './situation.mjs';

export const INTERVALLE_MS = 1000;

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// Follows each program run as long as the page lives. Returns the function that
// stops following.
export function surveillerReset({ carte, session, attendre = dormir, intervalle = INTERVALLE_MS }) {
  let suivi = null; // the run followed (its jeton)
  const tourne = (jeton) =>
    session.jeton === jeton && programmeEnMarche(session.etat) && carte.etat.connectee;
  async function suivre(jeton) {
    try {
      // The flag is sticky: a reset before this run (a flash, another program)
      // is forgotten.
      await carte.lireResetCoeur();
      while (tourne(jeton)) {
        await attendre(intervalle);
        if (!tourne(jeton)) break;
        if ((await carte.lireResetCoeur()) === true && tourne(jeton)) {
          // Its errors are no longer those of the code in the editor.
          session.retenir({ message: TEXTES.resetDetecte, erreur: null, lancement: null });
          break;
        }
      }
    } finally {
      if (suivi === jeton) suivi = null;
    }
  }
  const verifier = () => {
    const { jeton } = session;
    if (suivi === jeton || !tourne(jeton)) return;
    suivi = jeton;
    suivre(jeton);
  };
  return session.abonner(verifier);
}
