// The Reset button of the board restarts its core, which then runs the main.py
// saved on it; the serial link (DAPLink) survives, and a program started from the
// editor stays "running" for the package, which waits for its end. The serial
// port says nothing of it: the core does, by a flag of its debug unit
// (carte.lireResetCoeur), read while a program is followed: from the stage
// 'programme' on, not while the files of Essayer are written.
// After the reset, the board runs its main.py, which the console shows. When
// its prompt comes (no main.py, or one that ended), nothing runs any more: the
// run ends, as with Arrêter, and says so.
import { arreter as arreterProgramme } from '@steamicc/board-connection/deroulement';
import { TEXTES } from '../textes/fr.mjs';
import { programmeEnMarche } from './situation.mjs';

// The prompt of the board at rest, at the end of what it sent.
const INVITE = /\n>>> $/;

export const INTERVALLE_MS = 1000;

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// Follows each program run as long as the page lives. Returns the function that
// stops following.
export function surveillerReset({
  carte,
  session,
  attendre = dormir,
  intervalle = INTERVALLE_MS,
  arreter = arreterProgramme,
}) {
  let suivi = null; // the run followed (its jeton)
  const tourne = (jeton) =>
    session.jeton === jeton && programmeEnMarche(session.etat) && carte.etat.connectee;
  async function suivre(jeton) {
    // The end of what the board sent, from the start of the run: its prompt may
    // come before the reset is seen.
    const decodeur = new TextDecoder();
    let fin = '';
    let reveiller = null;
    const desabonner = carte.ecouterSerie((octets) => {
      fin = (fin + decodeur.decode(octets, { stream: true })).slice(-16);
      reveiller?.();
    });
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
          await attendreInvite(
            jeton,
            () => INVITE.test(fin),
            (fn) => (reveiller = fn),
          );
          break;
        }
      }
    } finally {
      desabonner();
      if (suivi === jeton) suivi = null;
    }
  }
  // Ends the run once the board shows its prompt, unless it ended meanwhile.
  async function attendreInvite(jeton, aInvite, surOctets) {
    const finie = await new Promise((resoudre) => {
      let quitter = null;
      let fait = false;
      const voir = () => {
        if (fait) return;
        if (!tourne(jeton)) resoudre(false);
        else if (aInvite()) resoudre(true);
        else return;
        fait = true;
        surOctets(null);
        quitter?.();
      };
      quitter = session.abonner(voir);
      surOctets(voir);
      voir();
      if (fait) quitter();
    });
    if (!finie) return;
    await arreter({ session });
    if (session.jeton === jeton && session.etat.etape === 'fini' && !session.etat.erreur) {
      session.retenir({ message: TEXTES.resetFini });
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
