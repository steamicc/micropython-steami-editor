import { useContext } from 'react';
import { createPortal } from 'react-dom';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';
import { BarreObservation, direObservation } from './Observation.jsx';

const AUCUN = Object.freeze([]);

const VUES = [
  ['echanges', T.vueEchanges],
  ['libre', T.vueLibre],
];

// The Analyseur logique tab, two views: the I2C exchanges of the program, and the free settings
// (libre: the analyser of the pins). vue ('echanges' or 'libre') is kept by the caller, which
// outlives the tab. echanges: { liste, oublies } of the simulator; observation: that of the
// board (observation.mjs), or null; barre: the properties of BarreObservation.
export function OngletAnalyseur({ cible, vue, onVue, echanges, observation, barre, libre }) {
  const outils = useContext(OutilsOnglet);
  const simule = cible === 'simulateur';
  const carte = !simule && direObservation(observation);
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
          <BarreObservation {...barre} />
          {simule ? (
            <Echanges {...echanges} origine="simule" etat={T.simule} vide={T.vide} />
          ) : (
            // No key: the status region must stay for its new text to be announced. Another
            // observation starts with an empty list, which forgets the chosen exchange.
            <Echanges
              liste={observation?.echanges ?? AUCUN}
              oublies={0}
              origine="mesure"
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
