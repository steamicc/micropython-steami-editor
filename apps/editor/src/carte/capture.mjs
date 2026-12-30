// A capture of the logic analyser, run on the board as a task (tache.mjs): the
// script of analyseur/script.mjs prints the samples, which are read here. The
// console is kept (vider: false) and the files of the board stay up to date: a
// capture changes nothing on /flash.
import {
  ATTENTE_FRONT_S,
  SCRIPT_LIBERATION,
  scriptCapture,
  scriptRenvoi,
} from '../analyseur/script.mjs';
import { ErreurCapture, creerLecture } from '../analyseur/lecture.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { lancerTache } from './tache.mjs';

// A page that freezes for more than some 40 ms loses lines of the samples (the DAPLink holds 512
// bytes). They are asked for again, and not taken again: the signal would be another one. Given up
// after this many answers in a row that bring no new line.
const RENVOIS_VAINS = 3;

// Runs a script on the board and gives what it prints to `lecture`: { trace, arrete }.
async function jouer(repl, code, lecture) {
  let sortie = '';
  const { erreur: trace, arrete } = await repl.executer(code, {
    interne: true,
    // A capture that is not whole is seen by `lecture`.
    retrouverFin: true,
    surSortie: (texte) => {
      sortie += typeof texte === 'string' ? texte : new TextDecoder().decode(texte);
    },
  });
  lecture?.ajouter(sortie);
  return { trace, arrete };
}

// Asks for the lines that are missing: true when it was stopped meanwhile.
async function completer(repl, lecture) {
  let vains = 0;
  let manque = lecture.aRedemander();
  while (manque && vains < RENVOIS_VAINS) {
    const { trace, arrete } = await jouer(repl, scriptRenvoi(manque), lecture);
    if (arrete) return true;
    if (trace?.includes('Traceback')) return false;
    const reste = lecture.aRedemander();
    vains = reste && reste.length === manque.length ? vains + 1 : 0;
    manque = reste;
  }
  return false;
}

// reglages: { broches, frequence, echantillons, declenchement }.
// Gives { fin, valeur, erreur }: valeur is the capture (null when it failed,
// was stopped or never started), erreur the text shown when it failed.
export async function capturer(reglages, dependances) {
  let erreur = null;
  const { fin, valeur } = await lancerTache(
    {
      type: 'capture',
      vider: false,
      async travail({ repl }) {
        const lecture = creerLecture(reglages);
        // Arreter sends Ctrl-C through the REPL, which ends the script (it stops
        // its timer and DMA in a finally), even during the wait for the trigger.
        // It then resets MicroPython, which gives the memory back.
        const { trace, arrete } = await jouer(repl, scriptCapture(reglages), lecture);
        if (arrete) return undefined;
        // After an error, the board kept no samples.
        if (!trace?.includes('Traceback')) {
          if (await completer(repl, lecture)) return undefined;
          // The capture is here: a board that is lost now is for the next action to say.
          await jouer(repl, SCRIPT_LIBERATION).catch(() => {});
        }
        try {
          const capture = lecture.capture();
          return { valeur: { ...capture, declenchement: reglages.declenchement ?? null } };
        } catch (err) {
          if (!(err instanceof ErreurCapture)) throw err;
          erreur = texteErreur(err, trace, reglages);
          return { erreur, valeur: null };
        }
      },
    },
    dependances,
  );
  return { fin, valeur, erreur };
}

function texteErreur(err, trace, { declenchement }) {
  if (err.code === 'aucun-front') {
    return TEXTES.analyseurAucunFront(declenchement?.broche, ATTENTE_FRONT_S);
  }
  if (trace?.includes('MemoryError')) return TEXTES.analyseurMemoire;
  return TEXTES.analyseurEchec;
}
