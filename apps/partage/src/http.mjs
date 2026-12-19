// HTTP layer: routes, headers, limits, then the rules of copies.mjs.
// Nothing about a request (address, number, path) is ever logged.
import { createServer } from 'node:http';
import { cleAdresse } from './limites.mjs';
import { creerPlaces } from './places.mjs';
import { ErreurStockage } from './stockageS3.mjs';

const TAILLE_MAX = 1048576;
// Version, nonce and authentication tag: the smallest possible copy.
const TAILLE_MIN = 29;
// After an answer given before the end of the body, the rest is read and thrown
// away during this time, then the connection is cut. Cutting at once could make
// the client lose the answer.
const SURSIS = 1000;
// A connection where nothing moves for this long is cut (stalled reader).
const INACTIVITE = 30 * 1000;

const ERREURS = {
  400: 'invalide',
  403: 'refuse',
  404: 'absente',
  405: 'methode',
  409: 'pris',
  410: 'supprimee',
  413: 'trop-gros',
  429: 'trop-de-demandes',
  503: 'indisponible',
  507: 'plein',
};

// The body as bytes; 'trop-gros' past the limit; null if the client cut it.
function lireCorps(requete) {
  return new Promise((resoudre) => {
    let morceaux = [];
    let taille = 0;
    requete.on('data', (morceau) => {
      taille += morceau.length;
      if (taille <= TAILLE_MAX) {
        morceaux.push(morceau);
      } else {
        // Keeps flowing, without being kept, until repondre() cuts it.
        morceaux = [];
        resoudre('trop-gros');
      }
    });
    requete.on('end', () => resoudre(Buffer.concat(morceaux)));
    requete.on('error', () => resoudre(null));
    requete.on('close', () => resoudre(null));
  });
}

export function creerServeur({
  copies,
  limites,
  origines,
  enteteIp,
  places = creerPlaces(),
  inactivite = INACTIVITE,
  journal = (ligne) => console.log(ligne),
}) {
  // First entry of the configured header, otherwise the address of the socket.
  function adresseClient(requete) {
    const entete = requete.headers[enteteIp.toLowerCase()];
    return entete?.split(',')[0].trim() || requete.socket.remoteAddress;
  }

  function poserEntetes(requete, reponse) {
    reponse.setHeader('Cache-Control', 'no-store');
    reponse.setHeader('X-Content-Type-Options', 'nosniff');
    reponse.setHeader('X-Partage', '1');
    reponse.setHeader('Vary', 'Origin');
    const origine = requete.headers.origin;
    if (!origines.includes(origine)) return;
    reponse.setHeader('Access-Control-Allow-Origin', origine);
    reponse.setHeader('Access-Control-Expose-Headers', 'X-Partage');
    if (requete.method !== 'OPTIONS') return;
    reponse.setHeader('Access-Control-Allow-Methods', 'GET, PUT, DELETE');
    reponse.setHeader(
      'Access-Control-Allow-Headers',
      'X-Empreinte-Jeton, Authorization, Content-Type',
    );
    reponse.setHeader('Access-Control-Max-Age', '86400');
  }

  function repondre(requete, reponse, { code, octets, json }) {
    let corps = octets;
    if (octets) {
      reponse.setHeader('Content-Type', 'application/octet-stream');
    } else if (json || ERREURS[code]) {
      reponse.setHeader('Content-Type', 'application/json');
      corps = JSON.stringify(json ?? { erreur: ERREURS[code] });
    }
    // The service is stopping: no further request on this connection.
    if (!serveur.listening) reponse.setHeader('Connection', 'close');
    reponse.on('finish', () => {
      if (requete.complete) return;
      setTimeout(() => {
        if (!requete.complete) requete.socket.destroy();
      }, SURSIS).unref();
    });
    reponse.writeHead(code).end(corps);
  }

  async function ranger(requete, id) {
    const empreinte = requete.headers['x-empreinte-jeton'] ?? '';
    if (!/^[0-9a-f]{64}$/.test(empreinte)) return { code: 400 };
    if (Number(requete.headers['content-length']) > TAILLE_MAX) return { code: 413 };
    if (limites.creationsEpuisees(adresseClient(requete))) return { code: 429 };
    const corps = await lireCorps(requete);
    if (corps === null) return null;
    if (corps === 'trop-gros') return { code: 413 };
    if (corps.length < TAILLE_MIN) return { code: 400 };
    const refus = limites.creation(adresseClient(requete), corps.length);
    return refus ? { code: refus } : copies.ranger(id, corps, empreinte);
  }

  async function lire(requete, id) {
    // Client already gone: nobody to read for.
    if (requete.socket.destroyed) return null;
    const refus = limites.lecture(adresseClient(requete));
    return refus ? { code: refus } : copies.lire(id);
  }

  async function supprimer(requete, id) {
    const jeton = requete.headers.authorization?.match(/^Bearer ([0-9a-f]{32})$/i)?.[1];
    // The scheme ignores case, the token does not.
    if (!jeton || jeton !== jeton.toLowerCase()) return { code: 403 };
    const refus = limites.lecture(adresseClient(requete));
    return refus ? { code: refus } : copies.supprimer(id, jeton);
  }

  const METHODES = { GET: lire, PUT: ranger, DELETE: supprimer };

  // The answer to a request, or null when the client went away.
  async function traiter(requete, reponse) {
    const { method } = requete;
    const chemin = requete.url.split('?')[0];
    if (method === 'OPTIONS') return { code: 204 };
    if (chemin === '/sante') {
      if (method === 'GET') return { code: 200, json: { pret: limites.pret() } };
      reponse.setHeader('Allow', 'GET, OPTIONS');
      return { code: 405 };
    }
    const { refus, rendre } = places.prendre(cleAdresse(adresseClient(requete)));
    if (refus) return { code: refus };
    const fermee = new Promise((suite) => reponse.once('close', suite));
    try {
      return await traiterCopie(requete, reponse, chemin);
    } finally {
      // Given back once the work is over AND the answer is sent or its connection
      // closed: a store call goes on, with its buffer, after the client has left.
      // It always ends (10 s timeout of stockageS3.mjs), so no place is lost.
      fermee.then(rendre);
    }
  }

  async function traiterCopie(requete, reponse, chemin) {
    const { method } = requete;
    const id = chemin.match(/^\/v1\/copies\/([^/]*)$/)?.[1];
    if (id === undefined) return { code: 404 };
    if (!Object.hasOwn(METHODES, method)) {
      reponse.setHeader('Allow', 'GET, PUT, DELETE, OPTIONS');
      return { code: 405 };
    }
    if (!/^[0-9a-f]{32}$/.test(id)) return { code: 400 };
    return METHODES[method](requete, id);
  }

  const serveur = createServer(async (requete, reponse) => {
    poserEntetes(requete, reponse);
    let resultat;
    try {
      resultat = await traiter(requete, reponse);
    } catch (erreur) {
      // Failures of the store are logged by surveiller() (service.mjs). Of any
      // other error, only the type: its message could name a copy.
      if (!(erreur instanceof ErreurStockage)) {
        journal(`erreur interne : ${erreur?.constructor?.name}`);
      }
      resultat = { code: 503 };
    }
    if (resultat) repondre(requete, reponse, resultat);
  });
  serveur.timeout = inactivite;
  // Slow clients: 10 s for the headers, 60 s for the whole request (1 MiB on a
  // poor school network). Idle connections are kept longer than a gateway does.
  serveur.headersTimeout = 10 * 1000;
  serveur.requestTimeout = 60 * 1000;
  serveur.keepAliveTimeout = 65 * 1000;
  return serveur;
}
