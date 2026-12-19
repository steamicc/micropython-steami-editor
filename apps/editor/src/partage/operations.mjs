// Creating and deleting the shared copies of a project. No text and no React
// here: the dialog (DialoguePartage.jsx) shows what comes out.
import { compresserProjet, ErreurPartage, lireProjetCompresse } from '../projet/partage.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { creerCopiesDePage } from './copies.mjs';
import { chiffrer, dechiffrer, deriver, empreinte, tirerJeton, tirerSlug } from './chiffrement.mjs';
import { ErreurService } from './service.mjs';

// What the service takes at most for a copy.
const TAILLE_MAX_COPIE = 1048576;

// Encrypts the project as it is now, under a new number. The copy is read again
// before it is given: one that could not be opened is never sent.
export async function preparerCopie(projet) {
  const contenu = await compresserProjet(projet);
  const slug = tirerSlug();
  const jeton = tirerJeton();
  const { id } = await deriver(slug);
  const octets = await chiffrer(slug, contenu);
  if (octets.length > TAILLE_MAX_COPIE) throw new ErreurPartage(TEXTES.lienTropLong, 'trop-grand');
  try {
    await lireProjetCompresse(await dechiffrer(slug, octets));
  } catch {
    throw new Error('the copy cannot be read again');
  }
  return { id, slug, jeton, octets };
}

// True when the browser kept it. `copies`: those of ouvrirCopies or of
// creerCopiesDePage, or null without storage.
async function garder(copies, copie) {
  try {
    return Boolean(copies) && (await copies.garder(copie)) !== false;
  } catch {
    return false;
  }
}

// Sends a prepared copy. It is kept as waiting first: a lost answer does not
// leave online a copy that nobody can delete. Rejects with the ErreurService.
// gardee: whether this browser can find the link again later. A waiting entry alone
// is not enough: it only offers to replace the copy.
export async function envoyerCopie({ preparee, projet, client, copies, creeLe = Date.now() }) {
  const { id, slug, jeton, octets } = preparee;
  const copie = { id, slug, jeton, projet: projet.id, creeLe };
  await garder(copies, { ...copie, etat: 'attente' });
  await client.ranger(id, octets, await empreinte(jeton));
  const enLigne = { ...copie, etat: 'en-ligne' };
  return { copie: enLigne, gardee: await garder(copies, enLigne) };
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
  try {
    await copies?.oublier(copie.id);
  } catch {
    // Nothing more to do.
  }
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
  // Marked first: closing the tab meanwhile does not lose them. A browser that
  // cannot mark them does not prevent the deletion.
  try {
    await copies.marquerProjet(idProjet);
  } catch {
    // They are deleted below.
  }
  return supprimerToutes({ liste: await copies.duProjet(idProjet), client, copies });
}

// The sharing of the editor, one for the page: a sending goes on when its dialog
// is closed, and there is one at a time for a project.
export function creerPartage({ client, ouvrir }) {
  const copies = creerCopiesDePage(ouvrir);
  const envois = new Map(); // id of the project -> promise of its sending

  async function envoyer(projet, reprise) {
    const suite = { creeLe: Date.now(), ...reprise };
    try {
      suite.preparee ??= await preparerCopie(projet);
      // A copy of this click, whatever was chosen if the project was deleted before.
      await copies.effacerChoix(projet.id);
      if (suite.remplacee) {
        await supprimerCopie({ copie: suite.remplacee, client, copies });
        suite.remplacee = null;
      }
      const { preparee, creeLe } = suite;
      return await envoyerCopie({ preparee, projet, client, copies, creeLe });
    } catch (e) {
      if (e instanceof ErreurPartage) return { code: 'trop-grand', reprise: null };
      const code = e instanceof ErreurService ? e.code : 'echec';
      if (code === 'supprimee') {
        await copies.oublier(suite.preparee.id);
        return { code, reprise: null };
      }
      return { code, reprise: suite.preparee ? suite : null };
    }
  }

  return {
    // Never rejects: { copie, gardee }, or { code, reprise } with the code of
    // ErreurService, 'trop-grand' or 'echec' (an error of the browser). `reprise`
    // sends the same copy again; { remplacee } first deletes that copy, whose
    // sending was never confirmed.
    creer(projet, reprise) {
      const actuel = envois.get(projet.id);
      if (actuel) return actuel;
      const envoi = envoyer(projet, reprise).finally(() => envois.delete(projet.id));
      envois.set(projet.id, envoi);
      return envoi;
    },
    enCours: (idProjet) => envois.get(idProjet),
    duProjet: copies.duProjet,
    supprimer: (copie) => supprimerCopie({ copie, client, copies }),
    // To call once the project is deleted: deletes its copies online, or only
    // forgets them. The choice is recorded before waiting for a copy on its way:
    // closing the tab does not lose it, and it holds for a sending of another tab.
    // It is applied again after the wait, to the copy that arrived.
    async projetSupprime(idProjet, avecCopies) {
      if (avecCopies) {
        await copies.marquerProjet(idProjet);
        await envois.get(idProjet);
        const { restantes } = await supprimerCopiesDuProjet({ idProjet, client, copies });
        return { restantes, oubliees: true };
      }
      await copies.oublierProjet(idProjet);
      await envois.get(idProjet);
      await copies.oublierProjet(idProjet);
      // What is still listed, not the answer: without storage, nothing was there.
      return { restantes: 0, oubliees: (await copies.duProjet(idProjet)).length === 0 };
    },
    // How many copies of deleted projects may still be online.
    async restantes() {
      return (await copies.aSupprimer()).length;
    },
    // True when some of them are known by this page only: the browser could not
    // record them, another visit will not offer them.
    async restantesEnPage() {
      return (await copies.aSupprimer()).some((c) => c.enPage);
    },
    async supprimerRestantes() {
      return supprimerToutes({ liste: await copies.aSupprimer(), client, copies });
    },
  };
}
