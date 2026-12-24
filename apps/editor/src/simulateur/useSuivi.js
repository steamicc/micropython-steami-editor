import { useEffect, useState } from 'react';

// Looks at simulateur[cle] (broches, stockage) once a frame while a program runs, and
// once more at its end. regarder(): to look again at once. passe(valeur): whether it still
// changes by itself with time, after the program too; the same function at each render.
export function useSuivi(simulateur, cle, passe = null) {
  const [valeur, setValeur] = useState(() => simulateur[cle]);
  const { etat } = simulateur;
  useEffect(() => {
    let id;
    const regarder = () => {
      const vue = simulateur[cle];
      setValeur(vue);
      if (simulateur.etat === 'execution' || passe?.(vue)) id = requestAnimationFrame(regarder);
    };
    regarder();
    return () => cancelAnimationFrame(id);
  }, [simulateur, etat, cle, passe]);
  return [valeur, () => setValeur(simulateur[cle])];
}
