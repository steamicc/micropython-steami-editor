// Projects saved in the browser (IndexedDB).
import { ouvrirBase } from '@steamicc/partage/base';

export const NOM_BASE = 'steami-editeur';
export const NOM_MAGASIN = 'projets';

export async function ouvrirStockage(indexedDB = globalThis.indexedDB, delai = 10_000) {
  const base = await ouvrirBase(
    indexedDB,
    NOM_BASE,
    (b) => b.createObjectStore(NOM_MAGASIN, { keyPath: 'id' }),
    delai,
  );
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
    // Writes only if the stored project is not newer than `connu` (the
    // `modifieLe` this tab loaded or wrote last), in one readwrite transaction.
    // Returns { ok: true }, or { ok: false, enBase } when another tab was ahead.
    async enregistrerSiAJour(projet, connu) {
      const tx = base.transaction(NOM_MAGASIN, 'readwrite');
      const actuel = await tx.store.get(projet.id);
      if (actuel && actuel.modifieLe > connu) {
        await tx.done;
        return { ok: false, enBase: actuel };
      }
      await tx.store.put(projet);
      await tx.done;
      return { ok: true };
    },
    async supprimer(id) {
      await base.delete(NOM_MAGASIN, id);
    },
    fermer: () => base.close(),
  };
}
