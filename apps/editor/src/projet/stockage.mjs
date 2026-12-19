// Projects saved in the browser (IndexedDB).
import { wrap } from 'idb';

export const NOM_BASE = 'steami-editeur';
export const NOM_MAGASIN = 'projets';

// Opens the version 1 of a base. `delai` (ms) bounds the opening: a base blocked
// by another connection (event 'blocked') would otherwise leave the caller
// waiting forever.
export async function ouvrirBase(indexedDB, nom, creerMagasins, delai) {
  // idb's openDB() always uses the global indexedDB, so open by hand (to accept
  // another factory, such as fake-indexeddb) and let idb wrap the request.
  const requete = indexedDB.open(nom, 1);
  requete.addEventListener('upgradeneeded', () => creerMagasins(requete.result));
  let minuteur;
  const trop = new Promise((_, rejeter) => {
    minuteur = setTimeout(() => rejeter(new Error('IndexedDB open timed out')), delai);
  });
  const ouverture = wrap(requete);
  let base;
  try {
    base = await Promise.race([ouverture, trop]);
  } catch (e) {
    // A connection that arrives after the delay would never be closed, and
    // would block every later upgrade: close it as soon as it comes.
    ouverture.then(
      (tardive) => tardive.close(),
      () => {},
    );
    throw e;
  } finally {
    clearTimeout(minuteur);
  }
  // A newer version of the schema is being opened elsewhere: let it through.
  base.addEventListener('versionchange', () => base.close());
  return base;
}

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
