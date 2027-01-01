// Pure functions on a project { id, nom, fichiers: [{ nom, contenu }], modifieLe }.
// Each one returns a new object and never modifies its input.
import { PROGRAMME_DEPART, TEXTES } from '../textes/fr.mjs';
import { FICHIER_PRINCIPAL } from './principal.mjs';

export { FICHIER_PRINCIPAL };
// What the editor lets a project grow to (a link or an archive made from it
// stays readable), and what the screen can still take at start.
export const NB_MAX_FICHIERS = 50;
export const TAILLE_MAX_PROJET = 1024 * 1024; // UTF-8 bytes, all files together
export const TAILLE_MAX_METADONNEES = 4096; // UTF-8 bytes for projet.json
export const LONGUEUR_MAX_NOM = 100;
const LONGUEUR_MAX_FICHIER = 100; // with its suffixes, below the 255 of FAT
export const NB_MAX_FICHIERS_OUVERTURE = 1000;
export const TAILLE_MAX_OUVERTURE = 5 * 1024 * 1024;

const encodeurUtf8 = new TextEncoder();
export const tailleUtf8 = (texte) => encodeurUtf8.encode(texte).length;
export const tailleProjet = (projet) =>
  projet.fichiers.reduce((n, f) => n + tailleUtf8(f.contenu), 0);

// null when the project fits within the normal limits (50 files, 1 MB UTF-8),
// otherwise { fichiers, octets } with the actual counts that exceed them.
export function depassementProjet(projet) {
  const fichiers = projet.fichiers.length;
  const octets = tailleProjet(projet);
  if (fichiers <= NB_MAX_FICHIERS && octets <= TAILLE_MAX_PROJET) return null;
  return {
    fichiers: fichiers > NB_MAX_FICHIERS ? fichiers : 0,
    octets: octets > TAILLE_MAX_PROJET ? octets : 0,
  };
}

// A project the screen can show without freezing: only the pathological ones
// (a base filled by hand, an old version) are refused.
export function projetAcceptable(projet) {
  if (!projet || !Array.isArray(projet.fichiers)) return false;
  if (projet.fichiers.length === 0 || projet.fichiers.length > NB_MAX_FICHIERS_OUVERTURE) {
    return false;
  }
  if (typeof projet.nom !== 'string' || projet.nom.length > 10 * LONGUEUR_MAX_NOM) return false;
  let total = 0;
  for (const f of projet.fichiers) {
    if (typeof f?.nom !== 'string' || typeof f.contenu !== 'string') return false;
    total += tailleUtf8(f.contenu);
  }
  return total <= TAILLE_MAX_OUVERTURE;
}

// "<nom> <suffixe>", the name shortened first so that the whole fits in
// LONGUEUR_MAX_NOM (a link would refuse a longer one).
export function avecSuffixe(nom, suffixe) {
  const place = LONGUEUR_MAX_NOM - suffixe.length - 1;
  const base = nom.trim().length > place ? nom.trim().slice(0, place).trimEnd() : nom.trim();
  return `${base} ${suffixe}`;
}

// The name, or « <nom> (2) », (3)... when another project has it: two projects opened from
// the same file would look the same in the list.
export function nomLibre(nom, pris) {
  const noms = new Set(pris.map((n) => n.trim()));
  if (!noms.has(nom.trim())) return nom;
  const base = nom.trim().replace(/ \(\d{1,3}\)$/, '');
  let n = 2;
  while (noms.has(avecSuffixe(base, `(${n})`))) n += 1;
  return avecSuffixe(base, `(${n})`);
}

// Within what a share link or an archive can carry.
export function projetPartageable(projet) {
  return depassementProjet(projet) === null && projet.nom.trim().length <= LONGUEUR_MAX_NOM;
}

const NOM_VALIDE = /^[A-Za-z_][A-Za-z0-9_]*\.(?:py|txt|json|csv)$/;
// The metadata of an archive.
const estReserve = (nom) => nom.toLowerCase() === 'projet.json';
// The board runs boot.py before main.py at every start, and Envoyer would write
// it to /flash: never a file of a project (FAT: the case does not count).
export const estDemarrage = (nom) => nom.toLowerCase() === 'boot.py';

export const estPython = (nom) => /\.py$/i.test(nom);

// Names that only come from a file of the board, opened as a project: more
// than what can be typed, but still within what a link, an archive and the
// board take.
const NOM_DE_CARTE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.(?:py|txt|json|csv)$/i;

