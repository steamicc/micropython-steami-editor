// In-memory store, same contract as the object store of the service (task 3):
// creer is "put if absent", remplacer is "put if the ETag still matches".
// Used by the tests and by local development.

export function creerStockageMemoire({ maintenant = Date.now } = {}) {
  const objets = new Map();
  let compteur = 0;

  function ecrire(id, octets, meta) {
    compteur += 1;
    objets.set(id, {
      octets: Uint8Array.from(octets),
      meta: { ...meta },
      etag: `"${compteur}"`,
      date: maintenant(),
    });
  }

  return {
    // false: the number is already taken.
    async creer(id, octets, meta) {
      if (objets.has(id)) return false;
      ecrire(id, octets, meta);
      return true;
    },
    async lire(id) {
      const objet = objets.get(id);
      if (!objet) return null;
      return {
        octets: Uint8Array.from(objet.octets),
        meta: { ...objet.meta },
        etag: objet.etag,
        date: objet.date,
      };
    },
    // false: the object changed (or went away) since the ETag was read.
    async remplacer(id, octets, meta, etag) {
      const objet = objets.get(id);
      if (!objet || objet.etag !== etag) return false;
      ecrire(id, octets, meta);
      return true;
    },
    async *lister() {
      for (const [id, objet] of [...objets]) {
        yield { id, taille: objet.octets.length, date: objet.date };
      }
    },
  };
}
