// Connexion à la carte, partagée par tous les <EssayerExemple> de la page.
// DAP.js (global DAPjs) n'est chargé qu'au premier clic sur « Connecter la carte ».
// Le wiki est une application d'une seule page : ce module vit aussi longtemps
// que l'onglet. La carte est donc libérée quand plus aucun <EssayerExemple>
// n'est affiché, pour qu'un Codespace ou l'Arduino IDE puisse s'en servir,
// ou tout de suite avec le bouton « Déconnecter ».
//
// Le composant MicroPython s'en sert aussi : il écrit sur le port série
// (ecrireSerie), écoute les octets bruts de la carte (ecouterSerie), flashe le
// firmware (flasherFirmware), lit la version du DAPLink (lireVersionDaplink)
// et redémarre la carte (redemarrer).
//
// L'éditeur MakeCode lit et écrit la mémoire de la carte (accederMemoire) pour
// échanger des messages Jacdac avec le programme qui tourne.
//
// Port série : une boucle sur dap.serialRead(), pas startSerialRead() de
// DAP.js. Mesuré sur la V1c : son événement EVENT_SERIAL_DATA décode lui-même
// l'UTF-8 (les octets bruts sont perdus) et startSerialRead(10) lit au plus
// 62 octets toutes les 10 ms, moins vite que l'UART à 115 200 bauds : le
// DAPLink perd alors des données (« <DAPLink:Overflow> »). La boucle relit
// tout de suite tant que des octets arrivent et ne fait une pause
// (PAUSE_LECTURE_MS) que quand rien n'attend.
//
// Une commande USB à la fois : DAP.js n'ordonne pas ses commandes entre elles,
// et une lecture série glissée au milieu d'une écriture ou d'un flash peut
// désynchroniser le DAPLink. Toutes passent donc par une file (executer) : la
// boucle de lecture, serialWrite, send(0x9f), reset() et flash(). La boucle
// est en plus arrêtée pendant un flash : il est long, et la console doit être
// vidée entre l'ancien programme et le nouveau.
import {
  ErreurLecteur,
  TamponLignes,
  activiteASignaler,
  ditDe,
  erreurPour,
  messageFrancais,
  peutDeconnecter,
  peutLiberer,
  raisonErreur,
  progressionChangee,
  telechargerFirmware,
} from './carte-logique.mjs';
import { accorder, dire } from './dits.mjs';
import { lireVersionSteami } from './micropython-logique.mjs';
import { resynchroniser } from './resynchro.mjs';

const VENDOR_ID_DAPLINK = 0x0d28;
const BAUDS = 115200;
const URL_DAPJS = '/vendor/dapjs-2.3.0/dap.umd.js';

// Délai avant de libérer la carte quand le dernier composant disparaît :
// passer d'une page d'exemples à une autre démonte les composants puis en
// monte d'autres, sans qu'il faille se reconnecter.
export const DELAI_LIBERATION_MS = 1000;

// Pause de la boucle de lecture série quand rien n'arrive.
export const PAUSE_LECTURE_MS = 5;

// Le DAPLink refuse les écritures série de plus de 62 octets (« Bad status
// for 8 -> 255 »).
export const PAQUET_SERIE = 62;

// Commande vendeur du DAPLink qui ferme son flux d'écriture (ID_DAP_MSD_Close).
const COMMANDE_FERMER_FLUX = 0x8b;

// Commande vendeur du DAPLink STeaMi qui renvoie sa version.
const COMMANDE_VERSION = 0x9f;

export const ETAT_INITIAL = Object.freeze({
  connectee: false,
  occupee: false,
  // Tentative de connexion en cours : fenêtre de choix ouverte, puis
  // connexion de DAP.js. occupee l'est aussi.
  connexion: false,
  // Exemple d'où vient la dernière action : lui seul affiche le statut et l'erreur.
  dernierClic: null,
  // Exemple dont le programme tourne sur la carte : lui seul affiche la console.
  programmeActif: null,
  lignes: [],
  erreur: null,
  // Code de cette erreur (raisonErreur), null sans erreur.
  raison: null,
  // Ce qu'elle dit (dits.mjs), null sans erreur.
  erreurDite: null,
  // Avancement du flash, de 0 à 1 ; null hors téléversement.
  progression: null,
  // Nombre de signaux d'activité série depuis le démarrage du programme :
  // chaque changement fait clignoter le voyant. Au plus un signal par
  // INTERVALLE_ACTIVITE_MS (voir activiteASignaler).
  activite: 0,
});

