// The extensions that the pupil has added, kept in this browser with their code, in a base of
// their own: that of the projects does not change. In memory only when the browser refuses it.
import { ouvrirBase } from '../../projet/stockage.mjs';
import { BRANCHEMENTS_DEFAUT } from './controle.mjs';

export const NOM_BASE = 'steami-extensions';
const MAGASIN = 'extensions';
const DELAI_MS = 10_000;

// An extension kept: { cle, genre: 'depot' | 'fichier', nom, utile, branchements (the names of its
// connections), lieu ('github.com/owner/repo', or the name of the file), adresse (that the pupil
// gave, null for a file), code, le (Date.now()) }.
export function creerGardees(indexedDB = globalThis.indexedDB) {
  const memoire = new Map();
  let ouverture = null;
  const base = () =>
    (ouverture ??= ouvrirBase(
      indexedDB,
      NOM_BASE,
      (b) => b.createObjectStore(MAGASIN, { keyPath: 'cle' }),
      DELAI_MS,
    ));

  async function essayer(fn) {
    try {
      return await fn(await base());
    } catch {
      return null;
    }
  }

  return {
    async lister() {
      const toutes = (await essayer((b) => b.getAll(MAGASIN))) ?? [];
      for (const e of toutes) {
        // Those of the interface 1 were kept without their connections.
        if (!memoire.has(e.cle)) memoire.set(e.cle, { branchements: BRANCHEMENTS_DEFAUT, ...e });
      }
      return [...memoire.values()];
    },
    async garder(extension) {
      memoire.set(extension.cle, extension);
      await essayer((b) => b.put(MAGASIN, extension));
    },
    async oublier(cle) {
      memoire.delete(cle);
      await essayer((b) => b.delete(MAGASIN, cle));
    },
  };
}
