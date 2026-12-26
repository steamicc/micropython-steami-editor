// What the drawings of the buses without a clock share (BusSerie.jsx, BusJacdac.jsx): a byte has ten
// bits, from its start to its stop, the lightest first.
import { Fragment } from 'react';
import { hexa } from '../bus/phrases.mjs';
import { TEXTES_BUS } from '../textes/bus.fr.mjs';

const S = TEXTES_BUS.serie.signal;

// The bit i of the ten of a byte: start, the eight of the byte from 0, stop.
const nomDuBit = (i) => (i === 0 ? S.depart : i === 9 ? S.arret : i - 1);
function bitDit(i, valeur) {
  if (i === 0) return S.departDit(valeur);
  return i === 9 ? S.arretDit(valeur) : TEXTES_BUS.signal.bit(i - 1, valeur);
}

// The ten bits of each byte of the chosen box, those that it has. choix, onChoisir: { partie, rang,
// bit }, bit being null for the whole byte.
export function OctetsEnBits({ boite, choix, onChoisir }) {
  const { partie } = boite;
  return boite.bits.map((bits, k) => {
    const rang = boite.rang + k;
    return (
      <Fragment key={rang}>
        <p>{S.enBits(hexa(boite.octets[k]))}</p>
        {/* Named: the rows of a box of several bytes have buttons of the same names. */}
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
                  onClick={() => onChoisir({ partie, rang, bit: choisi ? null : i })}
                >
                  {valeur}
                </button>
              </span>
            );
          })}
        </div>
      </Fragment>
    );
  });
}

// The bytes of a box, by their rang, and [[key of reperes, bit]] of those that have their bits.
export const rangsDesOctets = ({ octets, rang }) => octets.map((_, k) => rang + k);
export const valeursDesBits = ({ bits, partie, rang }) =>
  bits.flatMap((dix, k) => dix.map((bit, i) => [`${partie}:${rang + k}:${i}`, bit]));
