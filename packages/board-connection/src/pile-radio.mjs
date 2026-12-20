// Vérification et installation de la pile radio (coprocesseur BLE du
// STM32WB55) par l'operator d'EasyFlash, reprises du bouton « Vérifier la pile
// radio » du wiki STeaMi (src/components/PileRadio/deroulement.mjs), dont la
// conception est conception/2026-11-27-bouton-pile-radio-design.md (Décision 3
// et Résultats de l'essai préalable).
//
// Sans DOM ni WebUSB : tout passe par les dépendances de verifier(id, deps),
// ce qui permet de le tester avec une carte et un operator simulés
// (pile-radio.test.mjs) :
// - carte : la connexion partagée (carte.mjs) : flasherFirmware (accepte le
//   texte d'un .hex), flasherDonnees (les octets du .hex d'installation, lus
//   avant DELETE), ecrireSerie, ecouterSerie, lireVersionDaplink, etat, et
//   connecter si la carte peut se connecter à la volée ;
// - urls : { operateur, installation, index, daplink, dapjs } : .hex de
//   l'operator et d'installation, index.json de la pile épinglée,
//   firmware.json du DAPLink épinglé, DAP.js (facultatif) ;
// - recuperer : fetch, injectable (lecture de index.json et de firmware.json,
//   téléchargement du .hex d'installation avant DELETE) ;
// - attendre(ms) : l'attente, injectable ; creerOperateur :
//   pile-radio-operateur.mjs ;
// - empreinte(octets) : sha256 en hexadécimal du .hex d'installation,
//   injectable (par défaut crypto.subtle.digest('SHA-256')) ;
// - delais : remplace tout ou partie de DELAIS_PILE ;
// - microPythonOccupe() : un essai MicroPython se prépare chez l'hôte ; la
//   vérification est alors refusée, comme quand la carte est occupée ;
// - forcer : propose l'installation même quand la pile est à jour
//   (indicateur de développement, pour l'essai complet sur la carte) ;
// - libelles : mots de l'hôte insérés dans les textes (voir LIBELLES_PILE et
//   textesPile) ; une clé absente prend sa valeur par défaut ;
// - automatique : true quand l'hôte a déjà eu la confirmation de toute une
//   série de cartes : ni la première confirmation ni la seconde (« Installer
//   la pile radio ») ne sont posées. La question du DAPLink non épinglé reste
//   posée. Par défaut false.
//
// Règles (conception et essai préalable) :
// - rien ne part vers la carte avant « Continuer » (en mode automatique, avant
//   la confirmation de série donnée à l'hôte) ;
// - lectures dans l'ordre VERSION (pile en marche : version et taille), double
//   STATUS, VERSION (version du FUS) ;
// - si le premier VERSION répond depuis le FUS : double STATUS (FUS au
//   travail : fin sans START) ; puis, si le FUS annonce une pile installée
//   (restée arrêtée par un parcours interrompu), START, une attente et un
//   nouveau VERSION ; s'il répond encore depuis le FUS, rien n'est proposé et
//   le message renvoie vers EasyFlash ;
// - une réinitialisation ne relance pas la pile : dès le double STATUS envoyé
//   et tant que DELETE ne l'a pas été, toute fin du parcours (à jour, refus du
//   FUS, DAPLink non épinglé, Annuler, Plus tard, erreur) envoie START ;
// - l'installation exige le DAPLink épinglé (illisible : non épinglé) et un
//   second « oui » (« Installer la pile radio »), sauf en mode automatique ;
// - le .hex d'installation est téléchargé avant DELETE : s'il manque, ou si
//   son sha256 n'est pas sha256Installation de index.json (clé absente
//   comprise), DELETE ne part pas (START, rien n'est effacé) ; ses octets sont
//   écrits tels quels après DELETE, sans nouvelle requête ;
// - après DELETE : plus d'annulation, jamais de nouvel essai automatique, et
//   jamais de nouvelle proposition pendant que le FUS travaille (0x10-0x3F) ;
// - UPGRADE muet 10 s : la commande est écrite, le parcours continue vers
//   l'attente et la relecture, qui décide (une ligne d'erreur du FUS reste
//   un échec immédiat) ;
// - relecture après UPGRADE : double STATUS (attente tant que le FUS
//   travaille), puis toujours VERSION et START (START tenté aussi si VERSION
//   ne répond pas) ; la pile relue décide (pile épinglée : réussite, même si
//   last_fus_status ou last_ws_status est non nul ; sinon échec, avec le
//   texte du code s'il est non nul). Double STATUS parti sans réponse : pas
//   de START (le FUS travaille peut-être), mais une invitation à relancer la
//   pile par une nouvelle vérification.
import {
  decisionFus,
  decisionPile,
  decoderVersion,
  etatFus,
  lirePileEnMarche,
  reponseDuFus,
  texteErreurFus,
} from './pile-radio-logique.mjs';
import {
  DELAIS_OPERATEUR,
  ErreurDelaiOperateur,
  ErreurFus,
  creerOperateur,
} from './pile-radio-operateur.mjs';
import { decisionMiseAJour, lireFirmwareEpingle } from './micropython-logique.mjs';
import { MESSAGE_FLASH_EN_COURS, messageFrancais, raisonErreur } from './carte-logique.mjs';