const tampon = new TamponLignes();
const abonnes = new Set();
// Écouteurs des octets bruts du port série (ecouterSerie).
const ecouteursSerie = new Set();

let dap = null;
let peripherique = null;
// Accès à la mémoire ouvert (accederMemoire) : { courant, adi }, null sinon.
let memoire = null;
let boucle = null; // lecture série en cours (demarrerSerie), null si arrêtée
// Composant qui a connecté la carte sans lire son port série (connecter), null si la page le
// lit. Lire vide la file que le DAPLink partage avec le port série de l'ordinateur : un autre
// logiciel y perdrait des caractères (issue #662).
let sansSerie = null;
// Fin de la dernière commande USB de la connexion : la suivante l'attend.
let file = Promise.resolve();
// Rejetée quand la connexion est perdue ou fermée (voir executerSansAttendre).
let perte = null;
let flashEnCours = false;
// Un paquet du flash en cours est parti (flasherFlux).
let envoiCommence = false;
// Appareil de la dernière connexion perdue (voir ecouterDeconnexion).
let appareilPerdu = null;
let promesseDapjs = null; // partagée : le script n'est injecté qu'une fois
let ecouteDeconnexion = false;
let rafPlanifie = false;
let minuterieLiberation = null;
let liberation = null; // promesse de la libération en cours
let derniereActivite = null; // instant (ms) du dernier signal d'activité série

let etat = ETAT_INITIAL;

// Seul endroit où l'état change : un dit n'y survit pas à sa phrase.
function changer(partie) {
  etat = { ...etat, ...accorder(partie, { erreur: 'erreurDite' }) };
  for (const fn of [...abonnes]) fn(etat);
}

// Au plus une mise à jour de la console par image.
function planifierLignes() {
  if (rafPlanifie) return;
  rafPlanifie = true;
  const quandPret =
    typeof requestAnimationFrame === 'function' ? requestAnimationFrame : setTimeout;
  quandPret(() => {
    rafPlanifie = false;
    changer({ lignes: tampon.lignes });
  });
}

// Données série reçues (nombre d'octets) : fait clignoter le voyant, au plus
// une fois par INTERVALLE_ACTIVITE_MS pour ne pas redessiner la page à chaque
// paquet.
function signalerActivite(nombre) {
  if (!nombre) return;
  const maintenant = Date.now();
  if (!activiteASignaler(maintenant, derniereActivite)) return;
  derniereActivite = maintenant;
  changer({ activite: etat.activite + 1 });
}

// Nouveau programme ou nouvelle connexion : le voyant repart éteint.
function oublierActivite() {
  derniereActivite = null;
}

function chargerDapjs(src) {
  if (typeof window.DAPjs !== 'undefined') return Promise.resolve();
  if (!promesseDapjs) {
    promesseDapjs = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.onload = () => resolve();
      script.onerror = () => {
        promesseDapjs = null; // permet de réessayer
        script.remove();
        reject(erreurPour(dire('dapjs-introuvable'), 'dapjs-introuvable'));
      };
      document.head.append(script);
    });
  }
  return promesseDapjs;
}

// Ferme une connexion, même à moitié ouverte : disconnect() de DAP.js ne
// ferme rien si connect() a échoué en route, d'où le close() de l'appareil,
// qui rend l'interface USB. La carte peut déjà être partie.
async function fermer(connexion, appareil) {
  await connexion?.disconnect().catch(() => {});
  await appareil?.close().catch(() => {});
}

// Retient la fermeture en cours : connecter() l'attend avant d'ouvrir la
// carte, sinon le close() de l'ancienne connexion pourrait fermer la nouvelle.
function suivreLiberation(promesse) {
  const suivie = promesse.finally(() => {
    if (liberation === suivie) liberation = null;
  });
  liberation = suivie;
  return suivie;
}

// L'erreur d'une étape (messageFrancais), en ErreurLecteur : sa phrase, sa raison et ce
// qu'elle dit.
const francaise = (err, etape) =>
  new ErreurLecteur(messageFrancais(err, etape), raisonErreur(err), ditDe(err, etape));

// Une ErreurLecteur dans l'état.
const poserErreur = ({ message, raison, dit }) => ({ erreur: message, raison, erreurDite: dit });

// Les appels à rejeter à la perte de la connexion, avec le message à afficher. Pas une promesse
// commune à passer à Promise.race : chaque appel y laisserait une réaction, gardée en mémoire jusqu'à
// la déconnexion.
function nouvellePerte() {
  const rejets = new Set();
  return {
    rejets,
    rejeter(erreur) {
      for (const rejeter of rejets) rejeter(erreur);
      rejets.clear();
    },
  };
}

