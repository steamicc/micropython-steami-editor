// Puts the service together: store, limits, HTTP server, log, clean stop.
import { once } from 'node:events';
import { setTimeout as attendre } from 'node:timers/promises';
import { creerCopies } from './copies.mjs';
import { creerServeur } from './http.mjs';
import { creerLimites } from './limites.mjs';
import { creerStockageMemoire } from './stockageMemoire.mjs';
import { creerStockageS3, ErreurStockage } from './stockageS3.mjs';

const DELAI_MAX = 60 * 1000;
const JOUR = 24 * 60 * 60 * 1000;
// Time left to the requests in progress when the service stops.
const DELAI_ARRET = 8 * 1000;

// The same store, with one log line per failure: operation and status, nothing
// else. Errors are replaced, so that no message of the store goes further.
export function surveiller(stockage, journal) {
  function echec(operation, erreur) {
    const statut = erreur instanceof ErreurStockage ? erreur.statut : 'erreur';
    journal(`stockage en panne : ${operation}, ${statut}`);
    return new ErreurStockage(operation, statut);
  }
  const surveillee =
    (operation) =>
    async (...args) => {
      try {
        return await stockage[operation](...args);
      } catch (erreur) {
        throw echec(operation, erreur);
      }
    };
  return {
    creer: surveillee('creer'),
    lire: surveillee('lire'),
    remplacer: surveillee('remplacer'),
    async *lister() {
      try {
        yield* stockage.lister();
      } catch (erreur) {
        throw echec('lister', erreur);
      }
    },
  };
}

// Counts the store (the first time, it opens the creations); tries again with a growing delay.
export async function ouvrirCreations({ limites, stockage, signal, delai = 1000 }) {
  // The same list, which ends with an error when the service stops.
  const interruptible = {
    async *lister() {
      for await (const objet of stockage.lister()) {
        signal.throwIfAborted();
        yield objet;
      }
    },
  };
  while (!signal.aborted) {
    try {
      await limites.recompter(interruptible);
      return;
    } catch {
      // Already logged by surveiller(). The wait rejects when the service stops.
      await attendre(delai, undefined, { signal }).catch(() => {});
      delai = Math.min(delai * 2, DELAI_MAX);
    }
  }
}

// Counts the store at once, then every day while the instance runs: without it the
// total would only go up, deletions and expired copies never being taken off.
export async function compterChaqueJour({ periode = JOUR, ...options }) {
  const { signal } = options;
  while (!signal.aborted) {
    await ouvrirCreations(options);
    // The wait rejects when the service stops.
    await attendre(periode, undefined, { signal, ref: false }).catch(() => {});
  }
}

// Starts the service; returns the function that stops it.
export async function demarrer({ port, origines, enteteIp, creationsFermees, s3 }, journal) {
  if (!s3) journal('ATTENTION : stockage en mémoire, tout est perdu à l’arrêt (développement)');
  if (creationsFermees) journal('créations fermées : lectures et suppressions seulement');
  const stockage = surveiller(s3 ? creerStockageS3(s3) : creerStockageMemoire(), journal);
  const limites = creerLimites();
  const copies = creerCopies({ stockage });
  const serveur = creerServeur({
    copies,
    limites,
    origines,
    enteteIp,
    creationsFermees,
    journal,
  });
  serveur.listen(port);
  await once(serveur, 'listening');
  journal(`service démarré, port ${serveur.address().port}`);
  const arret = new AbortController();
  compterChaqueJour({ limites, stockage, signal: arret.signal });

  return async function arreter() {
    arret.abort();
    const ferme = once(serveur, 'close');
    serveur.close();
    const minuteur = setTimeout(() => serveur.closeAllConnections(), DELAI_ARRET);
    await ferme;
    clearTimeout(minuteur);
    journal('service arrêté');
  };
}
