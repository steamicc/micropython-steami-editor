// The strings of the simulator (src/simulateur/), in French: apart from the others, so that a page
// can show it without them. fr.mjs takes them in TEXTES for the editor.
const OU = new Intl.ListFormat('fr', { type: 'disjunction' }); // 1, 2 ou 3

export const TEXTES_SIMULATEUR = {
  ongletSimulateur: 'Simulateur',
  reessayer: 'Réessayer',
  // Of the logic analyser (src/simulateur/analyseur.mjs).
  analyseurSimuleAucunFront: (broche, s) =>
    `Aucun front sur ${broche} en ${s} s : recommencer en appuyant sur le bouton pendant l’attente, ou choisir « Tout de suite ».`,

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

  // The sound of the buzzer, in the header of the simulator.
  simulateurActiverSon: 'Activer le son',
  simulateurCouperSon: 'Couper le son',

  // The simulated board (src/simulateur/CarteSimulee.jsx).
  simulateurCarte: 'Carte STeaMi simulée',
  simulateurClavier: 'Au clavier : A, B, Espace (MENU), flèches (croix).',
  // At a stop of the step by step.
  simulateurArretBouton: 'À l’arrêt, un clic garde le bouton enfoncé ; un autre le relâche.',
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
  simulateurGroupesCapteurs: {
    ambiance: 'Ambiance',
    mouvement: 'Mouvement et orientation',
    alimentation: 'Alimentation et broches',
  },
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
    // Those that extensions bring (src/simulateur/PanneauModules.jsx).
    ajouter: { nom: 'Ajouter un module Jacdac' },
    // Of a device with several modules, when there are two of this kind.
    moduleDe: (module, appareil) => `${module} (${appareil})`,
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
    // A radio device is there, under « Modules Jacdac ».
    aucunAutre:
      'Aucun autre appareil voisin. Un appareil radio qui est aussi un module Jacdac apparaît dans l’onglet Capteurs, sous « Modules Jacdac », avec un programme qui importe jacdac.',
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
  // The extensions of « Appareils voisins » and of « Modules Jacdac » (src/simulateur/extensions/).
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
    // Asked for under one title, shown under the other one. montre: it is there now, else once the
    // program imports jacdac.
    ailleurs: {
      jacdac: (nom, montre) =>
        `«\u00a0${nom}\u00a0» est un module Jacdac\u00a0: ${montre ? 'il est' : 'avec un programme qui importe jacdac, il apparaît'} dans l’onglet Capteurs, sous «\u00a0Modules Jacdac\u00a0».`,
      voisins: (nom) =>
        `«\u00a0${nom}\u00a0» est un appareil radio\u00a0: il est dans l’onglet Voisins, sous «\u00a0Appareils voisins\u00a0».`,
    },
    // The same, under « Appareils voisins », for a device with both connections and a program that
    // uses neither.
    ailleursOuIci: (nom) =>
      `«\u00a0${nom}\u00a0» est un appareil radio et un module Jacdac\u00a0: il apparaît ici avec un programme qui utilise la radio, et dans l’onglet Capteurs, sous «\u00a0Modules Jacdac\u00a0», avec un programme qui importe jacdac.`,
    // Of a Jacdac module of the site that the program names, plugged when it starts.
    absent: (nom) =>
      `Impossible de charger le module «\u00a0${nom}\u00a0»\u00a0: vérifier la connexion à Internet, puis relancer le programme.`,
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
      chargement:
        'Extension non démarrée : vérifier la connexion à Internet, puis cliquer sur Relancer.',
    },
    ligne: (numero, message) => `Ligne ${numero} : ${message}`,
    // The panel that an extension describes.
    envoye: 'Envoyé',
    entier: (min, max) => `Un nombre entier, de ${min} à ${max}.`,
    nombre: (min, max) => `Un nombre, de ${min} à ${max}.`,
    // Of a dial: what it shows is not driven.
    repos: 'au repos',
    cadranRepos: (valeur) => `${valeur}, au repos`,
    leds: (nom, nombre, pourcent) => `${nom} : ${nombre} LED, luminosité ${pourcent} %`,
    // For its author.
    controleInconnu: (id) => `aucun contrôle « ${id} » dans le panneau`,
    pasUnJournal: (id) => `aucun journal « ${id} » dans le panneau`,
    messageInattendu: 'message inattendu',
    interfaceInconnue: (version, possibles) =>
      `interface ${version} : ${OU.format(possibles.map(String))} attendu`,
    toucheDeLEleve: 'elle ne se change pas, c’est l’élève qui appuie',
    branchementsManquent: "branchements manque : ['jacdac'], ['radio'] ou les deux",
    branchementInconnu: (nom, possibles) =>
      `branchement inconnu, « ${nom} » : ${possibles.join(', ')} ${possibles.length > 1 ? 'sont possibles' : 'est possible'}`,
    tropDeSuivis: (max) => `programme.suivreAppel : ${max} fonctions au plus`,
    jacdacPlein: (max) => `trop de modules Jacdac sur la carte simulée : ${max} au plus`,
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
