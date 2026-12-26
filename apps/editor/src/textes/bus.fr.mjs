// The strings of the I2C exchanges and of the serial messages (src/bus/), in French.

// 1er, 2e...
const rang = (n) => (n === 1 ? '1er' : `${n}e`);
const octets = (n) => `${n} octet${n > 1 ? 's' : ''}`;
const enumerer = (mots) =>
  mots.length > 1 ? `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}` : mots[0];
// What the register holds, after the sentence that names it.
const sujet = (texte) => (texte ? ` : ${texte}` : '');

// Which run of which line a capture of the board is of.
const mesuree = (ligne, passage, sansFin) =>
  `Mesuré sur la carte · ${sansFin ? 'à partir de' : 'pendant'} la ligne ${ligne}, ${rang(passage)} passage`;

// What the board does not see.
const QWIIC = 'Le connecteur Qwiic n’est pas observé.';

// What to say of each probleme of observation.mjs.
const PROBLEMES = {
  vide: (ligne) => `Aucun échange sur le bus I²C interne pendant la ligne ${ligne}. ${QWIIC}`,
  'vide-debut': (ligne, ms) =>
    `Aucun échange sur le bus I²C interne au début de la ligne ${ligne} : la capture s’arrête après ${ms} ms. ${QWIIC}`,
  jamais: (ligne) => `Le programme n’est pas passé par la ligne ${ligne}.`,
  refus: (ligne) => `La ligne ${ligne} n’a pas été observée.`,
  SCL: () => 'SCL reste à 0 : aucun échange possible. Redémarrer la carte.',
  SDA: () => 'SDA reste à 0 : aucun échange possible. Redémarrer la carte.',
  points: () => TEXTES_BUS.illisible,
  dma: () => TEXTES_BUS.illisible,
  reglage: () => TEXTES_BUS.illisible,
  memoire: () => 'Pas assez de mémoire libre pour observer ce programme.',
  redemarree: () => 'La carte a redémarré : la capture est perdue.',
  nom: () => 'Le nom _steami_pt est utilisé dans le projet : observation impossible.',
  arretee: () => 'Le programme a été arrêté avant la fin de la capture.',
  'sans-capture': (ligne) =>
    `Arrêt avant toute capture : le programme n’est peut-être pas allé au bout de la ligne ${ligne}.`,
  perdue: () => 'La capture n’a pas été reçue.',
  preparation: () => 'L’observation n’a pas pu être préparée.',
};

// What is said of an observation on either bus.
const OBSERVATION = {
  // True before the line as during it: the board says nothing until its end.
  attente: (ligne) => `En attente de la fin de la ligne ${ligne}.`,
  incomplete: 'La liste peut être incomplète : la mémoire de capture était pleine.',
  memoireApres:
    'Le programme a manqué de mémoire. L’observation en utilise une partie : le relancer avec «\u00a0Essayer\u00a0».',
};

