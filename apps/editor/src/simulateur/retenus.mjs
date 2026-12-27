// The I2C exchanges that the engine has not sent yet, for the page to have them even if the
// program then computes for ever: journalI2c.mjs writes them, as bytes, in the memory that both
// threads see (memoire.mjs), and the page looks there from time to time. The journals of the other
// buses do the same, each in a memory of its own. What the page takes there
// comes again with the next message, if there is one: the numbers tell it.

// Of a record.
const [ECHANGE, AUTRE, ECHANGE_SPI, OUVERT_SPI, OUVERT_I2C] = [1, 2, 3, 4, 5];
const [OUVERT_SERIE, OCTET_SERIE, PENDANT_SERIE] = [6, 7, 8];
const BUS = ['I2CINT', 'I2CEXT'];
const [COUPE, PENDANT, BALAYAGE, EXTERNE] = [1, 2, 4, 8];
const [LECTURE, ACCUSE] = [1, 2];
// Of an SPI exchange, with COUPE and PENDANT.
const [SELECTION, SUITE, SANS_FIL, REPRISE] = [16, 32, 64, 128];

// The board acknowledges each byte that it reads, but the last one: its end.
export const accusesLus = (n) => [true, ...Array.from({ length: n }, (_, i) => i < n - 1)];
export const accusesEcrits = (n) => new Array(n + 1).fill(true);

const ajouterEntier = (octets, n) => {
  octets.push(n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24);
};

// An exchange of journalSpi.mjs: the bytes sent, then as many received. genre: ECHANGE_SPI, or
// OUVERT_SPI for that of a selection still held, of which only the last record counts.
function encoderSpi(echange, genre = ECHANGE_SPI) {
  const { coupe, suite, pendant, selection, sansFil, reprise, parties } = echange;
  const [{ envoyes, recus }] = parties;
  const octets = [
    genre,
    (coupe ? COUPE : 0) |
      (suite ? SUITE : 0) |
      (pendant ? PENDANT : 0) |
      (selection ? SELECTION : 0) |
      (sansFil ? SANS_FIL : 0) |
      (reprise ? REPRISE : 0),
  ];
  if (pendant) {
    ajouterEntier(octets, pendant.ligne);
    ajouterEntier(octets, pendant.passage);
  }
  ajouterEntier(octets, envoyes.length);
  for (const octet of envoyes) octets.push(octet);
  for (const octet of recus) octets.push(octet);
  return octets;
}

// An exchange of journalI2c.mjs. Often called: no text here. genre: ECHANGE, or OUVERT_I2C for the
// one of its bus that has no stop yet, of which only the last record counts.
function encoderEchange({ bus, coupe, pendant, balayage, parties }, genre = ECHANGE) {
  const octets = [
    genre,
    (coupe ? COUPE : 0) |
      (pendant ? PENDANT : 0) |
      (balayage ? BALAYAGE : 0) |
      (bus === BUS[1] ? EXTERNE : 0),
  ];
  if (pendant) {
    ajouterEntier(octets, pendant.ligne);
    ajouterEntier(octets, pendant.passage);
  }
  if (balayage) octets.push(balayage.length, ...balayage);
  octets.push(parties.length);
  for (const { adresse, sens, octets: siens, accuses } of parties) {
    ajouterEntier(octets, adresse); // a mistyped one may be large
    octets.push((sens === 'lecture' ? LECTURE : 0) | (accuses[0] ? ACCUSE : 0));
    ajouterEntier(octets, siens.length);
    for (const octet of siens) octets.push(octet);
  }
  return octets;
}

// The line of journalSerie.mjs that is not ended yet: its bytes so far. Those that follow come one
// by one, in records of their own.
function encoderSerie({ pendant, parties: [{ octets: siens }] }) {
  const octets = [OUVERT_SERIE, pendant ? PENDANT : 0];
  if (pendant) {
    ajouterEntier(octets, pendant.ligne);
    ajouterEntier(octets, pendant.passage);
  }
  ajouterEntier(octets, siens.length);
  for (const octet of siens) octets.push(octet);
  return octets;
}

