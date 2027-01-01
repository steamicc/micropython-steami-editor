// The simulated board as the page sees it: it loads the engine in a worker, runs and
// stops the programs, and gives their output to a console and curves of its own, apart
// from those of the board. Without DOM: useSimulateur.js wires it to React.
import { GARDE } from '../carte/garde.mjs';
import { nettoyer } from '../carte/texteTape.mjs';
import { TEXTES_SIMULATEUR as TEXTES } from '../textes/simulateur.fr.mjs';
import { ECHANGES_GARDES } from './journalI2c.mjs';
import { FONDS_GARDES } from './journalJacdac.mjs';
import { MESSAGES_GARDES } from './journalSerie.mjs';
import { ajouterLot } from './journalLots.mjs';
import { creerAnalyseur } from './analyseur.mjs';
import { creerCommandes } from './commandes.mjs';
import { relayer, relayerModules } from './courrier.mjs';
import { creerModulesKitA, genreDe } from './kitA/modulesKitA.mjs';
import { HAUTEUR, LARGEUR, creerMemoire, horlogeCommune } from './memoire.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';
import { creerReception } from './retenus.mjs';
import { creerSon } from './son.mjs';
import { CONFIG_DE_DEPART } from './stockage.mjs';
import { FICHIER_PRINCIPAL } from '../projet/principal.mjs';
import { decrireSignal } from './signaux.mjs';

// Output given to the console and the curves at each frame, in characters: more would
// hold the page for too long.
const PAR_IMAGE = 16 * 1024;

// A frame that does not come (tab just hidden) is not awaited longer.
const DELAI_IMAGE_MS = 500;

// Beyond, a loading has failed: a network that accepts the request and sends nothing.
// Generous: 1.3 MB for a slow mobile network.
const DELAI_CHARGEMENT_MS = 120_000;

// A program asked to stop that goes on (it computes without looking at the board, or it
// catches the KeyboardInterrupt) is ended with its engine after this time.
const DELAI_ARRET_MS = 500;

// How often the page looks for what a long computation retains.
const PERIODE_RETENUS_MS = 100;

// The Jacdac modules that a program names are plugged when it starts, by extensions: it does not
// wait for them longer, once the engine is there. The library says that one is missing (J01).
const DELAI_MODULES_MS = 3000;

const AUCUN = Object.freeze([]);

const SANS_ECHANGES = Object.freeze({ liste: AUCUN, oublies: 0, valeur: null });

const SANS_OUVERTS = Object.freeze({ I2CINT: null, I2CEXT: null });

const SANS_MESSAGES = Object.freeze({ liste: AUCUN, oublies: 0 });

const SANS_JACDAC = Object.freeze({ ...SANS_MESSAGES, fond: SANS_MESSAGES });

// Before the first stop of a step by step.
const PAS_DE_DEPART = Object.freeze({
  ...{ arrete: false, ligne: null, precedente: null, variables: AUCUN, total: 0 },
  ...{ echanges: AUCUN, avant: 0, tronques: false },
});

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

