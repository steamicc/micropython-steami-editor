// Client of the sharing service (apps/partage, see its README for the routes).
// Every failure is an ErreurService with a `code`; nothing here shows a text.
//
// An answer without `X-Partage: 1` did not come from the service (school filter,
// captive portal): it is `panne` whatever its status, so that a link is never
// called unreadable because a page of another server answered 200.

const TAILLE_MAX_COPIE = 1048576;
const REPRISE = 1000;

export class ErreurService extends Error {
  // code: 'reseau' | 'panne' | 'plein' | 'trop' | 'introuvable' | 'supprimee' | 'annule'
  // | 'trop-grand' (lire: a body no copy can have)
  constructor(code) {
    super(code);
    this.name = 'ErreurService';
    this.code = code;
  }
}

function pause(ms, signal) {
  return new Promise((resoudre) => {
    if (signal?.aborted) return resoudre();
    const minuteur = setTimeout(fin, ms);
    function fin() {
      clearTimeout(minuteur);
      signal?.removeEventListener('abort', fin);
      resoudre();
    }
    signal?.addEventListener('abort', fin, { once: true });
  });
}

// To send a copy: the usual delay, and the time of its bytes on the slow line of a
// school (25 bytes per ms, 200 kbit/s). 57 s for 1 MiB: the service waits 60 s.
const DEBIT_LENT = 25;

export function creerClient({
  adresse,
  fetch: appeler = globalThis.fetch,
  delai = 15000,
  // Waits before the single retry; injectable so that tests do not wait.
  attendre = pause,
} = {}) {
  const base = String(adresse ?? '').replace(/\/+$/, '');

  // One attempt: { statut, erreur, corps } or an ErreurService (`reseau`,
  // `annule`, `panne` for an answer that is not the service's).
  async function essayer(methode, id, { entetes, corps, signal, octets, limite = delai }) {
    if (signal?.aborted) throw new ErreurService('annule');
    const controleur = new AbortController();
    const minuteur = setTimeout(() => {
      controleur.abort();
    }, limite);
    const arreter = () => controleur.abort();
    signal?.addEventListener('abort', arreter, { once: true });
    try {
      const reponse = await appeler(`${base}/v1/copies/${id}`, {
        method: methode,
        headers: entetes,
        body: corps,
        signal: controleur.signal,
        cache: 'no-store',
        credentials: 'omit',
      });
      if (reponse.headers.get('X-Partage') !== '1') throw new ErreurService('panne');
      const statut = reponse.status;
      if (statut >= 200 && statut < 300 && octets) {
        const lu = await reponse.arrayBuffer();
        if (lu.byteLength > TAILLE_MAX_COPIE) throw new ErreurService('trop-grand');
        return { statut, octets: lu };
      }
      let erreur = null;
      if (statut === 429) {
        // Only a body that is not JSON is ignored: an abort or a timeout while
        // reading must reach the caller (annule, reseau).
        const texte = await reponse.text();
        try {
          erreur = JSON.parse(texte)?.erreur ?? null;
        } catch {
          erreur = null;
        }
      } else {
        // The body is not needed: let the connection go.
        reponse.body?.cancel?.().catch(() => {});
      }
      return { statut, erreur };
    } catch (e) {
      if (e instanceof ErreurService) throw e;
      if (signal?.aborted) throw new ErreurService('annule');
      throw new ErreurService('reseau');
    } finally {
      clearTimeout(minuteur);
      signal?.removeEventListener('abort', arreter);
    }
  }

  // Runs the request, once more after a short wait if the service asks to come
  // back shortly (503, or 429 `trop-a-la-fois`). Never more than twice.
  async function demander(methode, id, options) {
    let resultat = await essayer(methode, id, options);
    if (
      resultat.statut === 503 ||
      (resultat.statut === 429 && resultat.erreur === 'trop-a-la-fois')
    ) {
      await attendre(REPRISE, options.signal);
      if (options.signal?.aborted) throw new ErreurService('annule');
      resultat = await essayer(methode, id, options);
    }
    return resultat;
  }

  // The failure for a status that is not a success.
  function echec(statut, commun = {}) {
    if (commun[statut]) return new ErreurService(commun[statut]);
    if (statut === 429) return new ErreurService('trop');
    if (statut === 507) return new ErreurService('plein');
    return new ErreurService('panne');
  }

  return {
    // 201 created, 200 the same copy again: both are success. 409 (number taken
    // by another copy) is a failure, `panne`; 410 is `supprimee`.
    async ranger(id, octets, empreinte, { signal } = {}) {
      const r = await demander('PUT', id, {
        entetes: { 'X-Empreinte-Jeton': empreinte, 'Content-Type': 'application/octet-stream' },
        corps: octets,
        signal,
        limite: delai + Math.ceil(octets.byteLength / DEBIT_LENT),
      });
      if (r.statut === 200 || r.statut === 201) return { creee: r.statut === 201 };
      throw echec(r.statut, { 410: 'supprimee' });
    },

    // The copy, as an ArrayBuffer.
    async lire(id, { signal } = {}) {
      const r = await demander('GET', id, { signal, octets: true });
      if (r.statut === 200) return r.octets;
      throw echec(r.statut, { 404: 'introuvable', 410: 'supprimee' });
    },

    async supprimer(id, jeton, { signal } = {}) {
      const r = await demander('DELETE', id, {
        entetes: { Authorization: `Bearer ${jeton}` },
        signal,
      });
      if (r.statut === 204) return;
      throw echec(r.statut, { 404: 'introuvable', 410: 'supprimee' });
    },
  };
}
