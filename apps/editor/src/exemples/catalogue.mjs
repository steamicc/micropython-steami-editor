// The catalogue of examples: search in the index, loading of the index and of
// one example, and the `?exemple=` parameter of the address. Both files are
// built by scripts/exemples.mjs into public/exemples/.
import { fragmentDeLien } from '../projet/partage.mjs';
import { TEXTES } from '../textes/fr.mjs';

// The one definition of an example id (<page>/<example>): the build scripts
// import it from here.
export const ID_EXEMPLE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const CLE_DEBUT = 'debut';
const PARAMETRE = 'exemple';

export class ErreurExemple extends Error {
  constructor(type, message) {
    super(message);
    this.name = 'ErreurExemple';
    this.type = type; // 'introuvable' | 'reseau'
  }
}

function normaliser(texte) {
  return String(texte ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

// [{ cle, nom, exemples }]. An empty search gives the starting section, then
// every group; otherwise the examples holding every word (accents and case
// ignored) in their title, description, hardware, id or group name. Empty
// groups are left out, the starting section too when searching.
export function chercher(index, texte) {
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  const exemples = index.exemples;
  const sortie = [];
  if (mots.length === 0) {
    const parId = new Map(exemples.map((e) => [e.id, e]));
    const debut = index.debut.map((id) => parId.get(id)).filter(Boolean);
    if (debut.length) sortie.push({ cle: CLE_DEBUT, nom: TEXTES.exemplesDebut, exemples: debut });
  }
  for (const groupe of index.groupes) {
    const siens = exemples.filter((e) => {
      if (e.groupe !== groupe.cle) return false;
      const meule = normaliser([e.titre, e.description, e.materiel, e.id, groupe.nom].join('\n'));
      return mots.every((m) => meule.includes(m));
    });
    if (siens.length) sortie.push({ cle: groupe.cle, nom: groupe.nom, exemples: siens });
  }
  return sortie;
}

// Loads the index and the examples under `base` (the address of the exemples
// folder, final slash included). Successes are remembered, failures are not;
// simultaneous calls share one request.
export function creerChargeur({ base, recuperer = (...a) => globalThis.fetch(...a) }) {
  const memoire = new Map();

  async function lire(chemin, valide, introuvable) {
    let reponse;
    try {
      reponse = await recuperer(base + chemin);
    } catch {
      throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    }
    if (introuvable && reponse.status === 404) {
      throw new ErreurExemple('introuvable', TEXTES.exempleIntrouvable);
    }
    if (!reponse.ok) throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    let donnees;
    try {
      donnees = await reponse.json();
    } catch {
      // A 200 that is not our JSON: a captive portal, for example.
      throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    }
    if (!valide(donnees)) throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    return donnees;
  }

  function unique(cle, charger) {
    if (!memoire.has(cle)) {
      const promesse = charger();
      memoire.set(cle, promesse);
      promesse.catch(() => memoire.delete(cle));
    }
    return memoire.get(cle);
  }

  const indexValide = (d) =>
    Boolean(d) && Array.isArray(d.exemples) && Array.isArray(d.groupes) && Array.isArray(d.debut);
  const exempleValide = (id) => (d) =>
    Boolean(d) &&
    d.id === id &&
    Array.isArray(d.fichiers) &&
    d.fichiers.every((f) => f && typeof f.nom === 'string' && typeof f.contenu === 'string');

  return {
    index: () => unique('index.json', () => lire('index.json', indexValide, false)),
    exemple(id) {
      // Checked before any address is built: no path leaves the folder.
      if (typeof id !== 'string' || !ID_EXEMPLE.test(id)) {
        return Promise.reject(new ErreurExemple('introuvable', TEXTES.exempleIntrouvable));
      }
      return unique(`${id}.json`, () => lire(`${id}.json`, exempleValide(id), true));
    },
  };
}

function parametres(location) {
  return String(location?.search ?? '')
    .replace(/^\?/, '')
    .split('&')
    .filter(Boolean);
}

function estExemple(parametre) {
  const nom = parametre.split('=')[0];
  try {
    return decodeURIComponent(nom.replaceAll('+', ' ')) === PARAMETRE;
  } catch {
    return false;
  }
}

// The value of `?exemple=` (the first one when repeated), decoded but not
// checked: null when absent, '' when empty.
export function exempleDeLAdresse(location = globalThis.location) {
  return new URLSearchParams(location?.search ?? '').get(PARAMETRE);
}

// What the address asks to show: { id }, { introuvable: true } for an id that no
// example can have, or null. A share link comes first: the example is ignored.
export function exempleAOuvrir(location = globalThis.location) {
  const id = exempleDeLAdresse(location);
  if (id === null || fragmentDeLien(location.hash)) return null;
  return ID_EXEMPLE.test(id) ? { id } : { introuvable: true };
}

// Removes `?exemple=` from the address bar, without reloading or adding to the
// history; the other parameters and the fragment stay as they are.
export function retirerExemple(location = globalThis.location, history = globalThis.history) {
  const tous = parametres(location);
  const gardes = tous.filter((p) => !estExemple(p));
  if (gardes.length === tous.length) return;
  const recherche = gardes.length ? `?${gardes.join('&')}` : '';
  history.replaceState(history.state, '', location.pathname + recherche + (location.hash ?? ''));
}
