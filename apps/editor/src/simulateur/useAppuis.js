import { useEffect, useMemo, useRef, useState } from 'react';
import { creerAppuis } from './appuis.mjs';

// Holds buttons for the pointers and the keys, and releases all of them when the window
// loses the focus and when the buttons go away. appuyer(nom), relacher(nom): those of the
// controller (simulateur.mjs), where appuyer() is false for a press that releases the button.
// Gives { appuis, tenus }: creerAppuis(), the names held.
export function useAppuis(appuyer, relacher) {
  const [tenus, setTenus] = useState([]);
  const appuis = useMemo(
    () =>
      creerAppuis({
        appuyer(nom) {
          if (appuyer(nom)) setTenus((noms) => [...noms, nom]);
        },
        relacher(nom) {
          relacher(nom);
          setTenus((noms) => noms.filter((n) => n !== nom));
        },
      }),
    [appuyer, relacher],
  );
  useEffect(() => {
    const cache = () => document.hidden && appuis.toutRelacher();
    window.addEventListener('blur', appuis.toutRelacher);
    document.addEventListener('visibilitychange', cache);
    return () => {
      window.removeEventListener('blur', appuis.toutRelacher);
      document.removeEventListener('visibilitychange', cache);
      appuis.toutRelacher();
    };
  }, [appuis]);
  return { appuis, tenus };
}

const CLAVIER = 'clavier';
const LECTEUR = 'lecteur';
// A press of a screen reader comes as a click alone: as long as a short press of a finger.
const APPUI_MS = 150;

// The handlers of a <button> that holds nom while a pointer presses it, while Space or
// Enter is down on it, or for a short while after a click of a screen reader.
export function useGestes(nom, appuis) {
  const minuterie = useRef();
  useEffect(() => () => clearTimeout(minuterie.current), []);
  const relacher = (e) => appuis.relacher(nom, e.pointerId);
  const surTouche = (e) => {
    if (![' ', 'Enter'].includes(e.key)) return;
    // A shortcut, not a press. A release counts whatever key came meanwhile.
    if (e.type === 'keydown' && (e.ctrlKey || e.altKey || e.metaKey)) return;
    // Neither a click nor a page that scrolls.
    e.preventDefault();
    if (e.type === 'keydown') appuis.appuyer(nom, CLAVIER);
    else appuis.relacher(nom, CLAVIER);
  };
  return {
    onPointerDown(e) {
      if (e.button !== 0) return;
      // A finger would keep the button as long as it touches the screen.
      if (e.target.hasPointerCapture(e.pointerId)) e.target.releasePointerCapture(e.pointerId);
      appuis.appuyer(nom, e.pointerId);
    },
    onPointerUp: relacher,
    onPointerCancel: relacher,
    onPointerLeave: relacher,
    onKeyDown: surTouche,
    onKeyUp: surTouche,
    // Not the pointers: a second finger takes the focus of the first one.
    onBlur: () => appuis.relacher(nom, CLAVIER),
    onClick(e) {
      if (e.detail !== 0) return;
      appuis.appuyer(nom, LECTEUR);
      clearTimeout(minuterie.current);
      minuterie.current = setTimeout(() => appuis.relacher(nom, LECTEUR), APPUI_MS);
    },
  };
}
