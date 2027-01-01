// Project files: a .zip (one .py, .txt, .json or .csv per file at the root,
// plus projet.json with the name), a single .py, or a single data file
// (.txt, .json, .csv) to add to the current project.
import { strToU8, unzipSync, zipSync } from 'fflate';
import { TEXTES } from '../textes/fr.mjs';
import {
  avecMain,
  estPrincipal,
  FICHIER_PRINCIPAL,
  LONGUEUR_MAX_NOM,
  NB_MAX_FICHIERS,
  NB_MAX_FICHIERS_OUVERTURE,
  nomDeCarteValide,
  nomFichierValide,
  TAILLE_MAX_METADONNEES,
  TAILLE_MAX_OUVERTURE,
} from './projet.mjs';

export const TAILLE_MAX_ARCHIVE = 1024 * 1024; // once unpacked (project files, UTF-8 bytes)
const NOM_METADONNEES = 'projet.json';

export class ErreurArchive extends Error {
  constructor(message, { recuperable = false } = {}) {
    super(message);
    this.name = 'ErreurArchive';
    this.recuperable = recuperable;
  }
}

// The project as a .zip: one file per file, at the root, and projet.json.
export function versZip(projet) {
  const entrees = { [NOM_METADONNEES]: strToU8(JSON.stringify({ nom: projet.nom })) };
  for (const f of projet.fichiers) entrees[f.nom] = strToU8(f.contenu);
  return zipSync(entrees);
}

// A file name for the download: accents and spaces are kept, only what no
// system accepts goes (/ \ : * ? " < > |, control characters, and dots or
// spaces at the ends).
export function nomDeTelechargement(nom, extension) {
  const propre = [...nom]
    .filter((c) => !'<>:"/\\|?*'.includes(c) && c.codePointAt(0) >= 32 && c.codePointAt(0) !== 127)
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '');
  return `${propre || 'projet'}.${extension}`;
}