// Fait passer une commande USB après les précédentes de la même connexion.
// Refusée tout de suite si la connexion n'est plus la courante, y compris
// quand son tour vient.
function executer(courant, commande) {
  if (!courant || dap !== courant) {
    return Promise.reject(erreurPour(dire('sans-carte'), 'sans-carte'));
  }
  const resultat = file.then(() => {
    if (dap !== courant) throw erreurPour(dire('sans-carte'), 'sans-carte');
    return commande();
  });
  file = resultat.then(
    () => {},
    () => {},
  );
  return resultat;
}

// Comme executer, mais rejette dès que la carte est perdue ou déconnectée,
// sans attendre la fin de la commande ni celles d'avant : l'écriture série ne
// doit jamais bloquer le composant MicroPython.
function executerSansAttendre(courant, commande) {
  const resultat = executer(courant, commande);
  if (!perte) return resultat;
  const { rejets } = perte;
  return new Promise((resolve, reject) => {
    rejets.add(reject);
    resultat.then(resolve, reject).finally(() => rejets.delete(reject));
  });
}

// La carte n'est plus utilisable (débranchée, lecture série en erreur) : on
// repasse à « non connectée », sauf si une autre connexion a déjà pris le relais.
function perdre(courant, erreur) {
  if (dap !== courant) return;
  const appareil = peripherique;
  dap = null;
  peripherique = null;
  appareilPerdu = appareil;
  // arreterBoucle() ne rejette jamais.
  if (boucle) void arreterBoucle(boucle);
  boucle = null;
  perte?.rejeter(erreur);
  perte = null;
  // fermer() ne rejette jamais.
  void suivreLiberation(fermer(courant, appareil));
  oublierActivite();
  changer({ connectee: false, ...poserErreur(erreur), activite: 0 });
}

// Octets reçus de la carte : voyant d'activité, console (texte décodé en
// continu, un caractère peut être coupé entre deux lectures) et écouteurs
// des octets bruts.
function recevoir(courant, octets, decodeur) {
  if (dap !== courant) return;
  signalerActivite(octets.length);
  const texte = decodeur.decode(octets, { stream: true });
  if (texte) {
    tampon.ajouter(texte);
    planifierLignes();
  }
  for (const fn of [...ecouteursSerie]) {
    // Un écouteur en erreur ne doit pas arrêter la lecture de la console.
    try {
      fn(octets);
    } catch (err) {
      console.error(err);
    }
  }
}

// Pause de la boucle, que arreterBoucle() abrège. Arrêt demandé pendant la
// lecture qui précède : pas de pause du tout.
function pause(lecture) {
  return new Promise((resolve) => {
    if (lecture.arret) {
      resolve();
      return;
    }
    lecture.reveil = resolve;
    lecture.minuterie = setTimeout(resolve, PAUSE_LECTURE_MS);
  });
}

// Lance la lecture série de la connexion courante : relit tout de suite tant
// que des octets arrivent, attend PAUSE_LECTURE_MS sinon. Une lecture en
// erreur fait perdre la carte, avec un message en français.
function demarrerSerie() {
  const courant = dap;
  const decodeur = new TextDecoder('utf-8');
  const lecture = {
    arret: false,
    reveil: null,
    minuterie: null,
    fin: null,
    enRetard: false,
    derniere: 0,
  };
  // Une lecture, à appeler dans la file des commandes. Pleine, d'autres octets attendent sans doute.
  lecture.lire = async () => {
    const donnees = await courant.serialRead();
    const octets = donnees ? new Uint8Array(donnees) : null;
    lecture.derniere = performance.now();
    lecture.enRetard = octets?.length >= PAQUET_SERIE;
    if (octets?.length) recevoir(courant, octets, decodeur);
    return Boolean(octets?.length);
  };
  lecture.fin = (async () => {
    try {
      while (!lecture.arret && dap === courant) {
        if (!(await executer(courant, lecture.lire))) await pause(lecture);
      }
    } catch (err) {
      if (!lecture.arret) perdre(courant, francaise(err, 'console'));
    }
  })();
  boucle = lecture;
}

// Un composant a besoin du port série d'une carte connectée sans lui : le lire désormais. Pas
// pendant un flash, dont la fin relance la lecture.
function lireDesormais() {
  if (sansSerie === null) return;
  sansSerie = null;
  if (!dap) return;
  const courant = dap;
  // Avant la première lecture : la file garde l'ordre. Un échec se verra à cette lecture.
  executer(courant, () => courant.setSerialBaudrate(BAUDS)).catch(() => {});
  if (!flashEnCours) demarrerSerie();
}

