// The simulator under Node, for the *.essai.mjs tests and for the trial of the examples
// (scripts/essai-simulateur.mjs): the real engine and the real library, which
// scripts/simulateur.mjs puts in public/simulateur/.
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { creerAir } from './air.mjs';
import { lireProgramme } from './capteursUtilises.mjs';
import { SANS_PAGE, relayer } from './courrier.mjs';
import { coteMoteur, creerMemoire } from './memoire.mjs';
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

// What the engine is asked to run, as the page does (simulateur.mjs).
function demandeDe(programme) {
  const fichiers = enProjet(programme);
  return { fichiers, jacdac: lireProgramme(fichiers).modulesJacdac };
}

// Runs a program (enProjet) in this thread.
// preparer(page): before the engine is loaded; pret(): just before the program runs.
// page: that of a former run, for what the board keeps (its storage). courrier: functions for
// other messages than the output (courrier.mjs).
// observer: that of the message 'executer' (simulateur.mjs), for a program that is marked.
// Gives { fin, texte, paquets, page, moteur }.
export async function lancer(
  fichiers,
  { preparer = () => {}, pret = () => {}, page = creerMemoire(), courrier = {}, observer } = {},
) {
  preparer(page);
  const paquets = [];
  const moteur = await creerMoteur({
    memoire: coteMoteur(page.tampon),
    stockage: page.stockage.tampon,
    charger,
    courrier: {
      ...SANS_PAGE,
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
  const { fin } = moteur.executer(demande.fichiers, { ...demande, observer });
  return { fin, paquets, texte: paquets.join('').replaceAll('\r', ''), page, moteur };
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
// of the board advertises, as the page does between the tabs.
export async function lancerDansWorker(
  fichiers,
  { accuser = true, page = creerMemoire(), base = DOSSIER.href, air = null } = {},
) {
  verifierDossier();
  const worker = new Worker(new URL('./banc.worker.mjs', import.meta.url));
  ouverts.add(worker);
  const relais = air && creerAir({ memoire: page, canal: new BroadcastChannel(air) });
  worker.on('exit', () => {
    ouverts.delete(worker);
    clearInterval(releve);
    relais?.fermer();
  });
  const messages = [];
  let texte = '';
  let reveiller = () => {};
  // As the page (simulateur.mjs): the exchanges that a computation retains come as messages too.
  const reception = creerReception({
    lire: page.lireRetenus,
    garder: (lot) => messages.push({ type: 'echanges', ...lot }),
  });
  const receptionSpi = creerReception({
    lire: page.lireRetenusSpi,
    garder: (lot) => messages.push({ type: 'echangesSpi', ...lot }),
  });
  const releve = setInterval(() => {
    reception.regarder();
    receptionSpi.regarder();
    reveiller();
  }, 100);
  worker.on('message', (message) => {
    if (message.type === 'echanges') reception.recevoir(message);
    else if (message.type === 'echangesSpi') receptionSpi.recevoir(message);
    else messages.push(message);
    relayer(message, { memoire: page, air: relais });
    if (message.type === 'sortie') {
      texte += message.texte.replaceAll('\r', '');
      if (accuser) page.accuser(message.texte);
    }
    if (message.type === 'fin') relais?.arreter();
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
  const banc = {
    page,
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
    commander: (texte, mode = 'single') => worker.postMessage({ type: 'commander', texte, mode }),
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
  worker.postMessage({ type: 'executer', ...demandeDe(fichiers) });
  return banc;
}
