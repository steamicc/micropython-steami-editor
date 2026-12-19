import { useLayoutEffect, useRef } from 'react';
import { ongletVise } from '../disposition/clavierOnglets.mjs';
import { TEXTES } from '../textes/fr.mjs';

export const idOnglet = (nom) => `onglet-code-${nom}`;
// Width of the fade that tells of more tabs on a side (style.css).
const FONDU = 28;

export const ID_VOLET_CODE = 'volet-code';

// Tabs of the project files. Arrow keys move between them (roving tabindex,
// selection follows the focus), Home and End jump to the first and the last.
// They hold on one row that scrolls: the active one is kept in view, and a side with
// more tabs fades. The last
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
      // Out of the fade as well, when the row has room for that.
      const marge = Math.max(0, Math.min(FONDU, (zone.width - onglet.width) / 2));
      const avant = zone.left + marge - onglet.left;
      const apres = onglet.right - (zone.right - marge);
      if (avant > 0) rangee.scrollLeft -= Math.ceil(avant);
      else if (apres > 0) rangee.scrollLeft += Math.ceil(apres);
    };
    const signaler = () => {
      const reste = rangee.scrollWidth - rangee.clientWidth - rangee.scrollLeft;
      rangee.classList.toggle('suite-avant', rangee.scrollLeft > 1);
      rangee.classList.toggle('suite-apres', reste > 1);
    };
    const ajuster = () => {
      montrer();
      signaler();
    };
    ajuster();
    const observateur = new ResizeObserver(ajuster);
    observateur.observe(rangee);
    rangee.addEventListener('scroll', signaler);
    return () => {
      observateur.disconnect();
      rangee.removeEventListener('scroll', signaler);
    };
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
