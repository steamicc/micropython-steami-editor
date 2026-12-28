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

/** Le texte d'une valeur, sans retour à la ligne entre un axe, son nombre et son unité. */
export const insecable = (texte) =>
  texte.replace(/\b([xyz]) (?=-?\d)/g, '$1\u00a0').replace(/(\d) (?=[^\d\s])/g, '$1\u00a0');

// À la connexion, la carte peut redémarrer : son programme ne parle pas tout de suite.
export const PATIENCE_MS = 1500;

/**
 * Ce que l'on sait du programme : dire(null, true ou false). Le premier « non » attend, pour ne pas
 * proposer d'effacer la carte pendant que son programme démarre.
 */
export function creerAnnonce({ dire, programmer = setTimeout, annuler = clearTimeout }) {
  let actif = null;
  let attente = null;
  function changer(nouveau) {
    annuler(attente);
    attente = null;
    if (nouveau === actif) return;
    actif = nouveau;
    dire();
  }
  return {
    get actif() {
      return actif;
    },
    oublier: () => changer(null),
    noter(nouveau) {
      if (nouveau || actif !== null) changer(nouveau);
      else attente ??= programmer(() => changer(false), PATIENCE_MS);
    },
  };
}
