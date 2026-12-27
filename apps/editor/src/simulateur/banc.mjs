// The simulator under Node, for the *.essai.mjs tests and for the trial of the examples
// (scripts/essai-simulateur.mjs): the real engine and the real library, which
// scripts/simulateur.mjs puts in public/simulateur/.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { creerAir } from './air.mjs';
import { lireProgramme } from './capteursUtilises.mjs';
import { creerCourrier, relayer } from './courrier.mjs';
import { creerGestes } from './kitA/gestes.banc.mjs';
import { creerModulesKitA } from './kitA/modulesKitA.mjs';
import { coteMoteur, creerMemoire } from './memoire.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';
import { creerMoteur } from './moteur.mjs';
import { creerReception } from './retenus.mjs';

export const DOSSIER = new URL('../../public/simulateur/', import.meta.url);

export function verifierDossier() {
  if (existsSync(new URL('lib.json', DOSSIER))) return;
  throw new Error(
    'apps/editor/public/simulateur/ is missing: run "node scripts/simulateur.mjs" in apps/editor (with SIMULATEUR_LIB=<zip> for local sources), or build the editor',
  );
}

export async function charger() {
  verifierDossier();
  const { loadMicroPython } = await import(new URL('micropython.mjs', DOSSIER));
  const { fichiers } = JSON.parse(await readFile(new URL('lib.json', DOSSIER), 'utf8'));
  return { loadMicroPython, fichiers };
}

// A program: its text, { name: text }, or the files of a project, [{ nom, contenu }].
function enProjet(programme) {
  if (Array.isArray(programme)) return programme;
  const textes = typeof programme === 'string' ? { [FICHIER_PRINCIPAL]: programme } : programme;
  return Object.entries(textes).map(([nom, contenu]) => ({ nom, contenu }));
}

// What is asked to run, as the page does (simulateur.mjs), with its modules of kit A (jacdac).
// autres: the classes of jacdac for which the extensions of the site bring a module
// (modulesDuProgramme()).
function demandeDe(programme, autres = []) {
  const fichiers = enProjet(programme);
  return { fichiers, jacdac: lireProgramme(fichiers, { autres }).modulesJacdac };
}

// The modules of kit A, the same ones for all the programs that run with these modules of the page.
const kits = new WeakMap();
function kitDe(externes) {
  if (!kits.has(externes)) kits.set(externes, creerModulesKitA({ externes }));
  return kits.get(externes);
}

// A time that only the program moves on: a wait lasts what was asked, whatever else the machine
// does meanwhile. Each look at the clock takes 1 µs, so that a program may wait in a loop.
export function creerHorlogeSimulee() {
  let t = 0;
  return {
    horloge: () => (t += 0.001),
    // The memory of the engine, which waits in this time.
    suivre: (memoire) => ({ ...memoire, attendre: (ms) => void (t += Math.max(0, ms)) }),
  };
}

// Runs a program (enProjet) in this thread.
// preparer(page): before the engine is loaded; pret(): just before the program runs.
// page: that of a former run, for what the board keeps (its storage). courrier: functions for
// other messages than the output (courrier.mjs). externes: the modules of the page
// (modulesExternes.mjs), of the same memory; none by default.
// observer: that of the message 'executer' (simulateur.mjs), for a program that is marked.
// temps: creerHorlogeSimulee(), for what depends on the time; the real one by default.
// Gives { fin, texte, paquets, page, moteur, externes, kit }, kit as for lancerDansWorker().
export async function lancer(
  fichiers,
  {
    preparer = () => {},
    pret = () => {},
    temps,
    page = creerMemoire({ horloge: temps?.horloge }),
    externes = creerModulesExternes({ memoire: page }),
    courrier = {},
    observer,
  } = {},
) {
  preparer(page);
  const paquets = [];
  const moteur = await creerMoteur({
    memoire: temps ? temps.suivre(coteMoteur(page.tampon)) : coteMoteur(page.tampon),
    horloge: temps?.horloge,
    stockage: page.stockage.tampon,
    charger,
    courrier: {
      ...creerCourrier((message) => relayer(message, { memoire: page, externes })),
      sortie(texte, serie) {
        paquets.push(texte);
        page.accuser(texte);
        if (serie) courrier.serie?.(serie);
      },
      ...courrier,
    },
  });
  pret();
  const demande = demandeDe(fichiers);
  const kit = kitDe(externes);
  kit.accorder(demande.jacdac, { neuf: true });
  const venus = externes.etat();
  externes.enMarche(true);
  const { fin } = moteur.executer(demande.fichiers, { externes: venus, observer });
  externes.enMarche(false);
  const texte = paquets.join('').replaceAll('\r', '');
  return { fin, paquets, texte, page, moteur, externes, kit: creerGestes(kit) };
}

// The workers of the tests that failed before they ended theirs: they would keep the
// process alive.
const ouverts = new Set();
export const arreterTout = () => Promise.all([...ouverts].map((worker) => worker.terminate()));

