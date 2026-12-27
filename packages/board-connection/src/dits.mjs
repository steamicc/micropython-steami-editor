// Ce que le paquet dit au lecteur : pour chaque message, un code et ses données (un
// « dit »), et la phrase française qui va avec.
//
// Le paquet affiche ses phrases ; un hôte peut écrire les siennes, dans ses mots ou
// dans une autre langue, à partir du dit : { code, donnees }. Un code par phrase. À ne
// pas confondre avec la raison d'une erreur (raisonErreur), qui dit la cause, pour agir,
// et que plusieurs phrases partagent.
//
// Dans les données, action, attente, quoi et etape sont des clés, que chaque langue
// traduit ; brut est le texte d'origine d'un outil ; le reste vient tel quel (noms,
// versions). Les codes et leurs données sont décrits dans le README.

// Conseil ajouté aux erreurs de DAP.js. Avec une batterie branchée,
// l'interface USB de la carte (son DAPLink) reste alimentée quand on débranche
// le câble : seule, cette coupure ne la remet pas à zéro, et le dialogue
// USB peut rester décalé (« Bad response for 8 -> 17 ») tant que l'interface
// n'a pas redémarré.
export const CONSEIL_REINITIALISATION =
  "débrancher le câble USB et, s'il y en a une, la batterie, attendre quelques secondes, puis rebrancher et réessayer.";

export const ECHECS = Object.freeze({
  connexion: 'La connexion à la carte a échoué',
  televersement: 'Le téléversement a échoué',
  console: 'La lecture de la console série a échoué',
  ecriture: "L'envoi à la carte a échoué",
  redemarrage: 'Le redémarrage de la carte a échoué',
});

// Commandes de la carte (repl.mjs), à l'infinitif ; nom : le fichier.
const TEXTES_ACTIONS = {
  'monter-ram': () => 'monter le disque en RAM',
  ecrire: (nom) => `écrire ${nom}`,
  lire: (nom) => `lire ${nom}`,
  supprimer: (nom) => `supprimer ${nom}`,
  lister: (nom) => `lister ${nom}`,
  'lire-bibliotheques': () => 'lire les bibliothèques',
  'lire-version': () => 'lire la version du firmware',
  'lire-revision': () => 'lire la révision de la carte',
};

// Ce que la carte n'a pas envoyé à temps.
const TEXTES_ATTENTES = {
  'invite-brut': 'l’invite du REPL brut',
  invite: 'l’invite >>>',
  'raw-paste': 'la réponse au raw paste',
  fenetre: 'la taille de la fenêtre',
  place: 'la place pour la suite du programme',
  'fin-envoi': 'la fin de l’envoi',
  ok: '« OK »',
  'fin-programme': 'la fin du programme',
  'message-erreur': 'le message d’erreur',
  redemarrage: 'le redémarrage',
};

// Ce qui n'était pas comme prévu dans sa réponse.
const TEXTES_REPONSES = {
  'raw-paste': () => 'raw paste',
  'fenetre-vide': () => 'fenêtre vide',
  octet: (octet) => `octet ${octet} pendant l’envoi`,
  ok: () => '« OK » attendu',
  contenu: () => 'contenu du fichier',
  empreintes: () => 'empreintes des bibliothèques',
  liste: () => 'liste des fichiers',
  version: () => 'version du firmware',
  revision: () => 'révision de la carte',
};

// Les clés de donnees, pour qui écrit ses phrases.
export const ACTIONS = Object.freeze(Object.keys(TEXTES_ACTIONS));
export const ATTENTES = Object.freeze(Object.keys(TEXTES_ATTENTES));
export const REPONSES = Object.freeze(Object.keys(TEXTES_REPONSES));

function impossible({ action, nom }) {
  const quoi = TEXTES_ACTIONS[action](nom);
  return /^[aeéiou]/i.test(quoi) ? `Impossible d'${quoi}` : `Impossible de ${quoi}`;
}

const echec = (debut, { brut }) => `${debut} : ${CONSEIL_REINITIALISATION} (${brut})`;

const SIGNALER =
  'Signaler le problème sur https://github.com/steamicc/micropython-steami-editor/issues.';

