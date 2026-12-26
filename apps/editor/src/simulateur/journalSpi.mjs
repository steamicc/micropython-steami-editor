// The exchanges of SPI(2), the bus of the edge connector, gathered in batches for the page. Each
// has the shape that src/bus/phrases.mjs reads, without any time: nothing is measured here. As on
// the board, what is sent while the chip stays selected (P16 low) is one exchange; without the
// selection, each transfer is one.
import { ECHANGES_GARDES } from './journalI2c.mjs';
import { creerLots } from './journalLots.mjs';
import { SANS_TEMOIN } from './retenus.mjs';

// The bytes of an exchange, in each direction: a longer one is cut, and goes on in another one.
// A screen is written by many kB, and P16 may stay low for ever.
export const OCTETS_MAX = 256;

// envoyer({ liste, oublies, plages? }): as creerLots(). temoin: creerTemoin() of retenus.mjs, which
// has what waits for the next sending: the program may then compute for long.
export function creerJournalSpi({
  envoyer,
  horloge,
  taille = ECHANGES_GARDES,
  periode,
  temoin = SANS_TEMOIN,
}) {
  const lots = creerLots({ envoyer, horloge, taille, periode, temoin });
  let ouvert = null; // the exchange of the selection that is held

  function liberer() {
    if (!ouvert) return;
    const echange = ouvert;
    ouvert = null;
    lots.finir(echange);
  }

  return {
    // envoyes, recus: the bytes of one transfer, as many of each. selection: P16 is low.
    transferer(envoyes, recus, selection) {
      let debut = 0;
      while (debut < envoyes.length) {
        if (ouvert?.parties[0].envoyes.length === OCTETS_MAX) {
          ouvert.coupe = true;
          liberer();
        }
        ouvert ??= Object.assign(lots.nouveau('SPIEXT'), {
          selection,
          parties: [{ sens: 'double', envoyes: [], recus: [] }],
        });
        const [partie] = ouvert.parties;
        const fin = debut + OCTETS_MAX - partie.envoyes.length;
        partie.envoyes.push(...envoyes.slice(debut, fin));
        partie.recus.push(...recus.slice(debut, fin));
        debut = fin;
      }
      if (!selection) liberer();
    },
    // P16 is not low any more.
    liberer,
    // The observed line, as that of journalI2c.mjs.
    pendant: lots.pendant,
    sortir() {
      lots.sortir(ouvert ? [ouvert] : []);
    },
    relancer: lots.relancer,
    expedier: lots.expedier,
    avantAttente: lots.avantAttente,
    // What ran is over: all leaves, also the exchange of a selection still held.
    vider() {
      liberer();
      lots.expedier();
    },
  };
}
