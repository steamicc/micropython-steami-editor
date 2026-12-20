import { useLayoutEffect, useRef } from 'react';
import { TEXTES } from '../textes/fr.mjs';
import { CarteSimulee } from './CarteSimulee.jsx';
import { Reglages } from './Reglages.jsx';

// When there is too little height for the board, its view scrolls: the middle first, with
// the buttons and as much of the screen as there is room for.
function useMilieu() {
  const vue = useRef(null);
  useLayoutEffect(() => {
    const { current: e } = vue;
    const observateur = new ResizeObserver(() => {
      e.scrollTop = (e.scrollHeight - e.clientHeight) / 2;
    });
    observateur.observe(e);
    return () => observateur.disconnect();
  }, []);
  return vue;
}

// The simulated board and the settings of its sensors: on the right of the code, or a tab
// of the bottom panel (enBas), which has its own title. avecPhoto: the page is open, the
// photo can be loaded. utilises, ouvert, onOuvrir: see Reglages; utilises is undefined
// until the program has been read. What it shows lives above the layout.
export function PanneauSimulateur({
  simulateur,
  enBas = false,
  avecPhoto,
  utilises,
  ouvert,
  onOuvrir,
}) {
  const vue = useMilieu();
  const { probleme } = simulateur;
  // Not the failure of a loading, told under the code: the next run tries again.
  const absent = probleme && probleme.cause !== 'chargement' ? probleme.message : null;
  return (
    <section className="simulateur" aria-label={TEXTES.ongletSimulateur}>
      {!enBas && (
        <div className="simu-titre">
          <h2>{TEXTES.ongletSimulateur}</h2>
        </div>
      )}
      <div className={`simu-corps ${enBas ? 'simu-corps-bas' : ''}`}>
        <div className="simu-vue" ref={vue}>
          <CarteSimulee simulateur={simulateur} avecPhoto={avecPhoto} actif={!absent} />
        </div>
        <div className="simu-reglages">
          {absent && <p>{absent}</p>}
          {!absent && utilises !== undefined && (
            <Reglages
              simulateur={simulateur}
              utilises={utilises}
              ouvert={ouvert}
              onOuvrir={onOuvrir}
            />
          )}
        </div>
      </div>
    </section>
  );
}
