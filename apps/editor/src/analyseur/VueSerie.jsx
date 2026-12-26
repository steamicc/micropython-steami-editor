// The Série view of the Analyseur logique tab: the messages that the program of the simulator
// sends on the serial line.
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { VueSimulee } from './VueSimulee.jsx';

// messages: simulateur.messages; the rest: see VueSimulee.
export const VueSerie = ({ messages, ...proprietes }) => (
  <VueSimulee {...proprietes} venus={messages} mots={T.serie} />
);
