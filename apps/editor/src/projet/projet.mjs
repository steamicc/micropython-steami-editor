// Pure functions on a project { id, nom, fichiers: [{ nom, contenu }], modifieLe }.
// Each one returns a new object and never modifies its input.
import { PROGRAMME_DEPART, TEXTES } from '../textes/fr.mjs';

export const FICHIER_PRINCIPAL = 'main.py';
const NOM_VALIDE = /^[A-Za-z_][A-Za-z0-9_]*\.py$/;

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
  return touche(projet, projet.fichiers, { nom: propre });
}

export function ajouterFichier(projet, nom, contenu = '') {
  const erreur = nomFichierValide(nom, projet);
  if (erreur) throw new Error(erreur);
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

// Files with main.py first: created empty when missing.
export function avecMain(fichiers) {
  const main = fichiers.find((f) => f.nom === FICHIER_PRINCIPAL) ?? {
    nom: FICHIER_PRINCIPAL,
    contenu: '',
  };
  return [main, ...fichiers.filter((f) => f.nom !== FICHIER_PRINCIPAL)];
}
