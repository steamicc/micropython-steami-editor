import { memo, useLayoutEffect, useRef } from 'react';
import { ongletVise } from './clavierOnglets.mjs';
import { ONGLETS_GAUCHE } from './preferences.mjs';
import { TEXTES } from '../textes/fr.mjs';

const NOMS = {
  fichiers: TEXTES.ongletFichiers,
  exemples: TEXTES.ongletExemples,
  reference: TEXTES.ongletReference,
};
const idOnglet = (onglet) => `onglet-gauche-${onglet}`;
const ID_VOLET = 'volet-gauche';
// Width of the fade that tells of more tabs on a side (style.css).
const FONDU = 28;

// The left panel: the files, the examples or the reference, with the same tabs as the bottom
// panel (PanneauBas.jsx). Only the active one is mounted; what they show lives
// above the layout.
export const PanneauGauche = memo(function PanneauGauche({
  onglet,
  onChoisir,
  fichiers,
  exemples,
  reference,
}) {
  const volets = { fichiers, exemples, reference };
  const liste = useRef(null);

  // At 200% text scaling or in a narrow panel, keep the active tab in view and fade hidden sides.
  useLayoutEffect(() => {
    const rangee = liste.current;
    const montrer = () => {
      const zone = rangee.getBoundingClientRect();
      const actif = rangee.querySelector('[aria-selected="true"]')?.getBoundingClientRect();
      if (!actif) return;
      const marge = Math.max(0, Math.min(FONDU, (zone.width - actif.width) / 2));
      const avant = zone.left + marge - actif.left;
      const apres = actif.right - (zone.right - marge);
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
  }, [onglet]);

  function surTouche(e) {
    const cible = ongletVise(e.key, ONGLETS_GAUCHE.indexOf(onglet), ONGLETS_GAUCHE.length);
    if (cible === null) return;
    e.preventDefault();
    onChoisir(ONGLETS_GAUCHE[cible]);
    liste.current?.querySelectorAll('[role="tab"]')[cible]?.focus();
  }

  return (
    <aside className="colonne colonne-gauche" aria-label={TEXTES.panneauFichiers}>
      <div
        role="tablist"
        aria-label={TEXTES.panneaux}
        className="onglets"
        ref={liste}
        onKeyDown={surTouche}
      >
        {ONGLETS_GAUCHE.map((o) => (
          <button
            key={o}
            type="button"
            role="tab"
            id={idOnglet(o)}
            aria-selected={o === onglet}
            aria-controls={ID_VOLET}
            tabIndex={o === onglet ? 0 : -1}
            className="onglet"
            onClick={() => onChoisir(o)}
          >
            {NOMS[o]}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={ID_VOLET}
        aria-labelledby={idOnglet(onglet)}
        className={onglet === 'fichiers' ? 'volet' : 'volet volet-exemples'}
      >
        {volets[onglet]}
      </div>
    </aside>
  );
});