// Délais (ms) :
// - apresCommande, avantUpgrade, ligneUpgrade : ceux de l'operator
//   (DELAIS_OPERATEUR, d'après EasyFlash) ;
// - attenteApresUpgrade : attente sans rien envoyer après l'acceptation
//   d'UPGRADE, avec un décompte visible ;
// - relectureMax, pasRelecture : relectures tant que le FUS travaille ;
// - demarrageOperateur : entre le flash de l'operator et la première commande
//   (essai préalable : VERSION répond 2 à 3 s après le flash) ;
// - relancePile : entre START (pile restée arrêtée) et le nouveau VERSION.
export const DELAIS_PILE = Object.freeze({
  ...DELAIS_OPERATEUR,
  attenteApresUpgrade: 60000,
  relectureMax: 120000,
  pasRelecture: 10000,
  demarrageOperateur: 2000,
  relancePile: 2000,
});

// Pas du décompte affiché pendant l'attente (ms).
const PAS_DECOMPTE_MS = 1000;

// --- Textes (ton neutre) ----------------------------------------------------

// Mots de l'hôte insérés dans les textes (deps.libelles), avec leur valeur par
// défaut :
// - action : nom du bouton qui relance la vérification (« cliquer de nouveau
//   sur « action » ») ;
// - renvoi : où trouver la procédure DapLink-EasyFlash (« Installer la pile
//   radio avec DapLink-EasyFlash : voir renvoi. ») ; l'hôte peut en faire un
//   lien en cherchant ce texte dans le message ;
// - site : le site qui fournit la pile radio (« téléchargée depuis site ») ;
// - televerser : le verbe de l'hôte pour écrire le programme sur la carte, à
//   l'infinitif, en minuscules (mis en majuscule en début de phrase) ;
// - programme : ce que l'hôte écrit ensuite sur la carte, nom masculin avec
//   son article (« televerser programme pour l'essayer ») ;
// - outil : ce qui installe la pile radio chez l'hôte, avec son déterminant
//   (« Le FUS … est trop ancien pour outil », « … que outil sait traiter »).
export const LIBELLES_PILE = Object.freeze({
  action: 'relancer la vérification',
  renvoi: 'DapLink-EasyFlash',
  site: 'le site',
  televerser: 'téléverser',
  programme: 'le programme',
  outil: 'ce bouton',
});

const majuscule = (texte) => texte.charAt(0).toUpperCase() + texte.slice(1);

function texteVersion({ majeur, mineur, sous }) {
  return `${majeur}.${mineur}.${sous}`;
}

