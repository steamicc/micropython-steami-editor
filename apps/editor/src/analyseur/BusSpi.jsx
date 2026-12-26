// What the drawing of an SPI exchange (Signal.jsx) has of its own: its four lines, one column for
// each byte, what is sent above what is received, and the bits of the chosen one.
import { MISO, MOSI, SCK, CS } from '../bus/spi.mjs';
import { TEXTES_BUS } from '../textes/bus.fr.mjs';

const S = TEXTES_BUS.spi.signal;

// Where the values of the bits are written, between the two levels of their line.
const Y_MOSI = 97;
const Y_MISO = 129;

const avecSigne = (valeur, signe) => (signe ? `${valeur} ${signe}` : valeur);
const envoye = (boite) => avecSigne(boite.texte, boite.signe);
const recu = (boite) => avecSigne(boite.recu, boite.signeRecu);

function Case({ boite }) {
  return (
    <>
      <span className="signal-case-texte">{envoye(boite)}</span>
      <span className="signal-recu">{recu(boite)}</span>
    </>
  );
}

// The eight bits of one way, in the order in which they go. A pulse of the clock moves one bit
// each way: the bit chosen in a row is chosen in the other one.
function Bits({ titre, bits, nom, msb, boite, choix, onChoisir }) {
  const { partie, rang } = boite;
  return (
    <>
      <p>{titre}</p>
      <div className="signal-bits" role="group" aria-label={titre}>
        {bits.map((valeur, i) => {
          const numero = msb ? 7 - i : i;
          const choisi = choix.rang === rang && choix.bit === i;
          return (
            <span key={i} className="signal-bit">
              <span aria-hidden="true">{numero}</span>
              <button
                type="button"
                aria-pressed={choisi}
                aria-label={nom(numero, valeur)}
                onClick={() => onChoisir({ partie, rang, bit: choisi ? null : i })}
              >
                {valeur}
              </button>
            </span>
          );
        })}
      </div>
    </>
  );
}

function Explication({ boite, court, choix, onChoisir }) {
  if (!boite) return <p className="signal-aide">{S.choisir}</p>;
  const msb = court.reglage?.msb ?? true;
  const commun = { msb, boite, choix, onChoisir };
  return (
    <div className="signal-explication">
      <Bits titre={S.envoyeEnBits(envoye(boite))} bits={boite.bits} nom={S.bitEnvoye} {...commun} />
      <Bits titre={S.recuEnBits(recu(boite))} bits={boite.bitsRecus} nom={S.bitRecu} {...commun} />
      <p>{S.sens}</p>
      <p>{S.ensemble}</p>
      <p>{court.reglage ? S.ordre(msb) : S.sansReglage}</p>
    </div>
  );
}

const desBits = ({ partie, rang }, bits, y) =>
  bits.map((bit, i) => [`${partie}:${rang}:${i}`, bit, y]);

// The first point where the clock moves, or null.
function premierFront(suites) {
  let point = 0;
  for (const [i, [niveau, n]] of suites.entries()) {
    if (i && (niveau ^ suites[i - 1][0]) & SCK) return point;
    point += n;
  }
  return null;
}

export const BUS_SPI = {
  voies: [
    { nom: S.cs, masque: CS, haut: 18, bas: 40 },
    { nom: S.sck, masque: SCK, haut: 50, bas: 72 },
    { nom: S.mosi, masque: MOSI, haut: 82, bas: 104 },
    { nom: S.miso, masque: MISO, haut: 114, bas: 136 },
  ],
  hauteur: 142,
  // Pixels of a point of a signal without bytes: a clock of 1 MHz stays 2 points at each level.
  parPoint: 4,
  depart: premierFront,
  // A byte over its place would be taken for the value of CS.
  zonesSansTexte: true,
  octets: S.octets,
  // The names of the two rows of the boxes.
  entetes: [S.envoye, S.recu],
  traceMesure: S.traceMesure,
  traceSchema: S.traceSchema,
  mesure: S.mesure,
  nomDeCase: (boite) => S.dit(envoye(boite), recu(boite)),
  rangs: ({ rang }) => [rang],
  valeurs: (boite) => [
    ...desBits(boite, boite.bits, Y_MOSI),
    ...desBits(boite, boite.bitsRecus, Y_MISO),
  ],
  Case,
  Explication,
  legende: <p className="signal-aide">{S.selection}</p>,
};
