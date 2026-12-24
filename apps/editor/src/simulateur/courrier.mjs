// The messages of the engine (moteur.worker.mjs) to the page: each is said here once. What is
// often read or large goes through the shared memory instead (memoire.mjs).
//
//   pret                    the engine is loaded
//   echec { message }       it cannot be
//   sortie { texte }        what the program prints; the page acknowledges it (accuser())
//   annonce { etat }        what the radio advertises from now on (air.mjs)
//   lien { a, message }     a message of a connection for the board a (liaison.mjs)
//   place                   a queue that the page fills, of these messages or of the keyboard, has
//                           room again (deposerTout())
//   son                     there are notes of the buzzer to read (lireNotes())
//   clavier { attend }      the program looks at the keyboard; attend: it waits for a line
//   fin { raison, perdu }   what ran is over, raison 'normale' or 'erreur'; perdu: the engine takes
//                           nothing more
const DONNEES = {
  pret: () => ({}),
  echec: (message) => ({ message }),
  sortie: (texte) => ({ texte }),
  annonce: (etat) => ({ etat }),
  lien: (a, message) => ({ a, message }),
  place: () => ({}),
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

// What any page does with a message, which it may then use too. air: null for a board alone.
// Not for one that comes after a stop: it is dropped.
export function relayer(message, { memoire, air }) {
  if (message.type === 'annonce') air?.publier(message.etat);
  if (message.type === 'lien') air?.transmettre(message.a, message.message);
  if (message.type === 'place') memoire.deposerTout();
}
