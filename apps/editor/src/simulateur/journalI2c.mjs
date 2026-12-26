// The I2C exchanges of the program, gathered in batches for the page. Each has the shape that
// src/bus/phrases.mjs reads, without any time: nothing is measured here.

// The board acknowledges each byte that it reads, but the last one: its end.
const accusesLus = (n) => [true, ...Array.from({ length: n }, (_, i) => i < n - 1)];

// The end of a line may never come (return, an error): the exchanges that start more than this
// after its entry are not said to be of it, as with the capture of the board, which lasts at
// most as long. When the end does come, all of them are, told by their numbers to the page.
const DUREE_SANS_FIN = 50; // ms

// How many exchanges are kept, by a sending as by the page (simulateur.mjs): their numbers
// (marquerPlages()) are right only if both keep as many.
export const ECHANGES_GARDES = 500;

// A program that never stops an exchange (writeto(..., False) in a loop) would make it grow
// without limit: beyond this many parts, it is cut and goes on in another one.
const PARTIES_MAX = 16;

// The exchanges of liste with the lines that plages tell: [{ de, a, pendant }], those numbered
// after de and up to a, counted from 1 in the order they ended. avant: how many before liste.
export function marquerPlages(liste, avant, plages) {
  if (!plages) return liste;
  return liste.map((echange, i) => {
    const numero = avant + i + 1;
    const plage = plages.find(({ de, a }) => numero > de && numero <= a);
    return plage ? { ...echange, pendant: plage.pendant } : echange;
  });
}

// envoyer({ liste, oublies, plages?, sansFin?, valeur? }): the exchanges finished since the last
// sending, the last taille of them; oublies: how many before those are lost; plages: see
// marquerPlages(); sansFin: sent when it changes, true once an end of the observed line was
// missed, or while a line without an end mark runs; valeur: the last { ligne, passage, textes } of
// the variables of that line since the last sending, which leaves at once when nothing was sent
// for a period: the program may then compute for long. horloge() gives milliseconds. periode:
// between two sendings while the program goes on.
export function creerJournalI2c({ envoyer, horloge, taille = ECHANGES_GARDES, periode = 100 }) {
  let finis = [];
  let oublies = 0;
  let debut = 0; // when the first of finis was finished
  const ouverts = new Map(); // bus -> its exchange that waits for its stop
  let marque = null; // the line of the program that runs, when it is known
  let terme = Infinity; // when it is over without saying so
  let total = 0; // exchanges ended since the start
  let entree = 0; // total at the entry of the line
  const tardifs = new WeakSet(); // those of the line that started after terme
  let tardif = false; // one did, since the entry
  let jamaisVue = false; // an end of the line was missed
  let annoncee = false; // the line that runs has no mark at its end
  let dite = false; // the sansFin that the page has
  let plages = [];
  let derniereValeur = null; // not sent yet
  let dernierEnvoi = -Infinity;

  function nouveau(bus) {
    const aTemps = horloge() <= terme;
    const echange = {
      bus,
      origine: 'simule',
      coupe: false,
      ...(marque && aTemps && { pendant: marque }),
      parties: [],
    };
    if (marque && !aTemps) {
      tardifs.add(echange);
      tardif = true;
    }
    return echange;
  }

  // A line without an end mark is said to miss it from its entry: the program may go on for
  // ever. Taken back if an uncaught error ends it (sortir()).
  const sansFin = () => jamaisVue || annoncee;
  // What waits for the period since debut, the time when the first of it came.
  const enAttente = () => finis.length > 0 || plages.length > 0 || derniereValeur !== null;
  const aEnvoyer = () => enAttente() || sansFin() !== dite;

  function expedier() {
    if (!aEnvoyer()) return;
    const trop = Math.max(0, finis.length - taille);
    const lot = { liste: finis.slice(trop), oublies: oublies + trop };
    if (plages.length > 0) lot.plages = plages;
    if (sansFin() !== dite) lot.sansFin = dite = sansFin();
    if (derniereValeur) lot.valeur = derniereValeur;
    derniereValeur = null;
    finis = [];
    oublies = 0;
    plages = [];
    dernierEnvoi = horloge();
    envoyer(lot);
  }

  function relancer() {
    if (aEnvoyer() && horloge() - debut >= periode) expedier();
  }

  function finir(echange) {
    if (!enAttente()) debut = horloge();
    finis.push(echange);
    total++;
    // Not at each one: a program may make thousands of them before the next sending.
    if (finis.length === 2 * taille) oublies += finis.splice(0, taille).length;
    relancer();
  }

  // arret: the stop that ends it. An address that nobody acknowledges ends it too.
  function ajouter(bus, partie, arret) {
    let echange = ouverts.get(bus);
    if (echange?.parties.length === PARTIES_MAX) {
      finir({ ...echange, coupe: true });
      echange = undefined;
    }
    echange ??= nouveau(bus);
    echange.parties.push(partie);
    if (arret || !partie.accuses[0]) {
      ouverts.delete(bus);
      finir(echange);
    } else ouverts.set(bus, echange);
  }

  return {
    // accuse: whether a chip answered at the address; without it, no byte is sent.
    ecrire(bus, adresse, octets, accuse, stop) {
      const envoyes = accuse ? octets : [];
      const accuses = [accuse, ...envoyes.map(() => true)];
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
      finir({ ...nouveau(bus), balayage: adresses });
    },
    // How many exchanges have ended since the start: the number of the last one (marquerPlages()).
    total: () => total,
    // The entry of the observed line: { ligne, passage } of the exchanges that start from now
    // on, for a limited time. avecFin: the line has a mark at its end. null: what ran is over.
    pendant(ou, avecFin = true) {
      // The line before was left without its end.
      if (marque) jamaisVue = true;
      annoncee = Boolean(ou) && !avecFin;
      marque = ou;
      terme = horloge() + DUREE_SANS_FIN;
      entree = total;
      tardif = false;
    },
    // The end of the line: all since its entry is of it.
    sortir() {
      if (marque && tardif) {
        if (!enAttente()) debut = horloge();
        plages.push({ de: entree, a: total, pendant: marque });
        for (const echange of ouverts.values()) {
          if (tardifs.has(echange)) echange.pendant = marque;
        }
      }
      marque = null;
      annoncee = false;
      tardif = false;
    },
    // What the observed line put in its variables: only the last one is sent.
    valeur(recue) {
      if (!enAttente()) debut = horloge();
      derniereValeur = recue;
      if (horloge() - dernierEnvoi >= periode) expedier();
      else relancer();
    },
    relancer,
    // All that is finished leaves now, whatever the period.
    expedier,
    // The program is about to wait: sends what is due. Gives in how many ms the rest will be,
    // Infinity without any: the wait must not go past it, for relancer() to send it then.
    avantAttente() {
      relancer();
      return aEnvoyer() ? debut + periode - horloge() : Infinity;
    },
    // What ran is over: all leaves, an exchange without its stop as cut.
    vider() {
      for (const echange of ouverts.values()) finir({ ...echange, coupe: true });
      ouverts.clear();
      expedier();
    },
  };
}
