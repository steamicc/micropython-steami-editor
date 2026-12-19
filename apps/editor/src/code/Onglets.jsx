import { useLayoutEffect, useRef } from 'react';
import { ongletVise } from '../disposition/clavierOnglets.mjs';
import { TEXTES } from '../textes/fr.mjs';

export const idOnglet = (nom) => `onglet-code-${nom}`;
export const ID_VOLET_CODE = 'volet-code';

// Tabs of the project files. Arrow keys move between them (roving tabindex,
// selection follows the focus), Home and End jump to the first and the last.
// They hold on one row that scrolls: the active one is kept in view. The last
// props: for the files of an example (Apercu.jsx), shown over those of the project.
export function Onglets({
  noms,
  actif,
  onChoisir,
  libelle = TEXTES.fichiersOuverts,
  idOnglet: id = idOnglet,
  idVolet = ID_VOLET_CODE,
}) {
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
    const cible = ongletVise(e.key, noms.indexOf(actif), noms.length);
    if (cible === null) return;
    e.preventDefault();
    onChoisir(noms[cible]);
    liste.current?.querySelectorAll('[role="tab"]')[cible]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={libelle}
      className="onglets-code"
      ref={liste}
      onKeyDown={surTouche}
    >
      {noms.map((nom) => (
        <button
          key={nom}
          type="button"
          role="tab"
          id={id(nom)}
          aria-selected={nom === actif}
          aria-controls={idVolet}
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
