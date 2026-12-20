import { useEffect, useRef, useState } from 'react';

// Not at each letter.
const PAUSE_MS = 300;

// The ids of the sensors that the program uses (capteursUtilises.mjs, loaded once the page
// is open: apres). undefined until then, null when that file could not be loaded.
export function useCapteursUtilises(fichiers, apres) {
  const [utilises, setUtilises] = useState(undefined);
  const lire = useRef(null);
  useEffect(() => {
    if (!apres || !fichiers) return undefined;
    let voulu = true;
    const analyser = () => {
      const ids = lire.current(fichiers);
      // The same array: nothing is drawn again.
      setUtilises((avant) => (avant?.join() === ids.join() ? avant : ids));
    };
    if (lire.current) {
      const minuterie = setTimeout(analyser, PAUSE_MS);
      return () => clearTimeout(minuterie);
    }
    import('./capteursUtilises.mjs').then(
      (module) => {
        lire.current = module.capteursUtilises;
        if (voulu) analyser();
      },
      () => voulu && setUtilises(null),
    );
    return () => {
      voulu = false;
    };
  }, [fichiers, apres]);
  return utilises;
}
