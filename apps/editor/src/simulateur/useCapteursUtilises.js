import { useEffect, useRef, useState } from 'react';

// Not at each letter.
const PAUSE_MS = 300;

// What the simulator shows for the program (capteursUtilises.mjs, loaded once the page is open:
// apres): { projet (its id), fichiers (those read), capteurs (the ids of the sensors that it uses), radio (it
// uses the radio), jacdac, fichierUsb (it uses them), noms (what it names, for the devices that it needs) }. undefined
// until then, null when that file could not be loaded.
export function useCapteursUtilises({ id: projet, fichiers }, apres) {
  const [programme, setProgramme] = useState(undefined);
  const lire = useRef(null);
  useEffect(() => {
    if (!apres || !fichiers) return undefined;
    let voulu = true;
    const analyser = () => setProgramme({ projet, fichiers, ...lire.current(fichiers) });
    if (lire.current) {
      const minuterie = setTimeout(analyser, PAUSE_MS);
      return () => clearTimeout(minuterie);
    }
    import('./capteursUtilises.mjs').then(
      (module) => {
        lire.current = module.lireProgramme;
        if (voulu) analyser();
      },
      () => voulu && setProgramme(null),
    );
    return () => {
      voulu = false;
    };
  }, [projet, fichiers, apres]);
  return programme;
}
