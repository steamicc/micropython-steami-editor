import { useSyncExternalStore } from 'react';

const abonner = (fn) => {
  window.addEventListener('resize', fn);
  return () => window.removeEventListener('resize', fn);
};

export const largeurFenetre = () => window.innerWidth;

// The width of the window, for placer (places.mjs).
export const useLargeur = () => useSyncExternalStore(abonner, largeurFenetre);
