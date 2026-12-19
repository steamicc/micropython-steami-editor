// Creating and deleting the shared copies of a project. No text and no React
// here: the dialog (DialoguePartage.jsx) shows what comes out.
import { compresserProjet, ErreurPartage, lireProjetCompresse } from '../projet/partage.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { chiffrer, dechiffrer, deriver, empreinte, tirerJeton, tirerSlug } from './chiffrement.mjs';

// What the service takes at most for a copy.
const TAILLE_MAX_COPIE = 1048576;

// Encrypts the project as it is now, under a new number, or under the one of
// `ancienne` (a copy whose sending was never confirmed). The copy is read again
// before it is given: one that could not be opened is never sent.
export async function preparerCopie(projet, ancienne = null) {
  const contenu = await compresserProjet(projet);
  const slug = ancienne?.slug ?? tirerSlug();
  const jeton = ancienne?.jeton ?? tirerJeton();
  const { id } = await deriver(slug);
  const octets = await chiffrer(slug, contenu);
  if (octets.length > TAILLE_MAX_COPIE) throw new ErreurPartage(TEXTES.lienTropLong);
  try {
    await lireProjetCompresse(await dechiffrer(slug, octets));
  } catch {
    throw new Error('the copy cannot be read again');
  }
  return { id, slug, jeton, octets };
}

// True when the browser kept it. `copies` is null without storage.
async function garder(copies, copie) {
  try {
    if (!copies) return false;
    await copies.garder(copie);
    return true;
  } catch {
    return false;
  }
}

// Sends a prepared copy. It is kept as waiting first: a lost answer does not
// leave online a copy that nobody can delete. Rejects with the ErreurService.
// dejaEnLigne: `ancienne` had arrived after all, and the service kept that one.
export async function envoyerCopie({
  preparee,
  projet,
  client,
  copies,
  ancienne = null,
  creeLe = Date.now(),
}) {
  const { id, slug, jeton, octets } = preparee;
  const copie = { id, slug, jeton, projet: projet.id, creeLe };
  await garder(copies, { ...copie, creeLe: ancienne?.creeLe ?? creeLe, etat: 'attente' });
  const { creee } = await client.ranger(id, octets, await empreinte(jeton));
  const dejaEnLigne = Boolean(ancienne) && !creee;
  const enLigne = {
    ...copie,
    creeLe: dejaEnLigne ? ancienne.creeLe : creeLe,
    etat: 'en-ligne',
  };
  return { copie: enLigne, gardee: await garder(copies, enLigne), dejaEnLigne };
}

const DEJA_ABSENTE = new Set(['introuvable', 'supprimee']);

// Deletes the copy online, then forgets it. Rejects with the ErreurService, the
// copy being kept for another try.
export async function supprimerCopie({ copie, client, copies }) {
  try {
    await client.supprimer(copie.id, copie.jeton);
  } catch (e) {
    if (!DEJA_ABSENTE.has(e.code)) throw e;
  }
  // Still listed if the browser refuses: the next deletion finds it absent.
  await copies?.oublier(copie.id).catch(() => {});
}

async function supprimerToutes({ liste, client, copies }) {
  let restantes = 0;
  for (const [i, copie] of liste.entries()) {
    try {
      await supprimerCopie({ copie, client, copies });
    } catch (e) {
      restantes += 1;
      // The next ones would fail the same way, each after its delay.
      if (e.code === 'reseau' || e.code === 'trop') return { restantes: liste.length - i };
    }
  }
  return { restantes };
}

// After the deletion of a project, its copies too: those that stay online are
// marked, to be offered again (aSupprimer).
export async function supprimerCopiesDuProjet({ idProjet, client, copies }) {
  // Marked first: closing the tab meanwhile does not lose them.
  await copies.marquerProjet(idProjet);
  return supprimerToutes({ liste: await copies.duProjet(idProjet), client, copies });
}

// The sharing of the editor, one for the page: a sending goes on when its dialog
// is closed, and there is one at a time for a project.
export function creerPartage({ client, ouvrir }) {
  let ouverture = null;
  // The base of the copies, or null when the browser refuses it.
  function copiesOuNull() {
    ouverture ??= ouvrir().catch(() => {
      ouverture = null;
      return null;
    });
    return ouverture;
  }

  const envois = new Map(); // id of the project -> promise of its sending

  async function envoyer(projet, reprise) {
    const { ancienne = null, creeLe = Date.now() } = reprise ?? {};
    let preparee = reprise?.preparee;
    let copies = null;
    try {
      preparee ??= await preparerCopie(projet, ancienne);
      copies = await copiesOuNull();
      return await envoyerCopie({ preparee, projet, client, copies, ancienne, creeLe });
    } catch (e) {
      if (e instanceof ErreurPartage) return { code: 'trop-grand', reprise: null };
      if (e?.code === 'supprimee') {
        await copies?.oublier(preparee.id).catch(() => {});
        return { code: 'supprimee', reprise: null };
      }
      return {
        code: e?.code ?? 'echec',
        reprise: preparee ? { preparee, ancienne, creeLe } : null,
      };
    }
  }

  return {
    // Never rejects: { copie, gardee, dejaEnLigne }, or { code, reprise } with the
    // code of ErreurService, 'trop-grand' or 'echec'. `reprise` sends the same copy
    // again; { ancienne } sends the project of now under the number of a waiting copy.
    creer(projet, reprise) {
      const actuel = envois.get(projet.id);
      if (actuel) return actuel;
      const envoi = envoyer(projet, reprise).finally(() => envois.delete(projet.id));
      envois.set(projet.id, envoi);
      return envoi;
    },
    enCours: (idProjet) => envois.get(idProjet),
    async duProjet(idProjet) {
      try {
        return (await (await copiesOuNull())?.duProjet(idProjet)) ?? [];
      } catch {
        return [];
      }
    },
    async supprimer(copie) {
      await supprimerCopie({ copie, client, copies: await copiesOuNull() });
    },
    // To call once the project is deleted: deletes its copies online, or only
    // forgets them.
    async projetSupprime(idProjet, avecCopies) {
      const copies = await copiesOuNull();
      // A copy on its way would come back after the rest.
      await envois.get(idProjet);
      if (!copies) return { restantes: 0 };
      if (avecCopies) return supprimerCopiesDuProjet({ idProjet, client, copies });
      await copies.oublierProjet(idProjet);
      return { restantes: 0 };
    },
    // How many copies of deleted projects are still online.
    async restantes() {
      try {
        return (await (await copiesOuNull())?.aSupprimer())?.length ?? 0;
      } catch {
        return 0;
      }
    },
    async supprimerRestantes() {
      const copies = await copiesOuNull();
      const liste = (await copies?.aSupprimer()) ?? [];
      return supprimerToutes({ liste, client, copies });
    },
  };
}
