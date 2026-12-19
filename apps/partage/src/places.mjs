// Places of the requests in progress. They bound the memory that clients can hold,
// in an instance of 256 MB. The worst case is uploads of 1 MiB that finish together,
// 5 to 6 MiB each in the process: with 30 places taken, the container was measured
// at 197 MB at most (22 MB at rest); with 50, it was killed for lack of memory.
// One address cannot take them all.
const PLACES_SERVICE = 30;
const PLACES_ADRESSE = 20;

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
