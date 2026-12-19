// Places of the requests in progress. They bound the memory and the connections
// that clients can hold without finishing anything (256 MB instance, 1 MiB each).
const PLACES_SERVICE = 80;
const PLACES_ADRESSE = 40;

export function creerPlaces({ total = PLACES_SERVICE, parAdresse = PLACES_ADRESSE } = {}) {
  // key of the address -> places taken (never 0)
  const prises = new Map();
  let occupees = 0;

  return {
    // { refus: HTTP code } or { rendre }, to call when the request is over
    // (further calls do nothing).
    prendre(cle) {
      const siennes = prises.get(cle) ?? 0;
      if (siennes >= parAdresse) return { refus: 429 };
      if (occupees >= total) return { refus: 503 };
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
