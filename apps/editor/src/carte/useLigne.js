// The line typed in the console, and the ones before it. Above the layout, like the output:
// hiding the console unmounts its field.
import { useCallback, useState } from 'react';
import {
  HISTORIQUE_VIDE,
  ajouter,
  descendre,
  monter,
  proposer,
} from '@steamicc/board-connection/historique';
import { nettoyer } from './saisie.mjs';

// proposition: the indentation of the next line of a block, { texte }, or null.
// envoyer(texte, vue): false, or its promise, when the line is refused. The same function at
// each render. onEnvoyer gives a promise: whether the line was taken.
export function useLigne(proposition, envoyer) {
  const [ligne, setLigne] = useState({
    historique: HISTORIQUE_VIDE,
    texte: '',
    proposition: null,
  });
  if (ligne.proposition !== proposition) setLigne(proposer(ligne, proposition));
  const envoyerLigne = useCallback(
    async (texte, vue) => {
      // Emptied at once, not to lose what is typed while it leaves.
      setLigne((l) => ({ ...l, historique: ajouter(l.historique, texte), texte: '' }));
      if (await envoyer(texte, vue)) return true;
      // Refused: it comes back, unless another one was started.
      setLigne((l) => (l.texte === '' ? { ...l, texte } : l));
      return false;
    },
    [envoyer],
  );
  return {
    texte: ligne.texte,
    onTexte: (texte) => setLigne((l) => ({ ...l, texte: nettoyer(texte) })),
    onMonter: () => setLigne((l) => ({ ...l, ...monter(l.historique, l.texte) })),
    onDescendre: () => setLigne((l) => ({ ...l, ...descendre(l.historique, l.texte) })),
    onEnvoyer: (texte) => envoyerLigne(texte, ligne.proposition),
  };
}
