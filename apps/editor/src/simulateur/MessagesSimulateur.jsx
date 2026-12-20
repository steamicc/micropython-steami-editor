import { TEXTES } from '../textes/fr.mjs';

// What the simulator is doing, under the code like what the board is doing
// (MessagesCarte, which holds it). onReessayer: runs the program again after a failed loading.
export function MessagesSimulateur({ simulateur, onReessayer }) {
  const { etat, fin, probleme, arretPossible } = simulateur;
  const echec = probleme?.cause === 'chargement';
  const enCours = etat === 'execution';
  const message =
    (enCours && TEXTES.simulateurEnCours) ||
    (arretPossible && TEXTES.simulateurChargement) ||
    (fin && TEXTES.simulateurFins[fin]) ||
    null;
  return (
    // Always there: a live region added with its text is not announced.
    <div className="messages-simulateur" aria-live="polite">
      {message && !echec && (
        // That a program runs is seen in the bar, and on the simulated board.
        <p className={enCours ? 'sr-seul' : 'message-carte message-carte-etat'}>{message}</p>
      )}
      {echec && (
        <p className="message-carte message-carte-erreur message-carte-fermable">
          <span>{probleme.message}</span>
          <button
            type="button"
            className="bouton bouton-bordure bouton-petit"
            onClick={onReessayer}
          >
            {TEXTES.reessayer}
          </button>
        </p>
      )}
    </div>
  );
}
