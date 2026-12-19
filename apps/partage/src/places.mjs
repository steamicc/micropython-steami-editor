// Places of the requests in progress. They bound the memory that clients can hold
// without finishing anything, in an instance of 256 MB. Each can hold a body or a
// copy of 1 MiB, which costs about 3 MiB in the process: with 50 places taken, it
// was measured at 220 MB at most, 64 MB of them at rest. One address cannot take
// them all.
const PLACES_SERVICE = 50;
const PLACES_ADRESSE = 30;

export function creerPlaces({ total = PLACES_SERVICE, parAdresse = PLACES_ADRESSE } = {}) {
  // key of the address -> places taken (never 0)
  const prises = new Map();
  let occupees = 0;

  return {
    // { refus: { code, erreur } } or { rendre }, to call when the request is over
    // (further calls do nothing).
    prendre(cle) {
      const siennes = prises.get(cle) ?? 0;
      if (siennes >= parAdresse) return { refus: { code: 429, erreur: 'trop-a-la-fois' } };
      if (occupees >= total) return { refus: { code: 503, erreur: 'occupe' } };
      prises.set(cle, siennes + 1);
      occupees += 1;
      let rendue = false;
      return {
        rendre() {
          if (rendue) return;
          rendue = true;
          occupees -= 1;
          const reste = prises.get(cle) - 1;
          if (reste) prises.set(cle, reste);
          else prises.delete(cle);
        },
      };
    },
    occupees: () => occupees,
  };
}