// Arrête une boucle de lecture : réveille sa pause, et renvoie la promesse de
// sa fin (après la lecture en cours, s'il y en a une). Ne rejette jamais.
function arreterBoucle(lecture) {
  lecture.arret = true;
  clearTimeout(lecture.minuterie);
  lecture.reveil?.();
  return lecture.fin;
}

async function arreterSerie() {
  if (!boucle) return;
  const lecture = boucle;
  await arreterBoucle(lecture);
  if (boucle === lecture) boucle = null;
}

function ecouterDeconnexion() {
  if (ecouteDeconnexion) return;
  ecouteDeconnexion = true;
  navigator.usb.addEventListener('disconnect', (evenement) => {
    if (dap && evenement.device === peripherique) {
      perdre(dap, erreurPour(dire('debranchee'), 'debranchee'));
      return;
    }
    // Carte débranchée pendant une lecture série : l'erreur de transfert
    // arrive souvent avant cet événement, et perdre() a déjà affiché l'erreur
    // de la console. La carte est bien partie : le message habituel la
    // remplace, sauf si le lecteur a déjà relancé une connexion.
    if (!dap && evenement.device === appareilPerdu && !etat.connexion) {
      appareilPerdu = null;
      changer(poserErreur(erreurPour(dire('debranchee'), 'debranchee')));
    }
  });
}

// Arrête la console, déconnecte la carte et repart de l'état initial (plus
// de console, de statut ni d'erreur). L'appelant vérifie avant que la carte
// est connectée et libre : jamais pendant une connexion ou un téléversement.
async function relacher() {
  const courant = dap;
  const appareil = peripherique;
  const boucleCourante = boucle;
  // Dès maintenant, perdre(), les données série et les commandes de cette
  // connexion sont ignorées ; les écritures en attente sont refusées.
  dap = null;
  peripherique = null;
  boucle = null;
  perte?.rejeter(erreurPour(dire('sans-carte'), 'sans-carte'));
  perte = null;
  tampon.vider();
  oublierActivite();
  changer(ETAT_INITIAL);
  await suivreLiberation(
    (async () => {
      if (boucleCourante) await arreterBoucle(boucleCourante);
      await fermer(courant, appareil);
    })(),
  );
}

// Plus aucun composant affiché depuis DELAI_LIBERATION_MS : libère la carte.
// Pendant une connexion ou un téléversement, ne fait rien : la fin de
// l'opération replanifie la libération.
async function liberer() {
  minuterieLiberation = null;
  if (!peutLiberer({ abonnes: abonnes.size, occupee: etat.occupee, connectee: dap !== null })) {
    return;
  }
  await relacher();
}

// Bouton « Déconnecter » : libère la carte tout de suite, pour un Codespace
// ou l'Arduino IDE. Refusé pendant une connexion ou un téléversement : un
// flash interrompu peut laisser la carte inutilisable jusqu'au redémarrage
// de son DAPLink.
async function deconnecter() {
  if (!peutDeconnecter({ occupee: etat.occupee, connectee: dap !== null })) return;
  annulerLiberation();
  await relacher();
}

function planifierLiberation() {
  if (minuterieLiberation !== null) return;
  minuterieLiberation = setTimeout(liberer, DELAI_LIBERATION_MS);
}

function annulerLiberation() {
  if (minuterieLiberation === null) return;
  clearTimeout(minuterieLiberation);
  minuterieLiberation = null;
}

function apresOperation(partie = {}) {
  changer({ ...partie, occupee: false });
  if (abonnes.size === 0) planifierLiberation();
}

// Carte déjà autorisée pour le site (sur cette page, ou avant un
// rechargement) : reprise sans la fenêtre de choix si c'est la seule STeaMi
// autorisée. null s'il n'y en a aucune, s'il y en a plusieurs (le lecteur
// choisit), ou si getDevices est absent ou échoue. getDevices ne consomme pas
// l'activation du clic et répond vite : requestDevice, s'il le faut, suit
// toujours de près le clic.
async function carteAutorisee() {
  try {
    const appareils = (await navigator.usb.getDevices?.()) ?? [];
    const steami = appareils.filter((appareil) => appareil?.vendorId === VENDOR_ID_DAPLINK);
    return steami.length === 1 ? steami[0] : null;
  } catch {
    return null;
  }
}

// La seule carte déjà autorisée, sinon celle que le lecteur choisit dans la fenêtre du navigateur.
async function choisirCarte() {
  return (
    (await carteAutorisee()) ??
    (await navigator.usb.requestDevice({ filters: [{ vendorId: VENDOR_ID_DAPLINK }] }))
  );
}

