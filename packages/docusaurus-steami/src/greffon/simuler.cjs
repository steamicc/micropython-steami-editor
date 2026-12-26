// Pour le greffon remark du site qui place la barre d'un bloc de code Python : ce qui concerne la
// marque `simuler consigne="…"`. CommonJS, comme les greffons de Docusaurus. Lire la marque reste au
// site, avec les autres jetons du bloc : { simuler, consigne, run, norun }.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const OUTIL_LECTURE = '.external/steami-demo/outils/lecture.mjs';

/** Le bloc porte `simuler`, ou sa consigne. */
const pourSimuler = (meta) => Boolean(meta.simuler) || meta.consigne !== undefined;

/** Ce qui ne va pas dans la marque, ou null. avecBarre : le bloc a la barre de boutons sans `run`. */
function refusSimuler(meta, { avecBarre = false } = {}) {
  if (!pourSimuler(meta)) return null;
  if (!meta.simuler) return 'consigne= va avec `simuler`';
  if (!meta.consigne) return '`simuler` demande une consigne="…"';
  if (meta.norun) return '`simuler` et `norun` se contredisent';
  if (!meta.run && !avecBarre) {
    return '`simuler` demande aussi `run` sur un bloc qui ne vient pas du sample';
  }
  return null;
}

/** L'outil de l'archive qui lit un programme : lireProgramme(fichiers). racine : celle du site. */
async function chargerLecture(racine) {
  const outil = path.join(racine, OUTIL_LECTURE);
  if (!fs.existsSync(outil)) {
    throw new Error(`${OUTIL_LECTURE} introuvable : lancer steami-recuperer-demo (prebuild).`);
  }
  return (await import(pathToFileURL(outil).href)).lireProgramme;
}

/** Valeur de l'attribut simulation= que lit useSimuler(). fichiers : les annexes du programme. */
function direSimulation({ consigne, code, fichiers = [], lireProgramme }) {
  const lecture = lireProgramme([{ nom: 'main.py', contenu: code }, ...fichiers]);
  return JSON.stringify({ consigne, lecture });
}

module.exports = { pourSimuler, refusSimuler, chargerLecture, direSimulation };
