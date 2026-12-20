// Where « Essayer » runs the program, and whose output shows (cible.mjs), wired to React.
import { useLayoutEffect, useState } from 'react';
import { cibleInitiale, cibleSuivante } from './cible.mjs';

const suivre = (visee, evenement) => ({ ...visee, etat: cibleSuivante(visee.etat, evenement) });

// visee, onVisee: the state { connectee, etat }, null at first, kept above the views (App).
// possibles: { simulateur, carte }, what this page can do; connectee: whether a board is.
// Gives { cible, montree, viser(cible), lancer() }: a choice of the student, and a run.
export function useCible({ visee, onVisee, possibles, connectee }) {
  const [initiale] = useState(() => ({ connectee, etat: cibleInitiale(possibles, connectee) }));
  // Before the paint: the console of the other one does not show in between.
  useLayoutEffect(() => {
    onVisee((v) => {
      const avant = v ?? initiale;
      if (avant.connectee === connectee) return avant;
      return suivre({ ...avant, connectee }, { type: connectee ? 'branchee' : 'debranchee' });
    });
  }, [connectee, initiale, onVisee]);
  const dire = (evenement) => onVisee((v) => suivre(v ?? initiale, evenement));
  const { cible, montree } = (visee ?? initiale).etat;
  return {
    cible,
    montree,
    viser: (choisie) => dire({ type: 'choisie', cible: choisie }),
    lancer: () => dire({ type: 'lancee' }),
  };
}