// id : l'exemple sous lequel on a cliqué, qui affichera une éventuelle erreur.
// choisir : donne l'appareil USB à ouvrir, pour une page qui a sa propre fenêtre de choix
// (l'éditeur MakeCode) ou qui se reconnecte sans clic.
// serie : false pour un composant qui ne montre rien du port série. Il reste alors à
// l'ordinateur, jusqu'à ce qu'un autre composant le lise ou téléverse un programme.
async function connecter(id, urlDapjs = URL_DAPJS, { choisir = choisirCarte, serie = true } = {}) {
  if (dap || etat.occupee) return;
  appareilPerdu = null;
  // Tampon, console et messages sont ceux de la connexion précédente.
  tampon.vider();
  oublierActivite();
  changer({ ...ETAT_INITIAL, occupee: true, connexion: true, dernierClic: id });
  let appareil = null;
  let nouvelle = null;
  try {
    // Choix de la carte d'abord : requestDevice doit suivre de près le clic
    // de l'utilisateur.
    appareil = await choisir();
    // Une libération pas encore finie garde l'interface USB : on l'attend.
    await liberation;
    await chargerDapjs(urlDapjs);
    // Réponse laissée dans la file du DAPLink par un onglet fermé en pleine
    // commande : sans cela, DAP.js lirait la réponse de l'échange précédent
    // (« Bad response for 8 -> 17 ») à chaque connexion (voir resynchro.mjs).
    // Pas resynchronisé : DAP.js échouerait sur une réponse décalée, avec un
    // message brut (« Bad response for 8 -> 0 », issue #88).
    const { synchronisee } = await resynchroniser(new window.DAPjs.WebUSB(appareil));
    if (!synchronisee) throw erreurPour(dire('daplink-decale'), 'daplink-decale');
    nouvelle = new window.DAPjs.DAPLink(new window.DAPjs.WebUSB(appareil));
    const connexion = nouvelle;
    // DAP.js émet l'avancement du flash (de 0 à 1) après chaque paquet, puis
    // 1 à la fin. Ignoré hors téléversement (progression à null).
    nouvelle.on(window.DAPjs.DAPLink.EVENT_PROGRESS, (progression) => {
      if (dap === connexion) envoiCommence = true;
      if (dap !== connexion || etat.progression === null) return;
      if (progressionChangee(etat.progression, progression)) changer({ progression });
    });
    await nouvelle.connect();
    // Un composant de la page écoute déjà : il a besoin de la lecture.
    sansSerie = serie || ecouteursSerie.size > 0 ? null : id;
    // Sinon, le débit choisi par l'autre logiciel reste aussi.
    if (sansSerie === null) await nouvelle.setSerialBaudrate(BAUDS);
    file = Promise.resolve();
    perte = nouvellePerte();
    dap = nouvelle;
    peripherique = appareil;
    ecouterDeconnexion();
    changer({ connectee: true });
    if (sansSerie === null) demarrerSerie();
  } catch (err) {
    // Connexion à moitié ouverte : la refermer, sinon l'interface reste prise
    // et la tentative suivante croit la carte utilisée par un autre onglet.
    if (nouvelle) await fermer(nouvelle, appareil);
    changer({
      connectee: false,
      ...poserErreur(francaise(err, 'connexion')),
    });
  } finally {
    apresOperation({ connexion: false });
  }
}

// Un onglet fermé pendant un flash laisse ouvert le flux d'écriture du DAPLink,
// qui refuse alors d'en ouvrir un autre (issue #226) : le fermer, puis
// recommencer une fois. DAP.js donne « Flash error » à l'ouverture comme à la
// fermeture du flux ; à l'ouverture, aucun octet n'est encore parti. Ne jamais
// fermer un flux déjà fermé : le DAPLink lève une assertion et pose un
// ASSERT.TXT sur son volume.
async function flasherFlux(courant, donnees) {
  envoiCommence = false;
  try {
    await courant.flash(donnees);
  } catch (err) {
    if (envoiCommence || err?.message !== 'Flash error' || dap !== courant) throw err;
    try {
      // Sa réponse ne compte pas : le flux est fermé même si le programme
      // coupé est déclaré incomplet.
      await courant.send(COMMANDE_FERMER_FLUX);
    } catch {
      throw err;
    }
    await courant.flash(donnees);
  }
}

