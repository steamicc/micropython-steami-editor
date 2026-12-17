import { useRef } from 'react';
import { TEXTES } from '../textes/fr.mjs';

export const idOnglet = (nom) => `onglet-code-${nom}`;
export const ID_VOLET_CODE = 'volet-code';

// Tabs of the project files. Arrow keys move between them (roving tabindex,
// selection follows the focus), Home and End jump to the first and the last.
export function Onglets({ noms, actif, onChoisir }) {
  const liste = useRef(null);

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
          onClick={() => onChoisir(nom)}
        >
          {nom}
        </button>
      ))}
    </div>
  );
}
