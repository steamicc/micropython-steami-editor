import { useLayoutEffect, useRef, useState } from 'react';
import { texteConsole } from '@steamicc/board-connection/deroulement';
import { EncartErreur } from '../erreurs/EncartErreur.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { Saisie } from './Saisie.jsx';

// Close enough to the end to keep following the output.
const MARGE_PX = 8;

// Output of the program, with its Python error. It follows the end, unless the
// reader scrolled up: the text then stays still (a long output loses its first
// lines, which would slide under the eyes) until the reader comes back down.
// An error that arrives ends this pause: the message under the code says to
// read it here. generation changes when the console is emptied. The text comes
// from above the layout (useCarte): hiding the console unmounts this component.
// saisie: the properties of the line typed for the board. erreur, onVoir: the
// Python error explained (EncartErreur).
export function Console({
  generation,
  enCours,
  onEffacer,
  saisie,
  erreur = null,
  onVoir,
  ...recu
}) {
  const ref = useRef(null);
  // Where the view was: only going up from there pauses it. A panel that gets
  // smaller also leaves the end out of sight, and must not.
  const hauteur = useRef(0);
  const [arret, setArret] = useState(null); // { generation, sortie, traceback }
  // Paused on an error already received, the reader may go up and read again.
  const enPause = arret?.generation === generation && arret.traceback === recu.traceback;
  const fige = enPause ? arret : null;
  // Told while the program runs (an output that repeats itself hides new lines
  // under the same text), then as long as something is out of sight.
  const cache = enPause && (enCours || arret.sortie !== recu.sortie);
  const { sortie, traceback } = fige ?? recu;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || fige) return;
    el.scrollTop = el.scrollHeight;
    hauteur.current = el.scrollTop;
    // The explanation makes the output smaller.
  }, [sortie, traceback, fige, erreur]);
  const vide = !sortie && !traceback;
  return (
    <section className="console" aria-label={TEXTES.console}>
      <div className="console-entete">
        <span className="console-titre">{TEXTES.console}</span>
        <span className="console-note">
          {cache ? TEXTES.consoleEnPause : enCours && TEXTES.consoleProgramme}
        </span>
        <button type="button" className="bouton bouton-discret bouton-petit" onClick={onEffacer}>
          {TEXTES.consoleEffacer}
        </button>
      </div>
      <EncartErreur erreur={erreur} onVoir={onVoir} />
      {/* Named and focusable to scroll with the keyboard; not role="log",
          which would read every line of a talkative program. */}
      <pre
        ref={ref}
        className="console-sortie"
        role="region"
        aria-label={TEXTES.consoleSortie}
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          const enBas = el.scrollHeight - el.scrollTop - el.clientHeight <= MARGE_PX;
          const remonte = el.scrollTop < hauteur.current;
          hauteur.current = el.scrollTop;
          if (enBas) setArret(null);
          else if (remonte && !fige) setArret({ generation, sortie, traceback });
        }}
      >
        {vide && !enCours ? <span className="console-vide">{TEXTES.consoleVide}</span> : sortie}
        {traceback && <span className="console-erreur">{texteConsole(traceback)}</span>}
      </pre>
      <Saisie {...saisie} />
    </section>
  );
}
