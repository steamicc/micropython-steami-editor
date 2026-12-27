// The exchanges of SPI(2), the bus of the edge connector, gathered in batches for the page. Each
// has the shape that src/bus/phrases.mjs reads, without any time: nothing is measured here. As on
// the board, what is sent while the chip stays selected (P16 low) is one exchange; without the
// selection, each transfer is one. The exchange of a selection that is held has not ended: it is
// told apart, as cut, for the pupil who never releases P16 to see it.
import { ECHANGES_GARDES } from './journalI2c.mjs';
import { PERIODE, creerLots } from './journalLots.mjs';
import { SANS_TEMOIN } from './retenus.mjs';

// The bytes of an exchange, in each direction: a longer one is cut, and goes on in another one.
// A screen is written by many kB, and P16 may stay low for ever.
export const OCTETS_MAX = 256;

// envoyer({ liste, oublies, plages?, ouvert }): as creerLots(); ouvert: the exchange of the
// selection that has been held for a period, as it is, or null. temoin: creerTemoin() of retenus.mjs, which has what
// waits for the next sending, and the held one at each transfer: the program may then compute for
// ever.
export function creerJournalSpi({
  envoyer,
  horloge,
  taille = ECHANGES_GARDES,
  periode,
  temoin = SANS_TEMOIN,
}) {
  let ouvert = null; // the exchange of the selection that is held
  let depuis = 0; // when it started
  let change = false; // ouvert has something that the page has not
  const lots = creerLots({
    ...{ horloge, taille, periode, temoin },
    envoyer(lot) {
      envoyer(lot);
      // temoin has just been emptied: it takes again the one that the batch does not have.
      if (ouvert && !lot.ouvert) noter();
    },
    annexe: {
      attend: () => change,
      presse: () => false,
      prendre() {
        change = false;
        // One that has just started will soon be released.
        if (!ouvert || horloge() - depuis < (periode ?? PERIODE)) return { ouvert: null };
        // A copy: it goes on.
        const [{ sens, envoyes, recus }] = ouvert.parties;
        const partie = { sens, envoyes: envoyes.slice(), recus: recus.slice() };
        return { ouvert: { ...ouvert, coupe: true, parties: [partie] } };
      },
    },
  });

  // ouvert has changed. temoin takes it first: it may be the last thing that the engine can do.
  function noter() {
    lots.attendre();
    change = true;
    if (!temoin.ouvert({ ...ouvert, coupe: true })) lots.expedier();
    lots.relancer();
  }

  // The held exchange ends, cut or not.
  function finir(coupe = false) {
    const echange = ouvert;
    ouvert = null;
    change = false;
    echange.coupe = coupe;
    lots.finir(echange);
  }

  function liberer() {
    if (ouvert) finir();
  }

  return {
    // envoyes, recus: the bytes of one transfer, as many of each. selection: P16 is low.
    // sansFil: nothing linked P14 and P15; an exchange says so if that held for all its bytes.
    transferer(envoyes, recus, selection, sansFil = false) {
      let debut = 0;
      let reprise = ouvert?.parties[0].envoyes.length === OCTETS_MAX;
      while (debut < envoyes.length) {
        // Full: it goes on in the next one (suite).
        if (ouvert?.parties[0].envoyes.length === OCTETS_MAX) {
          ouvert.suite = true;
          finir(true);
        }
        if (ouvert) {
          lots.completer(ouvert);
          if (!sansFil) delete ouvert.sansFil;
        } else {
          depuis = horloge();
          ouvert = Object.assign(lots.nouveau('SPIEXT'), {
            selection,
            ...(sansFil && { sansFil }),
            // It follows the one that was full: the selection did not change in between.
            ...(reprise && { reprise }),
            parties: [{ sens: 'double', envoyes: [], recus: [] }],
          });
        }
        reprise = true; // if there is more, it is for the next one
        const [partie] = ouvert.parties;
        const fin = debut + OCTETS_MAX - partie.envoyes.length;
        partie.envoyes.push(...envoyes.slice(debut, fin));
        partie.recus.push(...recus.slice(debut, fin));
        debut = fin;
      }
      if (!selection) liberer();
      else if (ouvert) noter();
    },
    // P16 is not low any more.
    liberer,
    // The observed line, as that of journalI2c.mjs.
    pendant: lots.pendant,
    sortir() {
      if (lots.sortir(ouvert ? [ouvert] : []) && ouvert) noter();
    },
    relancer: lots.relancer,
    expedier: lots.expedier,
    avantAttente: lots.avantAttente,
    // What ran is over: all leaves, the exchange of a selection still held as cut.
    vider() {
      if (ouvert) finir(true);
      lots.expedier();
    },
  };
}