// Textes du parcours, construits avec les libellés de l'hôte (clés absentes,
// vides ou non textuelles : LIBELLES_PILE). Chaînes TEXTE_* et fonctions
// texte*(), figées.
export function textesPile(libelles = {}) {
  const l = { ...LIBELLES_PILE };
  for (const cle of Object.keys(LIBELLES_PILE)) {
    const valeur = libelles?.[cle];
    if (typeof valeur === 'string' && valeur !== '') l[cle] = valeur;
  }
  const cliquer = `cliquer de nouveau sur « ${l.action} »`;
  const renvoi = `Installer la pile radio avec DapLink-EasyFlash : voir ${l.renvoi}.`;
  const essayer = `${l.televerser} ${l.programme} pour l'essayer`;
  const ensuite = `${majuscule(l.televerser)} ensuite ${l.programme}.`;
  const sansPile = `${majuscule(cliquer)} pour la réinstaller, ou : ${renvoi}`;

  // FUS refusé (decisionFus) : renvoi vers DapLink-EasyFlash seulement pour
  // un FUS que sa v1.4.1 met à jour ('ancien'). Les autres, elle les refuse
  // aussi (src/stackfile_config.rs, abort_message) : carte mise de côté.
  const finFusRefuse = `Rien n'a été installé et la pile radio n'a pas été effacée : mettre la carte de côté, son traitement est à définir. Le programme de la carte a été remplacé : ${essayer}.`;

  return Object.freeze({
    TEXTE_CONFIRMATION_VERIFICATION: `La vérification remplace le programme de la carte par un programme de lecture, et efface toute la mémoire du programme : MicroPython et ses fichiers compris. La pile radio n'est pas touchée. Après la vérification, ${l.televerser} de nouveau ${l.programme}.`,
    TEXTE_EPINGLAGE_PILE_ILLISIBLE: `Impossible de lire la version de la pile radio proposée par ${l.site} : vérifier la connexion à Internet, puis recharger la page.`,
    TEXTE_CARTE_PERDUE_PILE: `La carte a été déconnectée : la rebrancher, puis ${cliquer}.`,
    TEXTE_MICROPYTHON_OCCUPE: `Un programme MicroPython se prépare sur la carte depuis cette page : attendre la fin de sa préparation, puis ${cliquer}.`,
    TEXTE_ECHEC_OPERATEUR: `Le programme de lecture de la pile radio n'a pas pu être écrit sur la carte : ${cliquer}.`,
    TEXTE_OPERATEUR_MUET: `Le programme de lecture de la pile radio ne répond pas : débrancher puis rebrancher la carte, puis ${cliquer}.`,
    TEXTE_TELECHARGEMENT_PILE: `Impossible de télécharger la pile radio depuis ${l.site} : rien n'a été effacé sur la carte. Vérifier la connexion à Internet, puis ${cliquer}.`,
    TEXTE_EMPREINTE_PILE: `La pile radio téléchargée depuis ${l.site} n'est pas celle attendue : rien n'a été effacé sur la carte. Recharger la page, puis ${cliquer}, ou : ${renvoi}`,
    TEXTE_ANNULE: `Vérification arrêtée. Le programme de la carte a été remplacé : ${essayer}.`,
    // « Annuler » sur la proposition d'installation (ou annulation pendant le
    // téléchargement qui la suit) : la vérification a eu lieu, rien n'a été
    // installé, mais le programme de lecture occupe toujours la carte.
    TEXTE_INSTALLATION_ANNULEE: `Aucune installation n'a eu lieu : la pile radio de la carte n'a pas changé. Le programme de lecture occupe encore la carte : ${essayer}.`,
    TEXTE_PLUS_TARD: `Installation de la pile radio reportée. Le programme de la carte a été remplacé : ${essayer}.`,
    // La pile est annoncée par le FUS mais ne redémarre pas avec START : une
    // réinitialisation ne la relance pas, et une nouvelle vérification refait
    // le même chemin : renvoi vers EasyFlash pour la réinstaller.
    TEXTE_PILE_ARRETEE: `La pile radio de la carte est arrêtée et ne redémarre pas. ${renvoi} ${ensuite}`,
    TEXTE_DAPLINK_GUIDE: `Suivre les étapes ci-dessous pour mettre à jour le DAPLink, puis ${cliquer}.`,
    // Le FUS est déjà au travail à la lecture (installation commencée
    // ailleurs, ou par une page fermée trop tôt) : rien n'est proposé, START
    // n'est pas envoyé.
    TEXTE_FUS_OCCUPE: `Le FUS de la carte est en train de modifier la pile radio : ne pas débrancher la carte, attendre deux minutes, puis ${cliquer}.`,
    TEXTE_FUS_TRAVAILLE: `Le FUS de la carte travaille encore après l'installation : ne pas débrancher la carte, attendre quelques minutes, puis ${cliquer}.`,
    TEXTE_PILE_PEUT_ETRE_EFFACEE: `L'installation s'est interrompue après l'effacement de l'ancienne pile : la pile radio est peut-être effacée. ${renvoi}`,
    // Installation peut-être faite, mais pile peut-être arrêtée par le double
    // STATUS de la relecture, sans START réussi : une nouvelle vérification
    // la relance, ou propose de la réinstaller.
    TEXTE_PILE_PEUT_ETRE_ARRETEE: `L'installation s'est interrompue après l'effacement de l'ancienne pile : la pile radio est peut-être effacée, ou en place mais arrêtée. ${majuscule(cliquer)} pour la relancer ou la réinstaller, ou : ${renvoi}`,
    TEXTE_SANS_REPONSE: `Le programme de lecture ne répond plus après l'installation, ce qui ne veut pas dire qu'elle a échoué. ${majuscule(l.televerser)} ${l.programme} : s'il démarre le BLE, la pile radio est en place.`,
    // START raté après une installation réussie : la pile est peut-être
    // restée arrêtée ; une nouvelle vérification la relance.
    TEXTE_RELANCE_RATEE: `Si ${l.programme} ne démarre pas le BLE, ${cliquer} pour relancer la pile.`,
    TEXTE_PILE_ABSENTE_APRES: `Aucune pile radio n'est lue après l'installation. ${sansPile}`,
    texteFusRefuse(fus, avis) {
      const fusCarte = `Le FUS de la carte (version ${texteVersion(fus)})`;
      if (avis === 'ancien') {
        return `${fusCarte} est trop ancien pour ${l.outil}. ${renvoi} DapLink-EasyFlash met d'abord le FUS à jour vers la version 1.2.0. ${ensuite}`;
      }
      if (avis === 'recent') {
        return `${fusCarte} est plus récent que celui que ${l.outil} sait traiter (1.2). DapLink-EasyFlash v1.4.1 le refuse aussi, et renvoie vers STM32CubeProgrammer par USB, que ${l.site} ne décrit pas. ${finFusRefuse}`;
      }
      return `${fusCarte} n'est pas reconnu par ${l.outil}, et DapLink-EasyFlash v1.4.1 le refuse aussi. ${finFusRefuse}`;
    },
    texteAJour({ pile, version }) {
      return `La pile radio est à jour (${pile} ${version}). ${majuscule(essayer)}.`;
    },
    texteFini({ pile }, relue) {
      return `Pile radio ${pile} ${relue} installée. ${majuscule(essayer)}.`;
    },
    texteEchecInstallation(code) {
      return `L'installation de la pile radio a échoué : ${texteErreurFus(code)} ${renvoi}`;
    },
    texteAutrePile(relue, attendue) {
      return `La carte a la pile radio ${relue} après l'installation, et non ${attendue}. ${renvoi}`;
    },
  });
}

// Textes avec les libellés par défaut.
export const TEXTES_PILE = textesPile();

// --- État -------------------------------------------------------------------