function encoderPendant({ ligne, passage }) {
  const octets = [PENDANT_SERIE];
  ajouterEntier(octets, ligne);
  ajouterEntier(octets, passage);
  return octets;
}

// { valeur }, { sansFin }, { plage } or { element }, an item of a journal that has few of them.
function encoderAutre(champs) {
  const texte = new TextEncoder().encode(JSON.stringify(champs));
  const entete = [AUTRE];
  ajouterEntier(entete, texte.length);
  const octets = new Uint8Array(entete.length + texte.length);
  octets.set(entete);
  octets.set(texte, entete.length);
  return octets;
}

// Gives the batch that the engine would have sent, but for plages and oublies, always there, and
// for ouvert and ouverts, there only when the memory tells something of them.
function decoder(octets) {
  const lot = { liste: [], oublies: 0, plages: [] };
  let rang = 0;
  const un = () => octets[rang++];
  const entier = () => (un() | (un() << 8) | (un() << 16) | (un() << 24)) >>> 0;
  const suite = (n) => octets.subarray(rang, (rang += n));
  function partie() {
    const adresse = entier();
    const drapeaux = un();
    const siens = Array.from(suite(entier()));
    const lue = Boolean(drapeaux & LECTURE);
    const accuses = lue ? accusesLus(siens.length) : accusesEcrits(siens.length);
    return {
      ...{ adresse, sens: lue ? 'lecture' : 'ecriture', octets: siens },
      accuses: drapeaux & ACCUSE ? accuses : [false],
    };
  }
  function echangeSpi() {
    const drapeaux = un();
    const debut = {
      bus: 'SPIEXT',
      origine: 'simule',
      coupe: Boolean(drapeaux & COUPE),
      ...(drapeaux & SUITE && { suite: true }),
      ...(drapeaux & PENDANT && { pendant: { ligne: entier(), passage: entier() } }),
      selection: Boolean(drapeaux & SELECTION),
      ...(drapeaux & SANS_FIL && { sansFil: true }),
      ...(drapeaux & REPRISE && { reprise: true }),
    };
    const n = entier();
    const envoyes = Array.from(suite(n));
    return { ...debut, parties: [{ sens: 'double', envoyes, recus: Array.from(suite(n)) }] };
  }
  function serie() {
    const debut = { bus: 'SERIE', origine: 'simule', coupe: false };
    const pendant = un() & PENDANT ? { ligne: entier(), passage: entier() } : null;
    const siens = Array.from(suite(entier()));
    return {
      ...debut,
      ...(pendant && { pendant }),
      parties: [{ sens: 'ecriture', octets: siens }],
    };
  }
  while (rang < octets.length) {
    const genre = un();
    if (genre === OUVERT_SERIE) {
      lot.ouvert = serie();
      continue;
    }
    if (genre === OCTET_SERIE) {
      lot.ouvert.parties[0].octets.push(un());
      continue;
    }
    if (genre === PENDANT_SERIE) {
      lot.ouvert.pendant = { ligne: entier(), passage: entier() };
      continue;
    }
    if (genre === ECHANGE_SPI) {
      lot.liste.push(echangeSpi());
      lot.ouvert = null; // the held one, if any, has ended
      continue;
    }
    if (genre === OUVERT_SPI) {
      lot.ouvert = echangeSpi();
      continue;
    }
    if (genre === AUTRE) {
      const { plage, element, ...champs } = JSON.parse(new TextDecoder().decode(suite(entier())));
      if (plage) lot.plages.push(plage);
      if (element) lot.liste.push(element);
      if (element?.bus === 'SERIE') lot.ouvert = null; // it was the open one
      Object.assign(lot, champs);
      continue;
    }
    const drapeaux = un();
    const echange = {
      bus: BUS[drapeaux & EXTERNE ? 1 : 0],
      origine: 'simule',
      coupe: genre === OUVERT_I2C || Boolean(drapeaux & COUPE),
      ...(drapeaux & PENDANT && { pendant: { ligne: entier(), passage: entier() } }),
      parties: [],
      ...(drapeaux & BALAYAGE && { balayage: Array.from(suite(un())) }),
    };
    echange.parties = Array.from({ length: un() }, partie);
    const ouvert = genre === OUVERT_I2C;
    if (!ouvert) lot.liste.push(echange);
    // One that has ended was the open one of its bus.
    lot.ouverts = { ...lot.ouverts, [echange.bus]: ouvert ? echange : null };
  }
  return lot;
}

