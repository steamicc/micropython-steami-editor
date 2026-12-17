// Projects saved in the browser (IndexedDB).
import { wrap } from 'idb';

export const NOM_BASE = 'steami-editeur';
export const NOM_MAGASIN = 'projets';

export async function ouvrirStockage(indexedDB = globalThis.indexedDB) {
  // idb's openDB() always uses the global indexedDB, so open by hand (to accept
  // another factory, such as fake-indexeddb) and let idb wrap the request.
  const requete = indexedDB.open(NOM_BASE, 1);
  requete.addEventListener('upgradeneeded', () => {
    requete.result.createObjectStore(NOM_MAGASIN, { keyPath: 'id' });
  });
  const base = await wrap(requete);
  return {
    async lister() {
      const tous = await base.getAll(NOM_MAGASIN);
      return tous
        .map(({ id, nom, modifieLe }) => ({ id, nom, modifieLe }))
        .sort((a, b) => b.modifieLe - a.modifieLe);
    },
    lire: (id) => base.get(NOM_MAGASIN, id),
    async enregistrer(projet) {
      await base.put(NOM_MAGASIN, projet);
    },
    async supprimer(id) {
      await base.delete(NOM_MAGASIN, id);
    },
    fermer: () => base.close(),
  };
}