// A name of the air for boards that talk together, and with no other ones.
let airs = 0;
export const nouvelAir = () => `steami-banc-${process.pid}-${airs++}`;

// Runs a program in the real worker, while the test plays the page. air: the name of the
// air (nouvelAir()) that the boards of the same test share; the bench relays what the radio
// of the board advertises, as the page does between the tabs. externes: as for
// lancer(), as observer; autres: see demandeDe().
export async function lancerDansWorker(
  fichiers,
  {
    accuser = true,
    page = creerMemoire(),
    externes = creerModulesExternes({ memoire: page }),
    autres = [],
    observer,
    base = DOSSIER.href,
    air = null,
  } = {},
) {
  verifierDossier();
  const kit = kitDe(externes);
  const worker = new Worker(new URL('./banc.worker.mjs', import.meta.url));
  ouverts.add(worker);
  const relais = air && creerAir({ memoire: page, canal: new BroadcastChannel(air) });
  // Once: when this worker is gone, another one may run with the same modules.
  let marche = false;
  function arreterModules() {
    if (marche) externes.enMarche(false);
    marche = false;
  }
  worker.on('exit', () => {
    ouverts.delete(worker);
    clearInterval(releve);
    relais?.fermer();
    arreterModules();
  });
  const messages = [];
  let texte = '';
  let reveiller = () => {};
  // As the page (simulateur.mjs): what a computation retains comes as messages too.
  const recevoirPar = (type, lire) =>
    creerReception({ lire, garder: (lot) => messages.push({ type, ...lot }) });
  let paquet = null; // that of the output whose serial batch is being received
  const receptions = {
    echanges: recevoirPar('echanges', page.lireRetenus),
    echangesSpi: recevoirPar('echangesSpi', page.lireRetenusSpi),
    echangesJacdac: recevoirPar('echangesJacdac', page.lireRetenusJacdac),
    serie: creerReception({
      lire: page.lireRetenusSerie,
      garder(lot) {
        if (paquet) paquet.serie = lot;
        else messages.push({ type: 'serie', ...lot });
      },
    }),
  };
  const releve = setInterval(() => {
    for (const reception of Object.values(receptions)) reception.regarder();
    reveiller();
  }, 100);
  worker.on('message', (message) => {
    const { serie } = message;
    if (serie) {
      paquet = { ...message };
      receptions.serie.recevoir({ ouvert: null, ...serie });
      messages.push(paquet);
      paquet = null;
    } else if (message.type === 'serie') receptions.serie.recevoir({ ouvert: null, ...message });
    else if (receptions[message.type]) receptions[message.type].recevoir(message);
    else messages.push(message);
    relayer(message, { memoire: page, air: relais, externes });
    if (message.type === 'sortie') {
      texte += message.texte.replaceAll('\r', '');
      if (accuser) page.accuser(message.texte);
    }
    if (message.type === 'fin') {
      relais?.arreter();
      arreterModules();
    }
    reveiller();
  });
  worker.on('error', (err) => {
    messages.push({ type: 'erreur', message: String(err) });
    reveiller();
  });

  // The first message that condition() accepts; the timeout of the test ends a wait
  // that never does.
  async function attendre(condition) {
    for (;;) {
      const trouve = messages.find(condition);
      if (trouve) return trouve;
      await new Promise((resoudre) => (reveiller = resoudre));
    }
  }
  // With the modules of the page as they are now.
  function envoyer({ jacdac = [], ...message }) {
    const neuf = message.type === 'executer';
    kit.accorder(jacdac, { neuf });
    worker.postMessage({ ...message, externes: externes.etat() });
    externes.enMarche(true);
    marche = true;
  }
  const banc = {
    page,
    externes,
    // The modules of kit A, for the pupil.
    kit: creerGestes(kit),
    // creerAir() of air.mjs, null without an air.
    air: relais,
    messages,
    get texte() {
      return texte;
    },
    attendreTexte: (extrait) => attendre(() => texte.includes(extrait)),
    // The first message that a function accepts.
    attendre,
    attendreFin: () => attendre((m) => m.type === 'fin'),
    // A line typed in the console once the program has ended.
    commander: (texte, mode = 'single') => envoyer({ type: 'commander', texte, mode }),
    // What the thread of the program still has: { noms, code } (banc.worker.mjs).
    etat() {
      worker.postMessage({ type: 'etat' });
      return attendre((m) => m.type === 'etat');
    },
    arreter: () => worker.terminate(),
  };
  worker.postMessage({
    type: 'preparer',
    tampon: page.tampon,
    stockage: page.stockage.tampon,
    base,
  });
  const etat = await attendre((m) => ['pret', 'echec', 'erreur'].includes(m.type));
  if (etat.type !== 'pret') {
    await worker.terminate();
    throw new Error(etat.message);
  }
  envoyer({ type: 'executer', ...demandeDe(fichiers, autres), observer });
  return banc;
}
