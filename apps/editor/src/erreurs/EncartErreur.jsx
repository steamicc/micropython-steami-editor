import { TEXTES } from '../textes/fr.mjs';

// What the Python error means, above the output. erreur: { titre, conseil, lien, action }
// (erreurExpliquee), or null; lien: null when the line is not in the project shown.
// action: { libelle, executer }, another way out, or nothing.
export function EncartErreur({ erreur, onVoir }) {
  return (
    // Always there: a live region added with its text is not announced.
    <div className="console-explication" aria-live="polite">
      {erreur && (
        <div className="erreur-encart" role="group" aria-label={TEXTES.erreurExplication}>
          <div className="erreur-texte">
            <p className="erreur-titre">{erreur.titre}</p>
            <p>{erreur.conseil}</p>
            {erreur.fichierModifie && <p>{TEXTES.erreurFichierModifie(erreur.fichierModifie)}</p>}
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
          {erreur.action && (
            <button
              type="button"
              className="bouton bouton-bordure bouton-petit"
              onClick={erreur.action.executer}
            >
              {erreur.action.libelle}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
