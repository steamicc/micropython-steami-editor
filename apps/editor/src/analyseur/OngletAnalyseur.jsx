import { useCallback, useContext, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';
import { BarreObservation, direObservation, direSimulation } from './Observation.jsx';
import { PasAPas, useSuiviDuPas } from './PasAPas.jsx';
import { Valeurs } from './Valeurs.jsx';
import { VueSerie } from './VueSerie.jsx';

const AUCUN = Object.freeze([]);

const VUES = [
  ['echanges', T.vueEchanges],
  ['serie', T.vueSerie],
  ['libre', T.vueLibre],
];

// The Analyseur logique tab, three views: the I2C exchanges of the program, its serial messages
// (VueSerie.jsx; messages: those of the simulator) and the free settings (libre: the analyser of
// the pins). vue ('echanges', 'serie' or 'libre') is kept by the caller, which outlives the tab.
// echanges: { liste, oublies, valeur, observe?, sansFin? } of the simulator;
// marche: its program, 'avant', 'encours' or 'fini'; observation: that of the board
// (observation.mjs), or null; barre: the properties of BarreObservation; pas: those of PasAPas,
// for the simulator. A step by step, or its end, takes the place of all below the bar.
export function OngletAnalyseur(proprietes) {
  const { cible, vue, onVue, echanges, marche, observation, barre, libre, pas } = proprietes;
  const { messages } = proprietes;
  const outils = useContext(OutilsOnglet);
  const simule = cible === 'simulateur';
  const carte = !simule && direObservation(observation);
  // The serial line of the board is not read yet: its view is for the simulator.
  const vues = VUES.filter(([nom]) => simule || nom !== 'serie');
  const montree = vues.some(([nom]) => nom === vue) ? vue : 'echanges';
  const enPas = simule && (pas.pas ? !pas.pas.refus : pas.bilan);
  // Where the focus goes when the orders of the step by step go away.
  const lancePas = useRef(null);
  // Here, not in PasAPas: an order given stays while another view shows.
  const suivi = useSuiviDuPas(pas.pas, pas);
  // The way back from the Série view: to the first order, or without any to the view button.
  const versLePas = useRef(false);
  const premierOrdre = useRef(null);
  const boutonEchanges = useRef(null);
  const boutonSerie = useRef(null);
  const boutons = { echanges: boutonEchanges, serie: boutonSerie };
  const auBoutonSerie = useCallback(() => boutonSerie.current?.focus(), []);
  useLayoutEffect(() => {
    if (!versLePas.current || montree !== 'echanges') return;
    versLePas.current = false;
    (premierOrdre.current ?? boutonEchanges.current)?.focus();
  });
  const simulation = simule && direSimulation(echanges, marche);
  // The line observed in the simulator, once marked.
  const observee = simule && !echanges.observe?.refusee && echanges.observe;
  const choix = (
    <div className="choix-vue" role="group" aria-label={T.vues}>
      {vues.map(([nom, texte]) => (
        <button
          key={nom}
          ref={boutons[nom]}
          type="button"
          aria-pressed={nom === montree}
          onClick={() => onVue(nom)}
        >
          {texte}
        </button>
      ))}
    </div>
  );
  return (
    <>
      {/* On the row of the tabs: the views keep all the height. */}
      {outils ? createPortal(choix, outils) : choix}
      {montree === 'serie' ? (
        <VueSerie
          barre={barre}
          echanges={echanges}
          messages={messages}
          marche={marche}
          pas={pas.pas}
          retour={() => {
            versLePas.current = true;
            onVue('echanges');
          }}
          repli={auBoutonSerie}
        />
      ) : montree === 'echanges' ? (
        <div className="observation-vue">
          <BarreObservation {...barre} refPas={lancePas} />
          {simule && <PasAPas {...pas} suivi={suivi} retour={lancePas} premier={premierOrdre} />}
          {!enPas && observee && (
            <Valeurs
              ligne={observee.ligne}
              noms={observee.noms}
              affecte={observee.affecte}
              affichee={echanges.valeur}
              derniere={null}
            />
          )}
          {!simule && observation?.noms && (
            <Valeurs
              ligne={observation.ligne}
              noms={observation.noms}
              affecte={observation.affecte}
              affichee={observation.valeur}
              derniere={observation.derniere}
            />
          )}
          {enPas ? null : simule ? (
            // One key for each target: a choice made on one selects nothing on the other.
            <Echanges
              key="simulateur"
              liste={echanges.liste}
              oublies={echanges.oublies}
              etat={T.simule}
              messages={simulation.messages}
              vide={simulation.vide}
              sansFin={echanges.sansFin}
              // A step by step places its exchanges too, without observing any line.
              reperes={Boolean(echanges.observe)}
            />
          ) : (
            // Not the number of the observation in the key: the status region must stay for its
            // new text to be announced.
            <Echanges
              key="carte"
              sansFin={observation?.sansFin}
              liste={observation?.echanges ?? AUCUN}
              oublies={0}
              etat={carte.etat}
              messages={carte.messages}
              // Replaced together with its exchanges, at each passage.
              capture={observation?.capture}
              vide={observation ? null : T.observerAide}
            />
          )}
        </div>
      ) : (
        libre
      )}
    </>
  );
}
