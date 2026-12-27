// The messages of the engine (moteur.worker.mjs) to the page: each is said here once. What is
// often read or large goes through the shared memory instead (memoire.mjs).
//
//   pret                    the engine is loaded
//   echec { message }       it cannot be
//   sortie { texte, serie? }  what the program prints; the page acknowledges it (accuser()). serie:
//                           the batch of serie that goes with this packet
//   annonce { etat }        what the radio advertises from now on (air.mjs)
//   lien { a, message }     a message of a connection for the board a (liaison.mjs)
//   place                   a queue that the page fills, of these messages or of the keyboard, has
//                           room again (deposerTout())
//   place { quoi: 'modules' }  the engine has read a batch of the modules of the page: what it
//                           says next comes after it (modulesExternes.mjs)
//   jacdac { cle, service, genre, code, octets, duProgramme }  of a module of the page, genre
//                           'registre': a register has these bytes from now on, written by the
//                           program or by a batch; 'commande'; 'identifier'
//   echanges { liste, oublies }  the I2C exchanges finished since the last one, the last of them,
//                           and how many before those are lost; ouverts: { bus: the one that waits
//                           for its stop }, if there is one; plages and sansFin: of the
//                           observed line, and valeur, what it put in its variables (journalI2c.mjs)
//   echangesJacdac { liste, oublies }  those of the Jacdac line, and plages, as echanges; fond:
//                           { liste, oublies } of its background frames, apart (journalJacdac.mjs)
//   echangesSpi { liste, oublies }  those of SPI(2), and plages, as echanges; ouvert: that of the
//                           selection still held, or null (journalSpi.mjs)
//   serie { liste, oublies }  the lines that the program printed since the last one, and plages, as
//                           echanges; ouvert: the line not ended yet (journalSerie.mjs)
//   pause { ligne, precedente, debut, variables, total }  the step by step is stopped before the
//                           line ligne of main.py, after precedente (null at the first one); debut:
//                           how many exchanges had ended when precedente was last entered;
//                           variables: [[nom, texte, change]], some of total (variablesPas.mjs)
//   bilan { precedente, debut, variables, total }  the same, once a step by step is over by itself
//   son                     there are notes of the buzzer to read (lireNotes())
//   clavier { attend }      the program looks at the keyboard; attend: it waits for a line
//   fin { raison, perdu }   what ran is over, raison 'normale' or 'erreur'; perdu: the engine takes
//                           nothing more
const DONNEES = {
  pret: () => ({}),
  echec: (message) => ({ message }),
  // In one message: a program that prints without pause sends no more of them.
  sortie: (texte, serie) => ({ texte, ...(serie && { serie: DONNEES.serie(serie) }) }),
  annonce: (etat) => ({ etat }),
  lien: (a, message) => ({ a, message }),
  place: (quoi) => (quoi ? { quoi } : {}),
  jacdac: ({ cle, service, genre, code, octets, duProgramme }) => ({
    ...{ cle, service, genre, code, octets, duProgramme },
  }),
  echanges: ({ liste, oublies, plages, ouverts, sansFin, valeur }) => ({
    ...{ liste, oublies },
    ...(ouverts && { ouverts }),
    ...(plages && { plages }),
    ...(sansFin !== undefined && { sansFin }),
    ...(valeur && { valeur }),
  }),
  echangesJacdac: ({ liste, oublies, plages, fond }) => ({
    ...{ liste, oublies },
    ...(plages && { plages }),
    ...(fond && { fond }),
  }),
  echangesSpi: ({ liste, oublies, plages, ouvert }) => ({
    ...{ liste, oublies },
    ...(plages && { plages }),
    ...(ouvert !== undefined && { ouvert }),
  }),
  serie: ({ liste, oublies, plages, ouvert }) => ({
    ...{ liste, oublies },
    ...(plages && { plages }),
    ...(ouvert && { ouvert }),
  }),
  pause: ({ ligne, precedente, debut, variables, total }) => ({
    ...{ ligne, precedente, debut, variables, total },
  }),
  bilan: ({ precedente, debut, variables, total }) => ({ precedente, debut, variables, total }),
  son: () => ({}),
  clavier: (attend) => ({ attend }),
  fin: ({ fin, perdu }) => ({ raison: fin, perdu }),
};

// poster: the postMessage() of the worker, taken before confiner() removes it. Gives one function
// for each message: courrier.sortie('a').
export const creerCourrier = (poster) =>
  Object.fromEntries(
    Object.entries(DONNEES).map(([type, donnees]) => [
      type,
      (...recu) => poster({ type, ...donnees(...recu) }),
    ]),
  );

// An engine without a page.
export const SANS_PAGE = Object.freeze(creerCourrier(() => {}));

// Of the modules of the page: also for a message that comes after a stop, for what the program
// does in its finally. externes: null without them.
export function relayerModules(message, externes) {
  if (message.type === 'jacdac' || message.quoi === 'modules') externes?.recevoir(message);
}

// What any page does with a message, which it may then use too. air, externes: null for a board
// alone. Not for one that comes after a stop: it is dropped.
export function relayer(message, { memoire, air, externes = null }) {
  relayerModules(message, externes);
  if (message.type === 'annonce') air?.publier(message.etat);
  if (message.type === 'lien') air?.transmettre(message.a, message.message);
  if (message.type === 'place') memoire.deposerTout();
}