// code -> (donnees) -> phrase.
const PHRASES = {
  // Étapes d'un essai (deroulement.mjs) : « etape- » et le nom de l'étape.
  'etape-preparation': () => 'Préparation…',
  'etape-connexion': () => 'Connexion à la carte…',
  'etape-arret': () => 'Arrêt du programme en cours…',
  'etape-verification': () => 'Vérification de la carte…',
  'etape-sondage': () => 'Recherche de MicroPython sur la carte…',
  'etape-diagnostic': () => 'La carte ne répond pas : redémarrage de la carte…',
  'etape-installation': () =>
    "Installation de MicroPython (moins d'une minute) : ne pas débrancher la carte ni fermer la page…",
  'etape-redemarrage': () => 'Redémarrage de la carte…',
  'etape-dependances': ({ bibliotheques }) =>
    bibliotheques?.length
      ? `Installation de ${bibliotheques.join(', ')}…`
      : 'Installation des bibliothèques…',
  'etape-fichiers': () => 'Envoi des fichiers annexes…',
  'etape-programme': () => 'Programme en cours.',

  // Fins d'un essai.
  'programme-termine': () => 'Programme terminé.',
  'programme-fin-perdue': () =>
    "Programme terminé, mais la fin de ce qu'il a affiché n'a pas été reçue : un message d'erreur a pu se perdre.",
  'programme-erreur': () =>
    "Le programme s'est arrêté sur une erreur : lire le message dans la console.",
  'programme-arrete': () => 'Programme arrêté.',
  'essai-annule': () => 'Essai annulé.',
  deconnectee: () =>
    'Carte déconnectée : la console ne suit plus le programme, qui ne continue que si la carte a une batterie. Cliquer sur « Essayer sur la carte » pour le relancer.',
  'daplink-reporte': () =>
    'Mise à jour du DAPLink reportée : cliquer de nouveau sur « Essayer sur la carte » pour lancer le programme.',
  'daplink-etapes': () => 'Suivre les étapes ci-dessous pour mettre à jour le DAPLink.',

  // Connexion partagée (carte.mjs), écrites pour les pages Arduino : voir MICROPYTHON.
  'aucun-choix': () => 'Aucune carte choisie.',
  'usb-interdit': () =>
    "Le navigateur interdit l'USB dans cet aperçu : ouvrir la page dans un onglet du navigateur.",
  // La fenêtre de choix a déjà donné l'accès au site : un refus vient du
  // système (Linux sans règle udev) ou d'un autre programme qui tient la carte.
  'acces-refuse': () =>
    "Accès à la carte refusé par le système. Sous Linux, il manque sans doute la règle udev de la carte : l'installer (voir la page « Linux : accès à la carte » ci-dessous), ou glisser le .bin ci-dessous sur le lecteur STEAMI. Sinon, un autre programme ou onglet utilise la carte (Arduino IDE, Codespace…) : le fermer, puis réessayer.",
  'deja-utilisee': () =>
    'La carte est déjà utilisée par un autre onglet ou un autre programme : le fermer, puis réessayer.',
  'sans-carte': () => 'Aucune carte connectée : cliquer sur « Essayer sur la carte ».',
  debranchee: () =>
    'La carte a été débranchée : la rebrancher, puis cliquer sur « Essayer sur la carte ».',
  // La même, dite par une erreur de Chrome.
  'debranchee-usb': () => 'La carte a été débranchée.',
  transfert: () =>
    'La carte a été débranchée ou elle est utilisée par un autre onglet : la rebrancher, puis réessayer.',
  'flash-en-cours': () => 'Téléversement en cours : attendre la fin, puis réessayer.',
  'dapjs-introuvable': () =>
    'Impossible de charger la bibliothèque de téléversement : vérifier la connexion à Internet, puis réessayer.',
  // Le DAPLink ne répond pas dans l'ordre (réponses orphelines en trop ou
  // réponse trop lente) : la connexion n'est pas tentée, elle échouerait sur
  // « Bad response for 8 -> 0 » (issue #88). Un nouvel essai suffit souvent.
  'daplink-decale': () =>
    `La connexion à la carte a échoué : son interface USB (DAPLink) ne répond pas dans l'ordre. Réessayer ; si l'erreur revient, ${CONSEIL_REINITIALISATION}`,
  echec: (donnees) => echec(ECHECS[donnees.etape], donnees),

  // Essai (deroulement.mjs).
  'carte-perdue': () =>
    'La carte a été déconnectée : la rebrancher si besoin, puis cliquer de nouveau sur « Essayer sur la carte ».',
  'carte-prise': () =>
    "Essai interrompu : une autre action de la page utilise la carte. Attendre qu'elle se termine, puis cliquer de nouveau sur « Essayer sur la carte ».",
  'carte-occupee': () =>
    "La carte ne répond pas : un autre outil (Thonny, mpremote) ou un programme en cours peut la tenir. Fermer l'outil, ou appuyer sur Reset, puis réessayer.",
  reset: () => 'La carte ne répond pas : appuyer sur le bouton Reset de la carte, puis réessayer.',
  'apres-installation': () =>
    "MicroPython ne répond pas après l'installation : appuyer sur le bouton Reset de la carte, puis réessayer.",
  'epinglage-illisible': () =>
    'Impossible de lire la version de MicroPython attendue par la page : vérifier la connexion à Internet, puis recharger la page.',

  // Téléchargements.
  'telechargement-micropython': () =>
    'Impossible de télécharger MicroPython : vérifier la connexion à Internet, puis réessayer.',
  'introuvable-micropython': ({ statut }) =>
    `Firmware MicroPython introuvable sur le site (erreur ${statut}) : recharger la page, puis réessayer.`,
  'telechargement-bibliotheque': ({ bibliotheque }) =>
    `Impossible de télécharger la bibliothèque ${bibliotheque} : vérifier la connexion à Internet, puis réessayer.`,
  'empreinte-bibliotheque': ({ bibliotheque, nom }) =>
    `Le fichier ${nom} de la bibliothèque ${bibliotheque} n'est pas celui attendu : recharger la page, puis réessayer.`,
  'bibliotheques-incompatibles': ({ une, autre, nom }) =>
    `Les bibliothèques ${une} et ${autre} demandent deux versions différentes du fichier ${nom} : elles ne peuvent pas être installées ensemble.`,

  // Fichiers de la carte (repl.mjs).
  'flash-pleine': () =>
    'La mémoire de la carte est pleine : supprimer des fichiers de la carte, puis réessayer.',
  // Le lecteur n'y peut rien (bloc trop gros pour le disque en RAM, commande du
  // paquet refusée) : le message dit à qui le signaler.
  'disque-plein': (donnees) =>
    `${impossible(donnees)} : le disque en RAM de la carte est plein (${donnees.taille} ko). ${SIGNALER}`,
  'fichier-absent': (donnees) =>
    `${impossible(donnees)} : le fichier ou le dossier n'existe pas sur la carte.`,
  'est-un-dossier': (donnees) => `${impossible(donnees)} : un dossier porte ce nom sur la carte.`,
  'commande-refusee': (donnees) =>
    `${impossible(donnees)} sur la carte (${donnees.brut}). ${SIGNALER}`,
  'chemin-refuse': ({ nom }) => `Chemin refusé : « ${nom} ».`,
  'nom-refuse': ({ nom }) => `Nom de fichier refusé : « ${nom} ».`,
  'nom-refuse-ram': ({ nom }) => `Nom de fichier refusé pour le disque en RAM : « ${nom} ».`,

  // Dialogue avec MicroPython (repl.mjs).
  'sans-reponse': ({ attente }) =>
    `MicroPython ne répond pas (attente de ${TEXTES_ATTENTES[attente]}) : appuyer sur le bouton Reset de la carte, puis réessayer.`,
  // La carte répond, sa réponse n'est pas arrivée entière : Reset n'y changerait rien.
  'reponse-perdue': ({ action, nom }) =>
    `La réponse de la carte s'est perdue en route (${TEXTES_ACTIONS[action](nom)}) : réessayer.`,
  'reponse-inattendue': ({ quoi, octet }) =>
    `Réponse inattendue de MicroPython (${TEXTES_REPONSES[quoi](octet)}) : appuyer sur le bouton Reset de la carte, puis réessayer.`,

  // Barre de progression, avant le premier pourcentage.
  'preparation-carte': () => 'Préparation de la carte…',
};

