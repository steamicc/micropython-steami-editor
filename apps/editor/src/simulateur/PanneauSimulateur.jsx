import { useContext, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { BoutonIcone } from '../interface/Icone.jsx';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { AppareilsVoisins } from './AppareilsVoisins.jsx';
import { CarteSimulee } from './CarteSimulee.jsx';
import { MessagesSimulateur } from './MessagesSimulateur.jsx';
import { PanneauModules } from './PanneauModules.jsx';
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

// The sound of the buzzer, muted at each opening of the page.
function BoutonSon({ simulateur }) {
  const { sonActif } = simulateur;
  return (
    <BoutonIcone
      icone={sonActif ? 'son' : 'sonCoupe'}
      nom={sonActif ? TEXTES.simulateurCouperSon : TEXTES.simulateurActiverSon}
      onClick={sonActif ? simulateur.couperSon : simulateur.activerSon}
    />
  );
}

// The simulated board and the settings of its sensors: on the right of the code, or a tab
// of the bottom panel (enBas), which has its own title. avecPhoto: the page is open, the
// photo can be loaded. programme, ouvert, onOuvrir: see Reglages; programme is undefined
// until the program has been read. What it shows lives above the layout.
// miroir: what the simulator does while presenting (vue(), miroir.mjs), null out of
// the mirror; arret: the line that tells an error of the simulator alone, or null.
const MIROIR = {
  suit: TEXTES.miroirLegende,
  chargement: TEXTES.miroirChargement,
  prochain: TEXTES.miroirProchain,
  indisponible: TEXTES.miroirIndisponible,
  echec: TEXTES.simulateurEchec,
};

export function PanneauSimulateur({
  simulateur,
  enBas = false,
  avecPhoto,
  programme,
  ouvert,
  onOuvrir,
  cle,
  choix,
  onChoisir,
  miroir = null,
  arret = null,
}) {
  const vue = useMilieu();
  const outils = useContext(OutilsOnglet);
  const { probleme } = simulateur;
  // Not the failure of a loading, told under the code: the next run tries again.
  const absent = probleme && probleme.cause !== 'chargement' ? probleme.message : null;
  const boutonSon = !absent && (
    <div className="simu-outils">
      <BoutonSon simulateur={simulateur} />
    </div>
  );
  return (
    <section className="simulateur" aria-label={TEXTES.ongletSimulateur}>
      {!enBas ? (
        <div className="simu-titre">
          <h2>{TEXTES.ongletSimulateur}</h2>
          {boutonSon}
        </div>
      ) : (
        <h2 className="sr-seul">{TEXTES.ongletSimulateur}</h2>
      )}
      {enBas && outils && createPortal(boutonSon, outils)}
      <div className={`simu-corps ${enBas ? 'simu-corps-bas' : ''}`}>
        <div className="simu-vue" ref={vue}>
          <CarteSimulee
            simulateur={simulateur}
            avecPhoto={avecPhoto}
            actif={!absent}
            loupe={!enBas}
          />
        </div>
        <div className="simu-reglages">
          {/* Not to be taken for the board. Without a simulator, one message: why. */}
          {miroir && (
            <p className="simu-miroir">
              {miroir === 'indisponible' && absent ? `${MIROIR[miroir]} ${absent}` : MIROIR[miroir]}
            </p>
          )}
          {miroir && <MessagesSimulateur simulateur={simulateur} arret={arret} />}
          {absent && miroir !== 'indisponible' && <p>{absent}</p>}
          {!absent && programme !== undefined && (
            <Reglages
              simulateur={simulateur}
              programme={programme}
              PanneauVoisins={AppareilsVoisins}
              PanneauModules={PanneauModules}
              cle={cle}
              choix={choix}
              onChoisir={onChoisir}
              ouvert={ouvert}
              onOuvrir={onOuvrir}
            />
          )}
        </div>
      </div>
    </section>
  );
}
