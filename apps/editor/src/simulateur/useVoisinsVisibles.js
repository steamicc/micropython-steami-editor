import { useSuivi } from './useSuivi.js';

// The neighbours are shown for a program that uses the radio, before it runs too, and while a
// device is there. programme: see useCapteursUtilises.js; null when nobody could read it: then
// once the program has turned the radio on. Never without extensions: the board is alone.
export function useVoisinsVisibles(simulateur, programme) {
  const [radio] = useSuivi(simulateur, 'radio');
  const { appareils, extensions } = simulateur;
  // The program that runs may not be the one shown any more.
  const parLaCarte = radio && (!programme || simulateur.etat === 'execution');
  return Boolean(extensions && (parLaCarte || programme?.radio || appareils.length > 0));
}
