import { createContext, useRef, useState } from 'react';
import { ongletVise } from './clavierOnglets.mjs';
import { ONGLETS_BAS } from './preferences.mjs';
import { TEXTES } from '../textes/fr.mjs';

const NOMS = {
  console: TEXTES.ongletConsole,
  courbes: TEXTES.ongletCourbes,
  analyseur: TEXTES.ongletAnalyseur,
};
const idOnglet = (onglet) => `onglet-bas-${onglet}`;
const ID_VOLET = 'volet-bas';

function Agrandir({ agrandi, onAgrandir }) {
  const libelle = agrandi ? TEXTES.panneauBasReduire : TEXTES.panneauBasAgrandir;
  return (
    <button
      type="button"
      className="bouton bouton-bordure bouton-petit bouton-agrandir"
      aria-label={libelle}
      title={libelle}
      onClick={() => onAgrandir(!agrandi)}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 14 14"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        aria-hidden="true"
      >
        <path
          d={
            agrandi
              ? 'M8 1.5V6h4.5M6 12.5V8H1.5M8 6l4.5-4.5M6 8l-4.5 4.5'
              : 'M8.5 1.5h4v4M5.5 12.5h-4v-4M12.5 1.5L8 6M1.5 12.5L6 8'
          }
        />
      </svg>
    </button>
  );
}

// Where the tab shown puts its own tools, on the row of the tabs (an element,
// null outside the panel): the console keeps all its height for the output.
export const OutilsOnglet = createContext(null);

// The bottom panel: the console, the curves and the logic analyser, one tab
// shown at a time. Only
// the active one is mounted; what they show lives above the layout (useCarte),
// so switching loses nothing. Arrow keys move between the tabs (roving
// tabindex, selection follows the focus). agrandi: it has the room of the code too
// (Disposition.jsx).
export function PanneauBas({
  onglet,
  onChoisir,
  agrandi,
  onAgrandir,
  console: laConsole,
  courbes,
  analyseur,
}) {
  const volets = { console: laConsole, courbes, analyseur };
  const liste = useRef(null);
  const [outils, setOutils] = useState(null);

  function surTouche(e) {
    const cible = ongletVise(e.key, ONGLETS_BAS.indexOf(onglet), ONGLETS_BAS.length);
    if (cible === null) return;
    e.preventDefault();
    onChoisir(ONGLETS_BAS[cible]);
    liste.current?.querySelectorAll('[role="tab"]')[cible]?.focus();
  }

  return (
    <section className="panneau-bas">
      <div className="barre-bas">
        <div
          role="tablist"
          aria-label={TEXTES.panneauBasOnglets}
          className="onglets-bas"
          ref={liste}
          onKeyDown={surTouche}
        >
          {ONGLETS_BAS.map((o) => (
            <button
              key={o}
              type="button"
              role="tab"
              id={idOnglet(o)}
              aria-selected={o === onglet}
              aria-controls={ID_VOLET}
              tabIndex={o === onglet ? 0 : -1}
              className="onglet-bas"
              onClick={() => onChoisir(o)}
            >
              {NOMS[o]}
            </button>
          ))}
        </div>
        <div className="outils-bas" ref={setOutils} />
        <Agrandir agrandi={agrandi} onAgrandir={onAgrandir} />
      </div>
      <div role="tabpanel" id={ID_VOLET} aria-labelledby={idOnglet(onglet)} className="volet-bas">
        <OutilsOnglet.Provider value={outils}>{volets[onglet] ?? laConsole}</OutilsOnglet.Provider>
      </div>
    </section>
  );
}
