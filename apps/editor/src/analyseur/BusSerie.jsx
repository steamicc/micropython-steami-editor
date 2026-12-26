// What the drawing of a serial message (Signal.jsx) has of its own: its line, the boxes of its
// characters and what a chosen one says.
import { Fragment } from 'react';
import { hexa } from '../bus/phrases.mjs';
import { TEXTES_BUS } from '../textes/bus.fr.mjs';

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

// The bit i of the ten of a byte: start, the eight of the byte from 0, stop.
const nomDuBit = (i) => (i === 0 ? S.depart : i === 9 ? S.arret : i - 1);
function bitDit(i, valeur) {
  if (i === 0) return S.departDit(valeur);
  return i === 9 ? S.arretDit(valeur) : TEXTES_BUS.signal.bit(i - 1, valeur);
}

// The ten bits of each byte of the chosen character.
function Explication({ boite, choix, onChoisir }) {
  if (!boite) return <p className="signal-aide">{S.choisir}</p>;
  return (
    <div className="signal-explication">
      {boite.bits.map((bits, k) => {
        const rang = boite.rang + k;
        return (
          <Fragment key={rang}>
            <p>{S.enBits(hexa(boite.octets[k]))}</p>
            {/* Named: the rows of a character of several bytes have buttons of the same names. */}
            <div className="signal-bits" role="group" aria-label={S.enBits(hexa(boite.octets[k]))}>
              {bits.map((valeur, i) => {
                const choisi = choix.rang === rang && choix.bit === i;
                return (
                  <span
                    key={i}
                    className="signal-bit"
                    data-cadre={i === 0 ? 'depart' : i === 9 ? 'arret' : undefined}
                  >
                    <span aria-hidden="true">{nomDuBit(i)}</span>
                    <button
                      type="button"
                      aria-pressed={choisi}
                      aria-label={bitDit(i, valeur)}
                      onClick={() => onChoisir({ partie: 0, rang, bit: choisi ? null : i })}
                    >
                      {valeur}
                    </button>
                  </span>
                );
              })}
            </div>
          </Fragment>
        );
      })}
      <p>{S.cadre}</p>
      <p>{S.ordre}</p>
      <p>{S.accord}</p>
    </div>
  );
}

const rangs = ({ octets, rang }) => octets.map((_, k) => rang + k);

export const SERIE = {
  voies: [{ nom: S.tx, masque: 2, haut: 24, bas: 56 }],
  // Between the two levels.
  yValeurs: 44,
  octets: S.octets,
  traceMesure: S.traceMesure,
  traceSchema: S.traceSchema,
  mesure: S.mesure,
  nomDeCase: () => undefined,
  rangs,
  valeurs: (boite) =>
    boite.bits.flatMap((bits, k) => bits.map((bit, i) => [`0:${boite.rang + k}:${i}`, bit])),
  Case,
  Explication,
  legende: null,
};