// Étapes :
// - 'repos', 'a-jour', 'fini', 'erreur' : rien ne tourne ;
// - 'confirmation-verification' : première question, rien n'est envoyé ;
// - 'operateur' (lecture des épinglages, flash de l'operator), 'lecture',
//   'proposition', 'daplink' (questions, la pile est arrêtée),
//   'telechargement' (le .hex d'installation, avant DELETE), 'suppression',
//   'ecriture', 'upgrade', 'attente' (décompte), 'relecture' : la carte est
//   prise, les boutons de l'hôte qui l'utilisent restent inactifs
//   (estOccupee).
const OCCUPEES = new Set([
  'operateur',
  'lecture',
  'proposition',
  'daplink',
  'telechargement',
  'suppression',
  'ecriture',
  'upgrade',
  'attente',
  'relecture',
]);

export function estOccupee(etat) {
  return OCCUPEES.has(etat.etape);
}

export const ETAT_INITIAL_PILE = Object.freeze({
  etape: 'repos',
  // Bloc d'où vient la vérification : lui seul affiche encarts et messages.
  id: null,
  // Question en attente : { type, donnees } ; type 'confirmation-verification'
  // (choix 'continuer'), 'proposition' ('installer') ou 'daplink'
  // ('mettre-a-jour', 'plus-tard').
  encart: null,
  message: null,
  erreur: null,
  // Secondes restantes pendant 'attente', null sinon.
  decompte: null,
  // { pile: { version, secteurs }, fus: { majeur, mineur, sous },
  //   epinglee: { pile, version, secteurs, sha256Installation }, relue } une
  //   fois lues.
  versions: null,
  // Mise à jour guidée du DAPLink à afficher : { release }.
  daplink: null,
});

// Pile épinglée par l'hôte (index.json de la pile radio), null si illisible.
// sha256Installation : empreinte du .hex d'installation en minuscules, null
// si elle manque ou n'est pas un sha256 (l'installation est alors refusée,
// la lecture reste possible).
export function lirePileEpinglee(json) {
  if (!json || typeof json.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(json.version)) {
    return null;
  }
  if (!Number.isInteger(json.secteurs) || json.secteurs <= 0) return null;
  const empreinte = json.sha256Installation;
  return {
    pile: typeof json.pile === 'string' ? json.pile : '',
    version: json.version,
    secteurs: json.secteurs,
    sha256Installation:
      typeof empreinte === 'string' && /^[0-9a-f]{64}$/i.test(empreinte)
        ? empreinte.toLowerCase()
        : null,
  };
}

// sha256 des octets (ArrayBuffer), en hexadécimal minuscule.
async function sha256Hex(donnees) {
  const condense = await globalThis.crypto.subtle.digest('SHA-256', donnees);
  return [...new Uint8Array(condense)].map((o) => o.toString(16).padStart(2, '0')).join('');
}

// Le .hex téléchargé est-il celui du build ? false si l'index n'a pas
// d'empreinte ou si le calcul échoue.
async function empreinteConforme(donnees, attendue, empreinte) {
  if (!attendue) return false;
  try {
    return (await empreinte(donnees)) === attendue;
  } catch {
    return false;
  }
}

// Télécharge le .hex d'installation en entier (corps compris) : ses octets
// (ArrayBuffer), ou null s'il manque ou est vide. Ces octets sont écrits
// après DELETE par carte.flasherDonnees, sans nouvelle requête : un réseau
// perdu pendant DELETE ne laisse pas la carte sans pile.
async function telechargerInstallation(url, recuperer) {
  try {
    const reponse = await recuperer(url, { cache: 'no-cache' });
    if (!reponse.ok) return null;
    const donnees = await reponse.arrayBuffer();
    return donnees.byteLength > 0 ? donnees : null;
  } catch {
    return null;
  }
}

async function lireJson(url, recuperer) {
  try {
    const reponse = await recuperer(url, { cache: 'no-cache' });
    return reponse.ok ? await reponse.json() : null;
  } catch {
    return null;
  }
}

const dormir = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// Le FUS modifie une pile, lui-même ou un service (0x10 à 0x3F).
function fusAuTravail(status) {
  return ['pile', 'fus', 'service'].includes(etatFus(status));
}

// Code d'erreur non nul de la relecture (last_fus_status, puis
// last_ws_status), null si aucun.
function codeEchec(statut) {
  for (const code of [statut?.last_fus_status, statut?.last_ws_status]) {
    if (Number.isInteger(code) && code !== 0) return code;
  }
  return null;
}

// Écart entre la pile relue après l'installation et l'épinglée : texte de
// l'échec, null si c'est l'épinglée. Pile en marche, VERSION donne la version
// et la taille (secteurs) ; sur le FUS, l'octet de poids faible de ws_version
// n'est pas la taille (conception, essai préalable) : la version seule
// décide.
function ecartPileRelue(reponseVersion, epinglee, t) {
  const pile = lirePileEnMarche(reponseVersion);
  if (pile.version === null) return t.TEXTE_PILE_ABSENTE_APRES;
  if (reponseDuFus(reponseVersion)) {
    return pile.version === epinglee.version
      ? null
      : t.texteAutrePile(pile.version, epinglee.version);
  }
  const decision = decisionPile(pile, epinglee);
  if (decision === 'a-jour') return null;
  if (decision === 'autre') {
    return t.texteAutrePile(
      `${pile.version} (${pile.secteurs} secteurs)`,
      `${epinglee.version} (${epinglee.secteurs} secteurs)`,
    );
  }
  return t.texteAutrePile(pile.version, epinglee.version);
}

