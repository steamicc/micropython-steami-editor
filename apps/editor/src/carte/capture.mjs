// A capture of the logic analyser, run on the board as a task (tache.mjs): the
// script of analyseur/script.mjs prints the samples, which are read here. The
// console is kept (vider: false) and the files of the board stay up to date: a
// capture changes nothing on /flash.
import { ATTENTE_FRONT_S, scriptCapture } from '../analyseur/script.mjs';
import { ErreurCapture, lireCapture } from '../analyseur/lecture.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { lancerTache } from './tache.mjs';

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
        let sortie = '';
        // Arreter sends Ctrl-C through the REPL, which ends the script (it stops
        // its timer and DMA in a finally), even during the wait for the trigger.
        const { erreur: trace, arrete } = await repl.executer(scriptCapture(reglages), {
          interne: true,
          // lireCapture() refuses a capture that is not whole.
          retrouverFin: true,
          surSortie: (texte) => {
            sortie += typeof texte === 'string' ? texte : new TextDecoder().decode(texte);
          },
        });
        if (arrete) return undefined;
        try {
          const capture = lireCapture(sortie + (trace ?? ''), reglages);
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
