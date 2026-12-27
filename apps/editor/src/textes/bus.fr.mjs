// The strings of the I2C, SPI and Jacdac exchanges and of the serial messages (src/bus/), in French.

// 1er, 2e...
const rang = (n) => (n === 1 ? '1er' : `${n}e`);
const octets = (n) => `${n} octet${n > 1 ? 's' : ''}`;
const enumerer = (mots) =>
  mots.length > 1 ? `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}` : mots[0];
const majuscule = (texte) => texte[0].toUpperCase() + texte.slice(1);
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
    `Aucun échange sur le bus I²C interne au début de la ligne ${ligne} : la capture s’arrête après ${Math.round(ms)} ms. ${QWIIC}`,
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

// Why a line that uses a Jacdac module may put nothing on the wire.
const RIEN_SUR_LE_FIL =
  'Certains appels n’envoient rien : was_pressed() lit un appui déjà reçu, et une mesure de moins de 50 ms est réutilisée.';

// The same, once the line of the board has run. The words in English are those that the library
// prints. First what there is to do.
const RIEN_DEMANDE =
  'Si la Console dit «\u00a0not on the Jacdac bus\u00a0», vérifier le branchement du module. Sinon, c’est normal pour une ligne sans module, un appui ou un geste déjà reçu, un identifiant déjà connu ou une mesure prise il y a moins de 50 ms.';

// What the SPI view of the simulator does not show.
const SPI_SEUL =
  'Seul SPI(2), le SPI du connecteur (P13 à P16), est montré ici : ni l’écran ni SPI(1).';

const dixiemes = (ms) => ms.toFixed(1).replace('.', ',').replace(',0', '');

// The capture of the SPI bus of the board is not sure.
const SPI_PAS_SUR = () =>
  'La capture n’est pas sûre : rien n’est montré. Observer de nouveau la ligne.';

// The clock of SPI(2) is set too fast to be seen: without a change of MISO or MOSI, as for a
// reading, an exchange leaves no trace.
const SPI_TROP_VITE =
  'L’horloge est réglée trop vite pour cette capture : un échange peut passer sans être vu. Essayer avec baudrate=1_000_000.';

// What is said of an observation on any bus.
const OBSERVATION = {
  // True before the line as during it: the board says nothing until its end.
  // question: the program has an input(), and nothing tells whether it waits there.
  attente: (ligne, question = false) =>
    `En attente de la fin de la ligne ${ligne}.${question ? ' Si le programme attend une réponse, la taper dans la Console.' : ''}`,
  memoireApres:
    'Le programme a manqué de mémoire. L’observation en utilise une partie : le relancer avec «\u00a0Essayer\u00a0».',
};

const INCOMPLETE = 'La liste peut être incomplète : la mémoire de capture était pleine.';

