// Rules of the copies: what to answer to a PUT, a GET and a DELETE, on top of
// a store with the contract of stockageMemoire.mjs. No HTTP here.
import { createHash, timingSafeEqual } from 'node:crypto';

const JOUR = 24 * 60 * 60 * 1000;
// A copy is rewritten (lease renewed) on reading when older than this.
export const RENOUVELLEMENT = 30 * JOUR;
// Past this age a copy is refused (and erased by the lifecycle rule of the store).
export const EXPIRATION = 395 * JOUR;
const ESSAIS_SUPPRESSION = 5;
// Longest time that a reader waits for the renewal of the lease.
const ATTENTE_RENOUVELLEMENT = 2 * 1000;

// The fingerprint stored for a deletion token: SHA-256 as lowercase hex.
export function empreinteDuJeton(jeton) {
  return createHash('sha256').update(jeton).digest('hex');
}

// Compares two strings through their SHA-256 hashes (same length, constant time).
function memeTexte(a, b) {
  const ha = createHash('sha256').update(String(a)).digest();
  const hb = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

export function creerCopies({
  stockage,
  maintenant = Date.now,
  attenteRenouvellement = ATTENTE_RENOUVELLEMENT,
}) {
  const expiree = (objet) => maintenant() - objet.date > EXPIRATION;

  // Same bytes, same meta. The ETag condition makes a copy deleted (or renewed)
  // meanwhile stay as it is. Never rejects: a failure, already logged by
  // surveiller() (service.mjs), does not concern the reader.
  async function renouveler(id, { octets, meta, etag }) {
    try {
      await stockage.remplacer(id, octets, meta, etag);
    } catch {
      // ignored on purpose
    }
  }

  return {
    // Never overwrites: a copy is written once under its number.
    async ranger(id, octets, empreinte) {
      if (await stockage.creer(id, octets, { etat: 'copie', empreinte })) return { code: 201 };
      const existant = await stockage.lire(id);
      // Erased between the two calls: the client retries with the same number.
      if (!existant) return { code: 503 };
      // An expired object not yet erased still holds its number.
      if (expiree(existant)) return { code: 409 };
      if (existant.meta.etat === 'supprimee') return { code: 410 };
      return memeTexte(existant.meta.empreinte, empreinte) ? { code: 200 } : { code: 409 };
    },

    // `enCours`, when present: a promise that resolves when the store call still
    // running after the answer has ended (it holds the bytes of the copy).
    async lire(id) {
      const objet = await stockage.lire(id);
      if (!objet || expiree(objet)) return { code: 404 };
      if (objet.meta.etat === 'supprimee') return { code: 410 };
      if (maintenant() - objet.date > RENOUVELLEMENT) {
        const enCours = renouveler(id, objet);
        let minuteur;
        const tard = new Promise((suite) => {
          minuteur = setTimeout(suite, attenteRenouvellement, true);
        });
        const enRetard = await Promise.race([enCours, tard]);
        clearTimeout(minuteur);
        if (enRetard) return { code: 200, octets: objet.octets, enCours };
      }
      return { code: 200, octets: objet.octets };
    },

    async supprimer(id, jeton) {
      for (let essai = 0; essai < ESSAIS_SUPPRESSION; essai += 1) {
        const objet = await stockage.lire(id);
        if (!objet || expiree(objet)) return { code: 404 };
        if (objet.meta.etat === 'supprimee') return { code: 410 };
        if (!memeTexte(objet.meta.empreinte, empreinteDuJeton(jeton))) return { code: 403 };
        // The mark keeps only the number and the date: no fingerprint, no content.
        if (await stockage.remplacer(id, new Uint8Array(0), { etat: 'supprimee' }, objet.etag)) {
          return { code: 204 };
        }
        // Changed meanwhile (e.g. a renewal): read again, a deletion must win.
      }
      return { code: 503 };
    },
  };
}
