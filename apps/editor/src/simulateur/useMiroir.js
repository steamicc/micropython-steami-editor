// The mirror (miroir.mjs), wired to React.
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { creerMiroir } from './miroir.mjs';

// simulateur: always the same object; the others: see placer().
export function useMiroir(simulateur, { presentation, cible, connectee, isolation, ouverte }) {
  const [miroir] = useState(() => creerMiroir(simulateur));
  useSyncExternalStore(miroir.abonner, () => miroir.version);
  // Before the paint: what it says is of the page drawn.
  useLayoutEffect(() => {
    miroir.placer({ presentation, cible, connectee, isolation, ouverte });
  }, [miroir, presentation, cible, connectee, isolation, ouverte]);
  useEffect(() => () => miroir.quitter(), [miroir]);
  return miroir;
}
