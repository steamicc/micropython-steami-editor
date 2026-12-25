// The I2C exchanges of the program, gathered in batches for the page. Each has the shape that
// src/bus/phrases.mjs reads, without any time: nothing is measured here.

// The board acknowledges each byte that it reads, but the last one: its end.
const accusesLus = (n) => [true, ...Array.from({ length: n }, (_, i) => i < n - 1)];

// A line left by return has no mark at its end: its mark does not go on beyond this, as the
// capture of the board, which lasts at most as long.
const DUREE_SANS_FIN = 50; // ms

// A program that never stops an exchange (writeto(..., False) in a loop) would make it grow
// without limit: beyond this many parts, it is cut and goes on in another one.
const PARTIES_MAX = 16;

// envoyer({ liste, oublies }): the exchanges finished since the last sending, the last taille of
// them; oublies: how many before those are lost. horloge() gives milliseconds. periode: between
// two sendings while the program goes on.
export function creerJournalI2c({ envoyer, horloge, taille = 500, periode = 100 }) {
  let finis = [];
  let oublies = 0;
  let debut = 0; // when the first of finis was finished
  const ouverts = new Map(); // bus -> its exchange that waits for its stop
  let marque = null; // the line of the program that runs, when it is known
  let terme = Infinity; // when it is over without saying so

  const nouveau = (bus) => ({
    bus,
    origine: 'simule',
    coupe: false,
    ...(marque && horloge() <= terme && { pendant: marque }),
    parties: [],
  });

  function expedier() {
    if (finis.length === 0) return;
    const trop = Math.max(0, finis.length - taille);
    const lot = { liste: finis.slice(trop), oublies: oublies + trop };
    finis = [];
    oublies = 0;
    envoyer(lot);
  }

  function relancer() {
    if (finis.length > 0 && horloge() - debut >= periode) expedier();
  }

  function finir(echange) {
    if (finis.length === 0) debut = horloge();
    finis.push(echange);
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
    // { ligne, passage } of the exchanges that start from now on; null: not known. For a
    // limited time: a line left by return or by an error says nothing at its end.
    pendant(ou) {
      marque = ou;
      terme = horloge() + DUREE_SANS_FIN;
    },
    relancer,
    // The program is about to wait: sends what is due. Gives in how many ms the rest will be,
    // Infinity without any: the wait must not go past it, for relancer() to send it then.
    avantAttente() {
      relancer();
      return finis.length > 0 ? debut + periode - horloge() : Infinity;
    },
    // What ran is over: all leaves, an exchange without its stop as cut.
    vider() {
      for (const echange of ouverts.values()) finir({ ...echange, coupe: true });
      ouverts.clear();
      expedier();
    },
  };
}