// Téléverse un .bin : chemin commun à televerser et flasherFirmware.
// Le bouton est bloqué dès l'appel : obtenirDonnees() (le téléchargement du
// .bin) se fait pendant que la carte est réservée. Si le téléchargement
// échoue, l'ancien programme continue et garde sa console. Sinon : arrête la
// lecture série, puis vide la console (dans cet ordre, pour que rien de
// l'ancien programme n'y passe), téléverse en suivant la progression, et
// relance la lecture. Pas de dap.reset() : le DAPLink redémarre déjà la
// carte à la fin du flash. Un seul cas de nouvel essai automatique : le flux
// resté ouvert (flasherFlux). Après un autre échec, le DAPLink peut être
// désynchronisé, le lecteur doit le réinitialiser.
// Ne rejette jamais : l'erreur est dans l'état. Renvoie true si le flash a
// réussi.
async function flasher(id, obtenirDonnees) {
  if (!dap || etat.occupee) return false;
  const courant = dap;
  let reussi = false;
  // La console de cet autre composant montre ce que son programme écrit.
  if (id !== sansSerie) lireDesormais();
  changer({ occupee: true, erreur: null, raison: null, dernierClic: id });
  try {
    const donnees = await obtenirDonnees();
    // Carte perdue pendant le téléchargement : perdre() a posé le message,
    // il n'y a plus rien à téléverser.
    if (dap !== courant) return false;
    await arreterSerie();
    tampon.vider();
    oublierActivite();
    changer({ programmeActif: null, lignes: [], activite: 0, progression: 0 });
    flashEnCours = true;
    // Le flash coupe le port SWD.
    memoire = null;
    try {
      await executer(courant, () => flasherFlux(courant, donnees));
    } finally {
      flashEnCours = false;
    }
    if (dap === courant) {
      changer({ programmeActif: id });
      reussi = true;
    }
  } catch (err) {
    // Carte débranchée entre-temps : perdre() a déjà posé le message.
    if (dap === courant) changer(poserErreur(francaise(err, 'televersement')));
  } finally {
    if (dap === courant && !boucle && sansSerie === null) demarrerSerie();
    // Réussi ou non, la barre de progression disparaît.
    apresOperation({ progression: null });
  }
  return reussi;
}

// Téléverse le programme d'un exemple Arduino.
async function televerser(id, obtenirDonnees) {
  await flasher(id, obtenirDonnees);
}

// Installe le firmware MicroPython (url : son .bin sur le wiki), depuis le
// composant id, qui affiche la progression, l'erreur, puis la console.
// Renvoie true si le flash a réussi.
function flasherFirmware(id, url) {
  return flasher(id, () => telechargerFirmware(url));
}

// Écrit des octets déjà téléchargés (ArrayBuffer), sans nouvelle requête :
// le .hex d'installation de la pile radio, lu avant DELETE, est écrit tel
// quel après, même si le réseau tombe entre-temps. Renvoie true si le flash a
// réussi.
function flasherDonnees(id, donnees) {
  return flasher(id, () => donnees);
}

// Envoie des octets sur le port série de la carte, par paquets de
// PAQUET_SERIE octets : DAP.js envoie un octet par caractère (son code), on
// ne lui passe donc jamais de texte UTF-8. Rejette tout de suite, avec une
// ErreurLecteur en français, sans carte, pendant un flash ou quand la carte
// est perdue : ne reste jamais bloquée.
async function ecrireSerie(octets) {
  const courant = dap;
  verifierEcriture(courant);
  for (let debut = 0; debut < octets.length; debut += PAQUET_SERIE) {
    verifierEcriture(courant);
    const paquet = octets.subarray(debut, debut + PAQUET_SERIE);
    try {
      await executerSansAttendre(courant, () =>
        courant.serialWrite(String.fromCharCode(...paquet)),
      );
    } catch (err) {
      throw francaise(err, 'ecriture');
    }
  }
}

// La carte peut-elle recevoir une écriture série (avant chaque paquet) ?
function verifierEcriture(courant) {
  if (!courant || dap !== courant) throw erreurPour(dire('sans-carte'), 'sans-carte');
  if (flashEnCours) throw erreurPour(dire('flash-en-cours'), 'flash-en-cours');
}

// fn(octets: Uint8Array) reçoit les octets bruts de la carte, tant que la
// console est lue. Renvoie la fonction qui retire l'écouteur.
function ecouterSerie(fn) {
  ecouteursSerie.add(fn);
  lireDesormais();
  return () => {
    ecouteursSerie.delete(fn);
  };
}

// Réponse brute (DataView) à la commande vendeur 0x9F du DAPLink. null sans
// carte, pendant un flash ou sur une erreur : ne rejette jamais.
async function lireReponseVersionDaplink() {
  const courant = dap;
  if (!courant || flashEnCours) return null;
  try {
    return (await executerSansAttendre(courant, () => courant.send(COMMANDE_VERSION))) ?? null;
  } catch {
    return null;
  }
}

