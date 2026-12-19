import { useSyncExternalStore } from 'react';
import { aSaPlace } from './places.mjs';

const abonner = (fn) => {
  window.addEventListener('resize', fn);
  return () => window.removeEventListener('resize', fn);
};

// Whether the window has room for a panel now.
export const aSaPlaceIci = (panneau) => aSaPlace(window.innerWidth, panneau);

const gauche = () => aSaPlaceIci('gauche');
const droite = () => aSaPlaceIci('droite');

// The side panels that have their room, for placer (places.mjs). Two booleans, not
// the width: the editor is drawn again only when one of them changes.
export function useLibres() {
  return {
    gauche: useSyncExternalStore(abonner, gauche),
    droite: useSyncExternalStore(abonner, droite),
  };
}
