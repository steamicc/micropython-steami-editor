// Fonctions pures pour le composant EssayerExemple (sans DOM, testables avec
// node). Le reste de la logique de la carte (messages, statut, tampon de lignes…) vient du paquet
// @steamicc/board-connection.
import { telechargerBin } from '@steamicc/board-connection/carte-logique';

// Page du wiki STeaMi (LienWiki) qui donne la règle udev, en lien sous le message d'accès refusé.
export const URL_REGLES_UDEV = '/docs/software/preparer/linux-udev';

// Télécharge le .bin d'un exemple.
export function telechargerExemple(href, recuperer = fetch) {
  return telechargerBin(href, recuperer, { quoi: "l'exemple", introuvable: 'Exemple introuvable' });
}

// La console suit les nouvelles lignes tant que le lecteur est en bas ; s'il
// est remonté pour relire, on le laisse où il est. Même règle que la page du
// Codespace (app.js).
export function estEnBas({ scrollTop, clientHeight, scrollHeight }, marge = 4) {
  return scrollTop + clientHeight >= scrollHeight - marge;
}

// id : « COMPOSANT/NomExemple », par exemple « VL53L1X/GestureDetection »
// (source bibliotheque). Pour la source sample : « page/exemple » en minuscules
// et tirets, par exemple « ecran/jauge ».
const ID_BIBLIOTHEQUE = /^[A-Z0-9_-]+\/[A-Za-z0-9_]+$/;
const ID_SAMPLE = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function idValide(id, source = 'bibliotheque') {
  if (typeof id !== 'string') return false;
  return (source === 'sample' ? ID_SAMPLE : ID_BIBLIOTHEQUE).test(id);
}

// Dossiers des .bin selon la source du croquis : les exemples de la
// bibliothèque (par défaut) ou ceux du dépôt arduino-steami-sample.
const DOSSIERS_SOURCE = {
  bibliotheque: '/exemples-arduino',
  sample: '/exemples-arduino-sample',
};

export function sourceValide(source) {
  return (
    typeof source === 'string' && Object.prototype.hasOwnProperty.call(DOSSIERS_SOURCE, source)
  );
}

// null si la source est inconnue (refusée comme un id invalide).
export function urlBin(id, source = 'bibliotheque') {
  if (!sourceValide(source)) return null;
  return `${DOSSIERS_SOURCE[source]}/${id}.bin`;
}

// Croquis du sample : page-exemple.bin (deux pages peuvent avoir un exemple du
// même nom). Exemples de la bibliothèque : le nom seul.
export function nomFichier(id, source = 'bibliotheque') {
  if (source === 'sample') return `${id.replace('/', '-')}.bin`;
  return `${id.split('/').pop()}.bin`;
}