// Registre DHCSR du Cortex-M4 et son bit S_RESET_ST (collant, remis à zéro
// par sa lecture) : levé si le cœur a redémarré depuis la lecture précédente
// (bouton Reset, chien de garde, coupure).
const DHCSR = 0xe000edf0;
const S_RESET_ST = 1 << 25;
// Registres du port de débogage (DP) et demandes d'alimentation du débogage
// (CSYSPWRUPREQ | CDBGPWRUPREQ) et leurs accusés (bits 31 et 29) dans CTRL/STAT.
const DP_ABORT = 0;
const DP_CTRL_STAT = 4;
const DP_SELECT = 8;
const ABORT_EFFACER = 0x1e;
const DEMANDE_ALIMENTATION = 0x50000000;
const ACCUSE_ALIMENTATION = 0xa0000000;

// DAP_Connect (CMSIS-DAP), et le port SWD, pour lui et pour selectProtocol().
const COMMANDE_CONNECT = 0x02;
const PORT_SWD = 1;

// Un DAPLink coupe ses broches SWD à la fin d'un flash (swd_off), et DAP.js ne
// les rouvre pas : il faut un nouveau DAP_Connect, puis la séquence SWD.
async function rouvrirSwd(courant) {
  await courant.send(COMMANDE_CONNECT, new Uint8Array([PORT_SWD]));
  await courant.selectProtocol(PORT_SWD);
}

// Demande l'alimentation du débogage. Pas adi.connect() : il attend l'accusé
// sans délai maximal et bloquerait la console si la carte ne répondait pas.
async function alimenterDebogage(courant) {
  const adi = new window.DAPjs.ADI(courant);
  await adi.readDP(DP_ABORT);
  await adi.writeDP(DP_ABORT, ABORT_EFFACER);
  await adi.writeDP(DP_SELECT, 0);
  await adi.writeDP(DP_CTRL_STAT, DEMANDE_ALIMENTATION);
  return adi;
}

async function debogageAlimente(adi) {
  const etat = await adi.readDP(DP_CTRL_STAT);
  return (etat & ACCUSE_ALIMENTATION) >>> 0 === ACCUSE_ALIMENTATION;
}

// S_RESET_ST, ou null si le débogage n'est pas alimenté. Rejette si le SWD
// échoue.
async function lireDrapeauReset(courant) {
  // L'alimentation est coupée à la fin : accederMemoire devra la redemander.
  memoire = null;
  const adi = await alimenterDebogage(courant);
  try {
    if (!(await debogageAlimente(adi))) return null;
    return ((await adi.readMem32(DHCSR)) & S_RESET_ST) !== 0;
  } finally {
    await adi.writeDP(DP_CTRL_STAT, 0);
  }
}

// Le cœur a-t-il redémarré depuis la lecture précédente ? Lu par SWD à travers
// le DAPLink, sur la connexion de la console. null sans carte, pendant un
// flash ou sur une erreur : ne rejette jamais.
async function lireResetCoeur() {
  const courant = dap;
  if (!courant || flashEnCours) return null;
  try {
    return await executerSansAttendre(courant, async () => {
      try {
        return await lireDrapeauReset(courant);
      } catch {
        await rouvrirSwd(courant);
        return lireDrapeauReset(courant);
      }
    });
  } catch {
    return null;
  }
}

// L'incrément automatique d'adresse du port de débogage revient au début du
// kilo-octet, et DAP.js n'écrit l'adresse qu'une fois par bloc : un bloc ne
// doit pas franchir cette frontière.
const PAGE_MEMOIRE = 1024;

// [adresse, premier mot, nombre de mots] de chaque bloc.
function blocsMemoire(adresse, nombre) {
  const blocs = [];
  for (let fait = 0; fait < nombre;) {
    const debut = adresse + 4 * fait;
    const taille = Math.min(nombre - fait, (PAGE_MEMOIRE - (debut % PAGE_MEMOIRE)) / 4);
    blocs.push([debut, fait, taille]);
    fait += taille;
  }
  return blocs;
}

// Lectures de la console, au plus, avant un accès à la mémoire : de quoi vider deux fois les 512
// octets que garde le DAPLink.
const RATTRAPAGE_MAX = 16;

// Âge de la dernière lecture de la console, en ms, à partir duquel un accès à la mémoire en refait
// une. Un port série plein, à 115200 bauds, remplit ces 512 octets en 44 ms.
const CONSOLE_ANCIENNE_MS = 10;