// Les phrases de la connexion partagée renvoient à « Connecter la carte », au .bin ou
// au téléversement : leur version pour le bouton MicroPython. Les pages Arduino gardent
// les leurs.
const MICROPYTHON = {
  'sans-carte': PHRASES['carte-perdue'],
  debranchee: PHRASES['carte-perdue'],
  'debranchee-usb': PHRASES['carte-perdue'],
  'acces-refuse': () =>
    'Accès à la carte refusé par le système. Sous Linux, il manque sans doute la règle udev de la carte (voir la page « Linux : accès à la carte » ci-dessous). Sinon, un autre onglet ou programme utilise la carte (un autre onglet, un Codespace…) : le fermer, puis réessayer. En attendant, Thonny ou mpremote peuvent lancer le programme.',
  'flash-en-cours': () => 'Installation en cours : attendre la fin, puis réessayer.',
  'dapjs-introuvable': () =>
    'Impossible de charger la bibliothèque USB : vérifier la connexion à Internet, puis réessayer.',
  // Flash du firmware raté.
  echec: (donnees) => echec("L'installation de MicroPython a échoué", donnees),
};

export const CODES_DITS = Object.freeze(Object.keys(PHRASES));

// Un dit, figé. Un code inconnu est une faute du paquet : elle se voit aux tests.
export function dire(code, donnees = {}) {
  if (!Object.hasOwn(PHRASES, code)) throw new RangeError(`Message inconnu : ${code}`);
  return Object.freeze({ code, donnees: Object.freeze({ ...donnees }) });
}

// Sa phrase française ; null pour null.
export function texteDe(dit) {
  if (!dit) return null;
  const { code, donnees = {} } = dit;
  return (donnees.micropython ? MICROPYTHON : PHRASES)[code](donnees);
}

// Le même dit, avec la phrase du bouton MicroPython s'il en a une (donnees.micropython).
export function pourMicropython(dit) {
  if (!dit || dit.donnees?.micropython || !Object.hasOwn(MICROPYTHON, dit.code)) return dit;
  if (dit.code === 'echec' && dit.donnees?.etape !== 'televersement') return dit;
  return dire(dit.code, { ...dit.donnees, micropython: true });
}

// partie : une mise à jour d'un état ; paires : { phrase: dit }, les clés qui vont
// ensemble. Une phrase posée sans son dit (celle d'un hôte, ou null) efface l'ancien.
export function accorder(partie, paires) {
  if (!partie) return partie;
  const oublies = Object.entries(paires).filter(
    ([phrase, dit]) => Object.hasOwn(partie, phrase) && !Object.hasOwn(partie, dit),
  );
  if (!oublies.length) return partie;
  return { ...partie, ...Object.fromEntries(oublies.map(([, dit]) => [dit, null])) };
}
