import { createContext, useRef, useState } from 'react';
import { ongletVise } from './clavierOnglets.mjs';
import { BoutonIcone } from '../interface/Icone.jsx';
import { TEXTES } from '../textes/fr.mjs';

const NOMS = {
  simulateur: TEXTES.ongletSimulateur,
  console: TEXTES.ongletConsole,
  courbes: TEXTES.ongletCourbes,
  modules: TEXTES.ongletModules,
  analyseur: TEXTES.ongletAnalyseur,
};
const idOnglet = (onglet) => `onglet-bas-${onglet}`;
const ID_VOLET = 'volet-bas';

function Agrandir({ agrandi, onAgrandir }) {
  return (
    <BoutonIcone
      icone={agrandi ? 'retablir' : 'agrandir'}
      nom={agrandi ? TEXTES.panneauBasReduire : TEXTES.panneauBasAgrandir}
      onClick={() => onAgrandir(!agrandi)}
    />
  );
}

// Where the tab shown puts its own tools, on the row of the tabs (an element,
// null outside the panel): the console keeps all its height for the output.
export const OutilsOnglet = createContext(null);

// The bottom panel: the simulator in a narrow window, the console, the curves, the
// Jacdac modules of the board and the logic analyser, one tab shown at a time (onglets: their ids, onglet: that one). Only
// the active one is mounted; what they show lives above the layout (useCarte,
// useSimulateur), so switching loses nothing. Arrow keys move between the tabs (roving
// tabindex, selection follows the focus). agrandi: it has the room of the code too
// (Disposition.jsx).
export function PanneauBas({
  onglets,
  onglet,
  onChoisir,
  agrandi,
  onAgrandir,
  simulateur,
  console: laConsole,
  courbes,
  modules,
  analyseur,
}) {
  const volets = { simulateur, console: laConsole, courbes, modules, analyseur };
  const liste = useRef(null);
  const [outils, setOutils] = useState(null);

  function surTouche(e) {
    const cible = ongletVise(e.key, onglets.indexOf(onglet), onglets.length);
    if (cible === null) return;
    e.preventDefault();
    onChoisir(onglets[cible]);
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
          {onglets.map((o) => (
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
