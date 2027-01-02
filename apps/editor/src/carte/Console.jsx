import { memo, useCallback, useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { texteConsole } from '@steamicc/board-connection/deroulement';
import TexteConsole from '@steamicc/docusaurus-steami/texte-console';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { EncartErreur } from '../erreurs/EncartErreur.jsx';
import { BoutonIcone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { Saisie } from './Saisie.jsx';

// Output of the program, with its Python error. It follows the end, unless the
// reader scrolled up: the text then stays still (a long output loses its first
// lines, which would slide under the eyes) until the reader comes back down.
// The shared terminal owns that behavior and the ANSI/Unicode rendering. An
// error that arrives ends the pause: the message under the code says to read it
// here. generation changes when the console is emptied. The text comes from
// above the layout (useCarte): hiding the console, or showing the curves in its
// place (PanneauBas), unmounts this component.
// saisie: the properties of the line typed for the board, or for the simulated one; null when
// there is none. erreur, onVoir: the Python error explained (EncartErreur).
export const Console = memo(function Console({
  generation,
  enCours,
  onEffacer,
  saisie,
  erreur = null,
  onVoir,
  sortie,
  traceback,
}) {
  const [defilement, setDefilement] = useState({ suivi: true, cache: false });
  const changerEtatDefilement = useCallback(
    (suivant) =>
      setDefilement((avant) =>
        avant.suivi === suivant.suivi && avant.cache === suivant.cache ? avant : suivant,
      ),
    [],
  );
  const vide = !sortie && !traceback;
  const cache = !vide && !defilement.suivi && (enCours || defilement.cache);
  // On the row of the tabs (PanneauBas), not above the output.
  const outils = useContext(OutilsOnglet);
  const entete = (
    <div className="console-entete">
      <span className="console-note">{cache && TEXTES.consoleEnPause}</span>
      <BoutonIcone icone="effacer" nom={TEXTES.consoleEffacerNom} onClick={onEffacer} />
    </div>
  );
  return (
    <div className="console">
      {outils ? createPortal(entete, outils) : entete}
      <EncartErreur erreur={erreur} onVoir={onVoir} />
      {/* Named and focusable to scroll with the keyboard; not role="log",
          which would read every line of a talkative program. */}
      {vide && !enCours ? (
        <div
          className="console-sortie"
          role="region"
          aria-label={TEXTES.consoleSortie}
          tabIndex={0}
        >
          <span className="console-vide">{TEXTES.consoleVide(TEXTES.essayer)}</span>
        </div>
      ) : (
        <TexteConsole
          texte={sortie}
          traceback={traceback ? texteConsole(traceback) : ''}
          generation={generation}
          className="console-sortie"
          ariaLabel={TEXTES.consoleSortie}
          rempli
          onEtatDefilement={changerEtatDefilement}
        />
      )}
      {saisie ? (
        <Saisie {...saisie} />
      ) : (
        <p className="saisie saisie-absente">
          <span className="saisie-invite" aria-hidden="true">
            {'>>>'}
          </span>
          {TEXTES.saisieCarteSeule}
        </p>
      )}
    </div>
  );
});
