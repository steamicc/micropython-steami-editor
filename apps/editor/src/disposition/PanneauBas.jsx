import { createContext, useRef, useState } from 'react';
import { ONGLETS_BAS } from './preferences.mjs';
import { TEXTES } from '../textes/fr.mjs';

const NOMS = {
  console: TEXTES.ongletConsole,
  courbes: TEXTES.ongletCourbes,
  analyseur: TEXTES.ongletAnalyseur,
};
const idOnglet = (onglet) => `onglet-bas-${onglet}`;
const ID_VOLET = 'volet-bas';

// Where the tab shown puts its own tools, on the row of the tabs (an element,
// null outside the panel): the console keeps all its height for the output.
export const OutilsOnglet = createContext(null);

// The bottom panel: the console, the curves and the logic analyser, one tab
// shown at a time. Only
// the active one is mounted; what they show lives above the layout (useCarte),
// so switching loses nothing. Arrow keys move between the tabs (roving
// tabindex, selection follows the focus).
export function PanneauBas({ onglet, onChoisir, console: laConsole, courbes, analyseur }) {
  const volets = { console: laConsole, courbes, analyseur };
  const liste = useRef(null);
  const [outils, setOutils] = useState(null);

  function surTouche(e) {
    const i = ONGLETS_BAS.indexOf(onglet);
    const n = ONGLETS_BAS.length;
    let cible = null;
    if (e.key === 'ArrowRight') cible = (i + 1) % n;
    else if (e.key === 'ArrowLeft') cible = (i - 1 + n) % n;
    else if (e.key === 'Home') cible = 0;
    else if (e.key === 'End') cible = n - 1;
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
      </div>
      <div role="tabpanel" id={ID_VOLET} aria-labelledby={idOnglet(onglet)} className="volet-bas">
        <OutilsOnglet.Provider value={outils}>{volets[onglet] ?? laConsole}</OutilsOnglet.Provider>
      </div>
    </section>
  );
}
