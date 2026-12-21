// Where « Essayer » runs the program, and whose output shows (cible.mjs), wired to React.
import { useLayoutEffect, useState } from 'react';
import { cibleInitiale, cibleSuivante } from './cible.mjs';

const suivre = (visee, evenement) => ({ ...visee, etat: cibleSuivante(visee.etat, evenement) });

// visee, onVisee: the state { connectee, etat }, null at first, kept above the views (App).
// possibles: { simulateur, carte }, what this page can do; connectee: whether a board is.
// Gives { cible, viser(cible) }: the target, and a choice of the student.
export function useCible({ visee, onVisee, possibles, connectee }) {
  const [initiale] = useState(() => ({ connectee, etat: cibleInitiale(possibles, connectee) }));
  // Before the paint: the console of the other one does not show in between.
  useLayoutEffect(() => {
    onVisee((v) => {
      const avant = v ?? initiale;
      if (avant.connectee === connectee) return avant;
      // Unplugged: the board stays the target (cible.mjs).
      return connectee
        ? suivre({ ...avant, connectee }, { type: 'branchee' })
        : { ...avant, connectee };
    });
  }, [connectee, initiale, onVisee]);
  const dire = (evenement) => onVisee((v) => suivre(v ?? initiale, evenement));
  const { cible } = (visee ?? initiale).etat;
  return {
    cible,
    viser: (choisie) => dire({ type: 'choisie', cible: choisie }),
  };
}
