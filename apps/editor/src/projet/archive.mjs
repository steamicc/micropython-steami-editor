// Project files: a .zip (one .py per file at the root, plus projet.json with
// the name) or a single .py.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { PROGRAMME_DEPART, TEXTES } from '../textes/fr.mjs';
import { avecMain, FICHIER_PRINCIPAL, nomFichierValide } from './projet.mjs';

export const TAILLE_MAX_ARCHIVE = 1024 * 1024; // once unpacked
export const NB_MAX_FICHIERS = 50;
const NOM_METADONNEES = 'projet.json';

export class ErreurArchive extends Error {
  constructor(message) {
    super(message);
    this.name = 'ErreurArchive';
  }
}

// The project as a .zip: one .py per file, at the root, and projet.json.
export function versZip(projet) {
  const entrees = { [NOM_METADONNEES]: strToU8(JSON.stringify({ nom: projet.nom })) };
  for (const f of projet.fichiers) entrees[f.nom] = strToU8(f.contenu);
  return zipSync(entrees);
}

// A file name made of letters, digits, `-` and `_` for the download.
export function nomDeTelechargement(nom, extension) {
  const propre = nom
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${propre || 'projet'}.${extension}`;
}

// What Enregistrer downloads: { nom, octets, type }.
export function pourTelechargement(projet) {
  if (projet.fichiers.length === 1 && projet.fichiers[0].nom === FICHIER_PRINCIPAL) {
    // Always main.py: opened again, the file is the program of a project (a
    // file with another name would come back next to the starter program).
    return {
      nom: FICHIER_PRINCIPAL,
      octets: strToU8(projet.fichiers[0].contenu),
      type: 'text/x-python',
    };
  }
  return {
    nom: nomDeTelechargement(projet.nom, 'zip'),
    octets: versZip(projet),
    type: 'application/zip',
  };
}

function depuisPy(nom, octets) {
  if (octets.length > TAILLE_MAX_ARCHIVE) throw new ErreurArchive(TEXTES.fichierTropGros);
  const contenu = strFromU8(octets);
  const base = nom.replace(/\.py$/i, '');
  if (nom === FICHIER_PRINCIPAL) {
    return {
      nom: TEXTES.projetSansNom,
      fichiers: [{ nom: FICHIER_PRINCIPAL, contenu }],
      ignores: [],
    };
  }
  // Another name that is valid: the file keeps it, main.py is the starter
  // program. A name the editor refuses (spaces, accents...): nothing is lost,
  // the content goes to main.py.
  if (nomFichierValide(nom, null) === null) {
    return {
      nom: base,
      fichiers: [
        { nom: FICHIER_PRINCIPAL, contenu: PROGRAMME_DEPART },
        { nom, contenu },
      ],
      ignores: [],
    };
  }
  return { nom: base, fichiers: [{ nom: FICHIER_PRINCIPAL, contenu }], ignores: [] };
}

function depuisZip(nom, octets) {
  let entrees = 0;
  let declare = 0;
  let nomProjet = nom.replace(/\.zip$/i, '');
  const sansDecompresser = {
    filter(f) {
      if (f.name.endsWith('/')) return false;
      entrees += 1;
      declare += f.originalSize;
      if (entrees > NB_MAX_FICHIERS) throw new ErreurArchive(TEXTES.archiveTropDeFichiers);
      if (declare > TAILLE_MAX_ARCHIVE) throw new ErreurArchive(TEXTES.archiveTropGrosse);
      return false;
    },
  };
  let contenus;
  const ignores = [];
  try {
    // First pass: the headers only, nothing is unpacked yet.
    unzipSync(octets, sansDecompresser);
    contenus = unzipSync(octets, {
      filter(f) {
        if (f.name.endsWith('/')) return false;
        const retenu = f.name === NOM_METADONNEES || /^[^/]+\.py$/.test(f.name);
        if (!retenu) ignores.push(f.name);
        return retenu;
      },
    });
  } catch (e) {
    if (e instanceof ErreurArchive) throw e;
    throw new ErreurArchive(TEXTES.fichierIllisible);
  }
  if (Object.values(contenus).reduce((n, o) => n + o.length, 0) > TAILLE_MAX_ARCHIVE) {
    throw new ErreurArchive(TEXTES.archiveTropGrosse);
  }
  const fichiers = [];
  for (const [nomEntree, contenu] of Object.entries(contenus)) {
    if (nomEntree === NOM_METADONNEES) {
      try {
        const meta = JSON.parse(strFromU8(contenu));
        if (typeof meta?.nom === 'string' && meta.nom.trim() !== '') nomProjet = meta.nom.trim();
      } catch {
        // No usable name: the name of the archive stays.
      }
    } else if (nomFichierValide(nomEntree, { fichiers }) === null) {
      fichiers.push({ nom: nomEntree, contenu: strFromU8(contenu) });
    } else {
      ignores.push(nomEntree);
    }
  }
  return { nom: nomProjet, fichiers: avecMain(fichiers), ignores };
}

// Reads a chosen file: { nom, fichiers, ignores } (names of the entries left
// out). Throws ErreurArchive with a message ready to show.
export function depuisFichier(nom, octets) {
  if (/\.py$/i.test(nom)) return depuisPy(nom, octets);
  if (/\.zip$/i.test(nom)) return depuisZip(nom, octets);
  throw new ErreurArchive(TEXTES.fichierNonReconnu);
}
