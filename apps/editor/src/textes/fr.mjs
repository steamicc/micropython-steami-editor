// All the strings of the interface, in French. A translation is another file
// with the same keys.
// Program given to every new project (uses the Screen API of the firmware).
export const PROGRAMME_DEPART = `from steami import Screen

ecran = Screen()
ecran.begin()
ecran.clear()
ecran.title('Bonjour')
ecran.show()
`;

// Functions, so that a key unknown here is an error, never « undefined » (phraseDe() then shows
// another sentence). What the board was asked to do, what it did not send, what was wrong in its answer: the keys of
// @steamicc/board-connection.
const ACTIONS_CARTE = {
  'monter-ram': () => 'de monter le disque en RAM',
  ecrire: (nom) => `d’écrire ${nom}`,
  lire: (nom) => `de lire ${nom}`,
  supprimer: (nom) => `de supprimer ${nom}`,
  lister: (nom) => `de lister ${nom}`,
  'lire-bibliotheques': () => 'de lire les bibliothèques',
  'lire-version': () => 'de lire la version du firmware',
  'lire-revision': () => 'de lire la révision de la carte',
};
const impossible = ({ action, nom }) => `Impossible ${ACTIONS_CARTE[action](nom)}`;
const ATTENTES_CARTE = {
  'invite-brut': () => 'l’invite du REPL brut',
  invite: () => 'l’invite >>>',
  'raw-paste': () => 'la réponse au raw paste',
  fenetre: () => 'la taille de la fenêtre',
  place: () => 'la place pour la suite du programme',
  'fin-envoi': () => 'la fin de l’envoi',
  ok: () => '« OK »',
  'fin-programme': () => 'la fin du programme',
  'message-erreur': () => 'le message d’erreur',
  redemarrage: () => 'le redémarrage',
};
const REPONSES_CARTE = {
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
const ECHECS_CARTE = {
  connexion: () => 'La connexion à la carte a échoué',
  televersement: () => 'L’installation de MicroPython a échoué',
  console: () => 'La lecture de la console série a échoué',
  ecriture: () => 'L’envoi à la carte a échoué',
  redemarrage: () => 'Le redémarrage de la carte a échoué',
};
const REINITIALISER =
  'débrancher le câble USB et, s’il y en a une, la batterie, attendre quelques secondes, puis rebrancher et réessayer.';
const SIGNALER =
  'Signaler le problème sur https://github.com/steamicc/micropython-steami-editor/issues.';

// tache, choisirCarte, bouton: see phraseDe() of carte/phrases.mjs.
const relancer = ({ tache, bouton }) => {
  if (tache) return 'réessayer';
  return bouton ? `cliquer sur « ${bouton} »` : 'cliquer de nouveau sur « Essayer »';
};
const cartePerdue = (_, { tache, choisirCarte, bouton }) =>
  `La carte a été déconnectée : la rebrancher si besoin, puis ${choisirCarte && !tache ? 'choisir « Carte » et ' : ''}${relancer({ tache, bouton })}.`;

export const TEXTES = {
  titrePage: 'STeaMi Python : éditeur MicroPython',
  marque: 'STeaMi',
  marqueSuite: 'Python',
  versionPreliminaire: 'version préliminaire',
  projetSansNom: 'Sans titre',
  nomDuProjet: 'Nom du projet',
  renommerProjetTitre: (nom) => `Renommer le projet « ${nom} »`,
  enregistreNavigateur: 'Enregistré dans ce navigateur seulement',
  enregistrementEnCours: 'Enregistrement…',
  erreurStockage:
    'Enregistrement impossible dans ce navigateur : le travail sera perdu à la fermeture de l’onglet. L’enregistrer dans un fichier avant de partir.',
  conseilPremierLancement:
    'Le projet est enregistré dans ce navigateur seulement. Sur un ordinateur partagé, il peut être effacé : en fin de séance, l’enregistrer dans un fichier ou le partager par lien.',
  conflitEnregistrement:
    'Ce projet a été modifié ailleurs depuis son ouverture : rien n’est enregistré ici, pour ne pas écraser ce travail. Recharger le projet pour reprendre la version enregistrée (les modifications non enregistrées de cet onglet seront perdues).',
  garderCopie: 'Garder ma version comme copie',
  suffixeCopie: '(copie)',
  suffixePartage: '(partagé)',
  suffixeRecupere: '(récupéré)',
  rechargerProjet: 'Recharger le projet',
  conseilFermer: 'Compris',
  projetOuvertAilleurs:
    'Ce projet est déjà ouvert dans un autre onglet ou une autre fenêtre : il est en lecture seule ici. Le fermer là-bas permet de le modifier ici aussitôt ; sinon, recharger cette page.',
  erreurNomVide: 'Le nom du fichier est vide.',
  erreurNomFichier:
    'Nom de fichier invalide : utiliser des lettres sans accent, des chiffres et le tiret bas (_), sans espace, sans chiffre au début, et finir par .py, ou .txt, .json, .csv pour des données, l’extension s’écrivant en minuscules (exemples : capteurs.py, mesures.csv).',
  erreurNomReserve: 'Le nom projet.json est réservé à l’éditeur : en choisir un autre.',
  erreurNomDemarrage:
    'Le nom boot.py est réservé à la carte, qui exécute ce fichier à chaque démarrage, avant main.py : en choisir un autre.',
  erreurNomFichierLong: 'Nom trop long : 100 caractères au plus.',
  erreurNomDoublon: 'Un fichier porte déjà ce nom (les majuscules ne comptent pas).',
  erreurProjetTropGros: 'Le projet deviendrait trop volumineux (plus de 1 Mo en tout).',
  erreurTropDeFichiers: 'Un projet ne peut pas contenir plus de 50 fichiers.',
  erreurNomProjetLong: 'Le nom du projet ne peut pas dépasser 100 caractères.',
  lienNonOuvert:
    'Le lien n’a pas pu être ouvert à cet instant (un projet était en cours d’ouverture) : le coller de nouveau dans l’adresse.',
  lienAnnule: 'Le lien n’a pas été ouvert : le projet affiché est resté en place.',
  lienIgnores: (noms) =>
    `Fichiers du lien non repris : ${noms.join(', ')}. Le nom boot.py est réservé à la carte, qui exécute ce fichier à chaque démarrage.`,
  infoProjetTropGros: (nom) =>
    `Le dernier projet « ${nom} » est trop volumineux pour être ouvert : un nouveau projet est affiché. L’ancien reste dans la liste « Ouvrir ».`,
  infoCopieIgnoree:
    'Une copie de secours trop volumineuse n’a pas été ouverte : elle a été rangée dans la liste « Ouvrir ».',
  infoCopieRecuperee: (nom) =>
    `Des modifications non enregistrées ont été récupérées dans un projet séparé : « ${nom} ». Le projet d’origine reste dans la liste.`,
  erreurMainProtege: 'Le fichier main.py ne peut être ni renommé ni supprimé.',
  erreurFichierInconnu: 'Ce fichier n’existe pas.',
  projetActions: 'Projet',
  nouveau: 'Nouveau',
  ouvrir: 'Ouvrir',
  enregistrer: 'Enregistrer',
  partagerLien: 'Partager le lien',
  // Tooltips of the bar, when the name of the button is short.
  nouveauBulle: 'Nouveau projet',
  ouvrirBulle: 'Ouvrir un projet ou un fichier',
  enregistrerBulle: 'Enregistrer le projet dans un fichier',
  carteBulle: 'Connexion de la carte',
  aide: 'Aide',
  // The pill of « Préparer les cartes » during the radio stack step.
  installationPile: 'Installation de la pile radio…',
  etatsCarte: {
    deconnectee: 'Carte non connectée',
    connexion: 'Connexion à la carte…',
    connectee: 'Carte connectée',
    televersement: 'Installation de MicroPython…',
    programme: 'Programme en cours',
    echange: 'Échange avec la carte…',
  },
  actionsCarte: 'Programme',
  essayer: 'Essayer',
  essayerTitre: 'Lancer le programme en mémoire, sans l’enregistrer sur la carte',
  arreter: 'Arrêter',
  arreterTitre: 'Arrêter le programme',
  // The very message of the package for a run given up before its program.
  essaiAnnule: 'Essai annulé.',
  envoyer: 'Envoyer sur la carte',
  envoyerBref: 'Envoyer',
  envoyerTitre:
    'Enregistrer le projet sur la carte : il démarre ensuite avec elle, même débranchée de l’ordinateur',
  envoiVerification: 'Comparaison avec les fichiers de la carte…',
  envoiEnCours: (nom, rang, total) => `Envoi de ${nom} (${rang}/${total})…`,
  envoiTermine: 'Projet envoyé : la carte a redémarré, son programme est en cours.',
  envoiAnnule: 'Envoi annulé : rien n’a été envoyé.',
  // Libraries were written before.
  envoiAnnuleProjet: 'Envoi annulé : aucun fichier du projet n’a été envoyé.',
  envoiArretDemande: 'Arrêt de l’envoi dès que le fichier en cours est terminé…',
  envoiArrete: 'Envoi arrêté.',
  envoiCompletSansRedemarrage:
    'Tous les fichiers étaient déjà envoyés : ils sont sur la carte, mais leur programme n’a pas été lancé. Il le sera au prochain démarrage de la carte.',
  envoiSansRedemarrage:
    'Tous les fichiers sont sur la carte, mais elle n’a pas redémarré : appuyer sur son bouton Reset pour lancer le programme.',
  envoiPerdu:
    'La carte a été déconnectée pendant l’envoi : la rebrancher, puis envoyer de nouveau.',
  envoiPrise:
    'Envoi interrompu : une autre action de la page utilise la carte. Attendre qu’elle se termine, puis envoyer de nouveau.',
  resetDetecte:
    'La carte a redémarré (bouton Reset) : la console affiche maintenant le programme main.py enregistré sur la carte.',
  resetFini: 'La carte a redémarré (bouton Reset), et aucun programme n’y tourne plus.',
  envoiDeconnecte:
    'Carte déconnectée : la console ne suit plus le programme, qui ne continue que si la carte a une batterie. Enregistré sur la carte, il démarre avec elle.',
  // restants: names not sent; the first may be the one that was refused.
  // enCours: the file being copied when the board left. Its copy is atomic
  // (temporary file, then renamed), but the board may have finished it just
  // before the link was lost: either version may be there.
  envoiBilan: ({ envoyes, restants, enCours = null }) =>
    [
      envoyes.length ? `Fichiers envoyés : ${envoyes.join(', ')}.` : '',
      !envoyes.length && !enCours ? 'Aucun fichier du projet n’a été envoyé.' : '',
      enCours
        ? `${enCours} était en cours de copie : la carte a gardé son ancienne version, ou déjà la nouvelle si la copie venait de finir. Cliquer sur « Lire les fichiers » pour vérifier.`
        : '',
      (envoyes.length || enCours) && restants.length ? `Non envoyés : ${restants.join(', ')}.` : '',
    ]
      .filter(Boolean)
      .join(' '),
  envoiSauvegarde: (nom) =>
    `La carte garde une ancienne version de ${nom}, qu’elle n’a pas pu remettre en place après une écriture interrompue. Rien n’a été envoyé, pour ne pas la perdre. Télécharger puis supprimer un autre fichier de la carte pour faire de la place, puis réessayer.`,
  envoiDossier: (nom) =>
    `La carte contient un dossier nommé ${nom}, comme un fichier du projet : renommer ce fichier, puis réessayer.`,
  envoiDejaSurCarte: 'La carte avait déjà les fichiers du projet : aucun n’a été réécrit.',
  envoiPrincipalConserve: 'Le fichier main.py du projet est vide : celui de la carte est conservé.',
  envoiDoublon: (a, b) =>
    `Envoi impossible : les noms ${a} et ${b} désignent le même fichier sur la carte. Renommer ou supprimer l’un des deux, puis réessayer.`,
  confirmerEnvoiTitre: 'Remplacer des fichiers de la carte',
  confirmerEnvoi: (noms) =>
    noms.length === 1
      ? `La carte contient déjà un fichier ${noms[0]} différent de celui du projet. L’envoi le remplacera.`
      : `La carte contient déjà des fichiers différents de ceux du projet : ${noms.join(', ')}. L’envoi les remplacera.`,
  confirmerEnvoiTelecharger: 'Télécharger d’abord',
  confirmerEnvoiLance: (nom) =>
    `Le téléchargement de ${nom} est lancé : vérifier qu’il est bien enregistré avant de remplacer.`,
  confirmerEnvoiRemplacer: 'Remplacer et envoyer',
  nomRemplaces: 'fichiers-remplaces.zip',
  // An example that changes the board: texte comes from the index, without its
  // final period sometimes.
  confirmerEssaiTitre: 'Ce programme modifie la carte de façon durable',
  confirmerEssai: (texte) => `${texte.replace(/\.$/, '')}.`,
  confirmerEssaiLancer: 'Lancer quand même',
  actionAnnulee: 'Action annulée.',
  actionPerdue: 'La carte a été déconnectée : la rebrancher, puis réessayer.',
  arretEnCours: 'Arrêt du programme en cours…',
  // The very messages of the package.
  programmeTermine: 'Programme terminé.',
  programmeErreur: 'Le programme s’est arrêté sur une erreur : lire le message dans la console.',
  carteSansReponse:
    'MicroPython ne répond pas sur cette carte : appuyer sur son bouton Reset, puis réessayer. S’il n’est pas installé, cliquer sur « Essayer » : l’installation sera proposée.',
  boucle:
    'Le programme redémarre en boucle : main.py se termine par sys.exit() ou une instruction équivalente. Retirer cette ligne, puis envoyer de nouveau.',
  boucleReset:
    'Le programme redémarre la carte en boucle : main.py appelle machine.reset() ou une instruction équivalente. « Arrêter » l’interrompt ; retirer ensuite cette ligne, puis envoyer de nouveau.',
  repriseEnCours:
    'Le programme de la carte redémarre en boucle : tentative pour l’interrompre, 30 secondes au plus. « Arrêter » annule.',
  repriseAnnulee:
    'Tentative annulée : le programme de la carte redémarre toujours en boucle. Les fichiers de la carte n’ont pas changé.',
  repriseEchec:
    'Le programme de la carte redémarre en boucle et n’a pas pu être interrompu ; ses fichiers n’ont pas changé. Réessayer : en cas de nouvel échec, « Essayer » et « Envoyer sur la carte » proposeront de réinstaller MicroPython.',
  repriseSuspendue:
    'Le programme de la carte redémarre en boucle : la tentative pour l’interrompre attend que cet onglet soit de nouveau visible. Le garder affiché jusqu’à la fin.',
  repriseRalentie:
    'Le programme de la carte redémarre en boucle et n’a pas pu être interrompu : le navigateur ralentit cette page. Les fichiers de la carte n’ont pas changé. Garder la fenêtre visible, fermer les autres onglets et programmes, puis réessayer. Si cela ne suffit pas, recharger la page.',
  repriseDaplink:
    'Le programme de la carte redémarre en boucle et n’a pas pu être interrompu ; ses fichiers n’ont pas changé. L’éditeur n’a fait qu’une tentative, car le logiciel DAPLink de la carte est ancien : appuyer sur le bouton Reset de la carte, puis réessayer.',
  effacementBoucle:
    'Attention : l’installation efface tous les fichiers de la carte, et l’éditeur ne peut pas les copier avant.',
  carteRedemarre: 'La carte a redémarré : son programme est en cours.',
  sectionCarte: 'Sur la carte · /flash',
  carteLire: 'Lire les fichiers',
  carteActualiser: 'Actualiser',
  carteLecture: 'Lecture de la liste des fichiers…',
  carteNonLue: 'Liste non lue. La lire arrête le programme de la carte.',
  carteVide: 'Aucun fichier sur la carte.',
  cartePerimee: 'La carte a pu changer depuis la lecture de cette liste : l’actualiser.',
  cartePerimeeProgramme:
    'La carte a pu changer depuis la lecture de cette liste : l’actualiser une fois le programme arrêté.',
  carteEchange: 'Échange en cours avec la carte…',
  carteRemis: (noms) =>
    noms.length === 1
      ? `${noms[0]} a été remis en place après un envoi interrompu.`
      : `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)} ont été remis en place après un envoi interrompu.`,
  carteSauvegarde: 'Ancienne version d’un fichier, gardée après une écriture interrompue',
  carteBinaire: 'Ce type de fichier ne s’ouvre pas dans l’éditeur',
  // The names of the buttons of a file, for screen readers.
  carteNom: {
    ouvrir: (nom) => `Ouvrir ${nom} de la carte`,
    actions: (nom) => `Actions sur ${nom} de la carte`,
    telecharger: (nom) => `Télécharger ${nom} de la carte`,
    supprimer: (nom) => `Supprimer ${nom} de la carte`,
  },
  carteProgramme: 'Arrêter d’abord le programme pour accéder aux fichiers de la carte.',
  carteCommande:
    'Attendre la fin de la commande de la console, ou l’interrompre (Ctrl-C), pour accéder aux fichiers de la carte.',
  carteDossier: 'dossier',
  carteNomRefuse: 'Nom non pris en charge par l’éditeur (espace, accent…)',
  carteTelechargerTout: 'Tout télécharger',
  carteTelechargement: (nom) => `Téléchargement de ${nom} lancé.`,
  carteSuppression: (nom) => `Suppression de ${nom}…`,
  carteSupprime: (nom) => `${nom} a été supprimé de la carte.`,
  carteConfirmerTitre: 'Supprimer un fichier de la carte',
  carteConfirmer: (nom) =>
    `Supprimer ${nom} de la carte ? Cette action ne peut pas être annulée. Le projet ouvert dans l’éditeur ne change pas.`,
  carteConfirmerDemarrage:
    'Attention : la carte exécute boot.py à chaque démarrage, avant main.py. Les réglages de la carte qu’il contient seront perdus ; sans lui, elle démarre avec ses réglages par défaut.',
  carteFichierBinaire: (nom) =>
    `${nom} n’est pas un fichier texte lisible par l’éditeur : le télécharger à la place.`,
  carteFichierNom: (nom) =>
    `L’éditeur ne peut pas ouvrir un fichier nommé ${nom} : le télécharger à la place.`,
  telecharger: 'Télécharger',
  suffixeCarte: '(carte)',
  // Keys: why the board is out of reach (etatNavigateur); absentSimulateur: 'absent', in a
  // page where the simulator works.
  carteInaccessible: {
    absent:
      'Ce navigateur ne sait pas parler à la carte : utiliser Chrome ou Edge. L’édition, l’enregistrement et le partage restent disponibles.',
    absentSimulateur:
      'Ce navigateur ne sait pas parler à la carte : utiliser Chrome ou Edge. Le simulateur, l’édition, l’enregistrement et le partage restent disponibles.',
    iframe:
      'La page est affichée à l’intérieur d’une autre, où l’accès à la carte est interdit : l’ouvrir dans son propre onglet. L’édition, l’enregistrement et le partage restent disponibles.',
  },
  telechargerFirmware: 'Télécharger le firmware',
  firmwareSansWebusb:
    'Pour installer MicroPython sans Chrome ni Edge : télécharger le firmware, puis copier le fichier sur le volume STeaMi, qui apparaît comme une clé USB quand la carte est branchée. Attention : la copie efface les fichiers enregistrés sur la carte.',
  titreCarte: 'Carte STeaMi',
  carteAide:
    'Brancher la carte en USB, puis la connecter. « Essayer » la connecte aussi quand « Carte » est choisi.',
  connecter: 'Connecter la carte',
  deconnecter: 'Déconnecter',
  aideEssayerTitre: 'Que fait « Essayer » ?',
  aideEssayerSimulateur:
    'Avec « Simulateur », le programme tourne dans la page, sur une carte simulée : aucune carte n’est nécessaire. Avec « Carte », il tourne sur la carte branchée.',
  aideEssayer:
    'Sur la carte, Essayer lance le programme en mémoire : il disparaît au redémarrage de la carte. Essayer ne copie pas le projet dans les fichiers de la carte ; il y installe ou met à jour seulement, dans /flash/lib, les bibliothèques importées, comme jacdac. Le programme peut aussi écrire dans les fichiers de la carte.',
  aideEssayerDonnees:
    'Sur la carte, si le projet contient un fichier .txt, .json ou .csv, le programme lit et écrit ses fichiers en mémoire, comme la console ensuite : un fichier écrit ainsi disparaît aussi au redémarrage.',
  reglesUdev: 'Linux : accès à la carte (wiki, nouvel onglet)',
  progressionInstallation: 'Progression de l’installation',
  // The dialog that offers to install MicroPython, for « Essayer » and for « Envoyer sur la carte ».
  // By what is known of the board: no answer, an older version, a program that restarts in a loop.
  installationProposee: {
    absent: (version) =>
      `MicroPython ne répond pas sur cette carte : il n’est sans doute pas installé. L’installer (${version}) permet d’y lancer des programmes.`,
    ancien: (version) =>
      `Le MicroPython de cette carte est plus ancien que celui de l’éditeur. Le mettre à jour (${version}) évite que des modules manquent ou se comportent différemment.`,
    boucle: (version) =>
      `MicroPython est présent sur cette carte, mais son programme redémarre en boucle et n’a pas pu être interrompu. Fermer cette fenêtre permet de réessayer. En dernier recours, réinstaller MicroPython ${version} supprime ce programme.`,
  },
  installationDuree:
    'L’installation dure moins d’une minute : pendant ce temps, ne pas débrancher la carte ni fermer la page.',
  installationEfface:
    'Attention : l’installation efface les fichiers enregistrés sur la carte. Les copier avant de continuer.',
  installationAutreCause:
    'Si MicroPython est déjà installé, un autre outil (Thonny, mpremote) ou un programme en cours tient peut-être la carte : fermer l’outil, ou appuyer sur Reset, puis réessayer au lieu d’installer.',

  // What @steamicc/board-connection says of the board: code -> (data, situation) -> sentence. See
  // carte/phrases.mjs, and the README of the package for the codes.
  carteDits: {
    'etape-preparation': () => 'Préparation…',
    'etape-connexion': () => 'Connexion à la carte…',
    'etape-arret': () => 'Arrêt du programme en cours…',
    'etape-verification': () => 'Vérification de la carte…',
    'etape-sondage': () => 'Recherche de MicroPython sur la carte…',
    'etape-diagnostic': () => 'La carte ne répond pas : redémarrage de la carte…',
    'etape-installation': () =>
      'Installation de MicroPython (moins d’une minute) : ne pas débrancher la carte ni fermer la page…',
    'etape-redemarrage': () => 'Redémarrage de la carte…',
    'etape-dependances': ({ bibliotheques }) =>
      bibliotheques?.length
        ? `Installation de ${bibliotheques.join(', ')}…`
        : 'Installation des bibliothèques…',
    'etape-fichiers': () => 'Envoi des fichiers annexes…',
    'etape-programme': () => 'Programme en cours.',

    'programme-termine': () => 'Programme terminé.',
    'programme-erreur': () =>
      'Le programme s’est arrêté sur une erreur : lire le message dans la console.',
    'programme-arrete': () => 'Programme arrêté.',
    'essai-annule': () => 'Essai annulé.',
    deconnectee: (_, { choisirCarte }) =>
      `Carte déconnectée : la console ne suit plus le programme, qui ne continue que si la carte a une batterie. Cliquer sur « Essayer » pour le relancer${choisirCarte ? ', après avoir choisi « Carte »' : ''}.`,
    'daplink-reporte': (_, situation) =>
      `Mise à jour du DAPLink reportée : ${relancer(situation)} pour lancer le programme.`,
    'daplink-etapes': () => 'Suivre les étapes ci-dessous pour mettre à jour le DAPLink.',

    'aucun-choix': () => 'Aucune carte choisie.',
    'usb-interdit': () =>
      'Le navigateur interdit l’USB dans cet aperçu : ouvrir la page dans un onglet du navigateur.',
    'acces-refuse': (_, { bouton }) =>
      `Accès à la carte refusé par le système. Sous Linux, il manque sans doute la règle udev de la carte (voir la page « Linux : accès à la carte » ci-dessous). Sinon, un autre onglet ou programme utilise la carte (un autre onglet, un Codespace…) : le fermer, puis réessayer.${bouton ? '' : ' En attendant, Thonny ou mpremote peuvent lancer le programme.'}`,
    'deja-utilisee': () =>
      'La carte est déjà utilisée par un autre onglet ou un autre programme : le fermer, puis réessayer.',
    'sans-carte': cartePerdue,
    debranchee: cartePerdue,
    'debranchee-usb': cartePerdue,
    transfert: () =>
      'La carte a été débranchée ou elle est utilisée par un autre onglet : la rebrancher, puis réessayer.',
    'flash-en-cours': () => 'Installation en cours : attendre la fin, puis réessayer.',
    'dapjs-introuvable': () =>
      'Impossible de charger la bibliothèque USB : vérifier la connexion à Internet, puis réessayer.',
    'daplink-decale': () =>
      `La connexion à la carte a échoué : son interface USB (DAPLink) ne répond pas dans l’ordre. Réessayer ; si l’erreur revient, ${REINITIALISER}`,
    echec: ({ etape, brut }) => `${ECHECS_CARTE[etape]()} : ${REINITIALISER} (${brut})`,

    'carte-perdue': cartePerdue,
    'carte-prise': (_, situation) =>
      `Essai interrompu : une autre action de la page utilise la carte. Attendre qu’elle se termine, puis ${relancer(situation)}.`,
    'carte-occupee': () =>
      'La carte ne répond pas : un autre outil (Thonny, mpremote) ou un programme en cours peut la tenir. Fermer l’outil, ou appuyer sur Reset, puis réessayer.',
    reset: () =>
      'La carte ne répond pas : appuyer sur le bouton Reset de la carte, puis réessayer.',
    'apres-installation': () =>
      'MicroPython ne répond pas après l’installation : appuyer sur le bouton Reset de la carte, puis réessayer.',
    'epinglage-illisible': () =>
      'Impossible de lire la version de MicroPython attendue par la page : vérifier la connexion à Internet, puis recharger la page.',

    'telechargement-micropython': () =>
      'Impossible de télécharger MicroPython : vérifier la connexion à Internet, puis réessayer.',
    'introuvable-micropython': ({ statut }) =>
      `Firmware MicroPython introuvable sur le site (erreur ${statut}) : recharger la page, puis réessayer.`,
    'telechargement-bibliotheque': ({ bibliotheque }) =>
      `Impossible de télécharger la bibliothèque ${bibliotheque} : vérifier la connexion à Internet, puis réessayer.`,
    'empreinte-bibliotheque': ({ bibliotheque, nom }) =>
      `Le fichier ${nom} de la bibliothèque ${bibliotheque} n’est pas celui attendu : recharger la page, puis réessayer.`,
    'bibliotheques-incompatibles': ({ une, autre, nom }) =>
      `Les bibliothèques ${une} et ${autre} demandent deux versions différentes du fichier ${nom} : elles ne peuvent pas être installées ensemble.`,

    'flash-pleine': () =>
      'La mémoire de la carte est pleine : supprimer des fichiers de la carte, puis réessayer.',
    'disque-plein': (donnees) =>
      `${impossible(donnees)} : le disque en RAM de la carte est plein (${donnees.taille} ko). ${SIGNALER}`,
    'fichier-absent': (donnees) =>
      `${impossible(donnees)} : le fichier ou le dossier n’existe pas sur la carte.`,
    'est-un-dossier': (donnees) => `${impossible(donnees)} : un dossier porte ce nom sur la carte.`,
    'commande-refusee': (donnees) =>
      `${impossible(donnees)} sur la carte (${donnees.brut}). ${SIGNALER}`,
    'chemin-refuse': ({ nom }) => `Chemin refusé : « ${nom} ».`,
    'nom-refuse': ({ nom }) => `Nom de fichier refusé : « ${nom} ».`,
    'nom-refuse-ram': ({ nom }) => `Nom de fichier refusé pour le disque en RAM : « ${nom} ».`,

    'sans-reponse': ({ attente }) =>
      `MicroPython ne répond pas (attente de ${ATTENTES_CARTE[attente]()}) : appuyer sur le bouton Reset de la carte, puis réessayer.`,
    'reponse-inattendue': ({ quoi, octet }) =>
      `Réponse inattendue de MicroPython (${REPONSES_CARTE[quoi](octet)}) : appuyer sur le bouton Reset de la carte, puis réessayer.`,

    'preparation-carte': () => 'Préparation de la carte…',
  },

  installationTitre: 'Installer MicroPython',
  installer: (version) => `Installer MicroPython ${version}`,
  copierFichiersCarte: 'Télécharger les fichiers de la carte d’abord',
  continuerSansMiseAJour: 'Continuer sans mettre à jour',
  sansMiseAJourExplication:
    'Il est aussi possible de continuer avec le MicroPython de la carte, sans rien effacer.',
  firmwareAncien:
    'MicroPython de la carte plus ancien que celui de l’éditeur : certains modules peuvent manquer ou se comporter différemment. Pour le mettre à jour, déconnecter puis reconnecter la carte, et cliquer sur « Essayer ».',
  // Next to the button that opens the box of the board, where the rest is said.
  firmwareAncienBref: 'MicroPython ancien sur la carte : la reconnecter.',
  avertissementsCarte: {
    daplink: 'Le DAPLink de cette carte est à mettre à jour.',
    'pile-radio': 'La pile radio de cette carte est à installer.',
  },
  preparerCarte: 'Préparer la carte',
  copieEnCours: (nom) => `Lecture de ${nom}…`,
  copiePreparation: 'Lecture des fichiers de la carte…',
  copieLancee: (nom) =>
    `Le téléchargement de ${nom} est lancé : vérifier qu’il est bien enregistré avant d’installer.`,
  copieIgnores: (noms) => `Non copiés : ${noms.join(', ')}.`,
  copieVide: 'La carte n’a aucun fichier à copier.',
  effacementSansCopie:
    'Attention : l’installation efface tout ce que contient la carte, le programme présent et les fichiers enregistrés. L’éditeur ne peut pas les copier, car MicroPython ne répond pas.',
  firmwareAltere:
    'Le fichier de MicroPython reçu n’est pas celui attendu (un filtre du réseau l’a peut-être remplacé) : rien n’a été installé, la carte n’a pas changé. Recharger la page ou changer de réseau, puis réessayer.',
  // choisirCarte: « Essayer » is for the simulator.
  installationCoupee: (choisirCarte) =>
    `L’installation de MicroPython n’est pas allée au bout : la carte peut ne plus démarrer. La rebrancher si besoin, puis ${choisirCarte ? 'choisir « Carte » et ' : ''}cliquer sur « Essayer » : l’installation sera proposée de nouveau.`,
  essaiTropGros: (ko) =>
    `Impossible d’essayer ce projet : les fichiers autres que main.py dépassent la place disponible pour un essai (${ko} ko). Réduire ou supprimer des fichiers, ou cliquer sur « Envoyer sur la carte », qui les enregistre dans sa mémoire.`,
  mainVide: 'Le fichier main.py est vide : y écrire un programme, puis cliquer sur « Essayer ».',
  nomCopieCarte: 'fichiers-carte.zip',
  consoleSortie: 'Sortie du programme',
  consoleEffacerNom: 'Effacer la console',
  // bouton: the one on the screen, not the same above a project and an example.
  consoleVide: (bouton) =>
    `La sortie du programme s’affiche ici. Cliquer sur « ${bouton} » pour le lancer.`,
  saisieEtiquette: 'Commande Python pour la carte',
  saisieEtiquetteSimulateur: 'Commande Python pour la carte simulée',
  // In place of the line, when this page has no simulator.
  saisieCarteSeule: 'Seulement sur la carte',
  // Keys: what the line waits for.
  saisieAide: {
    possible: 'Commande Python (Maj+Entrée : nouvelle ligne)',
    bloc: 'Suite du bloc, ou Entrée sur une ligne vide pour le terminer',
    carte: 'Connecter la carte pour saisir une commande',
    programme: 'Saisie possible une fois le programme arrêté',
    entree: 'Réponse au programme, puis Entrée',
    occupee: 'Échange en cours avec la carte…',
  },
  saisieAideSimulateur: {
    occupee: 'La carte simulée se prépare…',
    absente: 'Lancer un programme pour démarrer la carte simulée',
  },
  saisieRefusReponse:
    'La commande en cours n’est pas terminée : la carte n’accepte qu’une ligne sans accent ni caractère spécial. Modifier la ligne, ou attendre la fin de la commande.',
  saisieRefusEntree:
    'La carte n’accepte ici qu’une réponse sans accent ni caractère spécial : modifier la ligne.',
  saisieRefusBloc:
    'Un bloc est commencé : la carte n’y accepte qu’une ligne sans accent ni caractère spécial. Pour en utiliser, interrompre ce bloc avec Ctrl-C, puis saisir le bloc entier (Maj+Entrée : nouvelle ligne).',
  saisieRefusDebut:
    'Cette ligne commence un bloc et contient un accent ou un caractère spécial : saisir le bloc entier (Maj+Entrée : nouvelle ligne), puis Entrée.',
  saisieCollageEchec:
    'La carte n’a pas bien reçu la commande : elle n’a pas été lancée. Réessayer.',
  saisieInterrompue: '(Commande interrompue : la carte a été déconnectée.)',
  saisieCtrlC: 'Interrompre la commande en cours',
  saisieCtrlD: 'Redémarrer la carte et lancer son programme main.py',
  saisieCtrlDSimulateur: 'Redémarrer la carte simulée et relancer le dernier programme',
  consoleEnPause: 'affichage en pause : revenir en bas pour suivre la sortie',
  panneauBasOnglets: 'Panneau du bas',
  panneauBasAgrandir: 'Agrandir le panneau du bas',
  panneauBasReduire: 'Rétablir la disposition',
  ongletSimulateur: 'Simulateur',
  ongletConsole: 'Console',
  ongletCourbes: 'Courbes',
  ongletAnalyseur: 'Analyseur logique',
  courbesPause: 'Pause',
  courbesReprendre: 'Reprendre',
  courbesDuree: 'Durée affichée',
  // Keys: the ids of DUREES (courbes/trace.mjs).
  courbesDurees: { '10s': '10 s', '30s': '30 s', '1min': '1 min', tout: 'Tout' },
  courbesNote:
    'Temps relevé à l’arrivée dans le navigateur : pour un temps précis, l’imprimer avec les valeurs.',
  courbesNotePause:
    'En pause : les valeurs qui arrivent sont gardées et s’afficheront à la reprise.',
  courbesTelecharger: 'Télécharger les courbes (CSV)',
  courbesEffacer: 'Effacer les courbes',
  courbesSansNom: 'valeurs',
  courbesVideTitre: 'Aucune valeur reçue',
  courbesVideTexte:
    'Pour tracer une courbe, le programme imprime des nombres, une ligne par mesure. Lancer le programme avec « Essayer » : les courbes se dessinent au fur et à mesure.',
  courbesExemples: [
    { code: 'print(t.read())', texte: 'une courbe' },
    { code: 'print("temp:", t.read())', texte: 'un graphique nommé « temp »' },
    { code: 'print(a.read())', texte: 'x, y et z sur un graphique' },
  ],
  courbesVideAutres: 'Les autres lignes de texte restent dans la console.',
  courbesIgnores:
    'Au-delà de 8 graphiques ou de 6 courbes par graphique, les valeurs ne sont pas tracées.',
  courbesIlYa: (s) => `il y a ${s} s`,
  courbesFin: 'dernière valeur',
  courbesDescription: (noms) =>
    noms.length === 1
      ? `Courbe ${noms[0]}`
      : `Courbes ${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`,
  erreurExplication: 'Explication de l’erreur',
  erreurVoir: (fichier, ligne) => `Voir la ligne ${ligne} de ${fichier}`,
  // What a Python error means (explications.mjs). The cause is never sure: what to
  // check, not what is wrong.
  erreurs: {
    arret: 'Programme arrêté',
    fin: 'Programme terminé',
    syntaxe: {
      titre: 'Erreur d’écriture du code',
      conseil:
        'Vérifier la ligne indiquée et celle d’avant : les deux-points après if, for, while ou def, les parenthèses et les guillemets à fermer, le décalage de quatre espaces sous les deux-points.',
      sansLigne:
        'Vérifier les deux-points après if, for, while ou def, les parenthèses et les guillemets à fermer, le décalage de quatre espaces sous les deux-points.',
    },
    decalage: {
      titre: 'Décalage incorrect au début d’une ligne',
      conseil:
        'Vérifier les espaces au début de la ligne : les lignes d’un même bloc ont toutes le même décalage, quatre espaces de plus que la ligne qui finit par deux-points.',
    },
    nom: {
      titre: (nom) => `Nom inconnu : ${nom}`,
      conseil: (nom) =>
        `Vérifier l’orthographe de « ${nom} », majuscules comprises, et qu’il est créé ou importé plus haut. Si c’est un texte, le mettre entre guillemets.`,
    },
    nomSeul: {
      titre: 'Nom inconnu',
      conseil:
        'Vérifier l’orthographe des noms, majuscules comprises, et qu’ils sont créés ou importés plus haut.',
    },
    locale: {
      titre: 'Variable utilisée avant d’avoir une valeur',
      conseil:
        'Vérifier que la fonction donne une valeur à la variable avant de s’en servir. Si la variable est créée hors de la fonction, commencer la fonction par global et le nom de la variable.',
    },
    appel: {
      titre: 'Appel de fonction incorrect',
      conseil:
        'Vérifier les valeurs placées entre les parenthèses : leur nombre, leur ordre, leur nom et leur type.',
    },
    operation: {
      titre: 'Opération impossible avec ces valeurs',
      conseil:
        'Vérifier le type de chaque valeur : par exemple, un texte et un nombre ne s’additionnent pas. str() donne un texte, int() et float() donnent un nombre.',
    },
    attribut: {
      titre: (nom) => `Nom inconnu après un point : ${nom}`,
      conseil:
        'Vérifier l’orthographe du nom placé après le point, majuscules comprises, et que ce qui est devant le point est le bon objet.',
      conseilModule:
        'Vérifier l’orthographe du nom placé après le point, majuscules comprises. Vérifier aussi qu’aucun fichier du projet ne porte le nom d’un module de la carte : il prendrait sa place.',
    },
    module: {
      titre: (nom) => `Module absent de la carte : ${nom}`,
      conseil:
        'Vérifier l’orthographe du module, majuscules comprises. Les modules faits pour un ordinateur, comme numpy ou pygame, n’existent pas sur la carte.',
    },
    importe: {
      titre: (nom) => `Nom introuvable dans le module : ${nom}`,
      conseil:
        'Vérifier l’orthographe du nom importé, majuscules comprises. Vérifier aussi qu’aucun fichier du projet ne porte le nom d’un module de la carte : il prendrait sa place.',
    },
    masque: (fichier) =>
      `Vérifier l’orthographe du nom placé après le point. Le projet contient un fichier ${fichier} : vérifier que ce n’est pas aussi le nom d’un module de la carte, car le fichier prendrait sa place.`,
    principal:
      'La carte ne trouve pas le fichier main.py : « Essayer » l’exécute sans l’y copier. Placer ce qui sert à plusieurs fichiers dans un autre fichier du projet, puis importer cet autre fichier.',
    perdu: (fichier) =>
      `La carte ne trouve pas le fichier ${fichier} en ce moment. Un redémarrage efface les fichiers copiés par « Essayer ». Relancer le projet avec « Essayer », ou le garder sur la carte avec « Envoyer sur la carte ».`,
    valeur: {
      titre: 'Valeur refusée',
      conseil:
        'Vérifier que la valeur fait partie de celles que la fonction accepte. Pour int() et float(), le texte doit contenir seulement un nombre.',
    },
    zero: {
      titre: 'Division par zéro',
      conseil:
        'Vérifier que le nombre placé après /, // ou % ne vaut pas zéro. Un test avec if permet d’éviter ce cas.',
    },
    memoire: {
      titre: 'Mémoire de la carte pleine',
      conseil:
        'Garder moins de données à la fois : listes, textes, images. Vérifier aussi qu’une liste ne grandit pas sans fin dans une boucle.',
    },
    avecCode: (titre, code) => `${titre} (code ${code})`,
    muet: {
      titre: 'Un composant ne répond pas',
      conseil:
        'Vérifier le branchement du composant, son adresse et les broches utilisées. S’il fait partie de la carte, vérifier que ce modèle de carte le possède, puis relancer le programme.',
    },
    // ENODEV: a component that is missing, or a path outside the disks of the
    // board (open('/mesures/a.csv'), os.listdir('/ram') after a restart).
    introuvable: { titre: 'Composant absent ou chemin introuvable' },
    chemin: 'Si le programme ouvre un fichier, vérifier aussi son chemin.',
    absent: {
      titre: 'Fichier introuvable',
      conseil:
        'Vérifier le nom du fichier, avec son extension et ses majuscules, et qu’il est bien dans le projet ou sur la carte.',
    },
    systeme: {
      titre: 'La carte n’a pas pu faire cette opération',
      conseil:
        'Vérifier les fichiers et les composants utilisés par la ligne indiquée, puis relancer le programme.',
      sansLigne:
        'Vérifier les fichiers et les composants utilisés par le programme ou par la commande, puis réessayer.',
    },
    autre: {
      titre: (type) => `Erreur signalée par Python : ${type}`,
      message: (message) => `Message de la carte : « ${message} ».`,
      sansMessage: 'La carte ne donne pas de détail.',
      conseil: 'Vérifier la ligne indiquée.',
      sansLigne: 'Vérifier la dernière fonction appelée et les valeurs qui lui sont données.',
    },
  },
  disposition: 'Disposition',
  presentation: 'Présentation',
  presentationTitre: 'Agrandir l’éditeur pour le projeter en classe',
  texteMoins: 'Réduire le texte (A−)',
  textePlus: 'Agrandir le texte (A+)',
  panneauGauche: 'Afficher ou masquer le panneau de gauche',
  panneauBas: 'Afficher ou masquer le panneau du bas',
  panneauSimulateur: 'Afficher ou masquer le simulateur',
  titreGauche: 'Panneau de gauche (Ctrl+B)',
  titreBas: 'Panneau du bas (Ctrl+J)',
  panneaux: 'Panneaux',
  // The names of the left panel and of the way to a panel that is hidden.
  panneauFichiers: 'Fichiers, exemples et référence',
  afficherFichiers: 'Afficher les fichiers',
  afficherExemples: 'Afficher les exemples',
  afficherCarte: 'Afficher la carte',
  ongletFichiers: 'Fichiers',
  ongletExemples: 'Exemples',
  ongletReference: 'Référence',
  editeur: 'Éditeur',
  fichiersOuverts: 'Fichiers du projet',
  sectionProjet: 'Projet',
  ajouterFichier: 'Ajouter un fichier',
  ajouterFichierTitre: 'Ajouter un fichier',
  actionsFichier: (nom) => `Actions sur ${nom}`,
  renommerFichierTitre: 'Renommer le fichier',
  nomDuFichier: 'Nom du fichier',
  renommer: 'Renommer',
  supprimer: 'Supprimer',
  valider: 'Valider',
  annuler: 'Annuler',
  confirmerSuppressionTitre: 'Supprimer le fichier',
  confirmerSuppression: (nom) => `Supprimer ${nom} ? Cette action ne peut pas être annulée.`,
  aideSortieCode: (raccourci) =>
    `Tab indente. Pour quitter le code au clavier : Échap, puis Tab (ou ${raccourci}).`,
  aideCodeLectureSeule: 'Tab sort directement du code.',
  exemplesChercher: 'Chercher un exemple',
  exemplesIndication: 'distance, boussole, snake…',
  exemplesChargement: 'Chargement des exemples…',
  exemplesTotal: (n) => `${n} exemple${n > 1 ? 's' : ''}`,
  exemplesTrouves: (n, total) => `${n} exemple${n > 1 ? 's' : ''} sur ${total}`,
  exemplesAucun: (texte) =>
    `Aucun exemple ne contient « ${texte} ». Essayer un mot plus court, ou le nom d’un capteur.`,
  exemplesAucunFiltre: 'Aucun exemple avec ces filtres : en retirer un.',
  exemplesComposant: 'Composant',
  exemplesTousComposants: 'Tous',
  exemplesSansAjout: 'Rien à ajouter à la carte',
  exempleRevisions: (revisions) => revisions.join(' et '),
  // Programs close to the one shown, which the lists leave out.
  exempleVersions: 'Autres versions :',
  exemplePrincipal: 'Version proche de :',
  // The preview of an example. One revision: the program is written for it. Two:
  // it uses a component that the V1c does not have.
  exempleAvertissement: (revisions) =>
    revisions.length === 1
      ? `Cet exemple est réservé à une carte ${revisions[0]} : ne pas le lancer sur une autre.`
      : `Cet exemple utilise un composant absent de la carte V1c. Il ne marche que sur ${revisions
          .map((r) => `une ${r}`)
          .join(' ou ')}.`,
  // One line, where the panel is too low for the sentence above.
  exempleAvertissementBref: (revisions) => `Carte ${revisions.join(' ou ')} seulement`,
  exempleGroupe: (groupe) => `Exemple, ${groupe}`,
  exempleFermer: 'Fermer l’aperçu',
  exempleSuite: 'Lire la suite',
  exempleReduire: 'Réduire',
  exempleMateriel: 'Matériel :',
  exempleFichiers: 'Fichiers ajoutés avec main.py :',
  exempleLien: 'Pour aller plus loin :',
  exempleSite: (site) => `, sur le ${site}`,
  exempleOuvrir: 'Ouvrir dans un nouveau projet',
  essayerSurCarte: 'Essayer sur la carte',
  // Keys: `essai` in the index.
  exempleSansEssai: {
    taille:
      'Essai direct impossible : les fichiers de cet exemple dépassent la place disponible pour un essai. L’ouvrir dans un nouveau projet, puis utiliser « Envoyer sur la carte ».',
  },
  // One line each, where the panel is too low.
  exempleSansEssaiBref: {
    taille: 'Trop volumineux pour un essai direct',
  },
  // Another key, from an index more recent than the page.
  exempleSansEssaiAutre:
    'Essai direct impossible : suivre d’abord la page indiquée pour cet exemple.',
  exempleSansEssaiAutreBref: 'Essai direct impossible',
  // For screen readers, when the preview opens.
  exempleAnnonce: (titre) => `Aperçu de l’exemple « ${titre} » ouvert.`,
  // Around the name of the project, which alone is cut when there is no room.
  exempleEnCours: {
    avant: {
      simulateur: 'Programme en cours dans le simulateur. Le projet « ',
      carte: 'Programme en cours sur la carte. Le projet « ',
    },
    apres: ' » n’a pas changé.',
  },
  exempleOnglets: 'Fichiers de l’exemple',
  exempleLectureSeule: 'Aperçu en lecture seule',
  exempleChargement: 'Chargement de l’exemple…',
  // Without the name of the new project, which can be changed while this is shown.
  exempleCopie: (precedent) =>
    `L’exemple est copié dans un nouveau projet. Le projet précédent, « ${precedent} », est toujours dans ce navigateur.`,
  exempleCopieSeule: 'L’exemple est copié dans un nouveau projet.',
  exempleRevenir: (nom) => `Revenir à « ${nom} »`,
  exempleAdresse:
    'Exemple introuvable : le lien est incomplet, ou l’exemple a changé de nom. Le chercher dans l’onglet « Exemples ».',
  reessayer: 'Réessayer',
  rechargerPage: 'Recharger la page',
  exempleIntrouvable: 'Cet exemple n’existe pas.',
  // After a deployment, in a page opened before it.
  exemplesMisAJour:
    'L’éditeur a été mis à jour depuis l’ouverture de cette page : la recharger pour afficher les exemples.',
  exemplesChanges:
    'Les exemples ont changé depuis l’ouverture de cette page : la recharger pour afficher la nouvelle liste.',
  exempleReseau: 'Impossible de charger les exemples : vérifier la connexion, puis réessayer.',
  lienIllisible: 'Ce lien de partage est illisible ou incomplet.',
  lienSuite: 'Le dernier projet est affiché à la place.',
  lienVersionInconnue:
    'Ce lien a été créé par une version plus récente de l’éditeur : il ne peut pas être ouvert ici.',
  lienTropLong:
    'Ce projet est trop long pour tenir dans un lien. Utiliser « Enregistrer » pour l’envoyer sous forme de fichier.',
  lienCopie: 'Lien copié dans le presse-papiers.',
  lienACopier: 'Le lien n’a pas pu être copié automatiquement : le copier à la main (Ctrl+C).',
  lienChamp: 'Lien de partage',
  // Sharing by a short link to an encrypted copy (src/partage).
  partage: {
    titre: (nom) => `Partager « ${nom} »`,
    principe:
      'Une copie du projet est chiffrée dans ce navigateur, puis envoyée. Le service qui la garde ne peut pas la lire.',
    precaution:
      'Toute personne qui a le lien peut ouvrir la copie et transmettre le lien. Ne pas y mettre de mot de passe ni de nom de famille.',
    duree: 'La copie est gardée au moins un an après sa dernière ouverture.',
    information: 'Partage et données',
    creer: 'Créer le lien',
    envoi:
      'Chiffrement et envoi de la copie… Fermer cette fenêtre n’arrête pas l’envoi : le lien sera dans la liste des copies de ce projet.',
    copies: 'Copies déjà créées pour ce projet',
    copieFigee: 'Copie figée à cette date',
    copieEnAttente: 'Envoi non confirmé : réessayer remplace cette copie par un nouveau lien',
    attenteEnPage: 'Cette ligne disparaîtra avec cette page',
    // Kept in the memory of the page only.
    copieEnPage: 'Le lien disparaîtra avec cette page : le copier maintenant',
    copierLien: 'Copier le lien',
    // The name of a button of the list: what it says, then the copy.
    boutonDeCopie: (action, date) => `${action}, copie du ${date}`,
    lien: 'Lien de la copie',
    copier: 'Copier',
    figee: 'Copie figée : les modifications suivantes n’y seront pas.',
    pourSupprimer:
      'Pour la supprimer plus tard, revenir ici avec ce navigateur : un lien perdu ne peut pas être retrouvé.',
    nonGardee:
      'Ce navigateur refuse de garder le lien : le copier maintenant. Dès que cette page sera fermée ou rechargée, il ne pourra plus être retrouvé, et la copie ne pourra plus être supprimée.',
    supprimerCopie: 'Supprimer cette copie',
    suppression: 'Suppression de la copie…',
    supprimee: 'Copie supprimée : son lien ne s’ouvre plus.',
    nonSupprimee:
      'La copie n’a pas pu être supprimée : son lien peut encore s’ouvrir. Réessayer plus tard dans cette fenêtre.',
    // By code of a failed sending.
    echecs: {
      panne:
        'Le service de partage ne répond pas : l’envoi de la copie n’a pas pu être confirmé. Le projet est intact.',
      trop: 'Le service de partage reçoit trop de demandes pour le moment : il a refusé cet envoi. Le projet est intact.',
      plein: 'Le service de partage est plein : il a refusé cet envoi. Le projet est intact.',
      supprimee:
        'Cette copie a été supprimée entre-temps : créer un nouveau lien. Le projet est intact.',
      'trop-grand':
        'Ce projet est trop long pour être partagé par un lien. Utiliser « Enregistrer » pour l’envoyer sous forme de fichier.',
      echec:
        'Ce navigateur n’a pas pu préparer la copie : rien n’a été envoyé. Le projet est intact.',
    },
    lienLong: (signes) =>
      `En attendant, le projet peut tenir en entier dans un lien long (environ ${signes} caractères). Ce lien n’envoie rien au service, ne peut pas être supprimé, et certaines messageries le coupent.`,
    sansLienLong:
      'Le projet est trop long pour tenir en entier dans un lien. En attendant, « Enregistrer » permet de le transmettre sous forme de fichier.',
    copierLienLong: 'Copier le lien long',
    // Deleting a project that has copies.
    supprimerTitre: (nom) => `Supprimer « ${nom} » ?`,
    supprimerMessage: (enLigne, attente) => {
      const copies = enLigne > 0 && `${enLigne} ${enLigne > 1 ? 'copies' : 'copie'} en ligne`;
      const envois =
        attente > 0 &&
        `${attente} ${attente > 1 ? 'copies dont l’envoi n’est pas confirmé' : 'copie dont l’envoi n’est pas confirmé'}`;
      return `Ce projet sera effacé de ce navigateur. Il a ${[copies, envois].filter(Boolean).join(' et ')}.`;
    },
    supprimerAussi: 'Supprimer aussi les copies en ligne',
    supprimerAussiAide:
      'Les liens déjà donnés ne s’ouvriront plus. Sans cette case, ils continuent de marcher, mais ne pourront plus être supprimés depuis ce navigateur.',
    suppressionCopies: 'Suppression des copies en ligne…',
    copiesSupprimees: 'Les copies en ligne ont été supprimées.',
    // A failure just after a deletion, then at each opening of the list.
    // enPage: the browser could not record them, only this page knows them.
    copiesRestantesEchec: (n, enPage = false) => {
      const constat =
        n > 1
          ? `${n} copies n’ont pas pu être supprimées : leurs liens peuvent encore s’ouvrir.`
          : '1 copie n’a pas pu être supprimée : son lien peut encore s’ouvrir.';
      const suite = enPage
        ? 'Réessayer ici avant de fermer cette page : ensuite, ce ne sera plus possible.'
        : 'Réessayer ici, maintenant ou plus tard.';
      return `Le projet est effacé, mais ${constat} ${suite}`;
    },
    copiesRestantes: (n) =>
      n > 1
        ? `${n} copies de projets supprimés peuvent encore être en ligne.`
        : '1 copie d’un projet supprimé peut encore être en ligne.',
    copiesNonOubliees:
      'Le projet est effacé et ses copies restent en ligne, mais ce navigateur n’a pas pu effacer leurs liens de sa mémoire.',
    reessayerSuppression: 'Réessayer de supprimer',
    // Opening a short link, under the header. The link is still in the address
    // when the text says so.
    ouverture: {
      enCours: 'Ouverture du projet partagé…',
      erreurs: {
        reseau:
          'Pas de réseau : le projet partagé n’a pas pu être lu. Le lien est toujours dans l’adresse.',
        panne:
          'Le service de partage ne répond pas : le projet partagé n’a pas pu être lu. Le lien est toujours dans l’adresse.',
        trop: 'Le service de partage reçoit trop de demandes pour le moment : le projet partagé n’a pas pu être lu. Le lien est toujours dans l’adresse.',
        annule:
          'Le projet partagé n’a pas été ouvert : le projet affiché est resté en place. Le lien est toujours dans l’adresse.',
        echec:
          'Le projet partagé n’a pas pu être ouvert à cet instant. Le lien est toujours dans l’adresse.',
        desactive:
          'L’ouverture des liens courts n’est pas disponible pour le moment : le projet partagé n’a pas été ouvert. Le lien est toujours dans l’adresse.',
        supprimee: 'Cette copie a été supprimée. Le dernier projet est affiché à la place.',
        introuvable:
          'Copie introuvable : elle a expiré, ou le lien a été mal recopié. Le dernier projet est affiché à la place.',
        incomplet: 'Lien incomplet : il manque la fin de l’adresse. Le recopier en entier.',
        'trop-grand': 'Cette copie est trop volumineuse pour être ouverte.',
        illisible:
          'Copie illisible : son contenu est abîmé. Le dernier projet est affiché à la place.',
        version:
          'Cette copie a été créée par une version plus récente de l’éditeur : elle ne peut pas être ouverte ici. Le dernier projet est affiché à la place.',
      },
    },
  },
  fichierNonReconnu:
    'Fichier non reconnu : choisir un fichier .py, .txt, .json ou .csv, ou un fichier .zip enregistré depuis cet éditeur.',
  fichierRefuse: (nom, raison) => `Fichier « ${nom} » non ajouté. ${raison}`,
  fichierNonAjoute:
    'Le projet n’est pas encore prêt : le fichier n’a pas été ajouté. Réessayer dans un instant.',
  fichierIllisible: 'Ce fichier n’a pas pu être lu.',
  fichierTropGros: 'Ce fichier est trop volumineux (plus de 1 Mo).',
  archiveSansPython:
    'Cette archive ne contient aucun fichier .py utilisable à la racine (ni dans un dossier unique) : rien à ouvrir. Les noms doivent être faits de lettres sans accent, de chiffres et de _.',
  fichierPasUtf8:
    'Ce fichier n’est pas enregistré en UTF-8 : les accents seraient abîmés. L’enregistrer en UTF-8, puis le rouvrir.',
  archiveTropGrosse: 'Cette archive est trop volumineuse : plus de 1 Mo une fois décompressée.',
  archiveTropDeFichiers: 'Cette archive contient trop de fichiers : plus de 50.',
  entreesIgnorees: (noms) =>
    `Entrées ignorées : ${noms.join(', ')}. Seuls les fichiers .py, .txt, .json et .csv à la racine, au nom valide, sont repris.`,
  operationEchouee: 'L’opération a échoué. Réessayer, ou enregistrer le projet dans un fichier.',
  fermerMessage: 'Fermer le message',
  quitterTitre: 'Modifications non enregistrées',
  quitterMessage:
    'Les dernières modifications de ce projet n’ont pas pu être enregistrées dans ce navigateur. Les enregistrer dans un fichier avant de quitter, sinon elles seront perdues.',
  quitterEnregistrer: 'Enregistrer dans un fichier',
  quitterApresTelechargement:
    'Le téléchargement est lancé. Vérifier que le fichier est bien enregistré avant de quitter le projet : sinon, annuler.',
  quitterContinuer: 'C’est enregistré, continuer',
  quitterEnregistrerEncore: 'Enregistrer à nouveau',
  supprimerAfficheSuite: 'Le projet le plus récent qui reste sera ouvert à sa place.',
  quitterSans: 'Quitter sans enregistrer',
  ouvrirTitre: 'Ouvrir un projet',
  projetsNavigateur: 'Projets de ce navigateur',
  aucunProjet: 'Aucun projet enregistré dans ce navigateur.',
  ouvrirFichier: 'Ouvrir un fichier…',
  ouvrirFichierAide:
    'Fichier .py ou .zip (nouveau projet), ou fichier .txt, .json ou .csv (ajouté au projet affiché).',
  projetAffiche: 'affiché',
  fermer: 'Fermer',
  supprimerProjetConfirmer: (nom) =>
    `Supprimer « ${nom} » de ce navigateur ? Cette action ne peut pas être annulée.`,
  suppressionVerrouillee:
    'Ce projet est ouvert dans un autre onglet ou une autre fenêtre : le fermer là-bas pour pouvoir le supprimer.',
  projetIntrouvable: 'Ce projet n’existe plus dans ce navigateur.',
  modifieIl: (quand) => `Modifié ${quand}`,
  projetFige: 'Ce projet n’est plus modifiable ici : rien n’a été enregistré.',
  zoneDeCode: (nom) => `Code de ${nom}`,
  carte: 'Carte',
  redimensionner: 'Redimensionner le panneau',
  pied: 'Éditeur MicroPython STeaMi',
  versionEditeur: 'version',
  serieEtapes: {
    daplink: 'DAPLink',
    pile: 'pile radio',
    micropython: 'MicroPython',
    revision: 'code de révision',
    pilotes: 'pilotes V1a/V1b',
  },
  serieEnCours: 'en cours',
  seriePrete: 'prête',
  seriePreteNote: (note) => `prête (${note})`,
  serieInachevee: (etape) => `inachevée : ${etape}`,
  serieInacheveeSansEtape: 'inachevée',
  serieAMettreDeCote: (raison) => `à mettre de côté : ${raison}`,
  serieEchec: (raison) => `échec : ${raison}`,
  serieSansRaison: 'raison non précisée',
  // « Préparer les cartes » (#preparer).
  preparerTitre: 'Préparer les cartes',
  retourEditeur: 'Retour à l’éditeur',
  retourImpossible: 'Finir la carte en cours avant de revenir à l’éditeur.',
  quitterPreparation:
    'Une carte est en cours de préparation : quitter cet écran la laisse « inachevée » dans le récapitulatif. Quitter quand même ?',
  dejaDansRecap: (resultat) =>
    `Cette carte est déjà dans le récapitulatif (${resultat}) : sa préparation reprend.`,
  preparerIntro:
    'Cet écran met les cartes STeaMi à niveau l’une après l’autre, dans cet ordre : le DAPLink (interface USB), puis la pile radio (BLE), puis MicroPython, puis le code de révision des cartes V1c, puis les pilotes des cartes V1a et V1b quand MicroPython ne les contient plus. Une carte dont le DAPLink n’est pas à jour n’est pas préparée plus loin tant qu’il n’est pas mis à jour.',
  preparerEffacement:
    'Attention : la préparation efface le programme et les fichiers de chaque carte dont la pile radio ou MicroPython doit être installé. Copier avant les fichiers à garder.',
  preparerEditeurOccupe:
    'L’éditeur utilise la carte (envoi, fichiers, question ou lecture en cours) : attendre la fin, ou revenir à l’éditeur pour la terminer, puis recommencer.',
  commencerSerie: 'Commencer la série',
  connecterCarte: 'Connecter une carte',
  reconnecterCarte: 'Reconnecter la carte',
  carteSuivante:
    'Débrancher la carte, brancher la suivante, puis cliquer sur « Connecter une carte ».',
  carteEnCours: (numero) => `Carte ${numero}`,
  compteurCartes: (n) => (n <= 1 ? `${n} carte` : `${n} cartes`),
  compteurPretes: (n) => (n <= 1 ? `${n} prête` : `${n} prêtes`),
  nePasDebrancher:
    'Installation en cours : ne pas débrancher la carte, ne pas appuyer sur Reset, ne pas fermer la page.',
  decompteInstallation: (s) => `Encore ${s} s avant la relecture de la pile radio.`,
  lignesPreparation: {
    daplink: 'DAPLink',
    pile: 'Pile radio',
    micropython: 'MicroPython',
    revision: 'Révision',
    pilotes: 'Pilotes V1a/V1b',
  },
  etatsPreparation: {
    attente: 'à vérifier',
    lecture: 'lecture…',
    'a-jour': 'à jour',
    retenu: 'à jour lors de la préparation',
    'a-mettre-a-jour': 'à mettre à jour',
    'a-installer': 'à installer',
    inconnu: 'lue à l’étape de la pile radio',
    bloque: 'en attente du DAPLink',
    'en-cours': 'installation en cours…',
    fait: 'installée',
    echec: 'échec',
    'de-cote': 'à mettre de côté',
    // The revision code only.
    ecriture: 'écriture en cours…',
    ecrite: 'écrite',
    signalee: 'non modifiée',
    'non-lue': 'non lue',
    // The drivers of the V1a and V1b boards only.
    'sans-objet': 'sans objet',
    installes: 'installés',
  },
  resultatsPreparation: {
    prete: 'Carte prête.',
    inachevee: 'Carte inachevée : la rebrancher pour reprendre sa préparation.',
    'a-mettre-de-cote': 'Carte à mettre de côté.',
    echec: 'Échec de la préparation.',
    refusee: 'Carte non STeaMi : rien n’a été fait, et elle n’entre pas dans la série.',
    'deja-preparee': 'Carte déjà préparée : laissée telle quelle.',
  },
  carteNonSteami: 'carte non STeaMi',
  dejaPreparee: (numero) => `La carte ${numero} est déjà préparée : recommencer sa préparation ?`,
  recommencer: 'Recommencer',
  laisserTelleQuelle: 'Laisser telle quelle',
  raisonFusAncien: (fus) => `DapLink-EasyFlash (FUS ${fus} trop ancien)`,
  raisonFusInconnu: (fus) => `FUS ${fus} non pris en charge`,
  raisonDaplinkEpingle: 'version attendue du DAPLink illisible',
  raisonPile: 'installation de la pile radio interrompue',
  raisonPileOccupee: 'carte occupée : installation de la pile radio non commencée',
  raisonPileEpingle: 'version attendue de la pile radio illisible',
  raisonInattendue: 'erreur inattendue de la préparation',
  raisonMicroPython: 'installation de MicroPython interrompue',
  raisonMicroPythonMuet: 'MicroPython ne répond pas après son installation',
  // The drivers of the V1a and V1b boards: a V1c, or MicroPython holds them.
  pilotesSansObjet: 'sans objet',
  raisonPilotes: (erreur) => `pilotes V1a/V1b non installés (${erreur})`,
  // The revision code, in the configuration zone of the DAPLink (revision.mjs).
  raisonRevision:
    'écriture du code de révision ratée ; rebrancher la carte pour la recommencer, ses réglages sont gardés dans ce navigateur',
  revisionAucune: 'aucune',
  revisionV1ab: 'carte V1a ou V1b sans code de révision',
  revisionContraire: (code) => `code de révision ${code} contraire aux capteurs`,
  revisionInconnue: (code) => `code de révision ${code} inconnu`,
  revisionNonVerifiee: (code) => `code de révision ${code} non vérifié : aucun capteur ne répond`,
  revisionSansCopie:
    'code de révision non écrit : ce navigateur ne peut pas garder une copie des réglages de la carte',
  revisionCapteurs: 'code de révision non écrit : aucun capteur ne répond',
  revisionIllisible: 'zone de configuration illisible',
  revisionSansZone: 'DAPLink sans zone de configuration',
  revisionPleine: 'zone de configuration pleine',
  revisionNonLue: 'zone de configuration non lue',
  // The words of this screen in the texts of the radio stack parcours (package).
  libellesPile: {
    action: 'Connecter une carte',
    // « … avec DapLink-EasyFlash : voir <renvoi>. »: not the name again.
    renvoi:
      'la page « Pile radio » du wiki STeaMi (https://wiki.steami.cc/docs/software/preparer/pile-radio/)',
    site: 'le site',
    televerser: 'installer',
    programme: 'MicroPython',
    // « Le FUS … est trop ancien pour cette page. »
    outil: 'cette page',
  },
  // Guided update of the DAPLink (the browser cannot flash it).
  // The steps come from the package (etapes-daplink); the last one is ours.
  daplinkReconnecter:
    'Cliquer sur « Reconnecter la carte », puis choisir la carte si la fenêtre de connexion s’ouvre.',
  daplinkAutreCarte:
    'Brancher une autre carte à la place laisse celle-ci « inachevée : DAPLink » dans le récapitulatif ; la rebrancher plus tard reprend sa préparation.',
  recapitulatif: 'Récapitulatif',
  recapColonnes: {
    numero: 'Numéro de série',
    daplink: 'DAPLink',
    pile: 'Pile radio',
    micropython: 'MicroPython',
    revision: 'Révision',
    pilotes: 'Pilotes V1a/V1b',
    resultat: 'Résultat',
  },
  recapVide: 'Aucune carte pour l’instant.',
  versionInconnue: '?',
  // MicroPython not found on the board (another program, Arduino for instance,
  // or a MicroPython that does not answer).
  versionAbsente: 'non trouvé',
  versionInchangee: (v) => `${v} (inchangée)`,
  versionReinstallee: (v) => `${v} → ${v} (réinstallée)`,
  // The versions in the text copied (« Copier »).
  recapVersions: {
    daplink: 'DAPLink',
    pile: 'pile radio',
    micropython: 'MicroPython',
    revision: 'révision',
    pilotes: 'pilotes V1a/V1b',
  },
  versionNonAtteinte: '—',
  copierRecap: 'Copier',
  recapCopie: 'Récapitulatif copié.',
  copieImpossible: 'Copie impossible : sélectionner le tableau et le copier à la main.',
  telechargerCsv: 'Télécharger en CSV',
  nomCsv: 'preparation-cartes.csv',
  nouvelleSerie: 'Nouvelle série',
  nouvelleSerieConfirmer:
    'Effacer le récapitulatif de cette série ? Il ne pourra pas être retrouvé : le copier ou le télécharger avant.',
  effacerSerie: 'Effacer et recommencer',
  // The logic analyser (analyseur/Analyseur.jsx, carte/capture.mjs).
  analyseurVideTitre: 'Aucune capture',
  analyseurVideTexte:
    'L’analyseur montre si des broches valent 0 ou 1 au fil du temps. Brancher les fils du montage sur le connecteur de la carte, cocher les broches à observer, puis cliquer sur « Capturer ».',
  analyseurTension:
    'Signaux de 0 à 3,3 V seulement : jamais de 5 V sur une broche. Relier aussi la masse (GND) du montage à celle de la carte.',
  analyseurBroches: 'Broches à observer (4 au plus)',
  analyseurFrequence: 'Fréquence',
  analyseurDuree: 'Durée',
  analyseurDeclenchement: 'Déclenchement',
  analyseurToutDeSuite: 'Tout de suite',
  analyseurFront: (broche, niveau) => `${broche} passe à ${niveau}`,
  analyseurCapturer: 'Capturer',
  analyseurAnnuler: 'Annuler la capture',
  analyseurReglages: 'Réglages',
  analyseurReglagesBulle: 'Réglages de la capture',
  analyseurTensionBreve: '3,3 V au plus, masse (GND) reliée.',
  analyseurEnCours: 'Capture en cours…',
  analyseurAncienne: 'Capture précédente :',
  analyseurDepart: (broche, niveau) => `À 0 ms, ${broche} vient de passer à ${niveau}.`,
  analyseurProgrammeTourne: 'Arrêter d’abord le programme de la carte pour capturer.',
  analyseurAttenteFront: (broche, niveau) =>
    `Capture en cours : en attente de ${broche} à ${niveau}…`,
  analyseurProgramme: 'Pendant la capture, le programme de la carte ne tourne pas.',
  analyseurBilan: (n, f, duree) => `${n} échantillons à ${f} (${duree}).`,
  analyseurZoom: 'Zoom',
  analyseurZoomAvant: 'Zoom avant',
  analyseurZoomArriere: 'Zoom arrière',
  analyseurToutVoir: 'Tout voir',
  analyseurTelecharger: 'Télécharger la capture (CSV)',
  analyseurChronogramme: (broche) => `${broche} : niveau de la broche au fil du temps`,
  analyseurRepereA: 'A',
  analyseurRepereB: 'B',
  analyseurRepere: (nom) => `Repère ${nom}`,
  analyseurRepereAbsent: 'non placé',
  // What a screen reader says of a cursor, after its time.
  analyseurRepereChange: (broche, niveau) => `${broche} passe à ${niveau}`,
  analyseurRepereNiveau: (broche, niveau) => `${broche} à ${niveau}`,
  analyseurRepereEcart: (autre, duree) => `écart avec ${autre} : ${duree}`,
  analyseurNiveau: (repere, niveau) => `${repere} = ${niveau}`,
  analyseurAide:
    'Cliquer sur les chronogrammes pour placer A, Maj+clic pour B. Au clavier, sur A ou B : flèches, ou Maj+flèches pour aller au front suivant ou précédent.',
  // frequence: null when nothing changes between A and B.
  analyseurMesure: (duree, frequence) =>
    frequence
      ? `Entre A et B : ${duree} (si c’est une période : ${frequence})`
      : `Entre A et B : ${duree}`,
  analyseurRapport: (broche, pourcent) => `${broche} à 1 entre A et B : ${pourcent} %`,
  analyseurAucunFront: (broche, s) =>
    `Aucun front sur ${broche} en ${s} s : vérifier le câblage ou choisir « Tout de suite ».`,
  // The same in the simulator, which observes its two buttons only.
  analyseurSimuleVideTexte:
    'L’analyseur montre si des broches valent 0 ou 1 au fil du temps. Dans le simulateur, il observe les boutons A et B. Sur la vraie carte, un bouton peut parfois rebondir, c’est-à-dire passer plusieurs fois de 0 à 1 en quelques millisecondes ; le simulateur ne le montre pas.',
  // bouton: the one that starts the capture, null for any. carteCachee: the simulated
  // board does not show.
  analyseurSimuleConsigne: (bouton, carteCachee) =>
    `Cliquer sur « Capturer », puis ${
      carteCachee
        ? `afficher la carte simulée, appuyer sur ${bouton ?? 'A ou B'} et revenir ici`
        : `appuyer sur ${bouton ?? 'A ou B'} de la carte simulée`
    }. Un bouton vaut 1 au repos et 0 pendant l’appui.`,
  analyseurSimuleNiveauxBref: '1 au repos, 0 pendant l’appui, sans rebonds.',
  analyseurSimuleProgramme: '« Capturer » arrête le programme en cours dans le simulateur.',
  analyseurSimuleBroches: 'Broches à observer (en gris : seulement sur la carte)',
  analyseurSimuleCachee:
    'La carte simulée est masquée : lancer la capture, l’afficher pour appuyer sur ses boutons, puis revenir à l’analyseur.',
  analyseurSimuleAucunFront: (broche, s) =>
    `Aucun front sur ${broche} en ${s} s : recommencer en appuyant sur le bouton pendant l’attente, ou choisir « Tout de suite ».`,
  analyseurMemoire: 'Mémoire de la carte insuffisante : choisir une durée plus courte.',
  analyseurEchec: 'La capture n’a pas abouti : recommencer.',

  // The help on the code (src/reference/aide.mjs).
  // At the right of a module in the list: choosing it writes import random.
  codeModule: 'module',
  codeParametre: (nom) => `paramètre ${nom}`,
  // quoi: what to write, 'un nombre', or null. It may end with …
  codeParametreFacultatif: (defaut, quoi) => {
    if (defaut) return `Facultatif : ${defaut} par défaut.`;
    return quoi ? `Facultatif : ${quoi}${quoi.endsWith('…') ? '' : '.'}` : 'Facultatif.';
  },
  codeVoirReference: 'Voir dans la référence',
  // What CodeMirror says in English (EditorState.phrases).
  codePhrases: { Completions: 'Propositions' },

  // The mistakes shown while typing (src/verification/message.mjs), by cause.
  verification: {
    ligne: (n) => `Erreur ligne ${n}`,
    annonce: (n, message) => `Erreur ligne ${n} : ${message}`,
    // An unknown name: the program can start.
    nomLigne: (n) => `Nom inconnu ligne ${n}`,
    nomAnnonce: (n, message) => `Ligne ${n}. ${message}`,
    nomInconnu: (nom, aide) => `Nom inconnu : ${nom}. ${aide}`,
    // Of Python on a computer; autre: what to write instead, or null.
    nomAbsent: (nom, autre) =>
      [
        `${nom} n’existe pas dans MicroPython.`,
        autre && `Utiliser ${autre} à la place${autre === 'sys.exit' ? ', avec import sys' : ''}.`,
      ]
        .filter(Boolean)
        .join(' '),
    // A name that a module only has elsewhere. nom: null in the console, where the title gives it.
    nomDOrdinateur: (nom, suite) =>
      [`${nom ?? 'Ce nom'} n’existe pas dans MicroPython.`, suite].filter(Boolean).join(' '),
    // With its module: the board has a LED, but no machine.LED.
    nomDAutreCarte: (nom, module) =>
      `${nom ? `${module}.${nom}` : 'Ce nom'} n’existe pas sur cette carte.`,
    // What to write suite: the keys of REMPLACEMENTS, reference/nomsDeLaCarte.mjs. avant: what
    // the program writes before the names of the module, « time. », « t. » or nothing.
    remplacements: {
      chronoMs: (avant) =>
        `Utiliser ${avant}ticks_ms() à la place : le temps est en millisecondes, pas en secondes. Pour une durée : ${avant}ticks_diff(fin, debut).`,
      chronoUs: (avant) =>
        `Utiliser ${avant}ticks_us() à la place : le temps est en microsecondes, pas en nanosecondes. Pour une durée : ${avant}ticks_diff(fin, debut).`,
      hypotenuse: (avant) => `Écrire ${avant}sqrt(x**2 + y**2).`,
      racineEntiere: (avant) => `Écrire int(${avant}sqrt(n)).`,
      pgcd: () => 'Écrire une fonction qui calcule le PGCD.',
      tirages: (avant) => `Utiliser ${avant}choice, une fois par tirage.`,
      unParUn: (avant) => `Tirer les éléments un par un avec ${avant}randrange et pop.`,
    },
    // led.onn; objet: what is before the dot, null when it is long.
    membreInconnu: (nom, objet, aide) =>
      `Nom inconnu après ${objet ?? 'le point'} : ${nom}. ${aide}`,
    // from steami import Ledd
    importInconnu: (nom, module, aide) => `Nom inconnu dans ${module} : ${nom}. ${aide}`,
    // What to do with it, by the aide of conseilDuNom.mjs.
    nomAide: {
      absent: (autre) => TEXTES.verification.nomAbsent('Ce nom', autre),
      module: (ecrit) => `Écrire ${ecrit} ?`,
      import: (ligne) => `Il manque peut-être un import : ${ligne}`,
      proche: (autre) => `Peut-être ${autre} ?`,
      soi: (ecrit) => `Il manque self entre les parenthèses de la fonction : ${ecrit}`,
      membre: () => 'Effacer jusqu’au point et le retaper montre ce qui existe.',
      importe: () => 'Effacer ce nom et le retaper montre ce qui existe.',
      seul: () => 'Le créer avant de s’en servir, ou le mettre entre guillemets si c’est un texte.',
    },
    deuxPoints: () => 'Il manque : à la fin de cette ligne.',
    ouvert: (s) =>
      ({
        '(': 'Cette parenthèse n’est jamais fermée.',
        '[': 'Ce crochet n’est jamais fermé.',
        '{': 'Cette accolade n’est jamais fermée.',
      })[s],
    fermeEnTrop: (s) =>
      ({
        ')': 'Cette parenthèse ferme sans avoir été ouverte.',
        ']': 'Ce crochet ferme sans avoir été ouvert.',
        '}': 'Cette accolade ferme sans avoir été ouverte.',
      })[s],
    guillemet: () => 'Ce texte n’a pas de guillemet à la fin.',
    egal: () => 'Pour comparer, écrire == (deux signes égal).',
    blocVide: () =>
      'Décaler cette ligne de quatre espaces : elle suit une ligne qui finit par deux-points.',
    blocVideFin: () =>
      'Il manque la suite : au moins une ligne décalée de quatre espaces sous celle-ci.',
    blocVideFinCommentaire: () =>
      'Il manque la suite : au moins une ligne décalée de quatre espaces sous celle-ci. Un commentaire ne compte pas.',
    trySeul: () => 'Ce try n’a pas de except au même décalage.',
    tropDecale: () => 'Cette ligne est trop décalée : l’aligner avec la ligne d’avant.',
    tropDecaleDebut: () =>
      'Cette ligne est trop décalée : la première ligne commence au bord, sans espace.',
    decalageInconnu: () => 'Ce décalage ne correspond à aucun bloc au-dessus.',
    tabulation: () =>
      'Des tabulations et des espaces sont mélangés au début des lignes : remplacer chaque tabulation par quatre espaces.',
    orphelin: (mot) =>
      `Ce ${mot} ne suit aucun ${mot === 'except' || mot === 'finally' ? 'try' : 'if'} au même décalage.`,
    horsFonction: (mot) => `${mot} ne sert que dans une fonction (def).`,
    horsFonctionAsync: (mot) => `${mot} ne sert que dans une fonction async def.`,
    horsBoucle: (mot) => `${mot} ne sert que dans une boucle (for ou while).`,
    guillemetCourbe: () => 'Remplacer ce guillemet par \' ou ".',
    autre: () => 'Erreur d’écriture sur cette ligne ou tout près.',
  },

  // The « Référence » tab (src/reference/).
  referenceChercher: 'Que doit faire la carte ?',
  referenceIndication: 'allumer, distance, titre…',
  referenceChargement: 'Chargement de la référence…',
  referenceTrouves: (n) => (n === 0 ? 'Aucun résultat' : `${n} résultat${n > 1 ? 's' : ''}`),
  referenceAucun: (texte) =>
    `Rien ne correspond à « ${texte} ». Essayer un mot plus court, ou le nom d’un capteur.`,
  referenceAnciennes: 'V1a et V1b',
  referenceAbsent:
    'Ce composant est absent de la carte V1c. Il existe seulement sur la V1a et la V1b.',
  referenceRetour: 'Toutes les fonctions',
  referenceRetourRecherche: 'Retour aux résultats',
  referenceSavoirPlus: 'En savoir plus',
  referenceAutres: 'Autres fonctions',
  referenceSite: 'wiki STeaMi',
  referenceInserer: 'Insérer',
  referenceInsererNom: (nom, fiche) => `Insérer ${nom} (${fiche})`,
  // Why « Insérer » is disabled.
  referenceRaisons: {
    chargement: 'Insertion impossible pour l’instant : le projet se charge.',
    lecture: 'Insertion impossible : le projet est en lecture seule.',
    apercu: 'Insertion impossible : l’aperçu d’un exemple couvre le code. Le fermer pour insérer.',
    python: (nom) =>
      `Insertion impossible : ${nom} n’est pas un fichier Python. Choisir un fichier .py.`,
  },
  // Why nothing was inserted.
  referenceRefus: {
    fichier: (nom) =>
      `Rien n’a été inséré : le fichier ${nom} du projet cache le module Python du même nom. Renommer ce fichier.`,
    nom: (nom) =>
      `Rien n’a été inséré : le programme donne un autre sens au nom « ${nom} », une fonction de Python que cet exemple utilise. Renommer cette variable.`,
    erreur:
      'Rien n’a été inséré : une erreur du programme empêche de trouver la bonne place. Vérifier les guillemets, les parenthèses et l’indentation autour du curseur.',
    endroit: 'Rien n’a été inséré : aucune place ne convient ici. Déplacer le curseur.',
  },
  // nombre, ajouts, deplacee, mot: see insertion.mjs.
  referenceAjoutee({ nombre, ajouts, deplacee, mot }) {
    const sujet = nombre > 1 ? 'Lignes ajoutées' : 'Ligne ajoutée';
    const pronom = nombre > 1 ? 'elles utilisent' : 'elle utilise';
    const phrases = [
      {
        besoin: `${sujet} plus bas que le curseur, après ce qu’${pronom}.`,
        instruction: `${sujet} après l’instruction où se trouve le curseur.`,
        boucle: `${sujet} à la fin de la boucle.`,
        sortie: `${sujet} avant « ${mot} » : rien ne s’exécute après.`,
        affichage: `${sujet} avant le dernier show(), qui envoie le dessin à l’écran.`,
        fin: `${sujet} à la fin du programme.`,
      }[deplacee] ?? `${sujet} au curseur.`,
    ];
    if (ajouts.length > 0) {
      const noms = ajouts.map((a) =>
        a.type === 'import' ? `l’import de ${a.nom}` : `la ligne « ${a.code} »`,
      );
      const liste = [noms.slice(0, -1).join(', '), noms.at(-1)].filter(Boolean).join(' et ');
      phrases.push(`Ajouté aussi : ${liste}.`);
    }
    return phrases.join(' ');
  },
  referenceAnnulee: 'Insertion annulée.',
  referenceReseau: 'Impossible de charger la référence : vérifier la connexion, puis réessayer.',
  referenceMisAJour:
    'La référence n’a pas pu être chargée : recharger la page pour l’afficher. Le projet reste enregistré.',

  // The libraries installed with a program (src/carte/bibliotheques.mjs).
  bibliothequesReseau:
    'Impossible de charger les bibliothèques : vérifier la connexion à Internet, puis réessayer.',
  // raison: one of the two others.
  bibliothequesIndisponibles: (noms, raison) =>
    `Le programme importe ${noms.join(', ')}. ${raison}`,
  // After a deployment, in a page opened before it.
  bibliothequesMisAJour:
    'L’éditeur a été mis à jour depuis l’ouverture de cette page : la recharger pour installer les bibliothèques.',

  // Printed by a program in the simulator (src/simulateur/nonSimules.mjs).
  simulateurFonctionAbsente: (nom) => `La fonction ${nom} n’est pas encore simulée`,
  // The same error, explained above the console (src/erreurs/explications.mjs).
  simulateurNonSimule: {
    lieu: (ligne, fichier) => `Ligne ${ligne}${fichier ? ` de ${fichier}` : ''}`,
    titre(lieu, nom) {
      const quoi = this.noms[nom] ?? `« ${nom} »`;
      const phrase = `${quoi} n’existe pas dans le simulateur`;
      return lieu ? `${lieu} : ${phrase}` : phrase[0].toUpperCase() + phrase.slice(1);
    },
    // Keys: the names of src/simulateur/nonSimules.mjs.
    noms: {
      appairage: 'l’appairage Bluetooth',
      l2cap: 'le canal L2CAP du Bluetooth',
      stm: 'le module stm',
      dht: 'le module dht',
      onewire: 'le module onewire',
    },
    conseil: 'Le programme est juste, mais il lui faut une vraie carte.',
    brancher: 'Brancher la carte, puis l’essayer dessus.',
  },
  // Once a run, when the buzzer sounds while the page is muted.
  simulateurSonCoupe:
    'Le buzzer joue, mais le son du simulateur est coupé : pour l’entendre, cliquer sur « Activer le son » dans le panneau Simulateur.',
  // Once, before the output of a program with @micropython.native or viper.
  simulateurCodeMachine:
    'Simulateur : les fonctions @micropython.native et @micropython.viper tournent ici en Python ordinaire, leurs durées ne sont pas celles de la carte.',
  simulateurFichierRefuse: (nom) =>
    `le fichier « ${nom} » ne peut pas être écrit. Un autre fichier porte peut-être le nom de son dossier.`,
  // raison: simulateurFichierRefuse(), or an error of the engine itself, in English.
  simulateurArrete: (raison) => `Le simulateur s’est arrêté : ${raison}`,

  // The simulator in mirror, while presenting (src/simulateur/miroir.mjs).
  miroirLegende: 'Simulateur : le même programme, piloté ici',
  miroirIndisponible: 'Le simulateur ne peut pas suivre la carte dans ce navigateur.',
  miroirChargement: 'Le simulateur se prépare : il suivra le prochain essai.',
  miroirProchain: 'Le simulateur suivra le prochain essai.',
  // message: the error that stopped the simulator alone.
  miroirArret: (message) => `Le simulateur s’est arrêté : ${message}`,

  // Where « Essayer » runs the program (src/simulateur/ChoixCible.jsx).
  cible: 'Où lancer le programme',
  cibles: {
    simulateur: { nom: 'Simulateur', bulle: 'Lancer le programme dans le simulateur' },
    carte: { nom: 'Carte', bulle: 'Lancer le programme sur la carte' },
  },
  essayerSimulateurTitre: 'Lancer le programme dans le simulateur, sans carte',

  // The sound of the buzzer, in the header of the simulator.
  simulateurActiverSon: 'Activer le son',
  simulateurCouperSon: 'Couper le son',

  // The simulated board (src/simulateur/CarteSimulee.jsx).
  simulateurCarte: 'Carte STeaMi simulée',
  simulateurClavier: 'Au clavier : A, B, Espace pour MENU, flèches pour la croix.',
  simulateurEcran: 'Écran de la carte simulée',
  simulateurBoutons: {
    A: 'Bouton A',
    B: 'Bouton B',
    MENU: 'Bouton MENU',
    UP: 'Croix : haut',
    DOWN: 'Croix : bas',
    LEFT: 'Croix : gauche',
    RIGHT: 'Croix : droite',
  },
  // Keys: couleurLed() (src/simulateur/peinture.mjs).
  simulateurLed: {
    eteinte: 'LED éteinte',
    rouge: 'LED rouge',
    verte: 'LED verte',
    jaune: 'LED jaune',
    bleue: 'LED bleue',
    magenta: 'LED magenta',
    cyan: 'LED cyan',
    blanche: 'LED blanche',
  },
  // The tabs under the simulated board (src/simulateur/Reglages.jsx).
  simulateurOnglets: {
    nom: 'Réglages du simulateur',
    capteurs: 'Capteurs',
    voisins: 'Voisins',
    stockage: 'Stockage',
  },
  simulateurCapteursUtilises: 'Capteurs utilisés par ce programme',
  simulateurAutresCapteurs: 'Autres capteurs',
  simulateurTousCapteurs: 'Capteurs',
  // The pins of the edge connector that the program uses (src/simulateur/Reglages.jsx).
  simulateurBroches: 'Broches utilisées par ce programme',
  simulateurFichierUsb: 'Fichier du disque USB',
  simulateurFichierSansNom: 'Sans nom',
  simulateurFichierTaille: (nom, octets) =>
    `${nom} — ${octets.toLocaleString('fr-FR')} octet${octets > 1 ? 's' : ''}`,
  simulateurTelecharger: { texte: 'Télécharger', nom: 'Télécharger le fichier du disque USB' },
  simulateurEffacerFichier: { texte: 'Effacer', nom: 'Effacer le fichier du disque USB' },
  simulateurZoneConfig: 'Zone de configuration',
  simulateurZoneVide: '(vide)',
  // The Jacdac modules of the program (src/simulateur/Reglages.jsx).
  simulateurJacdac: {
    titre: 'Modules Jacdac',
    // The names of the products, as devices() of the library prints them.
    produits: {
      KeycapButton: 'Keycap Button',
      RotaryButton: 'Rotary Button',
      Slider: 'Slider',
      LightSensor: 'Light Sensor',
      MagnetSensor: 'Magnet Sensor',
      RgbRing: 'RGB Ring',
    },
    debranche: (module) => `${module} (débranché)`,
    appuyer: { texte: 'Appuyer', nom: (module) => `Appuyer sur ${module}` },
    gauche: { texte: 'Tourner à gauche', nom: (module) => `Tourner ${module} à gauche` },
    droite: { texte: 'Tourner à droite', nom: (module) => `Tourner ${module} à droite` },
    crans: (n) => `Position : ${String(n).replace('-', '−')} cran${Math.abs(n) > 1 ? 's' : ''}`,
    // The cursor of a module, by its kind.
    curseurs: {
      Slider: (module) => `${module} : position`,
      LightSensor: (module) => `${module} : lumière`,
      MagnetSensor: (module) => `${module} : force de l’aimant`,
    },
    pourcent: (v) => `${v} %`,
    anneau: (module, luminosite) =>
      `${module} : 8 LED, luminosité ${Math.round((luminosite * 100) / 255)} %`,
    debrancher: { texte: 'Débrancher', nom: (module) => `Débrancher ${module}` },
    brancher: { texte: 'Brancher', nom: (module) => `Brancher ${module}` },
  },
  // What the radio of the program hears: the boards of the other tabs of the editor, and the
  // devices that the pupil adds (src/simulateur/AppareilsVoisins.jsx).
  simulateurVoisins: {
    titre: 'Appareils voisins',
    aucun:
      'Aucun appareil voisin. Pour en avoir un : « + Ajouter », ou un programme qui utilise la radio dans un autre onglet de l’éditeur.',
    ajouter: { texte: 'Ajouter', nom: 'Ajouter un appareil voisin' },
    utile: 'utile pour ce programme',
    nomUtile: (appareil) => `${appareil} (utile pour ce programme)`,
    numerote: (appareil, numero) => `${appareil} ${numero}`,
    retirer: (appareil) => `Retirer ${appareil}`,
    echec: 'Impossible de charger cet appareil : vérifier la connexion à Internet, puis réessayer.',
    // Of an added device, under its name.
    distanceCourte: 'Distance',
    distance: (appareil) => `Distance de ${appareil}`,
    metres: (m) => `${m.toFixed(1).replace('.', ',')} m`,
    connectee: 'connectée',
    // Of a device, whose name may be masculine.
    connexion: 'connexion active',
  },
  // The extensions of « Appareils voisins » (src/simulateur/extensions/).
  simulateurExtensions: {
    mes: 'Mes extensions',
    parAdresse: 'Ajouter par une adresse…',
    parFichier: 'Ouvrir un fichier…',
    oublier: (extension) => `Retirer ${extension} du menu`,
    // The form of an address.
    adresse: 'Adresse du dépôt de l’extension',
    aideAdresse:
      'Par exemple https://github.com/compte/depot, ou un dépôt de forge.apps.education.fr. L’extension s’exécute à part, sans accès aux projets ni à Internet.',
    ajouter: { texte: 'Ajouter', nom: 'Ajouter l’extension' },
    annuler: 'Annuler',
    telechargement: 'Téléchargement de l’extension…',
    attente: (secondes) =>
      `La forge reçoit trop de demandes : nouvel essai automatique dans ${secondes} s.`,
    erreurs: {
      adresse:
        'Ce n’est pas l’adresse d’un dépôt. Exemple : https://github.com/compte/depot, ou l’adresse d’un de ses dossiers.',
      https: 'L’adresse doit commencer par https://.',
      forge:
        'Forge non reconnue. Les dépôts de github.com, gitlab.com, forge.apps.education.fr et codeberg.org sont acceptés.',
      introuvable: 'Dépôt introuvable : vérifier l’adresse, et que le dépôt est public.',
      introuvableOuVide:
        'Rien à cette adresse : le dépôt n’existe pas, n’est pas public, ou ne contient pas de fichier extension.mjs.',
      sansFichier: 'Le dépôt existe, mais il n’y a pas de fichier extension.mjs à cet endroit.',
      occupee: 'La forge reçoit trop de demandes : réessayer dans quelques minutes.',
      taille: 'Fichier trop gros : 256 Ko au plus pour une extension.',
      reseau: 'La forge ne répond pas : vérifier la connexion à Internet, puis réessayer.',
      forgeEnPanne: 'La forge a répondu par une erreur : réessayer plus tard.',
      fichier: 'Ce fichier ne peut pas être lu : l’ouvrir de nouveau.',
    },
    // In the row of a device.
    personnelle: 'Extension personnelle',
    demarrage: 'Démarrage…',
    mettreAJour: { texte: 'Mettre à jour', nom: (appareil) => `Mettre à jour ${appareil}` },
    recharger: { texte: 'Recharger', nom: (appareil) => `Recharger ${appareil}` },
    relancer: { texte: 'Relancer', nom: (appareil) => `Relancer ${appareil}` },
    aJour: 'Déjà la dernière version.',
    misAJour: 'Dernière version chargée.',
    gardee: (raison, date) => `${raison} Version gardée ici le ${date}.`,
    // Why it is stopped, then the message for its author.
    arrets: {
      erreur: 'Extension arrêtée : son code a une erreur.',
      boucle: 'Extension arrêtée : elle ne répondait plus (une boucle sans fin ?).',
      refus: 'Extension arrêtée : elle a fait une demande refusée.',
      ouverture: 'Extension non démarrée : le navigateur n’a pas pu l’exécuter à part.',
    },
    ligne: (numero, message) => `Ligne ${numero} : ${message}`,
    // The panel that an extension describes.
    envoye: 'Envoyé',
    entier: (min, max) => `Un nombre entier, de ${min} à ${max}.`,
    nombre: (min, max) => `Un nombre, de ${min} à ${max}.`,
    // For its author.
    controleInconnu: (id) => `aucun contrôle « ${id} » dans le panneau`,
    pasUnJournal: (id) => `aucun journal « ${id} » dans le panneau`,
    messageInattendu: 'message inattendu',
    tropDeSuivis: (max) => `programme.suivreAppel : ${max} fonctions au plus`,
    radio: {
      annoncePendantScan: 'La radio écoute : appeler arreterScan() avant annoncer().',
      scanPendantAnnonce: 'La radio annonce : appeler arreterAnnonce() avant scanner().',
      refus: (statut) => `La radio refuse (erreur ${statut}).`,
      // Of a connection: an extension may show them to the pupil.
      connexionFinie: 'La connexion est terminée.',
      connexionEnCours: 'Une autre connexion est en train de se faire.',
      dejaConnecte: 'Déjà connecté à cet appareil.',
      tropDeConnexions: 'Trop de connexions en même temps : 4 au plus.',
      sansReponse: 'Pas de réponse de l’autre appareil.',
      refusDuPair: (statut) => `L’autre appareil refuse (erreur ${statut}).`,
      sansService: (service) => `L’autre appareil n’a pas de service ${service}.`,
      sansCaracteristique: (caracteristique, service) =>
        `L’autre appareil n’a pas de caractéristique ${caracteristique} dans le service ${service}.`,
      nonLisible: (caracteristique) => `La caractéristique ${caracteristique} ne se lit pas.`,
      nonEcrite: (caracteristique) => `La caractéristique ${caracteristique} ne s’écrit pas.`,
      ecritureAutre: (caracteristique, reponse) =>
        `La caractéristique ${caracteristique} ne s’écrit ${reponse ? 'que sans' : 'qu’avec'} réponse.`,
      nonSuivie: (caracteristique) =>
        `La caractéristique ${caracteristique} n’annonce pas ses changements : la lire.`,
      tropLong: (octets, max) => `Trop long : ${octets} octets, ${max} au plus.`,
      tropDeDemandes: (max) =>
        `Trop de demandes à la fois : ${max} au plus, attendre les réponses.`,
    },
  },
  simulateurTension: {
    nom: (broche) => `Tension de ${broche}`,
    valeur: (v) => `${v.toFixed(2).replace('.', ',')} V`,
  },
  simulateurMasse: (broche) => `${broche} relié à GND`,
  // What drives a pin (src/simulateur/signaux.mjs): frequence and largeur already written.
  simulateurPwm: (broche, frequence, rapport) => `${broche} : PWM ${frequence}, ${rapport} %`,
  simulateurServo: (broche, largeur) => `${broche} : servo ${largeur} ms`,

  // What the simulator is doing (src/simulateur/MessagesSimulateur.jsx).
  simulateurChargement: 'Chargement du simulateur…',
  simulateurEnCours: 'Programme en cours dans le simulateur.',
  simulateurAttend: 'Le programme attend une réponse : la taper sous la console, puis Entrée.',
  simulateurFins: {
    normale: 'Simulation terminée.',
    arret: 'Simulation arrêtée.',
    erreur: 'La simulation s’est arrêtée sur une erreur : lire le message dans la console.',
  },

  // The settings of its sensors (src/simulateur/capteurs.mjs).
  simulateurCapteurs: {
    temperature: {
      nom: 'Température',
      valeur: (v) => `${v.toFixed(1).replace('.', ',').replace('-', '−')} °C`,
    },
    humidite: { nom: 'Humidité', valeur: (v) => `${v} %` },
    pression: { nom: 'Pression', valeur: (v) => `${v} hPa` },
    // Where the top of the board points, clockwise from the north.
    cap: {
      nom: 'Direction',
      valeur(v) {
        const points = [
          'nord',
          'nord-est',
          'est',
          'sud-est',
          'sud',
          'sud-ouest',
          'ouest',
          'nord-ouest',
        ];
        return `${v}° (${points[Math.round(v / 45) % 8]})`;
      },
    },
    // The board tilts; below 0, the other way. Beyond 90°, its screen looks down.
    tangage: {
      nom: 'Inclinaison avant / arrière',
      valeur(v) {
        if (Math.abs(v) === 180) return 'écran vers le bas';
        return v ? `${Math.abs(v)}° vers l’${v > 0 ? 'avant' : 'arrière'}` : 'à plat';
      },
    },
    roulis: {
      nom: 'Inclinaison gauche / droite',
      valeur: (v) => (v ? `${Math.abs(v)}° à ${v > 0 ? 'droite' : 'gauche'}` : 'à plat'),
    },
    aimant: { nom: 'Aimant', valeur: (v) => (v ? `${v} µT` : 'loin') },
    distance: {
      nom: 'Distance',
      valeur: (v) =>
        v >= 2000
          ? 'rien devant'
          : v < 1000
            ? `${v} mm`
            : `${(v / 1000).toFixed(2).replace('.', ',')} m`,
    },
    batterie: { nom: 'Batterie', valeur: (v) => `${v} %` },
    enCharge: { nom: 'Brancher l’USB' },
    son: { nom: 'Bruit', valeur: (v) => `${v} dB` },
    frequenceSon: { nom: 'Fréquence du son', valeur: (v) => `${v} Hz` },
    retourner: { nom: 'Retourner' },
    tourner: { nom: 'Tourner dans tous les sens' },
    secousse: { nom: 'Secouer' },
    chute: { nom: 'Faire tomber' },
    claquement: { nom: 'Taper dans les mains' },
    masseP24: { nom: 'P24 relié à GND' },
    masseP25: { nom: 'P25 relié à GND' },
    masseP28: { nom: 'P28 relié à GND' },
    masseP29: { nom: 'P29 relié à GND' },
  },

  // Why there is no simulator (src/simulateur/simulateur.mjs).
  simulateurEchec:
    'Impossible de charger le simulateur : vérifier la connexion à Internet, puis réessayer. Si le problème continue, recharger la page.',
  simulateurIsolation: {
    cadre:
      'Le simulateur ne peut pas démarrer dans une page intégrée à un autre site : ouvrir l’éditeur dans son propre onglet.',
    refusee:
      'Le simulateur n’a pas pu démarrer : recharger la page. Si le message revient, le navigateur refuse un réglage dont le simulateur a besoin, par exemple en navigation privée.',
  },
};
