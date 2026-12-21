import { useSyncExternalStore } from 'react';
import { aSaPlace } from './places.mjs';

const abonner = (fn) => {
  window.addEventListener('resize', fn);
  return () => window.removeEventListener('resize', fn);
};

// Whether the window has room for a panel now.
const aSaPlaceIci = (panneau, presentation) =>
  aSaPlace(window.innerWidth, panneau, { presentation });

// The side panels that have their room, for placer (places.mjs). Two booleans, not
// the width: the editor is drawn again only when one of them changes.
export function useLibres({ presentation = false } = {}) {
  return {
    gauche: useSyncExternalStore(abonner, () => aSaPlaceIci('gauche', presentation)),
    droite: useSyncExternalStore(abonner, () => aSaPlaceIci('droite', presentation)),
  };
}
