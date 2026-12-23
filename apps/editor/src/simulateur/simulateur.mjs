// The simulated board as the page sees it: it loads the engine in a worker, runs and
// stops the programs, and gives their output to a console and curves of its own, apart
// from those of the board. Without DOM: useSimulateur.js wires it to React.
import { GARDE } from '../carte/suivi.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { creerAir, hexDe } from './air.mjs';
import { creerAnalyseur } from './analyseur.mjs';
import { creerAppareils } from './appareils.mjs';
import { creerExtensions } from './extensions/extensions.mjs';
import { HAUTEUR, LARGEUR, creerMemoire, horlogeCommune } from './memoire.mjs';
import { creerSon } from './son.mjs';
import { CONFIG_DE_DEPART } from './stockage.mjs';
import { decrireSignal } from './signaux.mjs';

// Output given to the console and the curves at each frame, in characters: more would
// hold the page for too long.
const PAR_IMAGE = 16 * 1024;

// A frame that does not come (tab just hidden) is not awaited longer.
const DELAI_IMAGE_MS = 500;

// Beyond, a loading has failed: a network that accepts the request and sends nothing.
// Generous: 1.3 MB for a slow mobile network.
const DELAI_CHARGEMENT_MS = 120_000;

const AUCUN = Object.freeze([]);

const ENTETE_TRACE = 'Traceback (most recent call last):';

// Calls fn at the next frame. A hidden tab has no frames, and its timers are slow: there
// is nothing to keep fluid, so at once.
function parImage(fn) {
  if (globalThis.document?.hidden) {
    fn();
    return;
  }
  let fait = false;
  const uneFois = () => {
    if (fait) return;
    fait = true;
    clearTimeout(minuterie);
    fn();
  };
  const minuterie = setTimeout(uneFois, DELAI_IMAGE_MS);
  globalThis.requestAnimationFrame?.(uneFois);
}

// The error at the end of the output of a program that ended with one; null when it is
// not there (an engine that broke says it in one line, without a trace).
function traceFinale(sortie) {
  const debut = sortie.lastIndexOf(ENTETE_TRACE);
  if (debut < 0 || sortie.lastIndexOf(TEXTES.simulateurArrete('')) > debut) return null;
  return sortie.slice(debut);
}

// creerWorker(): a new worker of moteur.worker.mjs; chargerLecture(): capteursUtilises.mjs, or
// its promise: what the program needs is read there before it runs; base: the absolute URL of
// the folder simulateur/ of the site. journal, courbes: those of the simulator (creerJournal,
// creerCourbes). isolation: 'ok', 'cadre' (the page is in a frame) or 'refusee'; without
// 'ok', nothing is ever loaded. planifier(fn): calls fn at the next frame.
// delaiChargement: how long a loading may take, in ms. horloge, minuteur: those of the
// logic analyser (analyseur.mjs). ouvrirCanal(): a BroadcastChannel to the other tabs, the
// air of the radio (air.mjs), a new one at each call; null without one: the board is alone.
// extensions: what creerExtensions() needs of the page (extensions/extensions.mjs), and modules
// of creerAppareils() under Node. creerContexte(): a new AudioContext, for the buzzer (son.mjs).
// The end of the file that the page shows: its last whole lines, in this many bytes.
const FIN_OCTETS = 2048;
function finDuFichier(page) {
  const { taille } = page.lire();
  const texte = new TextDecoder().decode(page.contenu(Math.max(0, taille - FIN_OCTETS)));
  return taille > FIN_OCTETS ? texte.slice(texte.indexOf('\n') + 1) : texte;
}

