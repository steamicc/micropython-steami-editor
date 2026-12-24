import { useSuivi } from './useSuivi.js';

// Whether the program uses the radio, before it runs too. programme: see useCapteursUtilises.js;
// null when nobody could read it: then once it has turned the radio on.
export function useRadioUtilisee(simulateur, programme) {
  const [radio] = useSuivi(simulateur, 'radio');
  // The program that runs may not be the one shown any more.
  const parLaCarte = radio && (!programme || simulateur.etat === 'execution');
  return Boolean(parLaCarte || programme?.radio);
}

// The neighbours are shown for a program that uses the radio, and while a device of the radio only
// is among them. Never without extensions: the board is alone.
export function useVoisinsVisibles(simulateur, programme) {
  const radio = useRadioUtilisee(simulateur, programme);
  const { appareils, extensions } = simulateur;
  const ajoutes = appareils.some((a) => a.place !== 'jacdac');
  return Boolean(extensions && (radio || ajoutes));
}
