// When the page loads what it does not need at once.
import { useEffect, useState } from 'react';

// Data to spare, or a slow network: nothing is loaded ahead.
export function donneesComptees(fenetre = globalThis) {
  const { saveData, effectiveType } = fenetre.navigator.connection ?? {};
  return (
    Boolean(saveData) ||
    ['slow-2g', '2g', '3g'].includes(effectiveType) ||
    fenetre.matchMedia('(prefers-reduced-data: reduce)').matches
  );
}

// A browser that stays busy does not wait longer.
const ATTENTE_MS = 2000;

// true once the page is loaded, pret included, and the browser has nothing more urgent to
// do.
export function useApresOuverture(pret) {
  const [apres, setApres] = useState(false);
  useEffect(() => {
    if (!pret || apres) return undefined;
    let annuler = () => {};
    const attendre = () => {
      if (window.requestIdleCallback) {
        const id = window.requestIdleCallback(() => setApres(true), { timeout: ATTENTE_MS });
        annuler = () => window.cancelIdleCallback(id);
      } else {
        const id = setTimeout(() => setApres(true), 200);
        annuler = () => clearTimeout(id);
      }
    };
    if (document.readyState === 'complete') attendre();
    else window.addEventListener('load', attendre, { once: true });
    return () => {
      window.removeEventListener('load', attendre);
      annuler();
    };
  }, [pret, apres]);
  return apres;
}
