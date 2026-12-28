// The Jacdac exchanges of the program of the board, live, as long as no line is observed: the
// observation, measured, takes their place.
import { useEchangesJacdac } from '../carte/useJacdac.js';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { Echanges } from './Echanges.jsx';

// carteLibre: { connectee, libre } (useJacdac.js); choix: a Map that outlives the view.
export function EchangesReels({ carteLibre, choix }) {
  const { liste, oublies, fond, essai } = useEchangesJacdac(carteLibre);
  const vus = liste.length > 0 || fond.liste.length > 0;
  return (
    <Echanges
      liste={liste}
      oublies={oublies}
      fond={vus ? fond : null}
      etat={vus ? T.jacdac.reels : null}
      vide={vus ? T.jacdac.videEnCours : T.jacdac.observerAide}
      mots={T.jacdac}
      garde={{ choix, cle: 'carte-jacdac-reels', essai }}
    />
  );
}