// Un accès à la mémoire prend plusieurs échanges USB. Si les accès s'enchaînent, une seule lecture de
// la console entre deux ne suit pas un port série plein, et le DAPLink perd des caractères : lire
// d'abord ce qui attend. La dernière lecture, même incomplète, ne dit rien de ce qui est arrivé depuis.
async function rattraperConsole(courant) {
  const lecture = boucle;
  for (let i = 0; i < RATTRAPAGE_MAX; i += 1) {
    if (!lecture || lecture.arret || dap !== courant) return;
    if (!lecture.enRetard && performance.now() - lecture.derniere < CONSOLE_ANCIENNE_MS) return;
    await lecture.lire();
  }
}

async function ouvrirMemoire(courant) {
  const adi = await alimenterDebogage(courant);
  if (!(await debogageAlimente(adi))) throw new Error('Debug port not powered');
  return { courant, adi };
}

// Lit et écrit la mémoire de la carte par SWD, pendant que son programme
// tourne. fn({ lire, ecrire }) passe dans la file des commandes USB : elle doit
// être courte, la console attend. lire(adresse, nombre) donne un Uint32Array,
// ecrire(adresse, mots) écrit un Uint32Array ; l'adresse est un multiple de 4.
// Renvoie ce que fn renvoie. Le débogage reste alimenté d'un appel à l'autre.
// Rejette sans carte, pendant un flash, ou si un échange échoue : l'appel
// suivant rouvre alors le port. Le programme peut avoir redémarré entre deux
// appels : à l'appelant de vérifier ce qu'il lit.
async function accederMemoire(fn) {
  const courant = dap;
  verifierEcriture(courant);
  return executerSansAttendre(courant, async () => {
    await rattraperConsole(courant);
    if (memoire?.courant !== courant) {
      try {
        memoire = await ouvrirMemoire(courant);
      } catch {
        await rouvrirSwd(courant);
        memoire = await ouvrirMemoire(courant);
      }
    }
    const { adi } = memoire;
    try {
      return await fn({
        async lire(adresse, nombre) {
          const mots = new Uint32Array(nombre);
          for (const [debut, rang, taille] of blocsMemoire(adresse, nombre)) {
            await rattraperConsole(courant);
            mots.set(await adi.readBlock(debut, taille), rang);
          }
          return mots;
        },
        async ecrire(adresse, mots) {
          for (const [debut, rang, taille] of blocsMemoire(adresse, mots.length)) {
            await rattraperConsole(courant);
            await adi.writeBlock(debut, mots.slice(rang, rang + taille));
          }
        },
      });
    } catch (err) {
      memoire = null;
      throw err;
    }
  });
}

// Version du DAPLink STeaMi ({ numero, date }), par sa commande vendeur 0x9F.
// null sans carte, pendant un flash, sur une erreur ou une réponse inconnue
// (DAPLink d'origine) : ne rejette jamais.
async function lireVersionDaplink() {
  return lireVersionSteami(await lireReponseVersionDaplink());
}

// Redémarre la carte (dap.reset()). Renvoie true si le DAPLink dit l'avoir
// fait, false sinon : ceux d'avant la release 2026-11-25 ne savent pas le faire.
// Rejette avec une ErreurLecteur en français sans carte, pendant un flash ou
// en cas d'échec.
async function redemarrer() {
  const courant = dap;
  if (!courant) throw erreurPour(dire('sans-carte'), 'sans-carte');
  if (flashEnCours) throw erreurPour(dire('flash-en-cours'), 'flash-en-cours');
  try {
    const fait = await executerSansAttendre(courant, () => {
      memoire = null;
      return courant.reset();
    });
    return fait === true;
  } catch (err) {
    throw francaise(err, 'redemarrage');
  }
}

// Chaque composant affiché est abonné : le dernier désabonnement (le lecteur
// a quitté la page) planifie la libération de la carte, un nouvel abonnement
// l'annule.
function abonner(fn) {
  abonnes.add(fn);
  annulerLiberation();
  return () => {
    abonnes.delete(fn);
    if (abonnes.size === 0) planifierLiberation();
  };
}

export const carte = {
  connecter,
  televerser,
  flasherFirmware,
  flasherDonnees,
  ecrireSerie,
  ecouterSerie,
  lireVersionDaplink,
  lireReponseVersionDaplink,
  lireResetCoeur,
  accederMemoire,
  redemarrer,
  deconnecter,
  abonner,
  get etat() {
    return etat;
  },
  get numeroSerie() {
    return peripherique?.serialNumber ?? null;
  },
};
