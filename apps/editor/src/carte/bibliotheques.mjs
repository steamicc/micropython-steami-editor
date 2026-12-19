// The libraries that the site serves for the programs, beside the pinned firmware
// (scripts/bibliotheques.mjs -> public/bibliotheques/): the loading of their index.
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
