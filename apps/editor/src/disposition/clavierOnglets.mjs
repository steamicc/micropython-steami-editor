// The keyboard of a row of tabs: the arrows go round it, Home and End jump to
// the first and the last. The index of the tab to show, null for another key.
export function ongletVise(touche, actif, nombre) {
  if (touche === 'ArrowRight') return (actif + 1) % nombre;
  if (touche === 'ArrowLeft') return (actif - 1 + nombre) % nombre;
  if (touche === 'Home') return 0;
  if (touche === 'End') return nombre - 1;
  return null;
}