// creerWorker(): a new worker of moteur.worker.mjs; chargerLecture(): { lireProgramme(fichiers) },
// or its promise: what the program needs, { modulesJacdac } as in capteursUtilises.mjs, asked for
// before it runs, and compterObjets(fichiers) of the same module, if it has it; base: the absolute URL of the folder simulateur/ of the site. journal, courbes:
// those of the simulator (creerJournal, creerCourbes). isolation: 'ok', 'cadre' (the page is in a
// frame) or 'refusee'; without 'ok', nothing is ever loaded. planifier(fn): calls fn at the next
// frame. delaiChargement: how long a loading may take, delaiArret: a stop, in ms. horloge,
// minuteur: those of the logic analyser (analyseur.mjs). creerContexte(): a new AudioContext, for
// the buzzer (son.mjs). air({ memoire, planifier, surChangement }): what surrounds the board, that
// of creerVoisinage() (voisinage.mjs); without it, or when it gives null, the board is alone:
// neither neighbours nor devices nor modules of extensions (suivreProgramme() plugs those that a
// program names), and extensions is null. Its externes, if it has them, are those of kit A too.
// marquage(source, ligne): main.py with marks around a line to observe (observation/marques.mjs);
// marquagePas(source), nomPris(fichiers): of the same module, main.py marked on every line for
// the step by step, and whether the project already uses the name of the mark.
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
  chargerLecture,
  air: entourer = () => null,
  planifier = parImage,
  delaiChargement = DELAI_CHARGEMENT_MS,
  delaiArret = DELAI_ARRET_MS,
  horloge,
  minuteur,
  creerContexte = () => new AudioContext(),
  marquage,
  marquagePas,
  nomPris,
}) {
  // Only an isolated page has SharedArrayBuffer.
  const memoire = isolation === 'ok' ? creerMemoire() : null;
  const son = creerSon({ creerContexte, horloge: horlogeCommune });
  const {
    air = null,
    appareils = null,
    extensions = null,
    externes = memoire && creerModulesExternes({ memoire, surChangement: () => publier() }),
    suivreProgramme = null,
  } = (memoire && entourer({ memoire, planifier, surChangement: () => publier() })) ?? {};
  // The modules of kit A, for which the page answers as for those of the extensions.
  // What the engine says of them is looked at once an image, as what the program draws (useSuivi.js):
  // a program may light a ring hundreds of times a second.
  let ditParLeMoteur = false;
  const kit =
    memoire && creerModulesKitA({ externes, surChangement: () => !ditParLeMoteur && publier() });
  const ecoutes = externes && {
    recevoir(message) {
      ditParLeMoteur = true;
      try {
        externes.recevoir(message);
      } finally {
        ditParLeMoteur = false;
      }
    },
  };
  const estDuKit = (cle) => genreDe(cle) !== undefined;
  let image = new Uint8Array((LARGEUR * HAUTEUR) / 2);
  let led = Object.freeze({ rouge: false, vert: false, bleu: false });
  let broches = Object.freeze({ entrees: [], analogiques: [], signaux: [] });
  let stockage = null;
  let versionStockage = -1;
  let jacdac = Object.freeze({ modules: kit?.liste ?? AUCUN });

  let etat = 'absent';
  let probleme = memoire
    ? null
    : Object.freeze({ cause: isolation, message: TEXTES.simulateurIsolation[isolation] });
  // The engines, { worker, pret, neuf, limite }: pret, it is loaded; neuf, nothing has run in
  // it; limite: the timer of its loading, or of its stop.
  let moteur = null; // the board
  let releve = null; // the next one, loaded in advance
  let arretEnCours = false; // moteur was asked to stop: what it still says is dropped
  let commande = false; // what runs was typed in the console
  let traceConsole = null;
  // The keyboard, for what runs: null until it looks at it, then { attend }, whether it waits
  // for a line.
  let clavier = null;
  let projet = []; // the files of lancement
  let accorde = projet; // those for which the modules of kit A were plugged last
  let ligneObservee = null; // that of main.py to mark when they run, or null
  let marquePas = null; // what marquagePas() gave of it, when they run step by step
  let pas = null; // the step by step that runs, or why it was refused; see the getter
  let gardes = AUCUN; // the buttons held by a click at a stop, until the next one; see the getter
  let bilan = null; // how it ended; see the getter
  let bilanRecu = null; // that of the program that is about to end
  let vusAuPas = 0; // the exchanges there were at its last stop
  let dernierOrdre = 'etape'; // how it left that stop
  // projet is to run once the engine is ready: { reponses, pret: its Jacdac modules are there, or not
  // awaited any more, null as long as they were not asked for, renoncer(): they are not awaited any
  // more }.
  let demande = null;
  let lecture = null; // what chargerLecture() gave, kept from one engine to the next
  let fin = null;
  let traceback = null;
  let dejaCharge = false; // an engine was ready once in this page
  let echecChargement = false; // the last loading failed, asked for or not
  let lancement = null;

  let recus = []; // output not yet given to the console
  let donne = ''; // given to it, shown at the next frame
  let derniers = ''; // the end of the output, where the error is
  let planifie = false;

  // Told apart from the rest: the batches come several times a second.
  // Those that have ended, by bus the one that waits for its stop, and echanges, with both.
  let finisI2c = SANS_MESSAGES;
  let ouvertsI2c = SANS_OUVERTS;
  let echanges = SANS_ECHANGES;
  const abonnesEchanges = new Set();
  let echangesJacdac = SANS_JACDAC;
  const abonnesJacdac = new Set();
  // Those that have ended, and echangesSpi, which also has that of a selection still held.
  let finisSpi = SANS_MESSAGES;
  let ouvertSpi = null;
  let echangesSpi = SANS_MESSAGES;
  const abonnesSpi = new Set();
  // The lines that the program printed: those that have ended, and messages, which also has the
  // one still open.
  let finis = SANS_MESSAGES;
  let ouvert = null;
  let messagesPrevus = false; // the next frame tells them
  let messages = SANS_MESSAGES;
  const abonnesMessages = new Set();

  let version = 0;
  const abonnes = new Set();

  function publier() {
    version += 1;
    for (const fn of [...abonnes]) fn();
  }

  function changerEchanges(suite) {
    echanges = suite;
    for (const fn of [...abonnesEchanges]) fn();
  }

  function changerEchangesJacdac(suite) {
    echangesJacdac = suite;
    for (const fn of [...abonnesJacdac]) fn();
  }

  function changerEchangesSpi(suite) {
    echangesSpi = suite;
    for (const fn of [...abonnesSpi]) fn();
  }

  function changerMessages(suite) {
    messages = suite;
    for (const fn of [...abonnesMessages]) fn();
  }

  // finis and the items still open after them, each with how many ended before (bus/phrases.mjs).
  function avecOuverts(finis, tenus, taille) {
    const ouvertApres = finis.oublies + finis.liste.length;
    const liste = tenus.map((e) => ({ ...e, ouvertApres }));
    return ajouterLot(finis, { liste, oublies: 0 }, taille);
  }
  const tenusI2c = () => Object.values(ouvertsI2c).filter(Boolean);

  // A batch of the engine (journalI2c.mjs), or what was taken in its memory (retenus.mjs).
  function garderEchanges({ sansFin, valeur, ouverts, ...lot }) {
    finisI2c = ajouterLot(finisI2c, lot, ECHANGES_GARDES);
    ouvertsI2c = { ...ouvertsI2c, ...ouverts };
    changerEchanges({
      ...echanges,
      ...avecOuverts(finisI2c, tenusI2c(), ECHANGES_GARDES),
      ...(sansFin !== undefined && { sansFin }),
      ...(valeur && { valeur }),
    });
  }

  // A batch of the engine (journalJacdac.mjs).
  function garderJacdac({ fond, ...lot }) {
    changerEchangesJacdac({
      ...ajouterLot(echangesJacdac, lot, ECHANGES_GARDES),
      fond: fond ? ajouterLot(echangesJacdac.fond, fond, FONDS_GARDES) : echangesJacdac.fond,
    });
  }

  // A batch of the engine (journalSpi.mjs), or what was taken in its memory (retenus.mjs).
  function garderSpi({ ouvert: suite, ...lot }) {
    finisSpi = ajouterLot(finisSpi, lot, ECHANGES_GARDES);
    if (suite !== undefined) ouvertSpi = suite;
    changerEchangesSpi(ouvertSpi ? avecOuverts(finisSpi, [ouvertSpi], ECHANGES_GARDES) : finisSpi);
  }

  // The exchanges and the lines of text of moteur: its messages, and what it cannot send while it
  // computes.
  const nouvellesReceptions = () => ({
    i2c: creerReception({ lire: memoire?.lireRetenus, garder: garderEchanges }),
    spi: creerReception({ lire: memoire?.lireRetenusSpi, garder: garderSpi }),
    jacdac: creerReception({ lire: memoire?.lireRetenusJacdac, garder: garderJacdac }),
    serie: creerReception({ lire: memoire?.lireRetenusSerie, garder: garderMessages }),
  });
  let receptions = nouvellesReceptions();
  function regarderRetenus(tout) {
    for (const reception of Object.values(receptions)) reception.regarder(tout);
  }
  // A message without an open item says that there is none.
  function recevoirI2c({ ouverts, ...lot }) {
    const aDire = ouverts || Object.values(ouvertsI2c).some(Boolean);
    receptions.i2c.recevoir({ ...lot, ...(aDire && { ouverts: { ...SANS_OUVERTS, ...ouverts } }) });
  }
  const recevoirSerie = (lot) => receptions.serie.recevoir({ ouvert: null, ...lot });
  let releveRetenus = null; // the timer that looks for them
  function cesserReleve() {
    clearInterval(releveRetenus);
    releveRetenus = null;
  }
  function releverRetenus() {
    if (etat === 'execution' || arretEnCours) regarderRetenus();
    else cesserReleve();
  }

  // A batch of the engine (journalSerie.mjs), or what was taken in its memory. They come with each
  // packet of the console: the page is told once a frame, as for the console.
  function garderMessages({ ouvert: suite, ...lot }) {
    finis = ajouterLot(finis, lot, MESSAGES_GARDES);
    if (suite !== undefined) ouvert = suite;
    if (messagesPrevus) return;
    messagesPrevus = true;
    planifier(() => {
      messagesPrevus = false;
      const tous = ouvert ? avecOuverts(finis, [ouvert], MESSAGES_GARDES) : finis;
      if (tous !== messages) changerMessages(tous);
    });
  }

  const analyseur = creerAnalyseur({ horloge, minuteur, surChangement: publier });

  function oublierSortie() {
    recus = [];
    donne = '';
    derniers = '';
  }

  function donner(texte) {
    journal.ajouter(texte);
    if (!commande) courbes.ajouter(texte);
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

  function limiter(lequel, duree, fn) {
    clearTimeout(lequel.limite);
    lequel.limite = setTimeout(fn, duree);
    lequel.limite.unref?.(); // Node, for the tests: it does not wait for it
  }
  const limiterChargement = (lequel) =>
    limiter(lequel, delaiChargement, () => perdreChargement(lequel));

  function quitter(lequel) {
    clearTimeout(lequel?.limite);
    lequel?.worker.terminate();
  }

  // Once for all the engines; tried again with the next one when it fails.
  function chargerAussiLecture() {
    if (lecture) return;
    const suite = (venue) => {
      lecture = venue;
      ouvrir();
    };
    const pour = moteur;
    const venue = chargerLecture();
    if (typeof venue?.then !== 'function') {
      suite(venue);
      return;
    }
    venue.then(suite, () => {
      if (moteur !== pour) return;
      echouerChargement();
      publier();
    });
  }

  const lire = (fichiers) =>
    lecture.lireProgramme(fichiers, { autres: extensions?.classesJacdac ?? AUCUN });

  function demanderModules() {
    const mienne = demande;
    const { pret, attendre, renoncer } = suivreProgramme({
      projet: lancement.projet,
      noms: lire(projet).noms,
      nombres: lecture.compterObjets?.(projet),
    });
    Object.assign(mienne, { pret, renoncer });
    if (!pret) attendre.then(() => cesserAttente(mienne));
  }
  function cesserAttente(laquelle) {
    laquelle.pret = true;
    if (laquelle === demande) ouvrir();
  }

  // The board is ready: its engine, the reading of the programs, and the Jacdac modules of the one
  // to run, asked for as soon as it can be read.
  function ouvrir() {
    if (!moteur?.neuf || !lecture || etat !== 'chargement') return;
    if (suivreProgramme && demande?.pret === null) demanderModules();
    if (!moteur.pret) return;
    clearTimeout(moteur.limite);
    dejaCharge = true;
    if (demande?.pret === false) {
      const attend = demande;
      limiter(moteur, DELAI_MODULES_MS, () => {
        attend.renoncer();
        cesserAttente(attend);
      });
      return;
    }
    etat = 'pret';
    if (demande) lancer();
    publier();
  }

  // Told only to a student who waits for it: the next run tries again.
  function echouerChargement() {
    quitter(moteur);
    moteur = null;
    etat = 'absent';
    echecChargement = true;
    quitterPas();
    if (demande) {
      probleme = Object.freeze({ cause: 'chargement', message: TEXTES.simulateurEchec });
    }
    demande = null;
  }

  // An engine that could not be loaded. The next one: the next run tries again.
  function perdreChargement(lequel) {
    if (lequel === moteur) {
      echouerChargement();
      publier();
    } else if (lequel === releve) {
      quitter(releve);
      releve = null;
    }
  }

  // Throws when the worker cannot be made.
  function ouvrirMoteur(tampon) {
    const nouveau = { worker: creerWorker(), pret: false, neuf: true, limite: null };
    const { worker } = nouveau;
    worker.addEventListener('message', ({ data }) => {
      if (data.type === 'pret' && [moteur, releve].includes(nouveau)) {
        nouveau.pret = true;
        clearTimeout(nouveau.limite);
        if (nouveau === moteur) ouvrir();
      } else if (data.type === 'echec') perdreChargement(nouveau);
      else if (nouveau === moteur) recevoir(data);
    });
    const surPanne = (message) => {
      if (nouveau === moteur) casser(message);
      else perdreChargement(nouveau);
    };
    worker.addEventListener('error', ({ message }) => surPanne(message));
    worker.addEventListener('messageerror', () => surPanne());
    worker.postMessage({ type: 'preparer', tampon, stockage: memoire.stockage.tampon, base });
    limiterChargement(nouveau);
    return nouveau;
  }

  // The engine that has run something stays for the console: the one of the next program is
  // loaded meanwhile.
  function preparerReleve() {
    if (releve) return;
    try {
      releve = ouvrirMoteur(memoire.preparerSuivante());
    } catch {
      releve = null;
    }
  }

  // Another board, in place of this one.
  function charger() {
    air?.arreter();
    quitter(moteur);
    externes.enMarche(false);
    cesserReleve();
    receptions = nouvellesReceptions();
    // What the engine that is left held stays as it was told, and will not go on.
    finisI2c = ajouterLot(finisI2c, { liste: tenusI2c(), oublies: 0 }, ECHANGES_GARDES);
    ouvertsI2c = SANS_OUVERTS;
    if (ouvertSpi) {
      finisSpi = ajouterLot(finisSpi, { liste: [ouvertSpi], oublies: 0 }, ECHANGES_GARDES);
    }
    ouvertSpi = null;
    if (ouvert) finis = ajouterLot(finis, { liste: [ouvert], oublies: 0 }, MESSAGES_GARDES);
    ouvert = null;
    moteur = releve;
    releve = null;
    arretEnCours = false;
    commandes.abandonner();
    probleme = null;
    etat = 'chargement';
    echecChargement = false;
    memoire.renouveler();
    try {
      moteur ??= ouvrirMoteur(memoire.tampon);
      chargerAussiLecture();
      ouvrir();
    } catch {
      echouerChargement();
    }
  }

  // What ran is over. The board stays, for the console, unless its engine is lost.
  function terminer(raison, { perdu = false } = {}) {
    if (!commande) air?.arreter();
    quitterPas();
    oublierSortie();
    fin = commande ? null : raison;
    commande = false;
    if (perdu) charger();
    else {
      externes.enMarche(false);
      etat = 'pret';
      preparerReleve();
    }
    publier();
  }

  // All of it has been read: the engine may be used again.
  function finirSortie() {
    const reste = recus.join('');
    if (reste) donner(reste);
    if (donne || reste) memoire.accuser(donne + reste);
    donne = '';
    recus = [];
  }

  function lancer() {
    const { reponses } = demande;
    demande = null;
    envoyer({ type: 'executer' });
    reponses.forEach(taper);
  }

  // The files as they run: main.py marked around the line to observe. projet stays as it is, for
  // the console and the page.
  function aExecuter() {
    const principal = projet.find((f) => f.nom === FICHIER_PRINCIPAL);
    const avec = (contenu) => projet.map((f) => (f === principal ? { ...f, contenu } : f));
    if (marquePas) {
      const { source, noms, portees, ordre, lecture } = marquePas;
      return { fichiers: avec(source), pas: { noms, portees, ordre, lecture } };
    }
    const marquee =
      ligneObservee === null || !principal
        ? null
        : marquage(principal.contenu, ligneObservee, projet);
    if (!marquee) return { fichiers: projet };
    const { source: contenu, ...observer } = marquee;
    return { fichiers: avec(contenu), observer };
  }

  // In a new engine, the files are those of the last run.
  function envoyer(message) {
    const { modulesJacdac } = lire(projet);
    etat = 'execution';
    clavier = null;
    moteur.neuf = false;
    // For a line of the console too, when its program was cancelled before it started.
    const neuf = message.type === 'executer' || projet !== accorde;
    accorde = projet;
    kit.accorder(modulesJacdac, { neuf });
    const venus = externes.etat();
    moteur.worker.postMessage({
      ...message,
      ...(message.type === 'executer' ? aExecuter() : { fichiers: projet }),
      ...(venus.length > 0 && { externes: venus }),
    });
    externes.enMarche(true);
    if (releveRetenus) return;
    releveRetenus = setInterval(releverRetenus, PERIODE_RETENUS_MS);
    releveRetenus.unref?.(); // Node, for the tests
  }

  const taper = (texte) => memoire.taper(`${nettoyer(texte)}\n`);

  function repondre(texte) {
    if (demande) demande.reponses.push(texte);
    else if (etat === 'execution') taper(texte);
    else return false;
    return true;
  }

  const allerALaLigne = () => (journal.finDeLigne ? '' : '\n');

  const commandes = creerCommandes({
    ecrire(texte) {
      journal.ajouter(allerALaLigne() + texte);
    },
    lancer(texte, mode) {
      commande = true;
      envoyer({ type: 'commander', texte, mode });
    },
  });

  // The error of the program goes back to its place in the output, before what is typed.
  function rangerTrace() {
    if (traceback) journal.ajouter(allerALaLigne() + traceback);
    traceback = null;
    traceConsole = null;
    fin = null;
  }

  // What an engine asked to stop still says.
  function recevoirArret(message) {
    relayerModules(message, ecoutes);
    // The rest of a batch of these modules, larger than its queue.
    if (message.type === 'place') memoire.deposerTout();
    if (message.type === 'sortie') {
      memoire.accuser(message.texte);
      if (message.serie) recevoirSerie(message.serie);
    }
    // What the program did before the stop.
    if (message.type === 'echanges') recevoirI2c(message);
    if (message.type === 'echangesJacdac') receptions.jacdac.recevoir(message);
    if (message.type === 'echangesSpi') receptions.spi.recevoir(message);
    if (message.type === 'serie') recevoirSerie(message);
    if (message.type !== 'fin') return;
    clearTimeout(moteur.limite);
    arretEnCours = false;
    if (message.perdu) charger();
    else {
      externes.enMarche(false);
      etat = 'pret';
    }
    publier();
  }

  function recevoir(message) {
    if (arretEnCours) {
      recevoirArret(message);
      return;
    }
    relayer(message, { memoire, air, externes: ecoutes });
    switch (message.type) {
      case 'sortie':
        recus.push(message.texte);
        if (message.serie) recevoirSerie(message.serie);
        demanderImage();
        break;
      case 'clavier':
        clavier = Object.freeze({ attend: message.attend });
        publier();
        break;
      case 'echanges':
        recevoirI2c(message);
        break;
      case 'echangesJacdac':
        receptions.jacdac.recevoir(message);
        break;
      case 'echangesSpi':
        receptions.spi.recevoir(message);
        break;
      case 'serie':
        recevoirSerie(message);
        break;
      case 'pause':
        if (pas && !pas.refus) {
          arreterSur(message);
          publier();
        }
        break;
      case 'bilan':
        if (pas && !pas.refus) bilanRecu = depuisLArret(message);
        break;
      case 'son':
        son.jouer(memoire.lireNotes());
        break;
      case 'fin':
        // Its notes go on as they are planned: the last one may have an end after it.
        finirSortie();
        if (message.raison === 'erreur') {
          if (commande) traceConsole = traceFinale(derniers);
          else traceback = traceFinale(derniers);
        }
        if (traceback) {
          journal.retirerFin(traceback);
          courbes.retirerFin(traceback);
        }
        if (bilanRecu) {
          bilan = Object.freeze({ ...bilanRecu, erreur: message.raison === 'erreur' });
          bilanRecu = null;
        }
        terminer(message.raison, message);
        break;
    }
  }

  // What the page shows of a step by step at a stop, or at its end: what the engine says, with the
  // exchanges since the stop before. After a step, all of them, whichever line made them; after
  // « continuer », those of the last passage of the line that has just run (debut: how many there
  // were before it), with those of the functions that it called.
  function depuisLArret({ precedente, debut, variables, total }) {
    const { liste, oublies } = finisI2c;
    const apresContinuer = dernierOrdre === 'continuer';
    const depuis = apresContinuer ? debut : vusAuPas;
    let montres = liste.slice(Math.max(0, depuis - oublies));
    // After the end of that line, others may come that no line made.
    if (apresContinuer) montres = montres.filter((e) => e.pendant);
    const avant = montres.length ? oublies + liste.indexOf(montres[0]) : 0;
    const tronques = montres.length > 0 && oublies > depuis && avant === oublies;
    vusAuPas = oublies + liste.length;
    return {
      ...{ precedente, total, avant, tronques, echanges: Object.freeze(montres) },
      variables: Object.freeze(
        variables.map(([nom, texte, change]) => Object.freeze({ nom, texte, change })),
      ),
    };
  }

  // The engine is stopped before a line.
  function arreterSur(message) {
    pas = Object.freeze({ arrete: true, ligne: message.ligne, ...depuisLArret(message) });
  }

  // Leaves the step by step for suite, with the buttons that it held released.
  function quitterPas(suite = null) {
    pas = suite;
    for (const nom of gardes) presser(nom, false);
    gardes = AUCUN;
  }

  // nom: a button of the board, or the key of a module of kit A.
  function presser(nom, appuye) {
    if (estDuKit(nom)) kit.presser(nom, appuye);
    else if (appuye) memoire.appuyer(nom);
    else memoire.relacher(nom);
  }

  // At a stop, a finger cannot hold a button while the other hand steps: a press keeps it held, and
  // the next one releases it, then or later. Whether the button is down after this press.
  function appuyer(nom) {
    if (!memoire) return false;
    const garde = gardes.includes(nom);
    presser(nom, !garde);
    if (garde || pas?.arrete) {
      gardes = Object.freeze(garde ? gardes.filter((n) => n !== nom) : [...gardes, nom]);
      publier();
    }
    return !garde;
  }
  function relacher(nom) {
    if (memoire && !gardes.includes(nom)) presser(nom, false);
  }

  // 'etape' or 'continuer', from a stop only.
  function repartir(ordre) {
    if (!pas?.arrete) return;
    externes.regrouper();
    memoire.ordonner(ordre);
    dernierOrdre = ordre;
    pas = Object.freeze({ ...pas, arrete: false });
    publier();
  }

  // The worker itself broke: it sends nothing more.
  function casser(raison) {
    regarderRetenus(true);
    if (arretEnCours) {
      charger();
      publier();
      return;
    }
    if (etat !== 'execution') {
      echouerChargement();
      publier();
      return;
    }
    son.arreter();
    finirSortie();
    journal.ajouter(`${allerALaLigne()}${TEXTES.simulateurArrete(raison || 'worker error')}\n`);
    terminer('erreur', { perdu: true });
  }

  function reglerSon(oui) {
    if (!memoire || son.actif === oui) return;
    if (oui) son.activer();
    else son.couper();
    memoire.ecouter(oui);
    publier();
  }

  // Stops what runs at once for the page, or cancels the program that waits for the engine or for
  // its modules.
  // The engine gets a KeyboardInterrupt, to keep its variables for the console; it is ended
  // when it goes on.
  function arreterProgramme() {
    const enPas = pas !== null;
    quitterPas();
    bilanRecu = null;
    if (etat === 'execution') {
      son.arreter();
      air?.arreter();
      const restent = donne + recus.join('');
      if (restent) memoire.accuser(restent);
      oublierSortie();
      fin = commande ? null : 'arret';
      commande = false;
      arretEnCours = true;
      etat = 'chargement';
      memoire.interrompre();
      limiter(moteur, delaiArret, () => {
        regarderRetenus(true);
        charger();
        publier();
      });
      preparerReleve();
      publier();
    } else if (demande) {
      demande = null;
      fin = 'arret';
      ouvrir();
      publier();
    } else if (enPas) publier();
  }

  // marque: what marquagePas() gave of main.py for a step by step, else null.
  function partir({ id, fichiers }, observer, marque) {
    ligneObservee = observer;
    marquePas = marque;
    quitterPas(marque ? PAS_DE_DEPART : null);
    bilan = null;
    vusAuPas = 0;
    dernierOrdre = 'etape';
    analyseur.annuler();
    son.arreter();
    projet = Object.freeze(fichiers.map(({ nom, contenu }) => Object.freeze({ nom, contenu })));
    demande = { reponses: [], pret: null, renoncer: null };
    lancement = Object.freeze({
      projet: id,
      fichiers: fichiers.map((f) => f.nom),
      sources: projet,
      enMemoire: false,
    });
    oublierSortie();
    journal.vider();
    courbes.vider();
    // observe: the line asked for, whether it could not be marked, the variables that are read at
    // its end, and whether it sets any.
    const source = projet.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu ?? '';
    const marquee = observer === null ? null : marquage(source, observer);
    const observe = observer !== null && {
      ligne: observer,
      refusee: !marquee,
      noms: marquee?.noms ?? [],
      affecte: marquee?.affecte ?? false,
    };
    finisI2c = SANS_MESSAGES;
    ouvertsI2c = SANS_OUVERTS;
    if (observe || echanges !== SANS_ECHANGES) {
      changerEchanges(observe ? { ...SANS_ECHANGES, observe } : SANS_ECHANGES);
    }
    if (echangesJacdac !== SANS_JACDAC) changerEchangesJacdac(SANS_JACDAC);
    finisSpi = SANS_MESSAGES;
    ouvertSpi = null;
    if (echangesSpi !== SANS_MESSAGES) changerEchangesSpi(SANS_MESSAGES);
    finis = SANS_MESSAGES;
    ouvert = null;
    if (messages !== SANS_MESSAGES) changerMessages(SANS_MESSAGES);
    traceback = null;
    traceConsole = null;
    fin = null;
    commande = false;
    commandes.abandonner();
    if (!moteur?.neuf) charger();
    else etat = 'chargement';
    if (etat === 'chargement') {
      limiterChargement(moteur);
      ouvrir();
    }
    publier();
  }

  function executer(programme, { observer = null } = {}) {
    if (memoire) partir(programme, observer, null);
  }

  function lancerPas(programme) {
    if (!memoire) return;
    const source = programme.fichiers.find((f) => f.nom === FICHIER_PRINCIPAL)?.contenu ?? '';
    const pris = nomPris(programme.fichiers);
    const marque = pris ? null : marquagePas(source);
    if (marque) {
      partir(programme, null, marque);
      return;
    }
    analyseur.annuler();
    arreterProgramme();
    quitterPas(Object.freeze({ refus: pris ? 'nom' : 'marques' }));
    bilan = null;
    publier();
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
    // That of the last line typed in the console, which stays in the output, or null.
    get traceConsole() {
      return traceConsole;
    },
    // What runs was typed in the console.
    get enCommande() {
      return commande;
    },
    // The line typed in the console: 'possible' (even while the one before runs), 'bloc',
    // 'entree' (it goes to what runs), 'programme', 'occupee' or 'absente' (the engine is not
    // loaded); null when the board cannot be there.
    get saisie() {
      if (!memoire) return null;
      if (analyseur.etat.enCours) return 'occupee';
      if (etat === 'execution' && clavier) return 'entree';
      if (etat === 'execution' && !commande) return 'programme';
      if (etat === 'absent') return 'absente';
      if (etat === 'chargement') return 'occupee';
      return commandes.proposition ? 'bloc' : 'possible';
    },
    // The program waits for a line (input()).
    get attendReponse() {
      return etat === 'execution' && Boolean(clavier?.attend);
    },
    get proposition() {
      return commandes.proposition;
    },
    // A line for the keyboard of the program, kept until it reads it, even if it still waits
    // for the engine. false: none runs.
    repondre,
    // What was typed. false: refused, something runs.
    commander(texte, vue) {
      if (etat === 'execution' && clavier) return repondre(texte);
      if (etat !== 'pret' || analyseur.etat.enCours) return false;
      rangerTrace();
      commandes.envoyer(texte, vue);
      publier();
      return true;
    },
    // Ctrl-C: stops the line that runs, or the program that reads the keyboard, or leaves the
    // block.
    interrompre() {
      if (commande || (etat === 'execution' && clavier)) arreterProgramme();
      else if (commandes.proposition) {
        commandes.abandonner();
        publier();
      }
    },
    // Ctrl-D: a new board, which runs the last program again.
    redemarrer() {
      if (!memoire) return;
      if (lancement) {
        executer({ id: lancement.projet, fichiers: projet }, { observer: ligneObservee });
      } else {
        son.arreter();
        rangerTrace();
        quitterPas();
        charger();
        publier();
      }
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
    // The Jacdac modules of the program: { modules: [{ cle, genre, nom, branche, identifie }] },
    // with panneau (kitA/modulesKitA.mjs), until the next program starts. The same object as long as
    // nothing changed.
    get jacdac() {
      if (kit && kit.liste !== jacdac.modules) jacdac = Object.freeze({ modules: kit.liste });
      return jacdac;
    },
    // cle: of a module ('Slider1'), plugged or not.
    brancherJacdac(cle, branche) {
      kit?.brancher(cle, branche);
    },
    // The button of a Keycap Button or a Rotary Button: 'KeycapButton1'...
    appuyerJacdac: appuyer,
    relacherJacdac: relacher,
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
    // The devices of the extensions (appareils.mjs, liste): added by the pupil, and kept from one
    // program to the next, or alone, for the programs that name their module (extensions/duSite.mjs).
    get appareils() {
      return appareils?.liste ?? AUCUN;
    },
    // How they are added: extensions/extensions.mjs; null without an air.
    get extensions() {
      return extensions;
    },
    // cle: of a device of appareils. id: the project that the pupil sees, the last one that ran
    // without it.
    retirerAppareil(cle, id = lancement?.projet) {
      extensions?.retirer(cle, id);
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
      cesserReleve();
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
    // The I2C exchanges of the program, { liste (the last 500), oublies (how many before
    // them), valeur (the last { ligne, passage, textes } of the observed line, or null) },
    // until the next one starts. The same object as long as nothing changed; its
    // changes are told to abonnerEchanges() only.
    get echanges() {
      return echanges;
    },
    abonnerEchanges(fn) {
      abonnesEchanges.add(fn);
      return () => abonnesEchanges.delete(fn);
    },

    // Those of the Jacdac line, { liste (the last 500), oublies, fond: { liste (the last 50),
    // oublies } }, fond being its background frames, with the same rules as echanges; told to
    // abonnerEchangesJacdac() only. jacdac is the modules themselves.
    get echangesJacdac() {
      return echangesJacdac;
    },
    abonnerEchangesJacdac(fn) {
      abonnesJacdac.add(fn);
      return () => abonnesJacdac.delete(fn);
    },
    // Those of SPI(2), { liste (the last 500), oublies }: subscribe to them with
    // abonnerEchangesSpi() only.
    get echangesSpi() {
      return echangesSpi;
    },
    abonnerEchangesSpi(fn) {
      abonnesSpi.add(fn);
      return () => abonnesSpi.delete(fn);
    },

    // The lines that the program printed, { liste (the last 500, the one not ended yet
    // included), oublies }, with the same rules as echanges; told to abonnerMessages() only.
    get messages() {
      return messages;
    },
    abonnerMessages(fn) {
      abonnesMessages.add(fn);
      return () => abonnesMessages.delete(fn);
    },

    // Loads the engine, once the page has nothing more urgent to do. Nothing happens when
    // it is already there.
    preparer() {
      if (!memoire || etat !== 'absent') return;
      charger();
      publier();
    },
    // Runs a project, in place of the program or of the capture that runs. observer: the line
    // of main.py whose exchanges tell it (echanges, pendant).
    executer,
    // The step by step: runs a project as executer(), with a stop before each line of main.py.
    // Then etape() goes to the next stop and continuer() to the end, from a stop;
    // mettreEnPause() asks for a stop at the next line.
    lancerPas,
    etape: () => repartir('etape'),
    continuer: () => repartir('continuer'),
    mettreEnPause() {
      if (pas && !pas.refus && !pas.arrete) memoire.ordonner('pause');
    },
    // null without a step by step. { refus: 'marques' (no line of main.py can be marked) or
    // 'nom' (the project uses the name of the mark) } when it was refused. Else { arrete (a stop
    // waits for an order), ligne (before which it stops, or stopped last; null before the first
    // one), precedente (the line that ran, or null), variables: [{ nom, texte, change (since the
    // stop before) }], total (more than those of variables when they are too many), echanges
    // (those since the stop before, each with the line that made it; after continuer(), those of
    // the last passage of precedente), avant (how many exchanges came before the first of them),
    // tronques (some before that one are lost) }.
    // Another object at each change.
    get pas() {
      return pas;
    },
    // How the last step by step ended, by itself and not by a stop: { erreur, precedente,
    // variables, total, echanges, avant, tronques } as those of pas. Until the next run.
    get bilan() {
      return bilan;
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
      traceConsole = null;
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

    // nom: one of BOUTONS (memoire.mjs). Whether it is down after this press: at a stop of a
    // step by step, a press holds a button and the next one releases it.
    appuyer(nom) {
      analyseur.changer(nom, true);
      return appuyer(nom);
    },
    relacher(nom) {
      relacher(nom);
      analyseur.changer(nom, false);
    },
    // The buttons, of the board and of the Jacdac modules, that a press at a stop holds, whoever
    // presses them: until the next press, or the end of the step by step.
    get gardes() {
      return gardes;
    },
    // capteur: one of capteurs.mjs that is not an action. Kept from one program to the
    // next. undefined in a page that is not isolated.
    regler(capteur, valeur) {
      if (!memoire) return;
      if (estDuKit(capteur)) {
        kit.regler(capteur, valeur);
        return;
      }
      memoire.regler(capteur, valeur);
      publier();
    },
    // action: one of capteurs.mjs that is an action ('secousse'), which starts now.
    declencher(action) {
      memoire?.declencher(action);
    },
    reglage: (capteur) => (estDuKit(capteur) ? kit?.reglage(capteur) : memoire?.reglage(capteur)),
  };
}
