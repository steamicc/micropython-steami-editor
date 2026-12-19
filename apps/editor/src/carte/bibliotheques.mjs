// The libraries that the site serves for the programs, beside the pinned firmware
// (scripts/bibliotheques.mjs -> public/bibliotheques/): the loading of their index,
// those that a project imports, and what essayer() needs to install them.
import { pythonLanguage } from '@codemirror/lang-python';
import { estPython } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';

// The format of index.json, written by scripts/bibliotheques.mjs: increase it when
// the code already published could not use the new index.
export const FORMAT_BIBLIOTHEQUES = 1;

const NOM_BIBLIOTHEQUE = /^[a-z][a-z0-9_]*$/;
// One module each, in /flash/lib: the build script accepts no other name.
export const FICHIER_BIBLIOTHEQUE = /^[A-Za-z_][A-Za-z0-9_]*\.mpy$/;
const SHA256 = /^[0-9a-f]{64}$/;

export class ErreurBibliotheques extends Error {
  constructor(type, message) {
    super(message);
    this.name = 'ErreurBibliotheques';
    // 'reseau', or after a deployment 'format': the index is not for this page.
    this.type = type;
  }

  // The page must be reloaded: asking again would give the same answer.
  get recharger() {
    return this.type === 'format';
  }
}

const estListe = (v, valide) => Array.isArray(v) && v.length > 0 && v.every(valide);
const correspond = (v, modele) => typeof v === 'string' && modele.test(v);

// The index can be used by this code, which the build checks too.
export const indexValide = (d) =>
  d?.format === FORMAT_BIBLIOTHEQUES &&
  typeof d.version === 'string' &&
  estListe(
    d.bibliotheques,
    (b) =>
      correspond(b?.nom, NOM_BIBLIOTHEQUE) &&
      estListe(
        b.fichiers,
        (f) =>
          correspond(f?.nom, FICHIER_BIBLIOTHEQUE) &&
          Number.isInteger(f.taille) &&
          correspond(f.sha256, SHA256),
      ),
  );

const erreurReseau = () => new ErreurBibliotheques('reseau', TEXTES.bibliothequesReseau);

// The answer of the site, checked with the server: otherwise a reload after a
// deployment could get the old files again.
async function demander(url, recuperer) {
  try {
    return await recuperer(url, { cache: 'no-cache' });
  } catch {
    throw erreurReseau();
  }
}

// Loads the index under `base` (the address of the bibliotheques folder, final
// slash included). version: the firmware that this page installs; the index of
// another one (a later deployment) is refused, its files may not run on it. A
// success is remembered, a failure is not; simultaneous calls share one request.
export function creerChargeurBibliotheques({
  base,
  version,
  recuperer = (...a) => globalThis.fetch(...a),
}) {
  let memoire = null;

  async function lire() {
    const reponse = await demander(`${base}index.json`, recuperer);
    if (!reponse.ok) throw erreurReseau();
    let index;
    try {
      index = await reponse.json();
    } catch {
      // A 200 that is not our JSON: a captive portal, for example.
      throw erreurReseau();
    }
    if (!index || typeof index !== 'object') throw erreurReseau();
    if (!indexValide(index) || index.version !== version) {
      throw new ErreurBibliotheques('format', TEXTES.bibliothequesMisAJour);
    }
    return index;
  }

  return {
    index() {
      if (!memoire) {
        const promesse = lire();
        memoire = promesse;
        promesse.catch(() => {
          memoire = null;
        });
      }
      return memoire;
    },
  };
}

// The modules that a program imports, by their first name: a and d for
// "import a.b as c, d", x for "from x.y import z". Those inside a try, a function
// or an unfinished program count; relative imports do not.
function modulesImportes(code) {
  const modules = new Set();
  pythonLanguage.parser.parse(code).iterate({
    enter({ name, node }) {
      if (name !== 'ImportStatement') return;
      const depuis = node.firstChild.name === 'from';
      for (let n = node.firstChild; n; n = n.nextSibling) {
        const suit = n.prevSibling?.name;
        if (n.name === 'VariableName' && (suit === 'import' || suit === ',' || suit === 'from')) {
          modules.add(code.slice(n.from, n.to));
        }
        // After "from", only the module counts, not the names imported from it.
        if (depuis && suit === 'from') break;
      }
    },
  });
  return modules;
}

const moduleDe = (nom) => nom.replace(/\.[^.]+$/, '');

// The names of the libraries of the index that a project { fichiers: [{ nom,
// contenu }] } needs: one of their modules is imported by a .py file, and no file
// of the project provides it.
export function bibliothequesDuProjet(projet, index) {
  const programmes = projet.fichiers.filter((f) => estPython(f.nom));
  const importes = new Set(programmes.flatMap((f) => [...modulesImportes(f.contenu)]));
  for (const { nom } of programmes) importes.delete(moduleDe(nom));
  return index.bibliotheques
    .filter((b) => b.fichiers.some((f) => importes.has(moduleDe(f.nom))))
    .map((b) => b.nom);
}

async function lireFichier(url, recuperer) {
  const reponse = await demander(url, recuperer);
  // Removed since the index was read: no bytes, which the check of the sha256
  // refuses, asking to reload the page. An error would blame the connection.
  if (reponse.status === 404) return new Uint8Array();
  if (!reponse.ok) throw erreurReseau();
  try {
    return new Uint8Array(await reponse.arrayBuffer());
  } catch {
    throw erreurReseau();
  }
}

// The `dependances` of essayer() (@steamicc/board-connection) for these names:
// [{ nom, fichiers: [{ nom, sha256, lire }] }]. Nothing is downloaded before
// lire(); the package checks the sha256. base: as above.
export function dependancesPour(
  noms,
  index,
  { base, recuperer = (...a) => globalThis.fetch(...a) },
) {
  return noms.map((nom) => {
    const bibliotheque = index.bibliotheques.find((b) => b.nom === nom);
    if (!bibliotheque) throw new ErreurBibliotheques('format', TEXTES.bibliothequesMisAJour);
    return {
      nom,
      fichiers: bibliotheque.fichiers.map(({ nom: fichier, sha256 }) => ({
        nom: fichier,
        sha256,
        lire: () => lireFichier(`${base}${nom}/${fichier}`, recuperer),
      })),
    };
  });
}
