/**
 * Projet de l'éditeur STeaMi Python (https://python.steami.cc) écrit dans une
 * adresse, comme le fait son bouton « Partager le lien » : base64url de
 * deflate-raw(JSON { v: 1, nom, fichiers: [[nom, contenu], ...] }), lu par
 * apps/editor/src/projet/partage.mjs de steamicc/micropython-steami-editor.
 * Préparé au build : le navigateur n'a qu'un lien à suivre.
 *
 * Écrit à part de l'éditeur, qui compresse dans le navigateur, sans pouvoir attendre ici :
 * apps/editor/src/projet/lienDuWiki.test.mjs ouvre ces liens avec l'éditeur et compare les limites.
 */
const zlib = require('node:zlib');

// Limites de l'éditeur : longueur du lien et longueur du nom d'un projet.
const LIMITE_LIEN = 8000;
const LONGUEUR_MAX_NOM = 100;

/** Projet encodé, ou null si le lien serait trop long pour l'éditeur. */
function encoderProjet(nom, code, fichiers = []) {
  const projet = {
    v: 1,
    nom: nom.slice(0, LONGUEUR_MAX_NOM).trim(),
    fichiers: [['main.py', code], ...fichiers.map((f) => [f.nom, f.contenu])],
  };
  const encode = zlib.deflateRawSync(JSON.stringify(projet), { level: 9 }).toString('base64url');
  return encode.length + 'projet='.length > LIMITE_LIEN ? null : encode;
}

module.exports = { encoderProjet, LIMITE_LIEN, LONGUEUR_MAX_NOM };
