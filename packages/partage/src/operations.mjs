// Creating and deleting the shared copies of a project. No text here: each editor
// shows what comes out, and gives the format of its projects:
// { compresser(projet), lire(octets) }, both asynchronous. `compresser` rejects with an
// ErreurFormat 'trop-grand' when the project cannot be shared; `lire` rejects when what
// it is given could not be opened.
import { ErreurFormat } from './compression.mjs';
import { creerCopiesDePage } from './copies.mjs';
import { chiffrer, dechiffrer, deriver, empreinte, tirerJeton, tirerSlug } from './chiffrement.mjs';
import { ErreurService } from './service.mjs';

// What the service takes at most for a copy.
const TAILLE_MAX_COPIE = 1048576;

// Encrypts the project as it is now, under a new number. The copy is read again
// before it is given: one that could not be opened is never sent.
export async function preparerCopie(projet, format) {
  const contenu = await format.compresser(projet);
  const slug = tirerSlug();
  const jeton = tirerJeton();
  const { id } = await deriver(slug);
  const octets = await chiffrer(slug, contenu);
  if (octets.length > TAILLE_MAX_COPIE) throw new ErreurFormat('trop-grand');
  try {
    await format.lire(await dechiffrer(slug, octets));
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
// projet: its `id`, and its name in `etiquette` for an editor that lists the copies of
// all the projects together.
export async function envoyerCopie({ preparee, projet, client, copies, creeLe = Date.now() }) {
  const { id, slug, jeton, octets } = preparee;
  const copie = { id, slug, jeton, projet: projet.id, creeLe };
  if (projet.etiquette) copie.nom = projet.etiquette;
  await garder(copies, { ...copie, etat: 'attente', issueInconnue: true });
  if (await copies?.choixDe?.(projet.id)) {
    try {
      await copies.oublier(id);
    } catch {
      // Nothing more to do.
    }
    throw new ErreurService('supprimee');
  }
  await client.ranger(id, octets, await empreinte(jeton));
  const enLigne = { ...copie, etat: 'en-ligne' };
  return { copie: enLigne, gardee: await garder(copies, enLigne) };
}

const ISSUE_INCONNUE = new Set(['reseau', 'panne', 'echec', 'annule']);
const PREFIXE_VERROU_ENVOI = 'steami-partage:envoi:';

function verrouEnvoi(locks) {
  return {
    async avec(idProjet, fn) {
      if (!locks?.request) return fn();
      let lance = false;
      try {
        return await locks.request(
          `${PREFIXE_VERROU_ENVOI}${idProjet}`,
          { mode: 'exclusive' },
          () => {
            lance = true;
            return fn();
          },
        );
      } catch (e) {
        if (lance) throw e;
        return fn();
      }
    },
    async actif(idProjet) {
      if (!locks?.request) return false;
      try {
        return await locks.request(
          `${PREFIXE_VERROU_ENVOI}${idProjet}`,
          { mode: 'exclusive', ifAvailable: true },
          (verrou) => verrou === null,
        );
      } catch {
        return false;
      }
    },
  };
}

// 29 zero bytes (TAILLE_MIN of the service, version byte 0 = unreadable):
// used when deleting an unknown-outcome copy after a 404 to atomically claim
// and immediately tombstone its id on the service so a delayed PUT gets 410.
const MARQUE_ANNULATION = new Uint8Array(29);

// Deletes the copy online, then forgets it. Rejects with the ErreurService, the
// copy being kept for another try. By default, a copy whose PUT outcome is
// unknown (`issueInconnue` or any waiting `etat: 'attente'` entry, including
// legacy ones or those left by a crashed tab) does not accept 404 as proof of
// absence: the client claims and tombstones its id on the service (204/410),
// or keeps tracking it if that fails.
export async function supprimerCopie({
  copie,
  client,
  copies,
  accepterIntrouvable = !(copie?.issueInconnue || copie?.etat === 'attente'),
}) {
  try {
    await client.supprimer(copie.id, copie.jeton);
  } catch (e) {
    if (e.code === 'supprimee') {
      // Already tombstoned on the service.
    } else if (e.code === 'introuvable') {
      if (!accepterIntrouvable) {
        if (!client.ranger) throw e;
        try {
          await client.ranger(copie.id, MARQUE_ANNULATION, await empreinte(copie.jeton));
        } catch (err) {
          if (err.code !== 'supprimee') throw err;
        }
        try {
          await client.supprimer(copie.id, copie.jeton);
        } catch (err) {
          if (err.code !== 'supprimee') throw err;
        }
      }
    } else {
      throw e;
    }
  }
  // Still listed if the browser refuses: the next deletion finds it absent.
  try {
    await copies?.oublier(copie.id);
  } catch {
    // Nothing more to do.
  }
}

async function supprimerToutes({ liste, client, copies, enVol = async () => false }) {
  let restantes = 0;
  for (const [i, copie] of liste.entries()) {
    // While another tab is still uploading a waiting copy for this project,
    // a 404 from the service cannot prove it will not arrive moments later:
    // keep the deletion pending until the in-flight send finishes.
    if (copie.etat === 'attente' && (await enVol(copie.projet))) {
      restantes += 1;
      continue;
    }
    try {
      await supprimerCopie({ copie, client, copies });
    } catch (e) {
      restantes += 1;
      // The next ones would fail the same way, each after its delay.
      if (e.code === 'reseau' || e.code === 'trop') {
        return { restantes: restantes + (liste.length - 1 - i) };
      }
    }
  }
  return { restantes };
}

// After the deletion of a project, its copies too: those that stay online are
// marked, to be offered again (aSupprimer).
export async function supprimerCopiesDuProjet({
  idProjet,
  client,
  copies,
  enVol = async () => false,
}) {
  // Marked first: closing the tab meanwhile does not lose them. A browser that
  // cannot mark them does not prevent the deletion.
  try {
    await copies.marquerProjet(idProjet);
  } catch {
    // They are deleted below.
  }
  const { restantes } = await supprimerToutes({
    liste: await copies.duProjet(idProjet),
    client,
    copies,
    enVol,
  });
  if (restantes === 0 && (await enVol(idProjet))) return { restantes: 1 };
  return { restantes };
}

// The sharing of the editor, one for the page: a sending goes on when its dialog
// is closed, and there is one at a time for a project.
export function creerPartage({ client, ouvrir, format, locks = globalThis.navigator?.locks }) {
  const copies = creerCopiesDePage(ouvrir);
  const verrou = verrouEnvoi(locks);
  const enVol = (idProjet) => verrou.actif(idProjet);
  const envois = new Map(); // id of the project -> promise of its sending

  async function envoyer(projet, reprise) {
    const instantanee = reprise?.preparee ? projet : structuredClone(projet);
    const suite = { creeLe: Date.now(), ...reprise };
    try {
      // Clear any choice from a prior deletion before starting preparation,
      // never after (another tab may delete the project while preparerCopie
      // runs), and never on a retry of an older click.
      if (!reprise) await copies.effacerChoix(instantanee.id);
      suite.preparee ??= await preparerCopie(instantanee, format);
      if (await copies.choixDe(instantanee.id)) return { code: 'supprimee', reprise: null };
      if (suite.remplacee) {
        await supprimerCopie({ copie: suite.remplacee, client, copies });
        suite.remplacee = null;
      }
      return await verrou.avec(instantanee.id, async () => {
        try {
          if (await copies.choixDe(instantanee.id)) return { code: 'supprimee', reprise: null };
          const { preparee, creeLe } = suite;
          const resultat = await envoyerCopie({
            preparee,
            projet: instantanee,
            client,
            copies,
            creeLe,
          });
          // Re-check the deletion decision after the network request completes,
          // before presenting any link: another tab may have deleted the project
          // while the upload was in flight.
          const choix = await copies.choixDe(instantanee.id);
          if (choix) {
            if (choix === 'supprimer') {
              try {
                await supprimerCopie({ copie: resultat.copie, client, copies });
              } catch {
                // Stays marked projetSupprime: true in IndexedDB for retry.
              }
            }
            return { code: 'supprimee', reprise: null };
          }
          return resultat;
        } catch (e) {
          const code = e instanceof ErreurService ? e.code : 'echec';
          if (code === 'supprimee') {
            if (suite.preparee) await copies.oublier(suite.preparee.id);
            return { code, reprise: null };
          }
          const inconnue = ISSUE_INCONNUE.has(code);
          const { id, slug, jeton } = suite.preparee;
          const copieAttente = {
            id,
            slug,
            jeton,
            projet: instantanee.id,
            creeLe: suite.creeLe,
            ...(instantanee.etiquette && { nom: instantanee.etiquette }),
            etat: 'attente',
            ...(inconnue && { issueInconnue: true }),
          };
          if (inconnue) await garder(copies, copieAttente);
          const choix = await copies.choixDe(instantanee.id);
          if (choix) {
            if (choix === 'supprimer') {
              try {
                await supprimerCopie({ copie: copieAttente, client, copies });
              } catch {
                // Stays marked projetSupprime: true in IndexedDB for retry.
              }
            } else {
              await copies.oublier(suite.preparee.id);
            }
            return { code: 'supprimee', reprise: null };
          }
          return { code, reprise: suite };
        }
      });
    } catch (e) {
      if (e instanceof ErreurFormat) return { code: 'trop-grand', reprise: null };
      const code = e instanceof ErreurService ? e.code : 'echec';
      if (code === 'supprimee') {
        if (suite.preparee) await copies.oublier(suite.preparee.id);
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
    toutes: copies.toutes,
    supprimer: (copie) => supprimerCopie({ copie, client, copies }),
    // To call once the project is deleted: deletes its copies online, or only
    // forgets them. The choice is recorded before waiting for a copy on its way:
    // closing the tab does not lose it, and it holds for a sending of another tab.
    // It is applied again after the wait, to the copy that arrived.
    async projetSupprime(idProjet, avecCopies) {
      if (avecCopies) {
        await copies.marquerProjet(idProjet);
        await envois.get(idProjet);
        const { restantes } = await supprimerCopiesDuProjet({ idProjet, client, copies, enVol });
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
      return supprimerToutes({ liste: await copies.aSupprimer(), client, copies, enVol });
    },
  };
}
