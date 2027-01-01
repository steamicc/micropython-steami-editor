// The copies this browser shared: what it takes to give a link again or to
// delete the copy (its slug and its deletion token). They live in a base of
// their own, so that neither an export, nor a copy of the project, nor its
// rescue save can carry them.
//
// A copy: { id, slug, jeton, projet, creeLe, etat: 'attente' | 'en-ligne' },
// `projet` being the id of its project, with its name in `nom` when the editor gives one
// (see envoyerCopie). `projetSupprime: true` is added to those
// to delete after their project, until the service has deleted them.
//
// When a project is deleted, what the student chose for its copies is recorded
// too. Another tab may still be sending one: kept after the deletion, that copy
// could not tell otherwise whether it has to be deleted or forgotten.
import { ouvrirBase } from './base.mjs';

const NOM_BASE = 'steami-copies';
const MAGASIN = 'copies';
const CHOIX = 'choix'; // { projet, choix: 'supprimer' | 'oublier' }

const plusRecentes = (copies) => copies.sort((a, b) => b.creeLe - a.creeLe);

// The copy to keep given the choice made for its project: null to forget it.
function selonChoix(copie, choix) {
  if (choix === 'oublier') return null;
  return choix === 'supprimer' ? { ...copie, projetSupprime: true } : copie;
}

export async function ouvrirCopies(indexedDB = globalThis.indexedDB, delai = 5000) {
  const base = await ouvrirBase(
    indexedDB,
    NOM_BASE,
    (b) => {
      b.createObjectStore(MAGASIN, { keyPath: 'id' }).createIndex('projet', 'projet');
      b.createObjectStore(CHOIX, { keyPath: 'projet' });
    },
    delai,
  );

  // Runs `agir(copies, choix)` on the two stores, in one transaction.
  async function ecrire(agir) {
    const tx = base.transaction([MAGASIN, CHOIX], 'readwrite');
    // Handled here too: a failed request rejects `done` as well.
    tx.done.catch(() => {});
    await agir(tx.objectStore(MAGASIN), tx.objectStore(CHOIX));
    await tx.done;
  }

  // Records the choice, then applies it to the copies there.
  const choisir = (projet, choix, appliquer) =>
    ecrire(async (copies, magasinChoix) => {
      await magasinChoix.put({ projet, choix });
      for (const c of await copies.index('projet').getAll(projet)) await appliquer(copies, c);
    });

  return {
    garder: (copie) =>
      ecrire(async (copies, choix) => {
        const aGarder = selonChoix(copie, (await choix.get(copie.projet))?.choix);
        if (aGarder) await copies.put(aGarder);
        else await copies.delete(copie.id);
      }),
    // The most recent first.
    async duProjet(idProjet) {
      return plusRecentes(await base.getAllFromIndex(MAGASIN, 'projet', idProjet));
    },
    // Those of every project, the most recent first.
    async toutes() {
      return plusRecentes(await base.getAll(MAGASIN));
    },
    async oublier(id) {
      await base.delete(MAGASIN, id);
    },
    oublierProjet: (idProjet) => choisir(idProjet, 'oublier', (copies, c) => copies.delete(c.id)),
    marquerProjet: (idProjet) =>
      choisir(idProjet, 'supprimer', (copies, c) => copies.put({ ...c, projetSupprime: true })),
    // Current deletion choice for a project: 'supprimer', 'oublier' or null.
    async choixDe(idProjet) {
      return (await base.get(CHOIX, idProjet))?.choix ?? null;
    },
    // A project shared again after its deletion (its rescue save brought it back).
    async effacerChoix(idProjet) {
      await base.delete(CHOIX, idProjet);
    },
    // The copies left online whose project is deleted.
    async aSupprimer() {
      return plusRecentes((await base.getAll(MAGASIN)).filter((c) => c.projetSupprime));
    },
  };
}

// The same interface over the base, for the life of the page: it never rejects,
// and remembers what the browser refused to write (no storage, storage full).
// Those copies come out with `enPage: true`, also when the base only has their
// waiting entry. A base that did not open is not
// waited for again. The writes answer false when the base did not take them.
export function creerCopiesDePage(ouvrir) {
  const memoire = new Map(); // id -> copy
  const choix = new Map(); // id of the project -> choice
  let ouverture = null;

  async function demander(agir, refus) {
    ouverture ??= ouvrir().catch(() => null);
    const base = await ouverture;
    if (!base) return refus;
    try {
      return await agir(base);
    } catch {
      return refus;
    }
  }
  const ecrire = (agir) => demander(async (b) => (await agir(b), true), false);

  // The copies of the page win: they are later than what the base holds.
  async function lire(deLaBase, retenir, suffit = () => true) {
    const enBase = new Map((await demander(deLaBase, [])).map((c) => [c.id, c]));
    const tout = new Map(enBase);
    for (const [id, c] of memoire) {
      const ecrite = enBase.get(id);
      if (retenir(c)) tout.set(id, ecrite && suffit(ecrite, c) ? c : { ...c, enPage: true });
    }
    return plusRecentes([...tout.values()]);
  }
  const duProjet = (idProjet) =>
    lire(
      (b) => b.duProjet(idProjet),
      (c) => c.projet === idProjet,
      (ecrite, c) => ecrite.etat === c.etat,
    );

  return {
    duProjet,
    toutes: () =>
      lire(
        (b) => b.toutes(),
        () => true,
        (ecrite, c) => ecrite.etat === c.etat,
      ),
    aSupprimer: () =>
      lire(
        (b) => b.aSupprimer(),
        (c) => c.projetSupprime,
      ),
    async garder(copie) {
      const ecrite = await ecrire((b) => b.garder(copie));
      const enMemoire = selonChoix(copie, choix.get(copie.projet));
      if (ecrite || !enMemoire) memoire.delete(copie.id);
      else memoire.set(copie.id, enMemoire);
      return ecrite;
    },
    async oublier(id) {
      memoire.delete(id);
      return ecrire((b) => b.oublier(id));
    },
    async oublierProjet(idProjet) {
      choix.set(idProjet, 'oublier');
      for (const [id, c] of memoire) if (c.projet === idProjet) memoire.delete(id);
      return ecrire((b) => b.oublierProjet(idProjet));
    },
    async marquerProjet(idProjet) {
      choix.set(idProjet, 'supprimer');
      const ecrite = await ecrire((b) => b.marquerProjet(idProjet));
      for (const c of await duProjet(idProjet)) {
        if (ecrite && !memoire.has(c.id)) continue;
        const marquee = { ...c, projetSupprime: true };
        delete marquee.enPage;
        memoire.set(c.id, marquee);
      }
      return ecrite;
    },
    async choixDe(idProjet) {
      const enBase = await demander((b) => b.choixDe(idProjet), undefined);
      return enBase !== undefined ? enBase : (choix.get(idProjet) ?? null);
    },
    async effacerChoix(idProjet) {
      choix.delete(idProjet);
      return ecrire((b) => b.effacerChoix(idProjet));
    },
  };
}
