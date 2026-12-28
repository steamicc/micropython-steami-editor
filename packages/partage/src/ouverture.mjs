// Opening a short link (`#p=`): reading the copy, then following the address of
// the page. No text here: each editor shows the state.
//
// The editor starts on the last project as usual; the copy is read apart. The
// link leaves the address only once its project is open, or when trying again
// could change nothing.
import { dechiffrer, deriver, ErreurChiffrement } from './chiffrement.mjs';
import { ErreurFormat } from './compression.mjs';
import { slugDuFragment } from './lien.mjs';
import { ErreurService } from './service.mjs';

// Trying again would give the same answer.
const DEFINITIVES = new Set([
  'incomplet',
  'supprimee',
  'introuvable',
  'trop-grand',
  'illisible',
  'version',
]);
const echec = (erreur) => ({ erreur, definitive: DEFINITIVES.has(erreur) });

function codeDe(e) {
  const connue = [ErreurService, ErreurChiffrement, ErreurFormat].some((t) => e instanceof t);
  return connue ? e.code : 'echec';
}

// Reads the copy of a short link. client: the one of service.mjs, or null when the
// service is closed. lire(octets): what the editor makes of the content, { projet } and
// what it wants to add; it rejects with an ErreurFormat. Never rejects: what `lire` gave,
// or { erreur: code, definitive }, the code being one of ErreurService,
// 'incomplet', 'illisible', 'version', 'desactive' or 'echec' (the browser).
export async function lireCopie({ hash, client, lire, signal }) {
  if (!client) return echec('desactive');
  const lien = slugDuFragment(hash);
  if (!lien?.slug) return echec('incomplet');
  try {
    const { id } = await deriver(lien.slug);
    return await lire(await dechiffrer(lien.slug, await client.lire(id, { signal })));
  } catch (e) {
    return echec(codeDe(e));
  }
}

// Follows the short link of the address. State: null, or { phase }:
// - 'lecture': the copy is being read;
// - 'lue' { projet, ... }: read, waiting for ouvrir();
// - 'ouverture': the editor is changing project, or asks about unsaved work;
// - 'erreur' { erreur, definitive }.
// One link at a time: another address gives up the one before, and what is still
// to come for it changes nothing.
export function creerOuverture({
  client,
  lire: lireContenu,
  location = globalThis.location,
  history = globalThis.history,
  enLigne = () => globalThis.navigator?.onLine !== false,
}) {
  let etat = null;
  let actuel = null; // { hash, controleur }
  const abonnes = new Set();

  function publier(suivant) {
    etat = suivant;
    for (const f of abonnes) f();
  }

  function abandonner() {
    actuel?.controleur.abort();
    actuel = null;
  }

  // The address may hold something else by now.
  function retirerLien(hash) {
    if (location.hash !== hash) return;
    history.replaceState(history.state, '', location.pathname + location.search);
  }

  async function lire(hash) {
    abandonner();
    const controleur = new AbortController();
    const { signal } = controleur;
    actuel = { hash, controleur };
    publier({ phase: 'lecture' });
    const lu = await lireCopie({ hash, client, lire: lireContenu, signal });
    if (signal.aborted) return;
    if (!lu.erreur) {
      publier({ phase: 'lue', ...lu });
      return;
    }
    if (lu.definitive) retirerLien(hash);
    // The client cannot tell a missing network from a service that does not answer.
    const erreur = lu.erreur === 'reseau' && enLigne() ? 'panne' : lu.erreur;
    publier({ phase: 'erreur', ...lu, erreur });
  }

  return {
    getEtat: () => etat,
    abonner(f) {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    // To call with the first address, then at each change. True for a short link.
    suivre() {
      const { hash } = location;
      if (slugDuFragment(hash)) {
        lire(hash);
        return true;
      }
      abandonner();
      if (etat) publier(null);
      return false;
    },
    // Opens the copy read, once. agir(projet, { signal, reussi, annule, echoue })
    // changes the project of the editor, and must not when the signal is aborted.
    // reussi() answers false when another link has taken the place of this one:
    // nothing is to be said about it any more.
    ouvrir(agir) {
      if (etat?.phase !== 'lue') return;
      const { hash, controleur } = actuel;
      const { signal } = controleur;
      const finir = (suivant) => {
        if (signal.aborted) return false;
        publier(suivant);
        return true;
      };
      const { projet } = etat;
      publier({ phase: 'ouverture' });
      agir(projet, {
        signal,
        reussi() {
          if (!finir(null)) return false;
          retirerLien(hash);
          return true;
        },
        annule: () => finir({ phase: 'erreur', ...echec('annule') }),
        echoue: () => finir({ phase: 'erreur', ...echec('echec') }),
      });
    },
    // Too late once the project is changing.
    annuler() {
      if (etat?.phase !== 'lecture' && etat?.phase !== 'lue') return;
      abandonner();
      publier({ phase: 'erreur', ...echec('annule') });
    },
    reessayer() {
      if (slugDuFragment(location.hash)) lire(location.hash);
    },
    // Closes the message of an error.
    fermer() {
      if (etat?.phase === 'erreur') publier(null);
    },
    arreter: abandonner,
  };
}
