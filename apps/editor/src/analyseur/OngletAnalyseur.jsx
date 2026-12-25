import { useContext } from 'react';
import { createPortal } from 'react-dom';
import { OutilsOnglet } from '../disposition/PanneauBas.jsx';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';

const VUES = [
  ['echanges', T.vueEchanges],
  ['libre', T.vueLibre],
];

// The Analyseur logique tab. With the simulator as target, two views: the I2C exchanges of the
// program, and the free settings (libre: the analyser of the pins). With the board, only the
// latter. vue ('echanges' or 'libre') is kept by the caller, which outlives the tab. echanges:
// { liste, oublies } of the simulator.
export function OngletAnalyseur({ cible, vue, onVue, echanges, libre }) {
  const outils = useContext(OutilsOnglet);
  const simule = cible === 'simulateur';
  const choix = simule && (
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
      {simule && vue === 'echanges' ? (
        <Echanges {...echanges} origine="simule" etat={T.simule} />
      ) : (
        libre
      )}
    </>
  );
}
