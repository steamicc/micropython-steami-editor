// The catalogue of examples: search in the index, loading of the index and of
// one example, and the `?exemple=` parameter of the address. Both files are
// built by scripts/exemples.mjs into public/exemples/.
import { estLien } from '../projet/partage.mjs';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';

// The one definition of an example id (<page>/<example>): the build scripts
// import it from here.
export const ID_EXEMPLE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
// The format of index.json, written by scripts/exemples.mjs. A page stays open for
// hours, and may read the index of a later deployment: increase it when the code
// already published could not use the new index. A new field, group or reason in
// `essai` needs no other format. 2: a Jacdac example has no `essai` any more, the
// page must install its library. 3: the groups are in entries, and there are variants.
export const FORMAT_INDEX = 3;
const PARAMETRE = 'exemple';

export class ErreurExemple extends Error {
  constructor(type, message) {
    super(message);
    this.name = 'ErreurExemple';
    // 'introuvable' | 'reseau', or after a deployment: 'format' (the index is not
    // for this code) | 'change' (the example is not the one of the index).
    this.type = type;
  }

  // The page must be reloaded: asking again would give the same answer.
  get recharger() {
    return this.type === 'format' || this.type === 'change';
  }
}

const estTexte = (v) => typeof v === 'string';
const estRempli = (v) => estTexte(v) && v !== '';
const estListe = (v, valide) => Array.isArray(v) && v.length > 0 && v.every(valide);
const siPresent = (v, valide) => v === undefined || valide(v);
const CLE_GROUPE = /^[a-z0-9-]+$/; // also goes in a CSS selector

// What the interface uses of an entry of the index.
const entreeValide = (e, cles) =>
  Boolean(e) &&
  estTexte(e.id) &&
  ID_EXEMPLE.test(e.id) &&
  cles.has(e.groupe) &&
  estRempli(e.titre) &&
  estTexte(e.description) &&
  estTexte(e.materiel) &&
  estListe(e.fichiers, estRempli) &&
  estRempli(e.lien?.page) &&
  estRempli(e.lien.site) &&
  estTexte(e.lien.url) &&
  e.lien.url.startsWith('https://') &&
  siPresent(e.revisions, (r) => estListe(r, estRempli)) &&
  siPresent(e.confirmation, estTexte) &&
  siPresent(e.essai, estTexte) &&
  siPresent(e.aAjouter, estRempli) &&
  Array.isArray(e.composants) &&
  e.composants.every(estTexte);

// The index can be shown by this code, which the build checks too.
export function indexValide(d) {
  if (d?.format !== FORMAT_INDEX) return false;
  const nommes = (l) =>
    estListe(l, (g) => estTexte(g?.cle) && CLE_GROUPE.test(g.cle) && estRempli(g.nom));
  if (!nommes(d.entrees) || !nommes(d.groupes) || !nommes(d.composants)) return false;
  const entrees = new Set(d.entrees.map((e) => e.cle));
  if (!d.groupes.every((g) => entrees.has(g.entree))) return false;
  const cles = new Set(d.groupes.map((g) => g.cle));
  if (!Array.isArray(d.exemples) || !d.exemples.every((e) => entreeValide(e, cles))) return false;
  const listes = new Set(d.exemples.filter((e) => !e.varianteDe).map((e) => e.id));
  return d.exemples.every((e) => siPresent(e.varianteDe, (id) => listes.has(id)));
}

const exempleValide = (d, id) =>
  d?.id === id &&
  estListe(d.fichiers, (f) => estRempli(f?.nom) && estTexte(f.contenu)) &&
  d.fichiers.some((f) => f.nom === FICHIER_PRINCIPAL);

