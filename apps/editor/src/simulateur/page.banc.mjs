// The page and the engine together, for the tests: the controller of the editor (simulateur.mjs)
// with the real engine in its worker, as in a browser.
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import { creerJournal } from '../carte/journal.mjs';
import { creerCourbes } from '@steamicc/board-connection/courbes';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { DOSSIER, verifierDossier } from './banc.mjs';
import * as LECTURE from './capteursUtilises.mjs';
import { fermerPieces, modulesDeBanc } from './extensions/piece.banc.mjs';
import { creerSimulateur } from './simulateur.mjs';
import { creerVoisinage } from './voisinage.mjs';

export const IMAGE_MS = 16;
const ATTENTE_MS = 20_000;

const ouvertes = new Set();
export async function quitterTout() {
  await Promise.all([...ouvertes].map((page) => page.quitter()));
  await fermerPieces();
}

// A worker of Node, seen as the one of a browser.
class WorkerDeNavigateur extends EventTarget {
  constructor() {
    super();
    this.fil = new Worker(new URL('./banc.worker.mjs', import.meta.url));
    this.fil.on('message', (data) => this.dispatchEvent(new MessageEvent('message', { data })));
    this.fil.on('error', ({ message }) =>
      this.dispatchEvent(Object.assign(new Event('error'), { message })),
    );
  }
  postMessage(message) {
    this.fil.postMessage(message);
  }
  terminate() {
    return this.fil.terminate();
  }
}

// An AudioContext that makes no sound, and keeps the frequencies asked for.
function contexteMuet() {
  const frequences = [];
  const parametre = (noter = () => {}) => ({
    value: 0,
    cancelScheduledValues() {},
    setTargetAtTime() {},
    setValueAtTime: noter,
  });
  const noeud = (plus) => ({ connect: (suivant) => suivant, start() {}, ...plus });
  const contexte = Object.assign(new EventTarget(), {
    ...{ state: 'running', currentTime: 0, destination: {} },
    createOscillator: () => noeud({ frequency: parametre((hz) => frequences.push(hz)) }),
    createGain: () => noeud({ gain: parametre() }),
    ...{ resume: async () => {}, suspend: async () => {}, close: async () => {} },
  });
  return { contexte, frequences };
}

// air: the name of the one that the pages of a test share (nouvelAir()). site: { catalogue,
// lireSite(id) }, the extensions that it offers.
export function ouvrirPage({ air = null, site = {} } = {}) {
  verifierDossier();
  const workers = [];
  const planifier = (fn) => setTimeout(fn, IMAGE_MS);
  const journal = creerJournal({ planifier });
  const { contexte, frequences } = contexteMuet();
  let voisinage = null;
  let surMessage = () => {};
  const modules = async () => {
    const venus = await modulesDeBanc();
    return {
      ...venus,
      ouvrirPiece(depart) {
        const piece = venus.ouvrirPiece(depart);
        const ecouter = surMessage;
        piece.port.addEventListener('message', ({ data }) => ecouter(data));
        return piece;
      },
    };
  };
  const simulateur = creerSimulateur({
    creerWorker() {
      workers.push(new WorkerDeNavigateur());
      return workers.at(-1);
    },
    journal,
    courbes: creerCourbes({ planifier }),
    isolation: 'ok',
    base: DOSSIER.href,
    planifier,
    // A busy machine: the engine must not be replaced because it takes time to stop.
    delaiArret: ATTENTE_MS,
    creerContexte: () => contexte,
    chargerLecture: () => LECTURE,
    air(simule) {
      voisinage = creerVoisinage({
        ...simule,
        ouvrirCanal: () => air && new BroadcastChannel(air),
        extensions: { modules, ...site },
      });
      return voisinage;
    },
  });
  const page = {
    simulateur,
    frequences,
    // The Jacdac modules of the page (modulesExternes.mjs), of a page that has an air.
    externes: voisinage?.externes,
    // A device of this code (appareils.mjs), once it has started. ecouter(message): of its room.
    async ajouterAppareil(code, ecouter = () => {}) {
      surMessage = ecouter;
      const cle = await voisinage.appareils.ajouter({ id: 'essai', nom: 'Essai', code });
      const { appareil } = voisinage.appareils.liste.find((a) => a.cle === cle);
      await appareil.demarree;
      return appareil;
    },
    get sortie() {
      return journal.texte.replaceAll('\r', '');
    },
    lancer: (contenu) =>
      simulateur.executer({ id: 'p1', fichiers: [{ nom: FICHIER_PRINCIPAL, contenu }] }),
    async attendre(condition, quoi = condition) {
      const limite = Date.now() + ATTENTE_MS;
      while (!condition()) {
        if (Date.now() > limite) assert.fail(`${quoi}\n${page.sortie}\n${simulateur.traceback}`);
        await pause(IMAGE_MS);
      }
    },
    attendreFin: (fin) => page.attendre(() => simulateur.fin === fin, `the end: ${fin}`),
    attendreSortie: (texte) => page.attendre(() => page.sortie.includes(texte), texte),
    async quitter() {
      ouvertes.delete(page);
      simulateur.fermer();
      await Promise.all(workers.map((worker) => worker.terminate()));
    },
  };
  ouvertes.add(page);
  return page;
}
