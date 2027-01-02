import { memo, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { texteConsole } from '@steamicc/board-connection/deroulement';
import TexteConsole from '@steamicc/docusaurus-steami/texte-console';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { EncartErreur } from '../erreurs/EncartErreur.jsx';
import { BoutonIcone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';
import { Saisie } from './Saisie.jsx';

// Close enough to the end to keep following the output.
const MARGE_PX = 8;

// Output of the program, with its Python error. It follows the end, unless the
// reader scrolled up: the text then stays still (a long output loses its first
// lines, which would slide under the eyes) until the reader comes back down.
// An error that arrives ends this pause: the message under the code says to
// read it here. generation changes when the console is emptied. The text comes
// from above the layout (useCarte): hiding the console, or showing the curves
// in its place (PanneauBas), unmounts this component.
// saisie: the properties of the line typed for the board, or for the simulated one; null when
// there is none. erreur, onVoir: the Python error explained (EncartErreur).
const SENS = { ArrowUp: -1, PageUp: -1, Home: -1, ArrowDown: 1, PageDown: 1, End: 1 };
// The keys held with another one select, change tab…: what scrolls is seen by onScroll.
const sensTouche = ({ key, shiftKey, ctrlKey, altKey, metaKey }) => {
  if (ctrlKey || altKey || metaKey) return 0;
  if (key === ' ') return shiftKey ? -1 : 1;
  return shiftKey ? 0 : (SENS[key] ?? 0);
};
// A gesture that left the end in sight is over after this time.
const GESTE_MS = 300;
const auBas = (el) => el.scrollHeight - el.scrollTop - el.clientHeight <= MARGE_PX;

export const Console = memo(function Console({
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
  // The size at that time: Firefox also goes up by itself when it changes.
  const taille = useRef(0);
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
    taille.current = el.clientHeight;
    // The explanation makes the output smaller.
  }, [sortie, traceback, fige, erreur]);
  useEffect(() => {
    const el = ref.current;
    const observateur = new ResizeObserver(() => {
      if (!fige) el.scrollTop = el.scrollHeight;
      // Made larger until the end is in sight: nothing left to scroll down.
      else if (el.clientHeight !== taille.current && auBas(el)) setArret(null);
      hauteur.current = el.scrollTop;
      taille.current = el.clientHeight;
    });
    observateur.observe(el);
    return () => observateur.disconnect();
  }, [fige]);
  // The gesture itself pauses: where the scroll is smooth (Firefox, Safari), the
  // next line received cancels its first pixels, and the view never goes up. Too
  // small to take the end out of sight, it must not hide what comes next.
  const geste = useRef();
  useEffect(() => () => clearTimeout(geste.current), []);
  const attendreFin = (el) => {
    clearTimeout(geste.current);
    geste.current = setTimeout(() => auBas(el) && setArret(null), GESTE_MS);
  };
  const aller = (el, sens) => {
    if (sens < 0 && el.scrollTop > 0) {
      if (!fige) setArret({ generation, sortie, traceback });
      attendreFin(el);
    } else if (sens > 0 && auBas(el)) setArret(null);
  };
  const vide = !sortie && !traceback;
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
      <pre
        ref={ref}
        className="console-sortie"
        role="region"
        aria-label={TEXTES.consoleSortie}
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          const descend = el.scrollTop > hauteur.current;
          const remonte = el.clientHeight === taille.current && el.scrollTop < hauteur.current;
          hauteur.current = el.scrollTop;
          if (descend && auBas(el)) setArret(null);
          else if (remonte && !auBas(el) && !fige) setArret({ generation, sortie, traceback });
        }}
        onWheel={({ currentTarget: el, deltaY, ctrlKey, shiftKey }) =>
          !ctrlKey && !shiftKey && aller(el, deltaY)
        }
        onKeyDown={(e) => aller(e.currentTarget, sensTouche(e))}
      >
        {vide && !enCours ? (
          <span className="console-vide">{TEXTES.consoleVide(TEXTES.essayer)}</span>
        ) : (
          <TexteConsole texte={sortie} />
        )}
        {traceback && <span className="console-erreur">{texteConsole(traceback)}</span>}
      </pre>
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