const ENCODEURS = { SPIEXT: encoderSpi, I2CINT: encoderEchange, I2CEXT: encoderEchange };
const encoderElement = (element) =>
  (ENCODEURS[element.bus] ?? ((e) => encoderAutre({ element: e })))(element);
const encoderOuvert = (element) => {
  if (element.bus === 'SERIE') return encoderSerie(element);
  return element.bus === 'SPIEXT'
    ? encoderSpi(element, OUVERT_SPI)
    : encoderEchange(element, OUVERT_I2C);
};

// Of the engine. zone: retenus of coteMoteur(). Each one but envoye() is false without room.
export const creerTemoin = (zone) => ({
  element: (element) => zone.ajouter(encoderElement(element)),
  // The item that has not ended. For a line of text, octet(), one more byte of it, and pendant(),
  // the line of the program that it is now of, follow.
  ouvert: (element) => zone.ajouter(encoderOuvert(element)),
  octet: (octet) => zone.ajouter([OCTET_SERIE, octet]),
  pendant: (pendant) => zone.ajouter(encoderPendant(pendant)),
  plage: (plage) => zone.ajouter(encoderAutre({ plage })),
  autre: (champs) => zone.ajouter(encoderAutre(champs)),
  // All the exchanges up to the number total have left.
  envoye: (total) => zone.oublier(total),
});

// Nobody reads what waits.
export const SANS_TEMOIN = Object.freeze({
  ...{ element: () => true, ouvert: () => true, plage: () => true, autre: () => true },
  ...{ octet: () => true, pendant: () => true },
  envoye() {},
});

// Of the page, for one engine. lire(): lireRetenus() of creerMemoire(); garder(lot): what the page
// does with a batch.
export function creerReception({ lire, garder }) {
  let envoyes = 0; // how many exchanges the messages have told
  let connus = 0; // those, or more: taken in the memory
  let version = 0; // of what was last seen there
  let lus = 0; // how many bytes of it were taken

  return {
    // A message of the engine: without what was taken before it.
    recevoir(lot) {
      const deja = connus - envoyes;
      envoyes += lot.oublies + lot.liste.length;
      connus = Math.max(connus, envoyes);
      const liste = lot.liste.slice(Math.max(0, deja - lot.oublies));
      const oublies = Math.max(0, lot.oublies - deja);
      const autre =
        [lot.plages, lot.valeur, lot.ouverts, lot.fond].some(Boolean) ||
        [lot.sansFin, lot.ouvert].some((v) => v !== undefined);
      if (liste.length > 0 || oublies > 0 || autre) garder({ ...lot, liste, oublies });
    },
    // Called from time to time: takes what has waited since the last call, or all of it. What
    // changes from one call to the next leaves by messages: nothing is told twice as often.
    regarder(tout = false) {
      const vu = lire();
      if (!vu) return;
      if (vu.version !== version) {
        version = vu.version;
        lus = 0;
        if (!tout) return;
      }
      // Another number: the message before is still on its way.
      if (vu.octets.length === lus || vu.avant !== envoyes) return;
      lus = vu.octets.length;
      const { liste, ...reste } = decoder(vu.octets);
      const nouveaux = liste.slice(connus - envoyes);
      connus = envoyes + liste.length;
      garder({ ...reste, liste: nouveaux });
    },
  };
}