// The form compared by the searches: no accents, no case. Also for the reference.
export function normaliser(texte) {
  return String(texte ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

export const SANS_FILTRE = Object.freeze({ composant: null, sansAjout: false });

// Something is asked for: the list only holds what was found, and shows it.
export const enRecherche = (texte, { composant, sansAjout } = SANS_FILTRE) =>
  texte.trim() !== '' || composant !== null || sansAjout;

// [{ cle, nom, groupes: [{ cle, nom, exemples }] }], in the order of the index; what is empty
// is left out. A search keeps the examples holding every word (accents and case ignored) in
// their title, description, hardware, id, or in the name of their group; a filter, those
// that use the component of this key, or that need nothing besides the board. The variants
// only come with the words of a search.
export function chercher(index, texte, filtres = SANS_FILTRE) {
  const mots = normaliser(texte).split(/\s+/).filter(Boolean);
  const { composant, sansAjout } = filtres;
  const garder = (groupe) => (e) => {
    if (e.groupe !== groupe.cle || (e.varianteDe && mots.length === 0)) return false;
    if ((composant && !e.composants.includes(composant)) || (sansAjout && e.aAjouter)) return false;
    const meule = normaliser([e.titre, e.description, e.materiel, e.id, groupe.nom].join('\n'));
    return mots.every((m) => meule.includes(m));
  };
  return index.entrees
    .map(({ cle, nom }) => ({
      cle,
      nom,
      groupes: index.groupes
        .filter((g) => g.entree === cle)
        .map((g) => ({ cle: g.cle, nom: g.nom, exemples: index.exemples.filter(garder(g)) }))
        .filter((g) => g.exemples.length > 0),
    }))
    .filter((e) => e.groupes.length > 0);
}

// The examples close to this one: { principal, variantes }. principal: the one of the lists,
// when this one is a variant, or null; variantes: the others of the same one.
export function versions(index, exemple) {
  const principal = exemple.varianteDe ?? exemple.id;
  return {
    principal: exemple.varianteDe ? index.exemples.find((e) => e.id === principal) : null,
    variantes: index.exemples.filter((e) => e.varianteDe === principal && e.id !== exemple.id),
  };
}

// Loads the index and the examples under `base` (the address of the exemples
// folder, final slash included). Successes are remembered, failures are not;
// simultaneous calls share one request.
export function creerChargeur({ base, recuperer = (...a) => globalThis.fetch(...a) }) {
  const memoire = new Map();

  // The browser checks with the server what it kept: otherwise a reload after a
  // deployment could get the old files again.
  async function lire(chemin) {
    let reponse;
    try {
      reponse = await recuperer(base + chemin, { cache: 'no-cache' });
    } catch {
      throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    }
    if (reponse.status === 404) return null;
    if (!reponse.ok) throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    try {
      return await reponse.json();
    } catch {
      // A 200 that is not our JSON: a captive portal, for example.
      throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    }
  }

  async function lireIndex() {
    const index = await lire('index.json');
    if (!index || typeof index !== 'object') {
      throw new ErreurExemple('reseau', TEXTES.exempleReseau);
    }
    if (!indexValide(index)) throw new ErreurExemple('format', TEXTES.exemplesMisAJour);
    return index;
  }

  // Asked for an entry of the index: missing or of another shape, it changed since.
  async function lireExemple(id) {
    const exemple = await lire(`${id}.json`);
    if (!exempleValide(exemple, id)) throw new ErreurExemple('change', TEXTES.exemplesChanges);
    return exemple;
  }

  function unique(cle, charger) {
    if (!memoire.has(cle)) {
      const promesse = charger();
      memoire.set(cle, promesse);
      promesse.catch(() => memoire.delete(cle));
    }
    return memoire.get(cle);
  }

  return {
    index: () => unique('index.json', lireIndex),
    exemple(id) {
      // Checked before any address is built: no path leaves the folder.
      if (typeof id !== 'string' || !ID_EXEMPLE.test(id)) {
        return Promise.reject(new ErreurExemple('introuvable', TEXTES.exempleIntrouvable));
      }
      return unique(`${id}.json`, () => lireExemple(id));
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
  if (id === null || estLien(location.hash)) return null;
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
