// What a step by step keeps while its view (PasAPas.jsx) does not show: whether
// the program is said to run, and the orders that wait for its stop. Kept apart
// from PasAPas.jsx so the editor does not pull in the analyser view on startup.
import { useEffect, useRef, useState } from 'react';

// A program that stops again sooner is not said to go on: nothing flickers, nothing is read out
// between two steps.
const DELAI_AVANCE_MS = 300;

// The program runs, and for long enough to say it. Before the first stop, at once.
function useAvance({ arrete, ligne }) {
  const [long, setLong] = useState(false);
  if (long && arrete) setLong(false);
  useEffect(() => {
    if (arrete) return undefined;
    const minuterie = setTimeout(() => setLong(true), DELAI_AVANCE_MS);
    return () => clearTimeout(minuterie);
  }, [arrete]);
  return !arrete && (long || ligne === null);
}

// The orders given while the program cannot take them: « Continuer » is kept for the next stop,
// a pause is said to be asked. A step is not queued.
function useOrdres(pas, { onContinuer, onPause }) {
  // Read only when the program stops: nothing to draw again.
  const voulu = useRef(false);
  const [demandee, setDemandee] = useState(false);
  const arrete = Boolean(pas?.arrete);
  // That run is over, or another one has started: nothing is kept for it.
  const perdu = !pas || pas.ligne === null;
  if (demandee && (arrete || perdu)) setDemandee(false);
  useEffect(() => {
    const garde = voulu.current && arrete;
    if (arrete || perdu) voulu.current = false;
    if (garde) onContinuer();
  }, [arrete, perdu, onContinuer]);
  return {
    demandee,
    onContinuer() {
      if (arrete) onContinuer();
      else voulu.current = true;
    },
    onPause() {
      voulu.current = false;
      setDemandee(true);
      onPause();
    },
  };
}

// pas: simulateur.pas, or null. To call where it outlives the tab of PasAPas,
// which takes what it gives as suivi.
export function useSuiviDuPas(pas, { onContinuer, onPause }) {
  const enPas = pas && !pas.refus ? pas : null;
  const avance = useAvance(enPas ?? { arrete: true, ligne: null });
  return { avance, ...useOrdres(enPas, { onContinuer, onPause }) };
}
