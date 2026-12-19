// The copies this browser shared: what it takes to give a link again or to
// delete the copy (its slug and its deletion token). They live in a base of
// their own, so that neither an export, nor a copy of the project, nor its
// rescue save can carry them.
//
// A copy: { id, slug, jeton, projet, creeLe, etat: 'attente' | 'en-ligne' },
// `projet` being the id of its project. `projetSupprime: true` is added to those
// to delete after their project, until the service has deleted them.
import { ouvrirBase } from '../projet/stockage.mjs';

const NOM_BASE = 'steami-copies';
const MAGASIN = 'copies';

const plusRecentes = (copies) => copies.sort((a, b) => b.creeLe - a.creeLe);

export async function ouvrirCopies(indexedDB = globalThis.indexedDB, delai = 5000) {
  const base = await ouvrirBase(
    indexedDB,
    NOM_BASE,
    (b) => b.createObjectStore(MAGASIN, { keyPath: 'id' }).createIndex('projet', 'projet'),
    delai,
  );

  // Runs `agir(store, copy)` on every copy of a project, in one transaction.
  async function pourProjet(idProjet, agir) {
    const tx = base.transaction(MAGASIN, 'readwrite');
    const copies = await tx.store.index('projet').getAll(idProjet);
    await Promise.all([...copies.map((c) => agir(tx.store, c)), tx.done]);
  }

  return {
    async garder(copie) {
      await base.put(MAGASIN, copie);
    },
    // The most recent first.
    async duProjet(idProjet) {
      return plusRecentes(await base.getAllFromIndex(MAGASIN, 'projet', idProjet));
    },
    async oublier(id) {
      await base.delete(MAGASIN, id);
    },
    oublierProjet: (idProjet) => pourProjet(idProjet, (magasin, c) => magasin.delete(c.id)),
    marquerProjet: (idProjet) =>
      pourProjet(idProjet, (magasin, c) => magasin.put({ ...c, projetSupprime: true })),
    // The copies left online whose project is deleted.
    async aSupprimer() {
      return plusRecentes((await base.getAll(MAGASIN)).filter((c) => c.projetSupprime));
    },
  };
}
