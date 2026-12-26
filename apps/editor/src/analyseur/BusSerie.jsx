// What the drawing of a serial message (Signal.jsx) has of its own: its line, the boxes of its
// characters and what a chosen one says.
import { hexa } from '../bus/phrases.mjs';
import { TEXTES_BUS } from '../textes/bus.fr.mjs';
import { OctetsEnBits, rangsDesOctets, valeursDesBits } from './OctetsEnBits.jsx';

const S = TEXTES_BUS.serie.signal;

// The content of the box: the character, then its bytes.
function Case({ boite }) {
  return (
    <>
      <span className="signal-case-texte">{boite.texte}</span>
      {/* A byte of no text is already written above. */}
      <span className="signal-envoye">
        {boite.brut ? S.pasUnCaractere : boite.octets.map((octet) => hexa(octet)).join(' ')}
      </span>
    </>
  );
}

function Explication({ boite, choix, onChoisir }) {
  if (!boite) return <p className="signal-aide">{S.choisir}</p>;
  return (
    <div className="signal-explication">
      <OctetsEnBits boite={boite} choix={choix} onChoisir={onChoisir} />
      <p>{S.cadre}</p>
      <p>{S.ordre}</p>
      <p>{S.accord}</p>
    </div>
  );
}

export const SERIE = {
  voies: [{ nom: S.tx, masque: 2, haut: 24, bas: 56 }],
  // Between the two levels.
  yValeurs: 44,
  octets: S.octets,
  traceMesure: S.traceMesure,
  traceSchema: S.traceSchema,
  mesure: S.mesure,
  nomDeCase: () => undefined,
  rangs: rangsDesOctets,
  valeurs: valeursDesBits,
  Case,
  Explication,
  legende: null,
};
