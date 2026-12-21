// The Reset button of the board restarts its core, which then runs the main.py
// saved on it; the serial link (DAPLink) survives, and a program started from the
// editor stays "running" for the package, which waits for its end. The serial
// port says nothing of it: the core does, by a flag of its debug unit
// (carte.lireResetCoeur), read while a program is followed: from the stage
// 'programme' on, not while the files of Essayer are written.
// After the reset, the board runs its main.py, which the console shows. When
// its prompt comes (no main.py, or one that ended), nothing runs any more: the
// run ends, as with Arrêter, and says so. When the core restarts again before
// that, main.py resets it (machine.reset()): a loop that the serial port never
// shows, as the board prints nothing after a hardware reset (main.c). The run
// ends, and boucle.mjs takes the board back.
import { arreter as arreterProgramme } from '@steamicc/board-connection/deroulement';
import { TEXTES } from '../textes/fr.mjs';
import { ID_EDITEUR, essaiTourne, programmeEnMarche } from './situation.mjs';
import { BOUCLE_MATERIELLE } from './boucle.mjs';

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
  // Ends the run once the board shows its prompt, unless it ended meanwhile, or
  // the core restarted again: then it is a loop.
  async function attendreInvite(jeton, aInvite, surOctets) {
    let quitter = null;
    let issue = null; // 'invite', 'fin' or 'boucle'
    let signaler = null;
    const fini = new Promise((resoudre) => {
      signaler = resoudre;
    });
    const decider = (quoi) => {
      if (issue) return;
      issue = quoi;
      surOctets(null);
      quitter?.();
      signaler();
    };
    const voir = () => {
      if (!tourne(jeton)) decider('fin');
      else if (aInvite()) decider('invite');
    };
    quitter = session.abonner(voir);
    surOctets(voir);
    voir();
    if (issue) quitter();
    // The flag of the debug unit, read while nothing else decided.
    (async () => {
      while (!issue) {
        await Promise.race([attendre(intervalle), fini]);
        if (issue) return;
        if ((await carte.lireResetCoeur()) === true && tourne(jeton)) decider('boucle');
      }
    })();
    await fini;
    if (issue === 'boucle') {
      const essai = essaiTourne(session.etat);
      session.retenir({ boucle: BOUCLE_MATERIELLE, programmeLance: true, message: null });
      // A send ends on its own (suivi.mjs). Essayer waits for the end of its code,
      // which will never come: another run replaces it, without a word to the board.
      if (essai && session.jeton === jeton) {
        const suivant = session.commencer(ID_EDITEUR, { vider: false });
        session.changer(suivant, { etape: 'fini', message: null, erreur: null });
      }
      return;
    }
    if (issue !== 'invite') return;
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
