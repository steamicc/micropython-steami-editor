import { TEXTES } from '../textes/fr.mjs';

// Why the index or an example is not there (ErreurExemple), and what to do about it.
// Only a reload of the page gets the code and the files of a deployment; it goes
// through beforeunload and pagehide, which keep the project (useProjet.js).
export function ErreurExemples({ erreur, onReessayer }) {
  return (
    <>
      <p role="alert">{erreur.message}</p>
      <button
        type="button"
        className="bouton bouton-bordure"
        onClick={erreur.recharger ? () => window.location.reload() : onReessayer}
      >
        {erreur.recharger ? TEXTES.rechargerPage : TEXTES.reessayer}
      </button>
    </>
  );
}
