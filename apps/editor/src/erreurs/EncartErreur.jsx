import { TEXTES } from '../textes/fr.mjs';

// What the Python error means, above the output. erreur: { titre, conseil, lien }
// (erreurExpliquee), or null; lien: null when the line is not in the project shown.
export function EncartErreur({ erreur, onVoir }) {
  return (
    // Always there: a live region added with its text is not announced.
    <div className="console-explication" aria-live="polite">
      {erreur && (
        <div className="erreur-encart" role="group" aria-label={TEXTES.erreurExplication}>
          <div className="erreur-texte">
            <p className="erreur-titre">{erreur.titre}</p>
            <p>{erreur.conseil}</p>
          </div>
          {erreur.lien && (
            <button
              type="button"
              className="bouton bouton-bordure bouton-petit"
              onClick={() => onVoir(erreur.lien)}
            >
              {TEXTES.erreurVoir(erreur.lien.fichier, erreur.lien.ligne)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
