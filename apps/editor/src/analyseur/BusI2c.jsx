// What the drawing of an I2C exchange (Signal.jsx) has of its own: its two lines, its boxes and
// what a chosen byte says.
import { hexa } from '../bus/phrases.mjs';
import { TEXTES_BUS as T } from '../textes/bus.fr.mjs';

const S = T.signal;

const enOctet = (bits) => hexa(bits.slice(0, 8).reduce((n, bit) => n * 2 + bit, 0));

// The content of the box.
function Case({ boite }) {
  const { genre, texte, bits, fin } = boite;
  return (
    <>
      <span className="signal-case-texte">{texte}</span>
      {/* A sign, not a colour alone. The last byte read is not acknowledged: nothing wrong. */}
      {bits && !fin && (
        <span className="signal-accuse" data-refus={bits[8] === 1 ? true : undefined}>
          <span aria-hidden="true">{bits[8] ? '✗' : '✓'}</span>
          <span className="sr-seul">{bits[8] ? T.nonAcquitte : S.acquitte}</span>
        </span>
      )}
      {genre === 'adresse' && <span className="signal-envoye">{S.envoye(enOctet(bits))}</span>}
    </>
  );
}

// The chosen box told in words: for a byte, its eight bits and the acknowledge.
function Explication({ boite, court, choix, onChoisir }) {
  if (!boite) return <p className="signal-aide">{S.choisir}</p>;
  const { genre, bits, partie } = boite;
  if (!bits) {
    return <p className="signal-explication">{genre === 'debut' ? S.debutDit : S.arretDit}</p>;
  }
  const octet = enOctet(bits);
  const adresse = court.parties[partie]?.adresse;
  let accuse = S.accuseDonne;
  if (bits[8]) accuse = boite.fin ? S.accuseFin : S.accuseAbsent;
  return (
    <div className="signal-explication">
      {genre === 'adresse' && (
        <p className="signal-calcul">{S.calcul(hexa(adresse), bits[7], octet)}</p>
      )}
      <p>{S.enBits(octet)}</p>
      <div className="signal-bits">
        {bits.map((valeur, i) => (
          <span key={i} className="signal-bit" data-accuse={i === 8 ? true : undefined}>
            <span aria-hidden="true">{i === 8 ? S.accuse : 7 - i}</span>
            <button
              type="button"
              aria-pressed={choix.bit === i}
              aria-label={i === 8 ? S.accusant(valeur) : S.bit(7 - i, valeur)}
              onClick={() => onChoisir({ ...choix, bit: choix.bit === i ? null : i })}
            >
              {valeur}
            </button>
          </span>
        ))}
      </div>
      <p>{accuse}</p>
      <p className="signal-aide">{S.lu}</p>
    </div>
  );
}

export const I2C = {
  // The height of each line on the drawing, high and low level; the names are placed by
  // style.css (.signal-noms).
  voies: [
    { nom: S.scl, masque: 1, haut: 16, bas: 28 },
    { nom: S.sda, masque: 2, haut: 47, bas: 59 },
  ],
  // Where the values of the bits are written, over SDA.
  yValeurs: 41,
  octets: S.octets,
  traceMesure: S.traceMesure,
  traceSchema: S.traceSchema,
  mesure: S.mesure,
  nomDeCase: ({ genre, bits }) => {
    if (bits) return undefined;
    return genre === 'debut' ? S.debut : S.arret;
  },
  // The bytes of a box, by their rang.
  rangs: ({ bits, rang }) => (bits ? [rang] : []),
  // What is written on the lines of a chosen box: [[key of reperes, bit]], without the
  // acknowledge.
  valeurs: ({ bits, partie, rang }) =>
    (bits ?? []).slice(0, 8).map((bit, i) => [`${partie}:${rang}:${i}`, bit]),
  Case,
  Explication,
  legende: (
    <p className="signal-aide">
      {S.legende}
      <br />
      {S.legendeAdresse}
    </p>
  ),
};