export const TEXTES_BUS = {
  ...OBSERVATION,
  // Of the dictionary (src/bus/composants.mjs).
  registres: {
    identite: 'son numéro d’identité',
    humidite: 'le réglage de l’humidité',
    etatMesure: 'son état : mesure en cours ou finie',
    mesures: 'le réglage des mesures',
    lanceMesure: 'lance une mesure',
    donnees: 'les mesures : pression, température, humidité',
    etalonnage: 'l’étalonnage fait en usine',
    broches: 'l’état de ses broches, dont les boutons de la croix',
    directionBroches: 'le sens de ses broches',
    tiragesBroches: 'les résistances de tirage de ses broches',
    etatPret: 'son état : mesure prête ou non',
    distance: 'la distance mesurée',
    marcheArret: 'le départ et l’arrêt des mesures',
    etat: 'son état',
    rotation: 'la rotation',
    acceleration: 'l’accélération',
    temperature: 'la température',
    champ: 'le champ magnétique',
    tension: 'la tension de la batterie',
    charge: 'la charge de la batterie',
    drapeaux: 'les indicateurs de la batterie',
    version: 'la version de son firmware',
    configuration: 'la configuration de la carte',
    erreur: 'son code d’erreur',
  },
  pontDaplink: 'pont DAPLink',

  // The view of the exchanges (analyseur/).
  vues: 'Vue de l’analyseur',
  vueEchanges: 'I²C',
  vueSerie: 'Série',
  vueLibre: 'Réglage libre',
  liste: 'Échanges I2C',
  vide: 'Lancer le programme avec Essayer : ses échanges s’affichent ici.',
  videEnCours: 'Aucun échange I²C pour l’instant.',
  videFini: 'Aucun échange I²C pendant ce programme.',
  videLigne: (ligne) => `Aucun échange I²C pendant la ligne ${ligne}.`,
  ligneNonReperee: (ligne) =>
    `La fin de la ligne ${ligne} n’a pas été vue : ses échanges ne sont pas repérés.`,
  simule:
    'Échanges du programme avec un capteur simulé. Schéma dessiné à partir des octets, ce n’est pas une mesure.',
  choisir: 'Choisir un échange pour voir ses octets.',
  numero: (n) => `${n}`,
  fois: (n) => `× ${n}`,
  aucunOctet: 'aucun octet',
  premiersOctets: (debut, total) => `${debut} … (${total} octets en tout)`,
  adressesPresentes: 'Adresses qui répondent',

  // The boxes of an exchange (bus/bits.mjs): start, stop, the direction after an address, and
  // the last byte of a reading.
  cases: { debut: 'D', arret: 'A', ecriture: 'É', lecture: 'L', fin: 'fin' },
  // The box of a serial character that has no glyph of its own.
  caracteres: { ' ': 'espace', '\r': '\\r', '\n': '\\n', '\t': '\\t' },

  // What shows an exchange or a message bit by bit (analyseur/Signal.jsx).
  // Those that say « échange » are replaced by those of serie, for the messages.
  signal: {
    titre: (numero) => `Échange ${numero}`,
    octets: 'Octets de l’échange',
    debut: 'début',
    arret: 'arrêt',
    acquitte: 'acquitté',
    envoye: (octet) => `envoyé ${octet}`,
    legende: 'D : début · A : arrêt · ✓ : octet acquitté · ✗ : non acquitté',
    legendeAdresse: 'Octet d’adresse envoyé = adresse × 2 + sens (É, écrire : 0 ; L, lire : 1).',
    choisir: 'Choisir un octet pour voir ses bits.',
    enBits: (octet) => `${octet} en bits, dans l’ordre d’envoi`,
    calcul: (adresse, sens, octet) => `${adresse} × 2 + ${sens} = ${octet}`,
    bit: (rang, valeur) => `bit ${rang} : ${valeur}`,
    accuse: 'accusé',
    accusant: (valeur) => `accusé : ${valeur}`,
    accuseDonne: 'Accusé à 0 : l’octet est bien reçu.',
    accuseAbsent: 'Accusé à 1 : personne n’a confirmé la réception.',
    accuseFin: 'Accusé à 1 : la carte ne demande plus d’octet. Fin normale de la lecture.',
    lu: 'Un bit se lit sur SDA quand SCL est à 1.',
    debutDit: 'D, début : SDA descend pendant que SCL est à 1.',
    arretDit: 'A, arrêt : SDA monte pendant que SCL est à 1.',
    scl: 'SCL (horloge)',
    sda: 'SDA (données)',
    traceMesure: 'Signal mesuré sur les lignes SCL et SDA',
    traceSchema: 'Schéma des lignes SCL et SDA',
    schema: 'Schéma dessiné à partir des octets, ce n’est pas une mesure.',
    mesureSans: 'Signal mesuré sur la carte',
    mesure: (duree) => `Signal mesuré sur la carte · durée de l’échange : ${duree}`,
    tronque: (dessines, total) =>
      `Seuls les ${dessines} premiers octets sont dessinés (${total} en tout).`,
  },

  // The observation of a line (analyseur/Observation.jsx, code/observee.mjs).
  observer: (ligne) => `Essayer et observer la ligne ${ligne}`,
  observerUneLigne: 'Essayer et observer une ligne',
  ligneVisee: (ligne) => `Ligne ${ligne} :`,
  ligneObservee: 'Ligne observée',
  pendantLigne: (ligne) => `pendant la ligne ${ligne}`,
  aPartirDeLigne: (ligne) => `à partir de la ligne ${ligne}`,
  // With the words of the button that opens an example (textes/fr.mjs, exempleOuvrir).
  exempleAObserver:
    'Choisir «\u00a0Ouvrir dans un nouveau projet\u00a0» pour observer une ligne de l’exemple.',
  seulementMain: 'Seules les lignes de main.py s’observent.',
  aucuneInstruction: 'Aucune instruction à observer à partir de cette ligne.',
  observerAide:
    'Placer le curseur sur une ligne de main.py, puis observer : ses échanges s’affichent ici.',
  // sansFin: the end of the line was not seen.
  mesure: (ligne, passage, n, sansFin) =>
    `${mesuree(ligne, passage, sansFin)} · ${n} échange${n > 1 ? 's' : ''}`,
  // The step by step in the simulator (analyseur/PasAPas.jsx).
  pasAPas: 'Pas à pas',
  etapeSuivante: 'Étape suivante',
  continuer: 'Continuer',
  mettreEnPause: 'Mettre en pause',
  prochaineLigne: (ligne) => `Prochaine ligne : ${ligne}`,
  programmeAvance: 'Le programme avance jusqu’à la prochaine ligne…',
  pauseDemandee: 'Pause à la fin de la ligne en cours…',
  programmeChange: 'Le programme a changé : l’affichage suit la version lancée.',
  pasRefus: {
    marques:
      'Le pas à pas n’a pas pu lire ce programme. L’essayer pour voir s’il contient une erreur.',
    nom: () => TEXTES_BUS.problemes.nom(),
  },
  variables: 'Variables',
  aucuneVariable: 'Aucune variable pour l’instant.',
  dansFonction:
    'Dans la fonction : seulement les variables qu’un «\u00a0=\u00a0» vient de changer.',
  changee: 'changée',
  autresVariables: (n) => `… et ${n} autre${n > 1 ? 's' : ''}.`,
  // The end of a step by step.
  finProgramme: 'Fin du programme',
  finErreur: 'Programme arrêté par une erreur',
  echangesLignes: (lignes) =>
    lignes.length === 1
      ? `Échanges de la ligne ${lignes[0]}`
      : `Échanges des lignes ${lignes.slice(0, -1).join(', ')} et ${lignes.at(-1)}`,
  echangesDepuis: 'Échanges depuis l’arrêt précédent',
  ligneEchange: (ligne) => `ligne ${ligne}`,
  aucunEchangeEtape: 'Aucun échange I²C à cette étape.',
  // tronques: some before them are not kept.
  nombreEchanges: (n, tronques) =>
    tronques ? `les ${n} derniers échanges` : `${n} échange${n > 1 ? 's' : ''}`,

  // What the observed line put in its variables (analyseur/Valeurs.jsx).
  valeurApres: (ligne, passage) => `Après la ligne ${ligne} (${rang(passage)} passage) :`,
  derniereValeur: (passage) => `Dernière valeur (${rang(passage)} passage) :`,
  sansVariable: (ligne) =>
    `La ligne ${ligne} ne range rien dans une variable simple : aucune valeur à montrer.`,
  valeurNonLue: (ligne) => `La valeur rangée par la ligne ${ligne} ne peut pas être montrée.`,
  valeurs: 'Valeurs de la ligne observée',
  finNonVue:
    'La fin de la ligne n’a pas été vue : des échanges des lignes suivantes peuvent s’y trouver.',
  finDeLecture: 'Fin normale de la lecture',
  illisible: 'Signal trop rapide ou incomplet : octets non affichés.',
  coupee: 'La capture s’arrête au milieu d’un échange.',
  problemes: PROBLEMES,

  // Who sends to whom, and what, in a few words.
  carte: 'carte',
  ordinateur: 'ordinateur',
  tousLesAppareils: 'toutes les adresses',
  acteurs: (de, vers) => `${de} → ${vers}`,
  entre: (de, autres) => `${de} ↔ ${autres.join(', ')}`,
  octets,
  registre: (numero) => `registre ${numero}`,
  presence: 'présence',
  reponses: (n) => `${n} réponse${n > 1 ? 's' : ''}`,
  sansReponse: 'sans réponse',
  nonAcquitte: 'non acquitté',
  sansFin: 'sans fin',
  douteux: 'décodage douteux',

  // A chip that the dictionary names, or only its address.
  puce: (article, nom, adresse) => `${article}${nom} (${adresse})`,
  adresse: (adresse) => `l’adresse ${adresse}`,
  de: (qui) => (qui.startsWith('le ') ? `du ${qui.slice(3)}` : `de ${qui}`),
  dans: (qui) => (qui.startsWith('l’adresse') ? `à ${qui}` : `dans ${qui}`),
  au: (qui) => (qui.startsWith('le ') ? `au ${qui.slice(3)}` : `à ${qui}`),

  // The sentences. qui: puce() or adresse(). valeurs: the bytes, or their count.
  // What the board does, one step after the other.
  enOrdre: (gestes) => `La carte ${gestes.join(', puis ')}.`,
  gesteLit(n, qui) {
    return `lit ${octets(n)} ${this.dans(qui)}`;
  },
  gesteEcrit(valeurs, qui) {
    return `écrit ${valeurs} ${this.dans(qui)}`;
  },
  gesteVerifie: (qui) => `vérifie que ${qui} répond`,
  litRegistre(n, qui, registre, texte) {
    return texte
      ? `La carte lit ${octets(n)} ${this.dans(qui)} : ${texte} (registre ${registre}).`
      : `La carte lit ${octets(n)} dans le registre ${registre} ${this.de(qui)}.`;
  },
  litCommande(n, qui, commande, texte) {
    return texte
      ? `La carte lit ${octets(n)} ${this.dans(qui)} : ${texte} (commande ${commande}).`
      : `La carte lit ${octets(n)} en réponse à la commande ${commande} ${this.de(qui)}.`;
  },
  ecritPuisLit(valeurs, n, qui) {
    return `La carte écrit ${valeurs} ${this.dans(qui)}, puis lit ${octets(n)}.`;
  },
  ecritRegistre(valeurs, qui, registre, texte) {
    return texte
      ? `La carte écrit ${valeurs} ${this.dans(qui)} : ${texte} (registre ${registre}).`
      : `La carte écrit ${valeurs} dans le registre ${registre} ${this.de(qui)}.`;
  },
  designe(qui, registre, texte) {
    return `La carte désigne le registre ${registre} ${this.de(qui)}${sujet(texte)}.`;
  },
  commande(qui, commande, valeurs, texte) {
    const avec = valeurs ? ` avec ${valeurs}` : '';
    return `La carte envoie la commande ${commande} ${this.au(qui)}${avec}${sujet(texte)}.`;
  },
  personne: (adresse) =>
    `Personne ne répond à l’adresse ${adresse}. Vérifier l’adresse et le câblage.`,
  personneSimule: (adresse) =>
    `Personne ne répond à l’adresse ${adresse} : aucun appareil n’est branché dans le simulateur à cette adresse.`,
  octetRefuse: (octet, qui) =>
    `L’octet ${octet}, envoyé ${TEXTES_BUS.au(qui)}, n’a pas été acquitté.`,
  adresseRefusee: (adresse) =>
    `L’adresse ${adresse} a été acquittée puis refusée dans le même échange.`,
  coupe: (quis) => `L’échange avec ${enumerer(quis)} n’a pas de fin dans ce qui a été enregistré.`,
  balayage: (adresses) => {
    const qui = adresses.length
      ? `${enumerer(adresses)} répond${adresses.length > 1 ? 'ent' : ''}`
      : 'personne ne répond';
    return `La carte cherche qui est là : ${qui}.`;
  },

  // A serial message. contenu: texte(), pasUnTexte() or nothing.
  serie: {
    ...OBSERVATION,
    // The observation of a line on the board (analyseur/Observation.jsx).
    observerAide:
      'Placer le curseur sur une ligne de main.py, puis observer : les caractères que la carte envoie à l’ordinateur pendant cette ligne s’affichent ici.',
    mesure: (ligne, passage, n, sansFin) =>
      `${mesuree(ligne, passage, sansFin)} · ${n} message${n > 1 ? 's' : ''}`,
    coupee: 'La capture s’arrête au milieu d’un message.',
    // Nothing tells where the next byte starts.
    apresDouteux:
      'La liste s’arrête à un décodage douteux : la suite de la voie série n’a pas été lue.',
    problemes: {
      ...PROBLEMES,
      // Another UART of the board is not observed.
      vide: (ligne) => `Aucun message de la carte vers l’ordinateur pendant la ligne ${ligne}.`,
      'vide-debut': (ligne, ms) =>
        `Aucun message de la carte vers l’ordinateur au début de la ligne ${ligne} : la capture s’arrête après ${ms} ms.`,
    },
    // The view of the messages (analyseur/VueSerie.jsx), as the strings of the exchanges.
    liste: 'Messages de la voie série',
    simule:
      'Messages du programme simulé. Schéma dessiné à partir des octets, ce n’est pas une mesure.',
    vide: 'Lancer le programme avec Essayer : ses messages s’affichent ici.',
    videEnCours: 'Aucun message pour l’instant.',
    videFini: 'Aucun message pendant ce programme.',
    videLigne: (ligne) => `Aucun message pendant la ligne ${ligne}.`,
    ligneNonReperee: (ligne) =>
      `La fin de la ligne ${ligne} n’a pas été vue : ses messages ne sont pas repérés.`,
    finNonVue:
      'La fin de la ligne n’a pas été vue : des messages des lignes suivantes peuvent s’y trouver.',
    choisir: 'Choisir un message pour voir ses caractères.',
    titre: (numero) => `Message ${numero}`,
    // A step by step goes on while this view shows.
    pasArrete: (ligne) => `Pas à pas en cours : le programme est arrêté avant la ligne ${ligne}.`,
    pasAvance: 'Pas à pas en cours : le programme avance.',
    revenirAuPas: 'Revenir au pas à pas',
    signal: {
      octets: 'Caractères du message',
      choisir: 'Choisir un caractère pour voir ses bits.',
      enBits: (octet) => `${octet} en bits, dans l’ordre d’envoi`,
      depart: 'départ',
      arret: 'arrêt',
      departDit: (valeur) => `bit de départ : ${valeur}`,
      arretDit: (valeur) => `bit d’arrêt : ${valeur}`,
      pasUnCaractere: 'pas un caractère',
      cadre: 'Chaque octet part avec un bit de départ à 0 et finit par un bit d’arrêt à 1.',
      ordre: 'Les bits partent du plus faible (0) au plus fort (7) : c’est l’inverse de l’I²C.',
      accord:
        'Pas d’horloge : la carte et l’ordinateur se sont mis d’accord sur 115\u202f200 bits par seconde.',
      tx: 'TX (carte vers ordinateur)',
      traceMesure: 'Signal mesuré sur la ligne TX',
      traceSchema: 'Schéma de la ligne TX',
      mesure: (duree) => `Signal mesuré sur la carte · durée du message : ${duree}`,
    },

    // The line of the list of an empty message.
    videCourt: 'ligne vide',
    espaces: (n) => `${n} espace${n > 1 ? 's' : ''}`,
    // A long message of the simulator, cut: what its line and its sentence say.
    suiteCourte: 'suite au message suivant',
    suite: (n, contenu) =>
      `La carte envoie ${octets(n)} : ${contenu}. Ce message est long : la suite est dans le message suivant.`,
    // Isolated (U+2068, U+2069): a text read from right to left does not move the sentence.
    texte: (texte) => `le texte «\u00a0\u2068${texte}\u2069\u00a0»`,
    // valeurs: the bytes, or '' when there are too many.
    pasUnTexte: (n, valeurs) =>
      (n > 1 ? 'des octets qui ne forment pas un texte' : 'un octet qui n’est pas un texte') +
      (valeurs && ` (${valeurs})`),
    envoie: (n, contenu, fin) =>
      `La carte envoie ${octets(n)} : ${contenu}, ${fin ? `puis la fin de ligne (${fin})` : 'sans fin de ligne'}.`,
    ligneVide: (n, fin) =>
      `La carte envoie ${octets(n)} : une ligne vide, avec la fin de ligne (${fin}).`,
    coupe: (n, contenu) =>
      `La carte envoie au moins ${octets(n)}${contenu && ` : ${contenu}`}. La fin du message n’a pas été enregistrée.`,
  },
};