export function creerSimulateur({
  creerWorker,
  journal,
  courbes,
  isolation,
  base,
  planifier = parImage,
  delaiChargement = DELAI_CHARGEMENT_MS,
  horloge,
  minuteur,
  ouvrirCanal = () => null,
  creerContexte = () => new AudioContext(),
  chargerLecture = () => import('./capteursUtilises.mjs'),
  extensions: { modules, ...venues } = {},
}) {
  // Only an isolated page has SharedArrayBuffer.
  const memoire = isolation === 'ok' ? creerMemoire() : null;
  const son = creerSon({ creerContexte, horloge: horlogeCommune });
  const canal = memoire && ouvrirCanal();
  const air = canal && creerAir({ memoire, canal, surChangement: () => publier() });
  const appareils =
    air &&
    creerAppareils({
      ouvrirCanal,
      modules,
      planifier,
      carte: hexDe(memoire.adresse),
      surChangement: () => publier(),
    });
  const extensions =
    appareils && creerExtensions({ ...venues, appareils, surChangement: () => publier() });
  let image = new Uint8Array((LARGEUR * HAUTEUR) / 2);
  let led = Object.freeze({ rouge: false, vert: false, bleu: false });
  let broches = Object.freeze({ entrees: [], analogiques: [], signaux: [] });
  let stockage = null;
  let versionStockage = -1;
  let jacdac = Object.freeze({ modules: [] });

  let etat = 'absent';
  let probleme = memoire
    ? null
    : Object.freeze({ cause: isolation, message: TEXTES.simulateurIsolation[isolation] });
  let worker = null; // the only one whose messages count
  let limite = null; // the timer of its loading
  let demande = null; // the project to run once the engine is ready
  let lecture = null; // what chargerLecture() gave, kept from one engine to the next
  let pret = false; // the engine of worker
  let fin = null;
  let traceback = null;
  let dejaCharge = false; // an engine was ready once in this page
  let echecChargement = false; // the last loading failed, asked for or not
  let lancement = null;

  let recus = []; // output not yet given to the console
  let donne = ''; // given to it, shown at the next frame
  let derniers = ''; // the end of the output, where the error is
  let planifie = false;

  let version = 0;
  const abonnes = new Set();

  function publier() {
    version += 1;
    for (const fn of [...abonnes]) fn();
  }

  const analyseur = creerAnalyseur({ horloge, minuteur, surChangement: publier });

  function oublierSortie() {
    recus = [];
    donne = '';
    derniers = '';
  }

  function donner(texte) {
    journal.ajouter(texte);
    courbes.ajouter(texte);
    derniers = (derniers + texte).slice(-GARDE);
  }

  function demanderImage() {
    if (planifie) return;
    planifie = true;
    planifier(() => {
      planifie = false;
      // Shown by the console, which asked for this frame first.
      if (donne) memoire.accuser(donne);
      donne = '';
      let n = 0;
      let taille = 0;
      while (n < recus.length && taille < PAR_IMAGE) taille += recus[n++].length;
      if (n === 0) return;
      donne = recus.splice(0, n).join('');
      donner(donne);
      demanderImage();
    });
  }

  function limiterChargement() {
    clearTimeout(limite);
    limite = setTimeout(() => {
      echouerChargement();
      publier();
    }, delaiChargement);
    limite.unref?.(); // Node, for the tests: it does not wait for it
  }

  function quitterWorker() {
    clearTimeout(limite);
    worker?.terminate();
    worker = null;
  }

  // Once for all the engines; tried again with the next one when it fails.
  function chargerAussiLecture() {
    if (lecture) return;
    const suite = (venue) => {
      lecture = venue;
      ouvrir();
    };
    const pour = worker;
    const venue = chargerLecture();
    if (typeof venue?.then !== 'function') {
      suite(venue);
      return;
    }
    venue.then(suite, () => {
      if (worker !== pour) return;
      echouerChargement();
      publier();
    });
  }

  // The board is ready: its engine, and the reading of the programs.
  function ouvrir() {
    if (!pret || !lecture || etat !== 'chargement') return;
    clearTimeout(limite);
    etat = 'pret';
    dejaCharge = true;
    if (demande) lancer();
    publier();
  }

  // Told only to a student who waits for it: the next run tries again.
  function echouerChargement() {
    quitterWorker();
    etat = 'absent';
    echecChargement = true;
    if (demande) {
      probleme = Object.freeze({ cause: 'chargement', message: TEXTES.simulateurEchec });
    }
    demande = null;
  }

  function charger() {
    quitterWorker();
    probleme = null;
    etat = 'chargement';
    echecChargement = false;
    memoire.renouveler();
    pret = false;
    try {
      const nouveau = creerWorker();
      worker = nouveau;
      const ecouter = (type, fn) =>
        nouveau.addEventListener(type, (evenement) => {
          if (worker === nouveau) fn(evenement);
        });
      ecouter('message', ({ data }) => recevoir(data));
      ecouter('error', ({ message }) => casser(message));
      ecouter('messageerror', () => casser());
      nouveau.postMessage({
        type: 'preparer',
        tampon: memoire.tampon,
        stockage: memoire.stockage.tampon,
        base,
      });
      limiterChargement();
      chargerAussiLecture();
    } catch {
      echouerChargement();
    }
  }

  // An engine runs one program only: the next one is prepared at once.
  function terminer(raison) {
    air?.arreter();
    oublierSortie();
    fin = raison;
    charger();
    publier();
  }

  function finirSortie() {
    if (recus.length) donner(recus.join(''));
    recus = [];
  }

  function lancer() {
    const { fichiers } = demande;
    demande = null;
    etat = 'execution';
    const { modulesJacdac: jacdac } = lecture.lireProgramme(fichiers);
    worker.postMessage({ type: 'executer', fichiers, jacdac });
  }

  function recevoir(message) {
    switch (message.type) {
      case 'pret':
        pret = true;
        ouvrir();
        break;
      case 'echec':
        echouerChargement();
        publier();
        break;
      case 'annonce':
        air?.publier(message.etat);
        break;
      case 'lien':
        air?.transmettre(message.a, message.message);
        break;
      case 'place':
        memoire.deposerTout();
        break;
      case 'sortie':
        recus.push(message.texte);
        demanderImage();
        break;
      case 'son':
        son.jouer(memoire.lireNotes());
        break;
      case 'fin':
        // Its notes go on as they are planned: the last one may have an end after it.
        finirSortie();
        if (message.raison === 'erreur') traceback = traceFinale(derniers);
        if (traceback) {
          journal.retirerFin(traceback);
          courbes.retirerFin(traceback);
        }
        terminer(message.raison);
        break;
    }
  }

  // The worker itself broke: it sends nothing more.
  function casser(raison) {
    if (etat !== 'execution') {
      echouerChargement();
      publier();
      return;
    }
    son.arreter();
    finirSortie();
    const saut = journal.finDeLigne ? '' : '\n';
    journal.ajouter(`${saut}${TEXTES.simulateurArrete(raison || 'worker error')}\n`);
    terminer('erreur');
  }

  function reglerSon(oui) {
    if (!memoire || son.actif === oui) return;
    if (oui) son.activer();
    else son.couper();
    memoire.ecouter(oui);
    publier();
  }

  // Stops the program at once, or cancels the one that waits for the engine.
  function arreterProgramme() {
    if (etat === 'execution') {
      son.arreter();
      terminer('arret');
    } else if (demande) {
      demande = null;
      fin = 'arret';
      publier();
    }
  }

  return {
    // 'absent', 'chargement', 'pret' or 'execution'.
    get etat() {
      return etat;
    },
    // Why it is 'absent', { cause, message }: 'cadre', 'refusee', or 'chargement' (the
    // next run tries again), of a run only: a loading that nobody asked for fails
    // without a word. null when nothing is wrong.
    get probleme() {
      return probleme;
    },
    // An engine was ready once in this page: the next ones are reloads after a program.
    get dejaCharge() {
      return dejaCharge;
    },
    // The last loading failed, even one that nobody asked for (told by probleme only
    // for a run); the next loading forgets it.
    get echecChargement() {
      return echecChargement;
    },
    // A program runs, or will as soon as the engine is ready.
    get arretPossible() {
      return etat === 'execution' || demande !== null;
    },
    // How the last program ended: 'normale', 'erreur', 'arret'; null before its end.
    get fin() {
      return fin;
    },
    // The Python error that ended the program, taken out of the output, or null.
    get traceback() {
      return traceback;
    },
    // The last project run, for erreurExpliquee() (erreurs/explications.mjs), or null.
    get lancement() {
      return lancement;
    },
    // The image: 240 rows of 120 bytes, two pixels a byte, the left one in the high bits,
    // each an index in PALETTE (palette.mjs). The same array as long as nothing changed.
    get image() {
      image = memoire?.lireImage() ?? image;
      return image;
    },
    // { rouge, vert, bleu }: lit or not. The same object as long as nothing changed.
    get led() {
      const lue = memoire?.lireLed() ?? led;
      if (Object.keys(led).some((c) => led[c] !== lue[c])) led = Object.freeze(lue);
      return led;
    },
    // The pins of the edge connector that the program uses: { entrees, analogiques,
    // signaux }, their names ('P2'), and the lines of the signals (signaux.mjs) while it
    // runs. The same object as long as nothing changed.
    get broches() {
      const lues = memoire?.lireBroches();
      if (!lues) return broches;
      const suite = {
        entrees: lues.entrees,
        analogiques: lues.analogiques,
        signaux: etat === 'execution' ? lues.signaux.map(decrireSignal) : [],
      };
      if (JSON.stringify(suite) !== JSON.stringify(broches)) broches = Object.freeze(suite);
      return broches;
    },
    // What the DAPLink chip keeps for the session: null while it is as on a prepared board
    // (no file, the config zone of the start), else { nom ('TEMP.CSV', null before one is
    // set), taille (bytes), fin (the text of its last lines), config (the text of the zone) }.
    // The same object as long as nothing changed.
    get stockage() {
      const page = memoire?.stockage;
      if (!page || page.version === versionStockage) return stockage;
      versionStockage = page.version;
      const { nom, taille, config } = page.lire();
      const neuf = nom === null && taille === 0 && config === CONFIG_DE_DEPART;
      stockage = neuf ? null : Object.freeze({ nom, taille, fin: finDuFichier(page), config });
      return stockage;
    },
    // The Jacdac modules of the program (memoire.mjs, lireJacdac()): { modules: [{ cle, genre,
    // nom, branche, identifie, anneau }] }, until the next program starts. The same object as
    // long as nothing changed.
    get jacdac() {
      const lu = memoire?.lireJacdac();
      if (lu && JSON.stringify(lu) !== JSON.stringify(jacdac)) jacdac = Object.freeze(lu);
      return jacdac;
    },
    // cle: of a module ('Slider1'), plugged or not.
    brancherJacdac(cle, branche) {
      memoire?.brancherJacdac(cle, branche);
      publier();
    },
    // The button of a Keycap Button or a Rotary Button: 'KeycapButton1'...
    appuyerJacdac(cle) {
      memoire?.appuyer(cle);
    },
    relacherJacdac(cle) {
      memoire?.relacher(cle);
    },
    // The program uses the radio (steami.Radio, bluetooth, aioble), until the next one starts.
    get radio() {
      return memoire?.radio ?? false;
    },
    // The other tabs whose board advertises, or is connected to this one: [{ adresse, nom,
    // distance, connectee }] (air.mjs). The same array as long as nothing changed.
    get voisins() {
      return air?.voisins ?? [];
    },
    // The distance to the board adresse, in meters, the same in its tab.
    reglerDistance(adresse, metres) {
      air?.regler(adresse, metres);
    },
    // The devices added by the pupil, kept from one program to the next (appareils.mjs, liste).
    get appareils() {
      return appareils?.liste ?? AUCUN;
    },
    // How they are added: extensions/extensions.mjs; null without an air.
    get extensions() {
      return extensions;
    },
    // cle: of a device of appareils.
    retirerAppareil(cle) {
      appareils?.retirer(cle);
    },
    deplierAppareil(cle, ouvert) {
      appareils?.deplier(cle, ouvert);
    },
    // The files of the program shown, [{ nom, contenu }], for the devices.
    lireProgramme(fichiers) {
      appareils?.programme(fichiers);
    },
    // The sound of the buzzer is played by the page. False at first, whatever was chosen in the
    // page before; then kept from one program to the next.
    get sonActif() {
      return son.actif;
    },
    // From a click only (son.mjs).
    activerSon: () => reglerSon(true),
    couperSon: () => reglerSon(false),
    // The tab closes: silence, and its board and its devices leave the air.
    fermer() {
      reglerSon(false);
      appareils?.fermer();
      air?.fermer();
    },
    // The bytes of the file of the USB drive.
    contenuFichier: () => memoire?.stockage.contenu() ?? new Uint8Array(0),
    // As deleting it from the USB drive.
    effacerFichier() {
      memoire?.stockage.effacerFichier();
    },
    // Grows at each change that abonner() tells: all the above but the image and the LED,
    // to look at once a frame; the settings; and analyse.
    get version() {
      return version;
    },
    abonner(fn) {
      abonnes.add(fn);
      return () => abonnes.delete(fn);
    },

    // Loads the engine, once the page has nothing more urgent to do. Nothing happens when
    // it is already there.
    preparer() {
      if (!memoire || etat !== 'absent') return;
      charger();
      publier();
    },
    // Runs a project, in place of the program or of the capture that runs.
    executer(projet) {
      if (!memoire) return;
      analyseur.annuler();
      son.arreter();
      demande = { fichiers: projet.fichiers.map(({ nom, contenu }) => ({ nom, contenu })) };
      lancement = Object.freeze({
        projet: projet.id,
        fichiers: projet.fichiers.map((f) => f.nom),
        enMemoire: false,
      });
      oublierSortie();
      journal.vider();
      courbes.vider();
      traceback = null;
      fin = null;
      if (etat === 'pret') lancer();
      else if (etat === 'chargement') limiterChargement();
      else charger();
      publier();
    },
    // Stops what runs: a program, or a capture.
    arreter() {
      analyseur.annuler();
      arreterProgramme();
    },
    // Empties the console, not the curves.
    effacer() {
      journal.vider();
      traceback = null;
      publier();
    },

    // The logic analyser: { capture, enCours, ancienne, erreur }, see analyseur.mjs.
    get analyse() {
      return analyseur.etat;
    },
    // A capture takes the place of the program that runs.
    capturer(reglages) {
      if (!memoire || analyseur.etat.enCours) return;
      arreterProgramme();
      analyseur.capturer(reglages);
    },
    annulerCapture: analyseur.annuler,

    // nom: one of BOUTONS (memoire.mjs).
    appuyer(nom) {
      memoire?.appuyer(nom);
      analyseur.changer(nom, true);
    },
    relacher(nom) {
      memoire?.relacher(nom);
      analyseur.changer(nom, false);
    },
    // capteur: one of capteurs.mjs that is not an action. Kept from one program to the
    // next. undefined in a page that is not isolated.
    regler(capteur, valeur) {
      if (!memoire) return;
      memoire.regler(capteur, valeur);
      publier();
    },
    // action: one of capteurs.mjs that is an action ('secousse'), which starts now.
    declencher(action) {
      memoire?.declencher(action);
    },
    reglage: (capteur) => memoire?.reglage(capteur),
  };
}
