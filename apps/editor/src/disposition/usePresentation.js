// The presentation mode (presentation.mjs) wired to React: its state, its storage and
// what the styles read (data-presentation and --echelle on <html>).
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import {
  basculerPresentation,
  changerEchelle,
  ecrirePresentation,
  echelleMax,
  echelleMin,
  lirePresentation,
} from './presentation.mjs';

// Gives { actif, echelle, min, max, basculer, plus, moins }: min and max tell that the
// scale is at its bound.
export function usePresentation() {
  const [etat, setEtat] = useState(() => lirePresentation());
  useEffect(() => {
    ecrirePresentation(etat);
  }, [etat]);
  // Before the effects of the layout, which measure the page.
  useLayoutEffect(() => {
    const racine = document.documentElement;
    if (etat.actif) {
      racine.dataset.presentation = '';
      racine.style.setProperty('--echelle', String(etat.echelle));
    } else {
      delete racine.dataset.presentation;
      racine.style.removeProperty('--echelle');
    }
    // The other views (#preparer) are not enlarged.
    return () => {
      delete racine.dataset.presentation;
      racine.style.removeProperty('--echelle');
    };
  }, [etat]);
  const basculer = useCallback(() => setEtat(basculerPresentation), []);
  const plus = useCallback(() => setEtat((e) => changerEchelle(e, 1)), []);
  const moins = useCallback(() => setEtat((e) => changerEchelle(e, -1)), []);
  return {
    actif: etat.actif,
    echelle: etat.echelle,
    min: echelleMin(etat),
    max: echelleMax(etat),
    basculer,
    plus,
    moins,
  };
}
