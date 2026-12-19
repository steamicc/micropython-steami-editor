import { useEffect, useRef } from 'react';
import { TEXTES } from '../textes/fr.mjs';

// How long a plain confirmation stays (an error, a link or an action stays
// until it is closed).
const DUREE = 6000;

// A short message under the header: { texte, erreur?, lien?, action?, persistant?,
// libelleFermer? (null: no such button), annonceAilleurs? (another live region says it) }.
export function Avis({ avis, onFermer }) {
  const champ = useRef(null);
  // The parent passes a new callback at each render, and it re-renders at each
  // frame of output: the delay depends on the message only, never on it.
  const fermer = useRef(onFermer);
  useEffect(() => {
    fermer.current = onFermer;
  });

  useEffect(() => {
    if (!avis) return undefined;
    if (avis.lien) {
      // Focus first: Ctrl+C only copies from a field that has it.
      champ.current?.focus();
      champ.current?.select();
    }
    if (avis.erreur || avis.lien || avis.action || avis.persistant) return undefined;
    const minuteur = setTimeout(() => fermer.current(), DUREE);
    return () => clearTimeout(minuteur);
  }, [avis]);

  if (!avis) return null;
  return (
    <div
      className={avis.erreur ? 'avis avis-erreur' : 'avis'}
      role={avis.erreur ? 'alert' : avis.annonceAilleurs ? undefined : 'status'}
    >
      <p>{avis.texte}</p>
      {avis.lien && (
        <input
          ref={champ}
          className="avis-lien"
          readOnly
          aria-label={TEXTES.lienChamp}
          value={avis.lien}
          onFocus={(e) => e.target.select()}
        />
      )}
      {avis.action && (
        <button type="button" className="bouton bouton-bordure" onClick={avis.action.executer}>
          {avis.action.libelle}
        </button>
      )}
      {avis.libelleFermer !== null && (
        <button type="button" className="bouton bouton-bordure" onClick={onFermer}>
          {avis.libelleFermer ?? TEXTES.fermerMessage}
        </button>
      )}
    </div>
  );
}
