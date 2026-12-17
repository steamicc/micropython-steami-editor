import { useLayoutEffect, useRef } from 'react';
import { TEXTES } from '../textes/fr.mjs';

export const idOnglet = (nom) => `onglet-code-${nom}`;
export const ID_VOLET_CODE = 'volet-code';

// Tabs of the project files. Arrow keys move between them (roving tabindex,
// selection follows the focus), Home and End jump to the first and the last.
// They hold on one row that scrolls: the active one is kept in view.
export function Onglets({ noms, actif, onChoisir }) {
  const liste = useRef(null);
  const ordre = noms.join('/');

  // Also when the row changes width (a panel resized or hidden). Not
  // scrollIntoView, which may scroll the page too.
  useLayoutEffect(() => {
    const rangee = liste.current;
    const montrer = () => {
      const zone = rangee.getBoundingClientRect();
      const onglet = rangee.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
      if (!onglet) return;
      if (onglet.left < zone.left) rangee.scrollLeft -= Math.ceil(zone.left - onglet.left);
      else if (onglet.right > zone.right) rangee.scrollLeft += Math.ceil(onglet.right - zone.right);
    };
    montrer();
    const observateur = new ResizeObserver(montrer);
    observateur.observe(rangee);
    return () => observateur.disconnect();
  }, [actif, ordre]);

  function surTouche(e) {
    const i = noms.indexOf(actif);
    let cible = null;
    if (e.key === 'ArrowRight') cible = (i + 1) % noms.length;
    else if (e.key === 'ArrowLeft') cible = (i - 1 + noms.length) % noms.length;
    else if (e.key === 'Home') cible = 0;
    else if (e.key === 'End') cible = noms.length - 1;
    if (cible === null) return;
    e.preventDefault();
    onChoisir(noms[cible]);
    liste.current?.querySelectorAll('[role="tab"]')[cible]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={TEXTES.fichiersOuverts}
      className="onglets-code"
      ref={liste}
      onKeyDown={surTouche}
    >
      {noms.map((nom) => (
        <button
          key={nom}
          type="button"
          role="tab"
          id={idOnglet(nom)}
          aria-selected={nom === actif}
          aria-controls={ID_VOLET_CODE}
          tabIndex={nom === actif ? 0 : -1}
          className="onglet-code"
          title={nom}
          onClick={() => onChoisir(nom)}
        >
          {nom}
        </button>
      ))}
    </div>
  );
}
