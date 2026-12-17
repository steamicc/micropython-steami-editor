import { useLayoutEffect, useRef } from 'react';
import { texteConsole } from '@steamicc/board-connection/deroulement';
import { TEXTES } from '../textes/fr.mjs';

// Close enough to the end to keep following the output.
const MARGE_PX = 8;

// Output of the program, with its Python error. It follows the end, unless the
// reader scrolled up. The text comes from above the layout (useCarte): hiding
// the console unmounts this component.
export function Console({ sortie, traceback, enCours, onEffacer }) {
  const ref = useRef(null);
  const colle = useRef(true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && colle.current) el.scrollTop = el.scrollHeight;
  }, [sortie, traceback]);
  const vide = !sortie && !traceback;
  return (
    <section className="console" aria-label={TEXTES.console}>
      <div className="console-entete">
        <span className="console-titre">{TEXTES.console}</span>
        <span className="console-note">{enCours ? TEXTES.consoleProgramme : ''}</span>
        <button type="button" className="bouton bouton-discret bouton-petit" onClick={onEffacer}>
          {TEXTES.consoleEffacer}
        </button>
      </div>
      {/* Named and focusable to scroll with the keyboard; not role="log",
          which would read every line of a talkative program. */}
      <pre
        ref={ref}
        className="console-sortie"
        role="region"
        aria-label={TEXTES.consoleSortie}
        tabIndex={0}
        onScroll={({ currentTarget: el }) => {
          colle.current = el.scrollHeight - el.scrollTop - el.clientHeight <= MARGE_PX;
        }}
      >
        {vide && !enCours ? <span className="console-vide">{TEXTES.consoleVide}</span> : sortie}
        {traceback && <span className="console-erreur">{texteConsole(traceback)}</span>}
      </pre>
    </section>
  );
}