export const nomDeCarteValide = (nom) =>
  NOM_DE_CARTE.test(nom) &&
  nom.length <= LONGUEUR_MAX_FICHIER &&
  !estReserve(nom) &&
  !estDemarrage(nom);

export function nouveauProjet(nom = TEXTES.projetSansNom) {
  return {
    id: globalThis.crypto.randomUUID(),
    nom,
    fichiers: [{ nom: FICHIER_PRINCIPAL, contenu: PROGRAMME_DEPART }],
    modifieLe: Date.now(),
  };
}

// Returns null when the name is usable, otherwise the error message.
export function nomFichierValide(nom, projet) {
  if (typeof nom !== 'string' || nom === '') return TEXTES.erreurNomVide;
  if (!NOM_VALIDE.test(nom)) return TEXTES.erreurNomFichier;
  if (estReserve(nom)) return TEXTES.erreurNomReserve;
  if (estDemarrage(nom)) return TEXTES.erreurNomDemarrage;
  if (nom.length > LONGUEUR_MAX_FICHIER) return TEXTES.erreurNomFichierLong;
  // Case-insensitive: /flash is FAT, where capteurs.py and Capteurs.py collide.
  const minuscules = nom.toLowerCase();
  if (projet?.fichiers.some((f) => f.nom.toLowerCase() === minuscules))
    return TEXTES.erreurNomDoublon;
  return null;
}

function touche(projet, fichiers, extra = {}) {
  // Strictly increasing, so two edits in the same millisecond stay ordered.
  const modifieLe = Math.max(Date.now(), projet.modifieLe + 1);
  return { ...projet, ...extra, fichiers, modifieLe };
}

function existe(projet, nom) {
  if (!projet.fichiers.some((f) => f.nom === nom)) throw new Error(TEXTES.erreurFichierInconnu);
}

export function renommerProjet(projet, nom) {
  const propre = String(nom).trim();
  if (propre === '') return projet;
  if (propre.length > LONGUEUR_MAX_NOM) throw new Error(TEXTES.erreurNomProjetLong);
  return touche(projet, projet.fichiers, { nom: propre });
}

export function ajouterFichier(projet, nom, contenu = '') {
  const erreur = nomFichierValide(nom, projet);
  if (erreur) throw new Error(erreur);
  if (projet.fichiers.length >= NB_MAX_FICHIERS) throw new Error(TEXTES.erreurTropDeFichiers);
  // The same total a share link or an archive can carry (UTF-8 bytes).
  if (tailleProjet(projet) + tailleUtf8(contenu) > TAILLE_MAX_PROJET) {
    throw new Error(TEXTES.erreurProjetTropGros);
  }
  return touche(projet, [...projet.fichiers, { nom, contenu }]);
}

export function renommerFichier(projet, ancien, nouveau) {
  existe(projet, ancien);
  if (ancien === FICHIER_PRINCIPAL) throw new Error(TEXTES.erreurMainProtege);
  if (ancien === nouveau) return projet;
  // The file may change case only (a.py -> A.py): do not count itself.
  const autres = { ...projet, fichiers: projet.fichiers.filter((f) => f.nom !== ancien) };
  const erreur = nomFichierValide(nouveau, autres);
  if (erreur) throw new Error(erreur);
  return touche(
    projet,
    projet.fichiers.map((f) => (f.nom === ancien ? { ...f, nom: nouveau } : f)),
  );
}

export function supprimerFichier(projet, nom) {
  if (nom === FICHIER_PRINCIPAL) throw new Error(TEXTES.erreurMainProtege);
  existe(projet, nom);
  return touche(
    projet,
    projet.fichiers.filter((f) => f.nom !== nom),
  );
}

export function modifierFichier(projet, nom, contenu) {
  existe(projet, nom);
  return touche(
    projet,
    projet.fichiers.map((f) => (f.nom === nom ? { ...f, contenu } : f)),
  );
}

// Main.py is main.py: the board makes no difference.
export const estPrincipal = (nom) => nom.toLowerCase() === FICHIER_PRINCIPAL;

// Files with main.py first: created empty when missing.
export function avecMain(fichiers) {
  const main =
    fichiers.find((f) => f.nom === FICHIER_PRINCIPAL) ?? fichiers.find((f) => estPrincipal(f.nom));
  return [
    { nom: FICHIER_PRINCIPAL, contenu: main?.contenu ?? '' },
    ...fichiers.filter((f) => f !== main),
  ];
}
