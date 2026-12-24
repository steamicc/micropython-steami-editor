import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';

// What the simulator is doing, under the code like what the board is doing
// (MessagesCarte, which holds it). onReessayer: runs the program again after a failed loading.
// In mirror (arret given, even null), in the panel of the simulator: only the line that
// tells an error of the simulator alone, the console being that of the board.
export function MessagesSimulateur({ simulateur, onReessayer, arret }) {
  if (arret !== undefined) {
    return (
      <div className="messages-miroir" aria-live="polite">
        {arret && <p>{arret}</p>}
      </div>
    );
  }
  const { etat, fin, probleme, arretPossible, enCommande, attendReponse } = simulateur;
  const echec = probleme?.cause === 'chargement';
  const enCours = etat === 'execution';
  // A line typed in the console says nothing here, as with the board.
  const message =
    (attendReponse && TEXTES.simulateurAttend) ||
    (!enCommande &&
      ((enCours && TEXTES.simulateurEnCours) ||
        (arretPossible && TEXTES.simulateurChargement) ||
        (fin && TEXTES.simulateurFins[fin]))) ||
    null;
  return (
    // Always there: a live region added with its text is not announced.
    <div className="messages-simulateur" aria-live="polite">
      {message && !echec && (
        // That a program runs is seen in the bar, and on the simulated board.
        <p className={enCours && !attendReponse ? 'sr-seul' : 'message-carte message-carte-etat'}>
          {message}
        </p>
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