// What Enregistrer downloads: { nom, octets, type }. A project made of main.py
// alone is a .py named after the project, otherwise a .zip.
export function pourTelechargement(projet) {
  if (projet.fichiers.length === 1 && projet.fichiers[0].nom === FICHIER_PRINCIPAL) {
    return {
      nom: nomDeTelechargement(projet.nom, 'py'),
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

// A project name made from a file name: no extension, trimmed, bounded.
function nomDeProjet(brut) {
  return brut.trim().slice(0, LONGUEUR_MAX_NOM) || TEXTES.projetSansNom;
}

// Strict UTF-8: a file in another encoding would show broken accents.
function texte(octets) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(octets);
  } catch {
    throw new ErreurArchive(TEXTES.fichierPasUtf8);
  }
}

// A data file of a project: .txt, .json or .csv.
export const estDonnees = (nom) => /\.(?:txt|json|csv)$/i.test(nom);

// Checks the size of a chosen file before it is read: `taille` in bytes.
export function verifierTaille(nom, taille, { recuperer = false } = {}) {
  if (/\.py$/i.test(nom)) {
    const plafond = recuperer ? TAILLE_MAX_OUVERTURE : TAILLE_MAX_ARCHIVE;
    if (taille > plafond) {
      throw new ErreurArchive(TEXTES.fichierTropGros, {
        recuperable: !recuperer && taille <= TAILLE_MAX_OUVERTURE,
      });
    }
    return;
  }
  if (estDonnees(nom) && taille > TAILLE_MAX_ARCHIVE) {
    throw new ErreurArchive(TEXTES.fichierTropGros);
  }
  // A zip within the limits (50 files, 1 MB unpacked) is hardly larger packed.
  const plafondZip = 2 * (recuperer ? TAILLE_MAX_OUVERTURE : TAILLE_MAX_ARCHIVE);
  if (/\.zip$/i.test(nom) && taille > plafondZip) {
    throw new ErreurArchive(TEXTES.archiveTropGrosse, {
      recuperable: !recuperer && taille <= 2 * TAILLE_MAX_OUVERTURE,
    });
  }
}

// A lone .py is the program of a new project, named after the file.
function depuisPy(nom, octets, { recuperer = false } = {}) {
  verifierTaille(nom, octets.length, { recuperer });
  return {
    nom: nomDeProjet(nom.replace(/\.py$/i, '')),
    fichiers: [{ nom: FICHIER_PRINCIPAL, contenu: texte(octets) }],
    ignores: [],
  };
}

// A data file chosen by the student: { nom, contenu }, read as UTF-8 text like
// a .py. The name is checked by the project when the file is added.
export function depuisDonnees(nom, octets) {
  verifierTaille(nom, octets.length);
  return { nom, contenu: texte(octets) };
}

function nomAccepte(nom, fichiers, deLEditeur) {
  if (nomFichierValide(nom, { fichiers }) === null) return true;
  const pris = fichiers.some((f) => f.nom.toLowerCase() === nom.toLowerCase());
  return (estPrincipal(nom) || (deLEditeur && nomDeCarteValide(nom))) && !pris;
}

const PARASITE = /^__MACOSX\//;

function depuisZip(nom, octets, { recuperer = false } = {}) {
  verifierTaille(nom, octets.length, { recuperer });
  const maxFichiers = recuperer ? NB_MAX_FICHIERS_OUVERTURE : NB_MAX_FICHIERS;
  const maxOctets = recuperer ? TAILLE_MAX_OUVERTURE : TAILLE_MAX_ARCHIVE;
  let entrees = 0;
  let declare = 0;
  let nomProjet = nom.replace(/\.zip$/i, '');
  const noms = [];
  const tailles = new Map();
  let contenus;
  const ignores = [];
  let prefixe = '';
  let deLEditeur = false;
  try {
    // First pass: the headers only, nothing is unpacked yet.
    unzipSync(octets, {
      filter(f) {
        if (f.name.endsWith('/')) return false;
        entrees += 1;
        declare += f.originalSize;
        // One more entry and a small allowance for projet.json, checked below.
        if (entrees > maxFichiers + 1) {
          throw new ErreurArchive(TEXTES.archiveTropDeFichiers, {
            recuperable: !recuperer && entrees <= NB_MAX_FICHIERS_OUVERTURE + 1,
          });
        }
        if (declare > maxOctets + TAILLE_MAX_METADONNEES) {
          throw new ErreurArchive(TEXTES.archiveTropGrosse, {
            recuperable: !recuperer && declare <= TAILLE_MAX_OUVERTURE + TAILLE_MAX_METADONNEES,
          });
        }
        noms.push(f.name);
        tailles.set(f.name, f.originalSize);
        return false;
      },
    });
    const pys = noms.filter((n) => /\.py$/i.test(n) && !PARASITE.test(n));
    if (!pys.some((n) => !n.includes('/'))) {
      // A folder compressed by the system: its files are all in one folder.
      const dossiers = new Set(pys.filter((n) => n.includes('/')).map((n) => n.split('/')[0]));
      if (dossiers.size !== 1) throw new ErreurArchive(TEXTES.archiveSansPython);
      prefixe = `${[...dossiers][0]}/`;
    }
    // Saved by this editor: a file opened from the board is taken back too.
    const nomMeta = prefixe + NOM_METADONNEES;
    deLEditeur = noms.includes(nomMeta);
    const nbContenus = noms.length - (deLEditeur ? 1 : 0);
    if (nbContenus > maxFichiers) {
      throw new ErreurArchive(TEXTES.archiveTropDeFichiers, {
        recuperable: !recuperer && nbContenus <= NB_MAX_FICHIERS_OUVERTURE,
      });
    }
    const tailleMetaDeclaree = deLEditeur ? (tailles.get(nomMeta) ?? 0) : 0;
    if (tailleMetaDeclaree > TAILLE_MAX_METADONNEES) {
      throw new ErreurArchive(TEXTES.archiveTropGrosse);
    }
    const tailleContenuDeclaree = declare - tailleMetaDeclaree;
    if (tailleContenuDeclaree > maxOctets) {
      throw new ErreurArchive(TEXTES.archiveTropGrosse, {
        recuperable: !recuperer && tailleContenuDeclaree <= TAILLE_MAX_OUVERTURE,
      });
    }
    const retenu = (n) => {
      if (!n.startsWith(prefixe)) return false;
      const reste = n.slice(prefixe.length);
      return (
        reste === NOM_METADONNEES ||
        /^[^/]+\.(?:py|txt|json|csv)$/.test(reste) ||
        estPrincipal(reste) ||
        (deLEditeur && nomDeCarteValide(reste))
      );
    };
    contenus = unzipSync(octets, {
      filter(f) {
        if (f.name.endsWith('/')) return false;
        if (retenu(f.name)) return true;
        if (!PARASITE.test(f.name)) ignores.push(f.name);
        return false;
      },
    });
  } catch (e) {
    if (e instanceof ErreurArchive) throw e;
    throw new ErreurArchive(TEXTES.fichierIllisible);
  }
  const nomMeta = prefixe + NOM_METADONNEES;
  let tailleMeta = 0;
  let tailleFichiers = 0;
  for (const [nomComplet, contenu] of Object.entries(contenus)) {
    if (nomComplet === nomMeta) tailleMeta += contenu.length;
    else tailleFichiers += contenu.length;
  }
  if (tailleMeta > TAILLE_MAX_METADONNEES) {
    throw new ErreurArchive(TEXTES.archiveTropGrosse);
  }
  if (tailleFichiers > maxOctets) {
    throw new ErreurArchive(TEXTES.archiveTropGrosse, {
      recuperable: !recuperer && tailleFichiers <= TAILLE_MAX_OUVERTURE,
    });
  }
  const fichiers = [];
  for (const [nomComplet, contenu] of Object.entries(contenus)) {
    const nomEntree = nomComplet.slice(prefixe.length);
    if (nomEntree === NOM_METADONNEES) {
      try {
        const meta = JSON.parse(texte(contenu));
        if (typeof meta?.nom === 'string' && meta.nom.trim() !== '') nomProjet = meta.nom;
      } catch {
        // No usable name: the name of the archive stays.
      }
    } else if (nomAccepte(nomEntree, fichiers, deLEditeur)) {
      fichiers.push({ nom: nomEntree, contenu: texte(contenu) });
    } else {
      ignores.push(nomComplet);
    }
  }
  // Nothing kept (names the editor refuses, folders too deep): never an empty project.
  if (fichiers.length === 0) throw new ErreurArchive(TEXTES.archiveSansPython);
  const complets = avecMain(fichiers);
  // Check the limit after main.py is guaranteed present: an archive of 50 modules
  // without main.py must not become an un-reopenable 51-file project.
  if (complets.length > maxFichiers) {
    throw new ErreurArchive(TEXTES.archiveTropDeFichiers, {
      recuperable: !recuperer && complets.length <= NB_MAX_FICHIERS_OUVERTURE,
    });
  }
  return { nom: nomDeProjet(nomProjet), fichiers: complets, ignores };
}

// Reads a chosen file: { nom, fichiers, ignores } (names of the entries left
// out). Throws ErreurArchive with a message ready to show.
export function depuisFichier(nom, octets, options) {
  if (/\.py$/i.test(nom)) return depuisPy(nom, octets, options);
  if (/\.zip$/i.test(nom)) return depuisZip(nom, octets, options);
  throw new ErreurArchive(TEXTES.fichierNonReconnu);
}
