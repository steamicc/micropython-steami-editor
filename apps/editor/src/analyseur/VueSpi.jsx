// The SPI view of the Analyseur logique tab: the exchanges of the program of the simulator on
// SPI(2), and the wire that may be laid between MISO and MOSI.
import { useId } from 'react';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';
import { VueSimulee } from './VueSimulee.jsx';

const S = T.spi;

// fil: the setting filP14P15 of the simulator (1 or 0), undefined when it cannot be set.
function Fil({ fil, onFil }) {
  const id = useId();
  return (
    <div className="spi-fil">
      <label>
        <input
          type="checkbox"
          checked={fil === 1}
          disabled={fil === undefined}
          aria-describedby={id}
          onChange={(e) => onFil(e.target.checked ? 1 : 0)}
        />
        {S.fil}
      </label>
      <span id={id}>{S.filAide}</span>
    </div>
  );
}

// spi: simulateur.echangesSpi; onFil(1 or 0); the rest: see VueSimulee.
export function VueSpi({ spi, fil, onFil, ...proprietes }) {
  return <VueSimulee {...proprietes} venus={spi} mots={S} commande={<Fil {...{ fil, onFil }} />} />;
}