// Échec de la relecture accompagné d'un code non nul du FUS ou de la pile.
function texteEchecCode(code, ecart) {
  return `L'installation de la pile radio a échoué : ${texteErreurFus(code)} ${ecart}`;
}

// Raison et message d'une erreur de lecture, avant DELETE.
function erreurLecture(err, carte, t) {
  if (!carte.etat.connectee) return ['carte-perdue', t.TEXTE_CARTE_PERDUE_PILE];
  if (err instanceof ErreurDelaiOperateur) return ['operateur-muet', t.TEXTE_OPERATEUR_MUET];
  return [raisonErreur(err), messageFrancais(err, 'ecriture')];
}

// Résultat du parcours : raison (un code) avec la fin 'erreur' seulement.
const resultat = (fin, raison) => (raison ? { fin, raison } : { fin });

// Session de vérification de la pile radio, observable comme creerSession
// (deroulement.mjs). Une seule vérification à la fois. Chaque hôte crée la
// sienne (une par page, comme la carte) : le paquet n'en exporte aucune.
export function creerParcoursPile() {
  let etat = ETAT_INITIAL_PILE;
  let enCours = false;
  let reponse = null;
  // annuler() demandé ; sans effet une fois DELETE envoyé.
  let annulation = false;
  let supprimee = false;
  const abonnes = new Set();

  function poser(partie) {
    etat = { ...etat, ...partie };
    for (const fn of [...abonnes]) fn(etat);
  }

  function demander(etape, donnees) {
    return new Promise((resoudre) => {
      reponse = resoudre;
      poser({ etape, encart: { type: etape, donnees } });
    });
  }

  function repondre(choix) {
    const r = reponse;
    if (!r) return false;
    reponse = null;
    poser({ encart: null });
    r(choix);
    return true;
  }

  async function derouler(id, deps) {
    const { carte, urls } = deps;
    const delais = { ...DELAIS_PILE, ...deps.delais };
    const attendre = deps.attendre ?? dormir;
    const recuperer = deps.recuperer ?? ((...args) => fetch(...args));
    const fabriquer = deps.creerOperateur ?? creerOperateur;
    const empreinte = deps.empreinte ?? sha256Hex;
    const t = textesPile(deps.libelles);
    const automatique = deps.automatique === true;

    poser({ ...ETAT_INITIAL_PILE, id });

    // Fin 'erreur' : son texte dans l'état, sa raison dans le résultat.
    const echouer = (raison, erreur, partie) => {
      poser({ etape: 'erreur', erreur, ...partie });
      return resultat('erreur', raison);
    };

    // Fin sur annuler() après l'écriture de l'operator. L'interface l'appelle
    // aussi quand la carte disparaît pendant une question : le dire alors,
    // plutôt que « Vérification arrêtée ». texte : message de la fin annulée
    // (TEXTE_INSTALLATION_ANNULEE à partir de la proposition).
    const annulee = (texte = t.TEXTE_ANNULE) =>
      carte.etat.connectee
        ? ['annule', { etape: 'repos', message: texte }]
        : ['erreur', { etape: 'erreur', erreur: t.TEXTE_CARTE_PERDUE_PILE }, 'carte-perdue'];
    // Avant l'écriture de l'operator, rien n'a changé : retour au repos, sauf
    // carte perdue.
    const annuleeAvantOperateur = () => {
      const [fin, partie, raison] = annulee();
      poser(fin === 'annule' ? { ...ETAT_INITIAL_PILE } : { encart: null, ...partie });
      return resultat(fin, raison);
    };

    // 1. Première confirmation : rien ne part vers la carte (ni connexion
    // WebUSB) avant « Continuer ».
    // En mode automatique, l'hôte a déjà eu cette confirmation pour toute la
    // série : la question n'est pas posée.
    const connecteeAuDepart = carte.etat.connectee;
    const choix = automatique
      ? 'continuer'
      : await demander('confirmation-verification', {
          id,
          texte: t.TEXTE_CONFIRMATION_VERIFICATION,
        });
    if (choix !== 'continuer' || annulation) {
      if (!connecteeAuDepart) {
        poser({ ...ETAT_INITIAL_PILE });
        return { fin: 'annule' };
      }
      return annuleeAvantOperateur();
    }

    // 2. Connexion à la volée si la carte n'est pas encore connectée, puis
    // épinglages, version du DAPLink (illisible pendant un flash) et flash de
    // l'operator.
    if (carte.etat.occupee) {
      return echouer('flash-en-cours', MESSAGE_FLASH_EN_COURS);
    }
    if (deps.microPythonOccupe?.()) {
      return echouer('micropython-occupe', t.TEXTE_MICROPYTHON_OCCUPE);
    }
    if (!carte.etat.connectee) {
      if (typeof carte.connecter !== 'function') {
        return echouer('carte-perdue', t.TEXTE_CARTE_PERDUE_PILE);
      }
      await carte.connecter(id, urls.dapjs);
      if (annulation) return annuleeAvantOperateur();
      if (!carte.etat.connectee) {
        return echouer('connexion', carte.etat.erreur || t.TEXTE_CARTE_PERDUE_PILE);
      }
    }
    poser({ etape: 'operateur' });
    const epinglee = lirePileEpinglee(await lireJson(urls.index, recuperer));
    if (!epinglee) {
      return echouer('epinglage-illisible', t.TEXTE_EPINGLAGE_PILE_ILLISIBLE);
    }
    const daplinkEpingle = lireFirmwareEpingle(await lireJson(urls.daplink, recuperer));
    const versionDaplink = await carte.lireVersionDaplink();
    if (annulation) return annuleeAvantOperateur();
    // Ne rejette jamais ; le détail de l'échec est dans carte.etat.erreur.
    if (!(await carte.flasherFirmware(id, urls.operateur))) {
      return carte.etat.connectee
        ? echouer('echec-operateur', t.TEXTE_ECHEC_OPERATEUR)
        : echouer('carte-perdue', t.TEXTE_CARTE_PERDUE_PILE);
    }
    await attendre(delais.demarrageOperateur);
    if (annulation) {
      const [fin, partie, raison] = annulee();
      poser(partie);
      return resultat(fin, raison);
    }

    // 3. Lectures et décision.
    poser({ etape: 'lecture' });
    const operateur = fabriquer({
      ecrire: carte.ecrireSerie,
      ecouter: carte.ecouterSerie,
      attendre,
      delais,
    });
    let statusEnvoye = false;
    // Octets du .hex d'installation, lus avant DELETE.
    let installation = null;
    // Fin avant DELETE : START d'abord si STATUS est parti (une erreur de
    // START, carte partie, ne cache pas celle du parcours).
    const finir = async (fin, partie, raison) => {
      if (statusEnvoye) {
        try {
          await operateur.relancer();
        } catch {
          // Rien de plus à tenter : la fin du parcours le dit.
        }
      }
      poser({ encart: null, ...partie });
      return resultat(fin, raison);
    };

    try {
      let reponseVersion = await operateur.version();
      // Double STATUS déjà lu sur le FUS, à ne pas refaire ; null sinon.
      let statut = null;
      if (reponseDuFus(reponseVersion)) {
        // Le FUS répond : la pile est absente, ou restée arrêtée par le
        // STATUS d'un parcours interrompu (une réinitialisation ne la relance
        // pas). Sur le FUS, VERSION donne une autre taille de pile : une pile
        // à jour serait proposée à l'installation. STATUS d'abord, sans
        // risque sur le FUS : s'il travaille déjà, START ne doit pas
        // l'interrompre.
        statusEnvoye = true;
        statut = await operateur.statusDouble();
        if (fusAuTravail(statut?.status)) {
          statusEnvoye = false;
          return finir('fus-occupe', { etape: 'erreur', erreur: t.TEXTE_FUS_OCCUPE });
        }
        if (annulation) return finir(...annulee());
        // Une pile installée : la relancer, puis la relire en marche. Sans
        // pile, il n'y a rien à relancer.
        if (lirePileEnMarche(reponseVersion).version !== null) {
          await operateur.relancer();
          statusEnvoye = false;
          statut = null;
          await attendre(delais.relancePile);
          if (annulation) return finir(...annulee());
          reponseVersion = await operateur.version();
          if (reponseDuFus(reponseVersion)) {
            return finir('pile-arretee', { etape: 'erreur', erreur: t.TEXTE_PILE_ARRETEE });
          }
        }
      }
      const pile = lirePileEnMarche(reponseVersion);
      if (annulation) return finir(...annulee());
      statusEnvoye = true;
      statut ??= await operateur.statusDouble();
      if (annulation) return finir(...annulee());
      const fus = decoderVersion((await operateur.version())?.fus_version ?? 0);
      poser({ versions: { pile, fus, epinglee, relue: null } });
      if (annulation) return finir(...annulee());
      if (fusAuTravail(statut?.status)) {
        // Le FUS modifie déjà la pile : ne pas l'interrompre par START.
        statusEnvoye = false;
        return finir('fus-occupe', { etape: 'erreur', erreur: t.TEXTE_FUS_OCCUPE });
      }
      const avisFus = decisionFus(fus);
      if (avisFus !== 'ok') {
        return finir('fus', { etape: 'erreur', erreur: t.texteFusRefuse(fus, avisFus) });
      }
      const decision = decisionPile(pile, epinglee);
      if (decision === 'a-jour' && !deps.forcer) {
        return finir('a-jour', { etape: 'a-jour', message: t.texteAJour(epinglee) });
      }
      const donnees = {
        id,
        decision,
        trouvee: pile.version,
        epinglee: epinglee.version,
        pile: epinglee.pile,
      };

      // DAPLink non épinglé, ou illisible : pas d'installation, mise à jour
      // guidée proposée.
      const daplinkOk =
        daplinkEpingle !== null && decisionMiseAJour(versionDaplink, daplinkEpingle) === 'a-jour';
      if (!daplinkOk) {
        const release = daplinkEpingle?.release ?? null;
        const choixDaplink = await demander('daplink', { ...donnees, release });
        if (annulation || choixDaplink === 'annuler') {
          return finir(...annulee());
        }
        if (choixDaplink === 'mettre-a-jour' && release) {
          return finir('daplink', {
            etape: 'fini',
            daplink: { release },
            message: t.TEXTE_DAPLINK_GUIDE,
          });
        }
        return finir('plus-tard', { etape: 'repos', message: t.TEXTE_PLUS_TARD });
      }

      // Seconde confirmation : « Installer la pile radio », sauf en mode
      // automatique (confirmation de série déjà donnée à l'hôte).
      const choixInstallation = automatique ? 'installer' : await demander('proposition', donnees);
      if (choixInstallation !== 'installer' || annulation) {
        return finir(...annulee(t.TEXTE_INSTALLATION_ANNULEE));
      }
      if (!carte.etat.connectee) {
        return finir(
          'erreur',
          { etape: 'erreur', erreur: t.TEXTE_CARTE_PERDUE_PILE },
          'carte-perdue',
        );
      }
      // Le .hex d'installation avant DELETE : un échec réseau après DELETE
      // laisserait la carte sans pile.
      poser({ etape: 'telechargement' });
      installation = await telechargerInstallation(urls.installation, recuperer);
      if (!installation) {
        return finir(
          'erreur',
          { etape: 'erreur', erreur: t.TEXTE_TELECHARGEMENT_PILE },
          'telechargement',
        );
      }
      // Empreinte du .hex avant DELETE : un fichier servi qui n'est pas celui
      // du build ne doit rien effacer.
      if (!(await empreinteConforme(installation, epinglee.sha256Installation, empreinte))) {
        return finir('erreur', { etape: 'erreur', erreur: t.TEXTE_EMPREINTE_PILE }, 'empreinte');
      }
      if (annulation) return finir(...annulee(t.TEXTE_INSTALLATION_ANNULEE));
      if (!carte.etat.connectee) {
        return finir(
          'erreur',
          { etape: 'erreur', erreur: t.TEXTE_CARTE_PERDUE_PILE },
          'carte-perdue',
        );
      }
    } catch (err) {
      const [raison, erreur] = erreurLecture(err, carte, t);
      return finir('erreur', { etape: 'erreur', erreur }, raison);
    }

    // 4. Installation. À partir d'ici, plus d'annulation ni de START sur une
    // erreur (sauf après le double STATUS de la relecture, qui a arrêté la
    // pile) : la pile est peut-être effacée.
    supprimee = true;
    // arretee : la pile est peut-être arrêtée par le double STATUS de la
    // relecture, sans START réussi ; le texte invite à relancer la pile.
    const perdue = (arretee = false) => {
      const erreur = arretee ? t.TEXTE_PILE_PEUT_ETRE_ARRETEE : t.TEXTE_PILE_PEUT_ETRE_EFFACEE;
      return echouer('installation-interrompue', erreur, { decompte: null });
    };
    let relecture = false;
    // UPGRADE resté muet 10 s : la commande est écrite, le FUS travaille
    // peut-être. Le parcours continue vers l'attente et la relecture, qui
    // décide ; si la relecture reste muette elle aussi, rien ne dit que
    // l'installation a eu lieu.
    let upgradeMuet = false;
    // Double STATUS de la relecture envoyé : il a peut-être arrêté la pile,
    // même sans réponse (le second STATUS fait basculer le cœur radio et ne
    // répond souvent qu'à un essai suivant).
    let statusEnvoyeRelecture = false;
    // Double STATUS de la relecture lu : la pile est arrêtée, START est tenté
    // même si le VERSION qui suit ne répond pas.
    let statusRelu = false;
    try {
      poser({ etape: 'suppression' });
      await operateur.supprimer();
      await operateur.statusDouble();
      poser({ etape: 'ecriture' });
      // Jamais de nouvel essai : une seule écriture du .hex fusionné, avec
      // les octets téléchargés avant DELETE.
      if (!(await carte.flasherDonnees(id, installation))) return perdue();
      poser({ etape: 'upgrade' });
      try {
        await operateur.upgrade({ surLigne: () => {} });
      } catch (err) {
        // Un code d'erreur du FUS (ErreurFus) reste un échec immédiat.
        if (!(err instanceof ErreurDelaiOperateur)) throw err;
        upgradeMuet = true;
      }

      // 5. Une minute sans rien envoyer, avec un décompte.
      for (let reste = delais.attenteApresUpgrade; reste > 0;) {
        if (!carte.etat.connectee) return perdue();
        poser({ etape: 'attente', decompte: Math.ceil(reste / PAS_DECOMPTE_MS) });
        const pas = Math.min(PAS_DECOMPTE_MS, reste);
        await attendre(pas);
        reste -= pas;
      }
      if (!carte.etat.connectee) return perdue();

      // Relecture : tant que le FUS travaille, attendre de nouveau, sans
      // jamais envoyer DELETE ni reproposer l'installation.
      relecture = true;
      poser({ etape: 'relecture', decompte: null });
      let statut;
      for (let ecoule = 0; ; ecoule += delais.pasRelecture) {
        statusEnvoyeRelecture = true;
        statut = await operateur.statusDouble();
        if (!fusAuTravail(statut?.status)) break;
        if (ecoule + delais.pasRelecture > delais.relectureMax) {
          poser({ etape: 'erreur', erreur: t.TEXTE_FUS_TRAVAILLE });
          return { fin: 'fus-travaille' };
        }
        await attendre(delais.pasRelecture);
        if (!carte.etat.connectee) return perdue();
      }
      statusRelu = true;
      // Code de la dernière opération du FUS ou de la pile (second STATUS,
      // avec last_fus_status). Son sens après une installation réussie n'a
      // jamais été relevé sur la carte (essai préalable : 0, pile en
      // marche) : il ne décide pas seul, la pile relue décide.
      const code = codeEchec(statut);
      // Toujours VERSION puis START, quel que soit le code : sans START, la
      // pile resterait arrêtée. Sur le FUS, copro_fw_version donne la pile
      // installée.
      const reponseRelue = await operateur.version();
      const relue = lirePileEnMarche(reponseRelue).version;
      poser({ versions: { ...etat.versions, relue } });
      // La pile est peut-être en place : un START raté ne doit jamais faire
      // conclure « pile peut-être effacée ».
      let relancee = true;
      try {
        await operateur.relancer();
      } catch {
        relancee = false;
      }
      const ecart = ecartPileRelue(reponseRelue, epinglee, t);
      if (ecart === null) {
        // Pile épinglée relue : réussite, même si last_fus_status ou
        // last_ws_status est non nul (code seulement noté ici, jamais
        // affiché). Jamais de DELETE ni de nouvelle proposition après
        // l'installation.
        // 6. Fin : invitation à téléverser l'exemple.
        const fini = t.texteFini(epinglee, relue);
        poser({ etape: 'fini', message: relancee ? fini : `${fini} ${t.TEXTE_RELANCE_RATEE}` });
        return { fin: 'fini' };
      }
      return echouer('installation-ratee', code === null ? ecart : texteEchecCode(code, ecart));
    } catch (err) {
      if (err instanceof ErreurFus) {
        return echouer('installation-ratee', t.texteEchecInstallation(err.code), {
          decompte: null,
        });
      }
      // Operator muet après l'installation, carte toujours là.
      if (relecture && err instanceof ErreurDelaiOperateur && carte.etat.connectee) {
        // VERSION muet après le double STATUS, qui a arrêté la pile : START
        // avant de conclure.
        let relancee = true;
        if (statusRelu) {
          try {
            await operateur.relancer();
          } catch {
            relancee = false;
          }
        } else if (statusEnvoyeRelecture) {
          // Double STATUS parti sans réponse : la pile est peut-être arrêtée,
          // mais le FUS travaille peut-être encore et START pourrait
          // l'interrompre. Pas de START : une nouvelle vérification relancera
          // la pile (VERSION depuis le FUS, puis STATUS et START).
          relancee = false;
        }
        // UPGRADE muet aussi : rien ne dit que l'installation a eu lieu.
        if (upgradeMuet) return perdue(!relancee);
        // Sinon, ne pas conclure à un échec.
        poser({
          etape: 'fini',
          message: relancee
            ? t.TEXTE_SANS_REPONSE
            : `${t.TEXTE_SANS_REPONSE} ${t.TEXTE_RELANCE_RATEE}`,
        });
        return { fin: 'sans-reponse' };
      }
      return perdue();
    }
  }

  return {
    get etat() {
      return etat;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => {
        abonnes.delete(fn);
      };
    },
    // Lance la vérification sous le bloc id. Renvoie { fin, raison } : 'occupe'
    // (refusée), 'deconnectee', 'annule', 'erreur', 'pile-arretee', 'fus',
    // 'fus-occupe',
    // 'a-jour', 'daplink', 'plus-tard', 'fini', 'fus-travaille',
    // 'sans-reponse'. raison : code de la cause, avec 'erreur' seulement (README).
    async verifier(id, deps) {
      if (enCours || deps.carte.etat.occupee || deps.microPythonOccupe?.()) {
        return { fin: 'occupe' };
      }
      enCours = true;
      annulation = false;
      supprimee = false;
      try {
        return await derouler(id, deps);
      } catch (err) {
        // Imprévu (aucune étape ne devrait rejeter) : le parcours ne reste
        // jamais bloqué sur une étape occupée.
        poser({
          etape: 'erreur',
          encart: null,
          decompte: null,
          erreur: messageFrancais(err, 'ecriture'),
        });
        return resultat('erreur', raisonErreur(err));
      } finally {
        enCours = false;
        reponse = null;
      }
    },
    // Vérification finie en erreur : retour au repos, pour que l'erreur de la
    // carte d'une action suivante (Téléverser, Connecter) ne reste pas
    // masquée sous le bloc. false si rien n'est effacé.
    oublierErreur() {
      if (enCours || etat.etape !== 'erreur') return false;
      poser({ ...ETAT_INITIAL_PILE });
      return true;
    },
    // Réponse à la question en attente ; false s'il n'y en a pas.
    confirmer(choix) {
      return repondre(choix);
    },
    // Même chose que confirmer.
    repondre(choix) {
      return repondre(choix);
    },
    // Annuler, ou bloc quitté : la vérification s'arrête à sa prochaine étape
    // (START si besoin). Sans effet une fois DELETE envoyé : false.
    annuler() {
      if (!enCours || supprimee) return false;
      annulation = true;
      repondre('annuler');
      return true;
    },
  };
}
