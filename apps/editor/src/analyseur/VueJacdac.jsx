// The Jacdac view of the Analyseur logique tab: the exchanges of the program of the simulator with
// the modules of the Jacdac line, and the background frames under them.
import { useMemo } from 'react';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { VueSimulee } from './VueSimulee.jsx';
import { separerFond } from './fond.mjs';

// jacdac: simulateur.echangesJacdac; the rest: see VueSimulee.
export function VueJacdac({ jacdac, ...proprietes }) {
  const venus = useMemo(() => {
    const { fond, ...echanges } = separerFond(jacdac);
    // Nothing has run yet: there is no traffic to speak of.
    return { ...echanges, fond: proprietes.marche === 'avant' ? null : fond };
  }, [jacdac, proprietes.marche]);
  return <VueSimulee {...proprietes} venus={venus} mots={T.jacdac} />;
}
