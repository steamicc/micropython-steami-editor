import { useEffect, useState } from 'react';

// Looks at simulateur[cle] (broches, stockage) once a frame while a program runs, and
// once more at its end. regarder(): to look again at once.
export function useSuivi(simulateur, cle) {
  const [valeur, setValeur] = useState(() => simulateur[cle]);
  const { etat } = simulateur;
  useEffect(() => {
    let id;
    const regarder = () => {
      setValeur(simulateur[cle]);
      if (simulateur.etat === 'execution') id = requestAnimationFrame(regarder);
    };
    regarder();
    return () => cancelAnimationFrame(id);
  }, [simulateur, etat, cle]);
  return [valeur, () => setValeur(simulateur[cle])];
}
