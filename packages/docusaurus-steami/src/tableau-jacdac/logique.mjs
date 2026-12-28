// Ce que dit le tableau de bord Jacdac, sans interface.

export const PROGRAMME_UNIVERSEL = '/blocs/makecode/pret/steami-explorer-les-modules-jacdac.hex';

export const TEXTES = Object.freeze({
  titre: 'Modules Jacdac branchés',
  sansWebUSB: 'Pour voir les modules, ouvrir cette page dans Chrome ou Edge, sur un ordinateur.',
  sansCarte: 'Brancher la carte en USB, puis cliquer sur « Connecter la carte ».',
  recherche: 'Recherche des modules…',
  sansProgramme:
    'Aucun programme de la carte ne parle aux modules Jacdac. En lancer un, ou installer le programme universel.',
  aucunModule: 'Le programme de la carte est prêt. Brancher un module Jacdac pour le voir ici.',
  arrete:
    'Le programme de la carte ne parle plus aux modules : ce sont les dernières valeurs reçues.',
  pasLu: 'non utilisé par le programme',
  evenement: (texte) => `Dernier événement : ${texte}`,
  module: (court) => `module ${court}`,
  installer: 'Installer le programme universel',
  question: 'Installer le programme universel ?',
  effacement:
    'Il remplace le programme de la carte et MicroPython, et efface les fichiers enregistrés sur la carte. MicroPython se réinstalle ensuite.',
  telechargement: 'Le programme universel n’a pas pu être téléchargé. Vérifier l’accès à Internet.',
});

/**
 * La phrase au-dessus des modules, ou null quand ils parlent d'eux-mêmes.
 * actif : des trames arrivent ; null tant qu'on ne sait pas.
 */
export function noteDe({ connectee, actif, nombre }) {
  if (!connectee) return TEXTES.sansCarte;
  if (actif) return nombre ? null : TEXTES.aucunModule;
  if (nombre) return TEXTES.arrete;
  return actif === null ? TEXTES.recherche : TEXTES.sansProgramme;
}

/** Installer est proposé quand rien ne parle aux modules, jamais par-dessus un programme qui marche. */
export const peutInstaller = ({ connectee, actif }) => connectee && actif === false;
