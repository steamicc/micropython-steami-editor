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

// Phase 1 — acquerir: runs scriptCapture on the board.
// `_la` is allocated in board RAM only when the script ends without Ctrl-C,
// Traceback or a protocol refusal (LA:AUCUN_FRONT / LA:ERREUR_DMA / LA:DMA_FIGE).
async function acquerir(repl, reglages, lecture) {
  const { trace, arrete } = await jouer(repl, scriptCapture(reglages), lecture);
  if (arrete) return { etat: 'arrete', memoireAllouee: false, trace };
  if (trace?.includes('Traceback')) return { etat: 'traceback', memoireAllouee: false, trace };
  if (lecture.refus()) return { etat: 'refus', memoireAllouee: false, trace };
  return { etat: 'pret', memoireAllouee: true, trace };
}

// Phase 2 — retransmettre: asks `_la` for any lines lost in a DAPLink overflow.
async function retransmettre(repl, lecture) {
  let vains = 0;
  let manque = lecture.aRedemander();
  while (manque && vains < RENVOIS_VAINS) {
    const { trace, arrete } = await jouer(repl, scriptRenvoi(manque), lecture);
    if (arrete) return { arrete: true };
    if (trace?.includes('Traceback')) return { arrete: false };
    const reste = lecture.aRedemander();
    vains = reste && reste.length === manque.length ? vains + 1 : 0;
    manque = reste;
  }
  return { arrete: false };
}

// Phase 3 — liberer: frees `_la` on the board. A board lost at this point does
// not discard a capture already received (left for the next action to report).
async function liberer(repl) {
  await jouer(repl, SCRIPT_LIBERATION).catch(() => {});
}

// reglages: { broches, frequence, echantillons, declenchement }.
// Gives { fin, valeur, erreur }: valeur is the capture (null when it failed,
// was stopped or never started), erreur the text shown when it failed.
// Transitions are explicit: acquerir -> retransmettre (when needed) -> liberer.
export async function capturer(reglages, dependances, { surPhase = () => {} } = {}) {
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
        surPhase('acquerir');
        const acquisition = await acquerir(repl, reglages, lecture);
        if (acquisition.etat === 'arrete') return undefined;
        if (acquisition.memoireAllouee) {
          let arrete = false;
          try {
            if (lecture.aRedemander()) {
              surPhase('retransmettre');
              ({ arrete } = await retransmettre(repl, lecture));
            }
            if (arrete) return undefined;
          } finally {
            if (!arrete) {
              surPhase('liberer');
              await liberer(repl);
            }
          }
        }
        try {
          const capture = lecture.capture();
          return { valeur: { ...capture, declenchement: reglages.declenchement ?? null } };
        } catch (err) {
          if (!(err instanceof ErreurCapture)) throw err;
          erreur = texteErreur(err, acquisition.trace, reglages);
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
  if (err.code === 'dma' || err.code === 'dma-fige') return TEXTES.analyseurErreurDma;
  if (trace?.includes('MemoryError')) return TEXTES.analyseurMemoire;
  return TEXTES.analyseurEchec;
}