export const TEXTES_BUS = {
  ...OBSERVATION,
  incomplete: INCOMPLETE,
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
  vueJacdac: 'Jacdac',
  vueSpi: 'SPI',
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
    'Dans une fonction\u00a0: seules les variables que la ligne a modifiées par «\u00a0=\u00a0».',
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

  // An exchange of the SPI bus: a byte goes each way at the same time. contenu: tousA(),
  // serie.texte(), serie.pasUnTexte() or serie.espaces().
  spi: {
    module: 'module',
    resume: (n) => `${octets(n)} dans chaque sens`,
    envoie: (n, contenu) => `La carte envoie ${octets(n)} : ${contenu}.`,
    tousA: (valeur) => `tous à ${valeur}`,
    recoit: (n, contenu) => `En même temps, elle en reçoit ${n} : ${contenu}.`,
    memes: (n) =>
      `En même temps, elle en reçoit ${n} : ${n > 1 ? 'les mêmes' : 'le même'}. C’est le cas quand un fil relie P14 et P15.`,
    // Nothing tells a module that is silent from a line that nothing holds.
    muet: (n, valeur) =>
      `En même temps, elle en reçoit ${n}. Tous les octets reçus valent ${valeur} : le module ne répond peut-être pas, ou rien n’est branché.`,
    coupe: (n, envoye, recu) =>
      `La carte envoie au moins ${octets(n)} : ${envoye}. En même temps, elle en reçoit au moins ${n} : ${recu}. La fin de l’échange n’a pas été enregistrée.`,
    coupeSansOctet: 'La fin de l’échange n’a pas été enregistrée : aucun octet entier n’a été vu.',
    sansSelection: 'Signal de sélection non vu sur P16.',
    // In the simulator, which knows P16. Its long exchanges are cut, and that of a selection
    // that is not released is shown as it is.
    // Another pin may select a module: the page knows P16 only.
    nonSelectionne: 'P16 n’est pas à 0 : un module dont la sélection est sur P16 n’écoute pas.',
    // Without the wire, nothing drives MISO there.
    sansFil:
      'Aucun module SPI n’est simulé : sans le fil entre P14 et P15, la carte ne reçoit que des zéros.',
    reprise: 'C’est la suite de l’échange précédent.',
    suiteCourte: (n) => `${octets(n)}, suite au suivant`,
    suite: 'L’échange est long : la suite est dans le suivant.',
    tenueCourte: (n) => `${octets(n)}, P16 encore à 0`,
    tenue:
      'L’échange n’est pas terminé : le programme n’a pas encore remis P16 à 1 (par exemple avec cs.on()).',
    // The same, once the program is over.
    restee:
      'L’échange n’a pas été terminé : le programme s’est arrêté sans remettre P16 à 1 (par exemple avec cs.on()).',
    // The observation of a line on the board (analyseur/direObservation.mjs).
    ...OBSERVATION,
    observerAide:
      'Placer le curseur sur une ligne de main.py, puis observer : les octets que la carte échange avec SPI(2) (P13 à P16) pendant cette ligne s’affichent ici. L’écran et SPI(1) ne sont pas observés.',
    mesure: (ligne, passage, n, sansFin) => TEXTES_BUS.mesure(ligne, passage, n, sansFin),
    // ms: how long the capture lasted. The exchanges listed may well be all those of the line,
    // and nothing tells whether there was another one after it, even after an error.
    incomplete: (ms) =>
      `La mémoire de capture était pleine au bout de ${dixiemes(ms)} ms : s’il y a eu un autre échange ensuite, il n’est pas dans la liste.`,
    get coupee() {
      return TEXTES_BUS.coupee;
    },
    problemes: {
      ...PROBLEMES,
      // The selection alone is no exchange. Another pin than P13 to P15 is not seen.
      vide: (ligne) =>
        `Aucun échange sur SPI(2) pendant la ligne ${ligne} : aucun coup d’horloge sur P13. Vérifier que la ligne échange des octets avec SPI(2), sur P13 à P15, par exemple avec spi.write(). cs.off() seul n’en échange aucun.`,
      'vide-debut': (ligne, ms) =>
        `Aucun échange sur SPI(2) pendant les ${dixiemes(ms)} premières ms de la ligne ${ligne} : la capture ne va pas plus loin, sa mémoire est pleine.`,
      // The error may have come long after the capture: nothing is said of what followed it.
      'vide-debut-erreur': (ligne, ms) =>
        `La ligne ${ligne} s’est arrêtée sur une erreur, écrite dans la Console. Aucun échange sur SPI(2) n’a été vu pendant les ${dixiemes(ms)} premières ms : commencer par corriger cette erreur.`,
      'vide-rapide': (ligne) =>
        `Aucun échange sur SPI(2) vu pendant la ligne ${ligne}. ${SPI_TROP_VITE}`,
      'vide-debut-rapide': (ligne, ms) =>
        `Aucun échange sur SPI(2) vu pendant les ${dixiemes(ms)} premières ms de la ligne ${ligne}. ${SPI_TROP_VITE}`,
      points: SPI_PAS_SUR,
      dma: SPI_PAS_SUR,
      reglage: SPI_PAS_SUR,
    },
    // Why a doubtful exchange gives no byte, by its raison (bus/spi.mjs).
    raisons: {
      // Also when the two readings of the setting, at the start and at the end, differ.
      reglage:
        'Réglage du SPI non connu (SPI fermé, réglage changé pendant la capture, ou SoftSPI) : le signal est montré, sans les octets.',
      rapide: 'Horloge trop rapide pour cette capture : essayer avec baudrate=1_000_000.',
      bits: 'Signal incomplet : le nombre de bits n’est pas un multiple de 8, aucun octet n’est affiché.',
      signal:
        'Signal irrégulier : l’horloge ne suit pas le réglage du SPI, aucun octet n’est affiché.',
    },
    // The view of the exchanges (analyseur/VueSpi.jsx), as the strings of the messages.
    liste: 'Échanges SPI',
    simule: 'SPI(2) simulé. Schéma dessiné, ce n’est pas une mesure.',
    vide: `Lancer le programme avec Essayer : ses échanges SPI s’affichent ici. ${SPI_SEUL}`,
    videEnCours: `Aucun échange sur SPI(2) pour l’instant. ${SPI_SEUL}`,
    videFini: `Aucun échange sur SPI(2) pendant ce programme. ${SPI_SEUL}`,
    videLigne: (ligne) => `Aucun échange sur SPI(2) pendant la ligne ${ligne}. ${SPI_SEUL}`,
    ligneNonReperee: (ligne) => TEXTES_BUS.ligneNonReperee(ligne),
    get finNonVue() {
      return TEXTES_BUS.finNonVue;
    },
    choisir: 'Choisir un échange pour voir ses octets.',
    titre: (numero) => `Échange ${numero}`,
    // The wire of the simulated board.
    fil: 'Fil entre P14 et P15',
    filAide: 'Avec ce fil, la carte reçoit ce qu’elle envoie.',
    // The four lines and the two rows of bytes. A wire has its name and its way.
    signal: {
      octets: 'Octets envoyés et reçus',
      choisir: 'Choisir un octet pour voir ses bits.',
      dit: (envoye, recu) => `envoyé ${envoye}, reçu ${recu}`,
      envoyeEnBits: (octet) => `${octet} envoyé, en bits, dans l’ordre de passage`,
      recuEnBits: (octet) => `${octet} reçu, en bits, dans l’ordre de passage`,
      bitEnvoye: (rang, valeur) => `bit ${rang} envoyé : ${valeur}`,
      bitRecu: (rang, valeur) => `bit ${rang} reçu : ${valeur}`,
      sens: 'Envoyé : sur MOSI, de la carte vers le module. Reçu : sur MISO, du module vers la carte.',
      ensemble: 'À chaque coup d’horloge sur SCK, un bit part et un bit arrive en même temps.',
      selection: 'CS à 0 : le module est sélectionné.',
      ordre: (msb) => `Le bit de poids ${msb ? 'fort (7)' : 'faible (0)'} passe en premier.`,
      // A simulated exchange has no settings.
      sansReglage:
        'Schéma avec le réglage de départ du SPI (mode 0, bit 7 en premier) : le simulateur ne tient pas compte de celui du programme.',
      traceMesure: 'Signal mesuré sur les lignes CS, SCK, MOSI et MISO',
      traceSchema: 'Schéma des lignes CS, SCK, MOSI et MISO',
      mesure: (duree) => `Signal mesuré sur la carte · durée de l’échange : ${duree}`,
      cs: 'CS (sélection)',
      sck: 'SCK (horloge)',
      mosi: 'MOSI (carte vers module)',
      miso: 'MISO (module vers carte)',
      envoye: 'Envoyé',
      recu: 'Reçu',
    },
  },

  // A serial message. contenu: texte(), pasUnTexte() or nothing.
  serie: {
    ...OBSERVATION,
    incomplete: INCOMPLETE,
    // The observation of a line on the board (analyseur/direObservation.mjs).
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
        `Aucun message de la carte vers l’ordinateur au début de la ligne ${ligne} : la capture s’arrête après ${Math.round(ms)} ms.`,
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

  // The exchanges of the Jacdac line. qui: service() or module().
  jacdac: {
    // Of the dictionary (src/bus/servicesJacdac.mjs): the article and the name of a service.
    services: {
      controle: ['le ', 'service de contrôle'],
      accelerometre: ['l’', 'accéléromètre'],
      temperature: ['le ', 'capteur de température'],
      humidite: ['le ', 'capteur d’humidité'],
      vibreur: ['le ', 'vibreur'],
      bouton: ['le ', 'bouton'],
      lumiere: ['le ', 'capteur de lumière'],
      lumiereReflechie: ['le ', 'capteur de lumière réfléchie'],
      aimant: ['le ', 'capteur magnétique'],
      humiditeDuSol: ['le ', 'capteur d’humidité du sol'],
      alimentation: ['le ', 'module d’alimentation'],
      relais: ['le ', 'relais'],
      led: ['l’', 'éclairage à LED'],
      ruban: ['le ', 'ruban de LED'],
      codeur: ['le ', 'bouton rotatif'],
      servo: ['le ', 'servomoteur'],
      potentiometre: ['le ', 'potentiomètre'],
      distance: ['le ', 'capteur de distance'],
    },
    registres: {
      mesure: 'sa mesure',
      etat: 'son état',
      mode: 'son mode',
      produit: 'son identifiant de produit',
      pression: 'sa pression',
      position: 'sa position',
      luminosite: 'sa luminosité',
      leds: 'ses LED',
      courant: 'son courant maximal',
      nombreDeLed: 'son nombre de LED',
      moteur: 'son moteur',
      angle: 'son angle',
    },
    evenements: {
      etat: 'un changement d’état',
      appui: 'un appui',
      relachement: 'un relâchement',
      appuiMaintenu: 'un appui maintenu',
      aimantLa: 'l’arrivée d’un aimant',
      aimantParti: 'le départ d’un aimant',
      inclinaison: 'une inclinaison',
      retournement: 'un retournement',
      chute: 'une chute libre',
      secousse: 'une secousse',
      force: (g) => `une force de ${g} g`,
    },
    // The values that are words, by their number.
    mots: {
      etats: { 0: 'prêt', 1: 'en préparation', 2: 'en étalonnage', 3: 'en veille' },
      veille: { 0: 'en veille', 1: 'en mesure' },
      actif: { 0: 'désactivé', 1: 'activé' },
      alimentation: {
        0: 'sortie coupée',
        1: 'sortie alimentée',
        2: 'surcharge',
        3: 'un autre module alimente déjà',
      },
    },
    code: (n) => `code ${n}`,
    couleurs: (n) => `${n} couleur${n > 1 ? 's' : ''}`,
    crans: (n) => `${n} cran${Math.abs(n) > 1 ? 's' : ''}`,
    axes: 'Ces axes sont ceux du module : ceux du programme peuvent être différents.',
    pole: 'Le signe indique le pôle de l’aimant : le programme reçoit la valeur sans signe.',
    // The commands.
    demandeServices: 'une demande d’annonce',
    identification: 'l’ordre de se signaler',
    vibration: (ms, force) => `une vibration de ${ms} ms à ${force}`,
    finVibration: 'l’arrêt de la vibration',
    affichage(n) {
      return `l’affichage de ${this.couleurs(n)}`;
    },
    programme: 'un programme lumineux',

    // Who sends to whom. id: the first four digits of the identifier of a module.
    module: (id) => `module ${id}`,
    service: (article, nom, id) => `${article}${nom} (module ${id})`,
    tous: 'tous',
    // The sentences. quoi: the register, in words or by its number.
    registre: (numero) => `le registre ${numero}`,
    commande: (numero) => `commande ${numero}`,
    evenement: (numero) => `l’événement ${numero}`,
    duService: (quoi, index) => `${quoi} du service ${index}`,
    mot: (texte) => `«\u00a0${texte}\u00a0»`,
    demande: (qui, quoi) => `La carte demande ${quoi} ${TEXTES_BUS.au(qui)}.`,
    // More than one: the module gave the register again in the same frame.
    repond: (valeurs) => `Le module répond ${valeurs.join(', puis ')}.`,
    reponseNonVue: 'La réponse du module n’a pas été vue.',
    pasDeReponse: 'Le module ne répond pas.',
    regle: (qui, quoi, valeur) => `La carte règle ${qui} : ${quoi}, ${valeur}.`,
    accuse: 'Le module accuse réception.',
    accuseNonVu: 'L’accusé de réception du module n’a pas été vu.',
    pasDAccuse: 'Le module n’accuse pas réception.',
    sansAccuse: 'sans accusé',
    envoieCommande: (qui, quoi, valeurs) =>
      `La carte envoie une commande ${TEXTES_BUS.au(qui)} : ${quoi}${valeurs && `, ${valeurs}`}.`,
    paquets: (n) => `${n} paquets`,
    envoiePaquets: (qui, paquets) => `La carte envoie ${paquets} ${TEXTES_BUS.au(qui)}.`,
    annonceDe: (qui, quoi, valeur) =>
      `${majuscule(qui)} annonce ${quoi}${valeur ? ` : ${valeur}` : ''}.`,
    // What goes on the line beside the exchanges of the board.
    annonce: 'annonce',
    presence: (qui, services) =>
      `${majuscule(qui)} annonce sa présence et ses services : ${enumerer(services)}.`,
    presenceSansService:
      'Annonce sans service, comme celle que la carte envoie toutes les demi-secondes.',
    diffusion: 'diffusion',
    appel: 'Demande à tous les modules d’annoncer leur présence.',
    message: (service, commande) =>
      `Message à tous les modules qui ont ce service : ${service}${commande && ` (commande ${commande})`}.`,
    isolee: 'trame isolée',
    // Its question may be before the capture, or have had its reply already (asked twice).
    sansDemande: (qui) =>
      `${majuscule(qui)} envoie une trame qui ne répond à aucune demande encore en attente dans ce qui a été vu.`,
    // The boxes of a frame (bus/bits.mjs).
    cases: {
      controle: 'contrôle (CRC)',
      taille: 'taille',
      drapeaux: 'drapeaux',
      module: 'module',
      service: 'service',
      commande: 'commande',
      valeur: 'valeur',
      remplissage: 'remplissage',
      octet: 'octet',
    },

    // The view of the exchanges (analyseur/VueJacdac.jsx), as the strings of the messages.
    liste: 'Échanges Jacdac',
    simule:
      'Échanges du programme avec des modules Jacdac simulés. Schéma dessiné à partir des octets, ce n’est pas une mesure.',
    vide: 'Lancer le programme avec Essayer : ses échanges avec les modules Jacdac s’affichent ici.',
    videEnCours: 'Aucun échange avec un module Jacdac pour l’instant.',
    videFini: `Aucun échange avec un module Jacdac pendant ce programme. ${RIEN_SUR_LE_FIL}`,
    videLigne: (ligne) =>
      `Aucun échange avec un module Jacdac pendant la ligne ${ligne}. ${RIEN_SUR_LE_FIL}`,
    ligneNonReperee: (ligne) => TEXTES_BUS.ligneNonReperee(ligne),
    get finNonVue() {
      return TEXTES_BUS.finNonVue;
    },
    // The observation of a line on the board (analyseur/direObservation.mjs).
    ...OBSERVATION,
    observerAide:
      'Placer le curseur sur une ligne de main.py, puis observer : ses échanges avec les modules Jacdac s’affichent ici.',
    mesure: (...mesure) => TEXTES_BUS.mesure(...mesure),
    problemes: {
      ...PROBLEMES,
      vide: (ligne) => `Rien n’a circulé pour la ligne ${ligne}. ${RIEN_DEMANDE}`,
      'vide-evenement': (ligne) =>
        `La carte n’a rien demandé aux modules pendant la ligne ${ligne}. ${RIEN_DEMANDE}`,
      'vide-douteux': (ligne) =>
        `Aucune demande lisible de la carte pendant la ligne ${ligne}. Recommencer l’observation.`,
      // Not seen, but a frame that is wrong or cut may be one.
      'vide-debut': (ligne, ms) =>
        `Aucune demande vue pour la ligne ${ligne} : la capture s’arrête après ${dixiemes(ms)} ms, une demande a pu partir ensuite.`,
    },
    // With a doubtful frame, wherever it is.
    apresDouteux:
      'Au moins une trame est illisible, de la carte ou d’un module : elle est dans le trafic de fond.',
    // With a capture that filled the memory. duree: that of the capture; ligneMs: that of the
    // line, null when it is not known.
    duree: dixiemes,
    pleine: (duree, ligneMs = null) =>
      ligneMs
        ? `La ligne a duré au moins ${ligneMs} ms et la capture s’arrête après ${duree} ms : la suite n’est pas montrée.`
        : `La capture s’arrête après ${duree} ms : si la ligne a duré plus longtemps, la suite n’est pas montrée.`,
    sansReponse: (duree) =>
      `La capture s’arrête après ${duree} ms sans la réponse attendue. Si elle s’est perdue, la carte la redemande 30 ms plus tard : le module n’est pas forcément en panne.`,
    // The same at the second passage, the last one that is captured.
    observerDeNouveau: 'Observer de nouveau la ligne pour voir la réponse.',
    enBoucle:
      'Le premier appel prépare souvent le module. Dans une boucle, le deuxième passage est souvent plus complet.',
    // Without any request seen: the line may not be about a module.
    enBoucleSiModule:
      'Si la ligne interroge un module, le deuxième passage dans une boucle est souvent plus complet.',
    enErreur: 'La ligne s’est arrêtée sur une erreur, écrite dans la Console.',
    choisir: 'Choisir un échange pour voir ses trames.',
    illisible: 'Trame illisible : ses octets sont donnés tels quels, sans valeur.',
    titre: (numero) => `Échange ${numero}`,
    // The background frames, under the list.
    fond: {
      titre: (n) => `Trafic de fond : ${n ? `${n} trame${n > 1 ? 's' : ''}` : 'aucune trame'}`,
      liste: 'Trames du trafic de fond',
      vide: 'Aucune trame.',
      choisir: 'Choisir une trame pour voir ses octets.',
      trame: (numero) => `Trame de fond ${numero}`,
    },
    // What shows an exchange bit by bit (analyseur/BusJacdac.jsx).
    signal: {
      data: 'DATA',
      octets: 'Contenu des trames',
      choisir: 'Choisir une case pour voir ses bits.',
      // By the genre of the exchange: its first frame, then the one that answers it.
      trames: {
        lecture: ['Question', 'Réponse'],
        ecriture: ['Écriture', 'Accusé'],
        commande: ['Commande', 'Accusé'],
        evenement: ['Événement'],
        fond: ['Trame'],
      },
      dit: {
        controle:
          'Contrôle (CRC) : un nombre calculé à partir des autres octets. S’il est faux, la trame est abîmée.',
        taille:
          'Taille : combien d’octets suivent, pour les paquets au début de la trame, pour la valeur au début d’un paquet.',
        drapeaux:
          'Drapeaux : ils disent si la trame est une demande, si elle attend un accusé, si elle va à plusieurs modules.',
        module:
          'Module : l’identifiant, unique, du module qui reçoit ou envoie la trame. Dans une diffusion, le service visé.',
        service:
          'Service : son rang dans le module. 0 est le service de contrôle, 63 un accusé de réception.',
        commande:
          'Commande : 0x1… pour lire, 0x2… pour écrire, 0x8… pour un événement, puis un numéro. Dans un accusé, le contrôle de la trame reçue.',
        valeur: 'Valeur : un nombre part en commençant par son octet de poids faible.',
        remplissage:
          'Remplissage : des octets sans valeur, pour finir le paquet sur un multiple de 4.',
        octet: 'Rien ne dit à quoi sert cet octet.',
        // In a frame that is right.
        depasse:
          'Octet hors d’un paquet entier : la taille annoncée pour ce paquet dépasse la fin de la trame.',
      },
      // n bytes of the total ones of the value, or of the frame; mesure: they are on the drawing.
      omis(n, total, deLaValeur, mesure) {
        const s = n > 1 ? 's' : '';
        const nePas = `${n} des ${total} octets de la ${deLaValeur ? 'valeur' : 'trame'} ${n > 1 ? 'ne sont' : 'n’est'} pas`;
        return `${nePas} ${mesure ? `montré${s} bit par bit` : `dessiné${s}`}.`;
      },
      ordre: 'Les bits partent du plus faible (0) au plus fort (7), comme sur la voie série.',
      accord: 'Pas d’horloge : la carte et les modules connaissent d’avance la durée d’un bit.',
      legende:
        'Un seul fil sert dans les deux sens : chacun parle à son tour. Un long niveau bas ouvre et ferme chaque trame.',
      traceMesure: 'Signal mesuré sur la ligne DATA',
      // delai: between the question or the writing and what answers it, or null.
      mesure(duree, { genre, delai }) {
        const quoi = delai === null ? 'de la trame' : 'de l’échange';
        const reponse = genre === 'lecture' ? 'la réponse' : 'l’accusé';
        const attente = delai === null ? '' : ` · délai avant ${reponse} : ${delai}`;
        return `Signal mesuré sur la carte · durée ${quoi} : ${duree}${attente}`;
      },
      traceSchema: 'Schéma de la ligne DATA',
    },
  },
};
