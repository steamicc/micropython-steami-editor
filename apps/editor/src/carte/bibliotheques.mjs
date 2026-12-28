// The libraries that the site serves for the programs, beside the pinned firmware
// (scripts/bibliotheques.mjs -> public/bibliotheques/): the loading of their index,
// those that a project imports, and what travaillerSurCarte() needs to install them.
import { pythonLanguage } from '@codemirror/lang-python';
import { ErreurLecteur } from '@steamicc/board-connection/carte-logique';
import { estPython } from '../projet/projet.mjs';
import { TEXTES } from '../textes/fr.mjs';

// The format of index.json, written by scripts/bibliotheques.mjs: increase it when
// the code already published could not use the new index.
export const FORMAT_BIBLIOTHEQUES = 2;

const NOM_BIBLIOTHEQUE = /^[a-z][a-z0-9_]*$/;
// A module in /flash/lib, or in a package folder of it (wsen_pads/device.mpy): the
// build script accepts no other name.
export const FICHIER_BIBLIOTHEQUE = /^(?:[A-Za-z_][A-Za-z0-9_]*\/)?[A-Za-z_][A-Za-z0-9_]*\.mpy$/;
// The only condition: 'v1ab', a driver of the V1a and V1b boards, out of the
// firmware, that travaillerSurCarte() installs on those boards only, whatever the
// program imports.
const CONDITIONS = ['v1ab'];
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
      (!('condition' in b) || CONDITIONS.includes(b.condition)) &&
      estListe(
        b.fichiers,
        (f) =>
          correspond(f?.nom, FICHIER_BIBLIOTHEQUE) &&
          Number.isInteger(f.taille) &&
          correspond(f.sha256, SHA256),
      ),
  );

const erreurReseau = () => new ErreurBibliotheques('reseau', TEXTES.bibliothequesReseau);

// How long an answer of the site may take, its content included (ms): past it, a
// network that answers nothing is one that does not work.
const DELAI_MS = 10_000;

// The answer of the site, checked with the server: otherwise a reload after a
// deployment could get the old files again.
async function demander(url, recuperer, delai = DELAI_MS) {
  try {
    return await recuperer(url, { cache: 'no-cache', signal: AbortSignal.timeout(delai) });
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
  delai,
}) {
  let memoire = null;

  async function lire() {
    const reponse = await demander(`${base}index.json`, recuperer, delai);
    if (!reponse.ok) throw erreurReseau();
    let index;
    try {
      index = await reponse.json();
    } catch {
      // A 200 that is not our JSON (a captive portal, for example), or too late.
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
function modulesImportes(contenu) {
  const modules = new Set();
  // The parser takes a BOM for a part of the first word.
  const code = contenu.replace(/^\uFEFF/, '');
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
// contenu }] } needs: the library or one of its modules is imported by a .py file, and
// no file of the project provides it. The name of the library may be in none of its
// files: its base is then in the firmware. The drivers (a condition) are not counted.
export function bibliothequesDuProjet(projet, index) {
  const programmes = projet.fichiers.filter((f) => estPython(f.nom));
  const importes = new Set(programmes.flatMap((f) => [...modulesImportes(f.contenu)]));
  for (const { nom } of programmes) importes.delete(moduleDe(nom));
  return index.bibliotheques
    .filter(
      (b) =>
        !b.condition &&
        (importes.has(b.nom) || b.fichiers.some((f) => importes.has(moduleDe(f.nom)))),
    )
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

// The `dependances` of travaillerSurCarte() (@steamicc/board-connection) for these names:
// [{ nom, condition?, fichiers: [{ nom, sha256, lire }] }]. Nothing is downloaded before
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
      ...(bibliotheque.condition && { condition: bibliotheque.condition }),
      fichiers: bibliotheque.fichiers.map(({ nom: fichier, sha256 }) => ({
        nom: fichier,
        sha256,
        lire: () => lireFichier(`${base}${nom}/${fichier}`, recuperer),
      })),
    };
  });
}

// The libraries of the page, for the runs (avecBibliotheques in essai.mjs).
// connues: [{ nom, condition?, fichiers: [{ nom }] }], the names known at build
// time (vite.config.mjs): they tell whether a project needs a library, so that one
// that needs none runs without the index, even offline. The index gives the sha256.
// The drivers go with every run, travaillerSurCarte() keeps them for a V1a or V1b
// board; without the index they are left out silently: a V1c needs none, and an
// old board without them says which module is missing.
// - precharger(): reads the index early; a failure says nothing, it is asked again
//   by the next run that needs it;
// - pilotes: null while no driver is served, otherwise async () => the `dependances`
//   of the drivers alone, for « Préparer les cartes » (the index is read; its
//   failure rejects with the message to show);
// - pour(projet): null, or { liste, preparer }: the `dependances` of travaillerSurCarte(),
//   empty until preparer() has read the index. preparer() rejects with the message
//   to show.
export function creerBibliotheques({ connues, base, version, recuperer, delai }) {
  const chargeur = creerChargeurBibliotheques({ base, version, recuperer, delai });
  const nomsPilotes = connues.filter((b) => b.condition).map((b) => b.nom);
  return {
    pilotes: nomsPilotes.length
      ? async () => dependancesPour(nomsPilotes, await chargeur.index(), { base, recuperer })
      : null,
    precharger() {
      chargeur.index().catch(() => {});
    },
    pour(projet) {
      const importees = bibliothequesDuProjet(projet, { bibliotheques: connues });
      const pilotes = connues.filter((b) => b.condition).map((b) => b.nom);
      const noms = [...importees, ...pilotes];
      if (!noms.length) return null;
      const liste = [];
      return {
        liste,
        async preparer() {
          let index;
          try {
            index = await chargeur.index();
          } catch (err) {
            if (!importees.length) return;
            throw new ErreurLecteur(TEXTES.bibliothequesIndisponibles(importees, err.message));
          }
          try {
            liste.splice(0, liste.length, ...dependancesPour(noms, index, { base, recuperer }));
          } catch (err) {
            throw new ErreurLecteur(TEXTES.bibliothequesIndisponibles(noms, err.message));
          }
        },
      };
    },
  };
}
