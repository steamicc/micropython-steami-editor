// Bibliothèques MicroPython servies par le wiki pour le bouton « Essayer sur la
// carte » : absentes du firmware, il les installe dans /flash/lib. Leurs fichiers
// et leur index sont préparés par le prebuild (scripts/fetch-firmwares.sh) :
//   static/micropython/lib/<bibliothèque>/<fichier>.mpy
//   static/micropython/lib/<pilote>/<paquet>/<fichier>.mpy
//   static/micropython/lib/index.json
//     { version, bibliotheques: [{ nom, condition?, fichiers: [{ nom, taille, sha256 }] }] }
//
// Ce plugin publie l'index en données globales (usePluginData('wiki-bibliotheques'),
// { bibliotheques: { "<nom>": [{ nom, sha256 }] }, pilotes: { … } }) : EssayerMicroPython
// connaît les empreintes sans requête. Sans le prebuild, aucune
// bibliothèque ; un index abîmé fait échouer le build.
//
// La liste des bibliothèques et la lecture du package.json d'un programme sont
// partagées avec remark-micropython-run et scripts/bibliotheques-micropython.mjs.
const fs = require('node:fs');
const path = require('node:path');

// Bibliothèques servies, nommées ici seulement : dossiers de lib/ dans
// micropython-steami-lib dont les .mpy sont joints à chaque release.
const BIBLIOTHEQUES = ['jacdac'];

// Pilotes des cartes V1a et V1b (dossier de lib/, nom du paquet). Servis avec la
// condition 'v1ab' dès que la release épinglée les sort du firmware
// (lib/<dossier>/.not-frozen à son tag) ; @steamicc/board-connection ne les installe
// que sur ces cartes, quel que soit le programme.
const PILOTES_V1AB = [
  { dossier: 'apds9960', nom: 'apds9960' },
  { dossier: 'wsen-hids', nom: 'wsen_hids' },
  { dossier: 'wsen-pads', nom: 'wsen_pads' },
];

const SOURCE = 'github:steamicc/micropython-steami-lib/lib/';

/**
 * Un module de /flash/lib, à sa racine ou dans un dossier de paquet
 * (wsen_pads/device.mpy) : aucun autre nom de fichier n'est accepté.
 */
const FICHIER_VALIDE = /^(?:[A-Za-z_][A-Za-z0-9_]*\/)?[A-Za-z_][A-Za-z0-9_]*\.mpy$/;
const SHA256 = /^[0-9a-f]{64}$/;

const estObjet = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Bibliothèques déclarées par le package.json d'un programme du sample, au
 * format de mip : { "deps": [["github:…/lib/<nom>", "latest"]] } et rien d'autre.
 * `ou` : le fichier, pour les erreurs.
 */
function dependancesDeclarees(texte, ou) {
  let json;
  try {
    json = JSON.parse(texte);
  } catch {
    throw new Error(`${ou} : JSON invalide`);
  }
  const deps = estObjet(json) && Object.keys(json).length === 1 ? json.deps : undefined;
  if (!Array.isArray(deps) || deps.length === 0) {
    throw new Error(`${ou} : attendu une liste "deps" non vide, et rien d'autre`);
  }
  const noms = deps.map((dep) => {
    const nom = BIBLIOTHEQUES.find(
      (b) => Array.isArray(dep) && dep.length === 2 && dep[0] === SOURCE + b && dep[1] === 'latest',
    );
    if (!nom) {
      throw new Error(
        `${ou} : dépendance inconnue ${JSON.stringify(dep)}, attendu ["${SOURCE}<nom>", "latest"] ` +
          `avec une bibliothèque servie par le wiki (${BIBLIOTHEQUES.join(', ')})`,
      );
    }
    return nom;
  });
  if (new Set(noms).size !== noms.length) throw new Error(`${ou} : dépendance en double`);
  return noms;
}

/**
 * L'index décrit exactement les bibliothèques servies, puis des pilotes connus dans
 * leur ordre, avec la condition 'v1ab', des noms et des empreintes valides.
 */
function indexValide(index) {
  if (!estObjet(index) || !Array.isArray(index.bibliotheques)) return false;
  const nb = BIBLIOTHEQUES.length;
  const pilotes = index.bibliotheques.slice(nb);
  const ordre = PILOTES_V1AB.map((p) => p.nom);
  const rangs = pilotes.map((b) => ordre.indexOf(b?.nom));
  return (
    typeof index.version === 'string' &&
    index.bibliotheques
      .slice(0, nb)
      .map((b) => b?.nom)
      .join() === BIBLIOTHEQUES.join() &&
    index.bibliotheques.slice(0, nb).every((b) => !('condition' in b)) &&
    pilotes.every((b) => b.condition === 'v1ab') &&
    rangs.every((rang, i) => rang >= 0 && (i === 0 || rang > rangs[i - 1])) &&
    index.bibliotheques.every(
      ({ fichiers }) =>
        Array.isArray(fichiers) &&
        fichiers.length > 0 &&
        fichiers.every(
          (f) => FICHIER_VALIDE.test(f?.nom) && Number.isInteger(f.taille) && SHA256.test(f.sha256),
        ),
    )
  );
}

/**
 * { bibliotheques: { "<nom>": [{ nom, sha256 }] }, pilotes: { … } } lu dans l'index ;
 * vide s'il est absent.
 */
function lireBibliotheques(fichier) {
  let texte;
  try {
    texte = fs.readFileSync(fichier, 'utf-8');
  } catch (err) {
    if (err.code === 'ENOENT') return { bibliotheques: {}, pilotes: {} };
    throw err;
  }
  let index;
  try {
    index = JSON.parse(texte);
  } catch (err) {
    throw new Error(`${fichier} : JSON invalide (${err.message})`);
  }
  if (!indexValide(index)) {
    throw new Error(`${fichier} : index inattendu, relancer "npm run prebuild"`);
  }
  const publier = (liste) =>
    Object.fromEntries(
      liste.map(({ nom, fichiers }) => [
        nom,
        fichiers.map((f) => ({ nom: f.nom, sha256: f.sha256 })),
      ]),
    );
  return {
    bibliotheques: publier(index.bibliotheques.filter((b) => !b.condition)),
    pilotes: publier(index.bibliotheques.filter((b) => b.condition)),
  };
}

module.exports = function pluginBibliotheques(context) {
  const fichier = path.join(context.siteDir, 'static', 'micropython', 'lib', 'index.json');
  return {
    name: 'wiki-bibliotheques',
    async loadContent() {
      return lireBibliotheques(fichier);
    },
    async contentLoaded({ content, actions }) {
      actions.setGlobalData(content);
    },
    getPathsToWatch() {
      return [fichier];
    },
  };
};
module.exports.BIBLIOTHEQUES = BIBLIOTHEQUES;
module.exports.FICHIER_VALIDE = FICHIER_VALIDE;
module.exports.PILOTES_V1AB = PILOTES_V1AB;
module.exports.dependancesDeclarees = dependancesDeclarees;
module.exports.indexValide = indexValide;
module.exports.lireBibliotheques = lireBibliotheques;
