// The I2C exchanges of the program, gathered in batches for the page. Each has the shape that
// src/bus/phrases.mjs reads, without any time: nothing is measured here.
import { PERIODE, creerLots } from './journalLots.mjs';
import { SANS_TEMOIN, accusesEcrits, accusesLus } from './retenus.mjs';

export { marquerPlages } from './journalLots.mjs';

// How many exchanges are kept, by a sending as by the page (simulateur.mjs): their numbers
// (marquerPlages()) are right only if both keep as many.
export const ECHANGES_GARDES = 500;

// A program that never stops an exchange (writeto(..., False) in a loop) would make it grow
// without limit: beyond this many parts, it is cut and goes on in another one.
const PARTIES_MAX = 16;

// envoyer({ liste, oublies, plages?, ouverts?, sansFin?, valeur? }): as creerLots(); ouverts:
// { bus: the exchange that has waited for its stop for a period, as cut }, with each batch as long
// as there is one; sansFin: sent when
// it changes, true once an end of the observed line was missed, or while a line without an end
// mark runs; valeur: the last { ligne, passage, textes } of the variables of that line since the
// last sending, which leaves at once when nothing was sent for a period: the program may then
// compute for long. temoin: creerTemoin() of retenus.mjs, which has what waits for the next sending.
export function creerJournalI2c({
  envoyer,
  horloge,
  taille = ECHANGES_GARDES,
  periode,
  temoin = SANS_TEMOIN,
}) {
  const ouverts = new Map(); // bus -> its exchange that waits for its stop
  const depuis = new Map(); // bus -> when that exchange started
  let plein = false; // temoin has no room for one of them: they leave at once
  let jamaisVue = false; // an end of the line was missed
  let annoncee = false; // the line that runs has no mark at its end
  let dite = false; // the sansFin that the page has
  let derniereValeur = null; // not sent yet
  let notee = false; // the sansFin that temoin has, or the page
  let relue = false; // the page may have read another sansFin than dite in temoin

  // A line without an end mark is said to miss it from its entry: the program may go on for
  // ever. Taken back if an uncaught error ends it (sortir()).
  const sansFin = () => jamaisVue || annoncee;

  const lots = creerLots({
    ...{ horloge, taille, periode, temoin },
    envoyer(lot) {
      envoyer(lot);
      // temoin has just been emptied: it takes again those that the batch does not have.
      for (const [bus, ouvert] of ouverts) if (!lot.ouverts?.[bus]) noter(ouvert);
    },
    annexe: {
      attend: () => plein || derniereValeur !== null,
      presse: () => sansFin() !== dite,
      prendre() {
        const champs = {};
        for (const [bus, ouvert] of ouverts) {
          // One that has just started will soon have its stop.
          if (!plein && horloge() - depuis.get(bus) < (periode ?? PERIODE)) continue;
          // A copy: it goes on.
          const copie = { ...ouvert, coupe: true, parties: ouvert.parties.slice() };
          champs.ouverts = { ...champs.ouverts, [bus]: copie };
        }
        plein = false;
        if (relue || sansFin() !== dite) champs.sansFin = dite = notee = sansFin();
        relue = false;
        if (derniereValeur) champs.valeur = derniereValeur;
        derniereValeur = null;
        return champs;
      },
    },
  });
  const { finir, nouveau } = lots;

  function noterSansFin() {
    if (sansFin() === notee) return;
    notee = sansFin();
    relue = true;
    if (!temoin.autre({ sansFin: notee })) lots.expedier();
  }

  // It may be the last thing that the program does on the bus.
  function noter(ouvert) {
    if (temoin.ouvert(ouvert)) return;
    plein = true;
    lots.expedier();
  }

  // arret: the stop that ends it. An address that nobody acknowledges ends it too.
  function ajouter(bus, partie, arret) {
    let echange = ouverts.get(bus);
    if (echange?.parties.length === PARTIES_MAX) {
      ouverts.delete(bus);
      finir(Object.assign(echange, { coupe: true }));
      echange = undefined;
    }
    if (echange) lots.completer(echange);
    else {
      echange = nouveau(bus);
      if (!arret) depuis.set(bus, horloge());
    }
    echange.parties.push(partie);
    if (arret || !partie.accuses[0]) {
      ouverts.delete(bus);
      finir(echange);
    } else {
      ouverts.set(bus, echange);
      noter(echange);
    }
  }

  return {
    // accuse: whether a chip answered at the address; without it, no byte is sent.
    ecrire(bus, adresse, octets, accuse, stop) {
      const envoyes = accuse ? octets : [];
      const accuses = accuse ? accusesEcrits(envoyes.length) : [false];
      ajouter(bus, { adresse, sens: 'ecriture', octets: envoyes, accuses }, stop);
    },
    // octets: null when nobody answers.
    lire(bus, adresse, octets, stop) {
      const accuses = octets ? accusesLus(octets.length) : [false];
      ajouter(bus, { adresse, sens: 'lecture', octets: octets ?? [], accuses }, stop);
    },
    // A scan(): the addresses that answered.
    balayer(bus, adresses) {
      const ouvert = ouverts.get(bus);
      if (ouvert) {
        ouverts.delete(bus);
        finir(ouvert);
      }
      finir(Object.assign(nouveau(bus), { balayage: adresses }));
    },
    // How many exchanges have ended since the start: the number of the last one (marquerPlages()).
    total: lots.total,
    // The entry of the observed line: { ligne, passage } of the exchanges that start from now
    // on, for a limited time. avecFin: the line has a mark at its end. null: what ran is over.
    pendant(ou, avecFin = true) {
      // The line before was left without its end.
      if (lots.marque()) jamaisVue = true;
      annoncee = Boolean(ou) && !avecFin;
      lots.pendant(ou);
      noterSansFin();
    },
    sortir() {
      if (lots.sortir(ouverts.values())) for (const ouvert of ouverts.values()) noter(ouvert);
      annoncee = false;
      noterSansFin();
    },
    // What the observed line put in its variables: only the last one is sent.
    valeur(recue) {
      lots.attendre();
      derniereValeur = recue;
      lots.presser();
      if (derniereValeur && !temoin.autre({ valeur: recue })) lots.expedier();
    },
    relancer: lots.relancer,
    expedier: lots.expedier,
    avantAttente: lots.avantAttente,
    // What ran is over: all leaves, an exchange without its stop as cut.
    vider() {
      const restes = [...ouverts.values()];
      ouverts.clear();
      for (const echange of restes) finir(Object.assign(echange, { coupe: true }));
      // Said again even if nothing else waits: no message comes after this one.
      if (relue) dite = null;
      lots.expedier();
    },
  };
}
