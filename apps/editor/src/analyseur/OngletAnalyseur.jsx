import { useContext, useRef } from 'react';
import { createPortal } from 'react-dom';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';
import { BarreObservation, direObservation, direSimulation } from './Observation.jsx';
import { PasAPas } from './PasAPas.jsx';
import { Valeurs } from './Valeurs.jsx';

const AUCUN = Object.freeze([]);

const VUES = [
  ['echanges', T.vueEchanges],
  ['libre', T.vueLibre],
];

// The Analyseur logique tab, two views: the I2C exchanges of the program, and the free settings
// (libre: the analyser of the pins). vue ('echanges' or 'libre') is kept by the caller, which
// outlives the tab. echanges: { liste, oublies, valeur, observe?, sansFin? } of the simulator;
// marche: its program, 'avant', 'encours' or 'fini'; observation: that of the board
// (observation.mjs), or null; barre: the properties of BarreObservation; pas: those of PasAPas,
// for the simulator. A step by step, or its end, takes the place of all below the bar.
export function OngletAnalyseur(proprietes) {
  const { cible, vue, onVue, echanges, marche, observation, barre, libre, pas } = proprietes;
  const outils = useContext(OutilsOnglet);
  const simule = cible === 'simulateur';
  const carte = !simule && direObservation(observation);
  const enPas = simule && (pas.pas ? !pas.pas.refus : pas.bilan);
  // Where the focus goes when the orders of the step by step go away.
  const lancePas = useRef(null);
  const simulation = simule && direSimulation(echanges, marche);
  // The line observed in the simulator, once marked.
  const observee = simule && !echanges.observe?.refusee && echanges.observe;
  const choix = (
    <div className="choix-vue" role="group" aria-label={T.vues}>
      {VUES.map(([nom, texte]) => (
        <button key={nom} type="button" aria-pressed={nom === vue} onClick={() => onVue(nom)}>
          {texte}
        </button>
      ))}
    </div>
  );
  return (
    <>
      {/* On the row of the tabs: the views keep all the height. */}
      {outils ? createPortal(choix, outils) : choix}
      {vue === 'echanges' ? (
        <div className="observation-vue">
          <BarreObservation {...barre} refPas={lancePas} />
          {simule && <PasAPas {...pas} retour={lancePas} />}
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
