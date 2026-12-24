// The page and the engine together: the controller of the editor (simulateur.mjs) with the real
// engine in its worker, as in a browser. The other *.essai.mjs play the page themselves
// (banc.mjs), and simulateur.test.mjs plays the engine.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { Worker } from 'node:worker_threads';
import { creerJournal } from '../carte/journal.mjs';
import { creerCourbes } from '../courbes/donnees.mjs';
import { FICHIER_PRINCIPAL } from '../projet/projet.mjs';
import { DOSSIER, nouvelAir, verifierDossier } from './banc.mjs';
import * as LECTURE from './capteursUtilises.mjs';
import { creerSimulateur } from './simulateur.mjs';
import { creerVoisinage } from './voisinage.mjs';

const IMAGE_MS = 16;
const ATTENTE_MS = 20_000;

const ouvertes = new Set();
afterEach(async () => {
  await Promise.all([...ouvertes].map((page) => page.quitter()));
});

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

// air: the name of the one that the pages of a test share (nouvelAir()).
function ouvrirPage({ air = null } = {}) {
  verifierDossier();
  const workers = [];
  const planifier = (fn) => setTimeout(fn, IMAGE_MS);
  const journal = creerJournal({ planifier });
  const { contexte, frequences } = contexteMuet();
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
    air: (simule) =>
      creerVoisinage({ ...simule, ouvrirCanal: () => air && new BroadcastChannel(air) }),
  });
  const page = {
    simulateur,
    frequences,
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

test('a program from its first line to its end, then another one', async () => {
  const page = ouvrirPage();
  page.lancer("print('un')\nx = 41\n");
  assert.equal(page.simulateur.etat, 'chargement');
  await page.attendreFin('normale');
  await page.attendreSortie('un\n');
  // The console keeps its variables.
  page.simulateur.commander('x + 1');
  await page.attendreSortie('\n42\n');
  page.lancer("print('deux')\n");
  await page.attendreFin('normale');
  await page.attendreSortie('deux\n');
  assert.equal(page.sortie, 'deux\n');
});

test('an error: its trace goes out of the output', async () => {
  const page = ouvrirPage();
  page.lancer("print('avant')\n1 / 0\n");
  await page.attendreFin('erreur');
  await page.attendreSortie('avant\n');
  assert.match(page.simulateur.traceback, /line 2[\s\S]*ZeroDivisionError/);
  assert.doesNotMatch(page.sortie, /Traceback/);
});

test('a program that writes more than the page shows in a frame loses nothing', async () => {
  const page = ouvrirPage();
  page.lancer("for i in range(400):\n    print(i, 'x' * 100)\nprint('fini')\n");
  await page.attendreFin('normale');
  await page.attendreSortie('fini\n');
  const attendues = Array.from({ length: 400 }, (_, i) => `${i} ${'x'.repeat(100)}\n`);
  assert.equal(page.sortie, `${attendues.join('')}fini\n`);
});

test('input(): the page knows that the program waits, and gives it the answer', async () => {
  const page = ouvrirPage();
  page.lancer("nom = input('Nom ? ')\nprint('Bonjour', nom)\n");
  // Given too early: kept until the program asks.
  assert.equal(page.simulateur.repondre('Zoé'), true);
  await page.attendreSortie('Bonjour Zoé\n');
  page.lancer("nom = input('Nom ? ')\nprint('Bonjour', nom)\n");
  await page.attendre(() => page.simulateur.attendReponse, 'waits for an answer');
  assert.equal(page.simulateur.saisie, 'entree');
  page.simulateur.repondre('Max');
  await page.attendreSortie('Bonjour Max\n');
  assert.equal(page.simulateur.attendReponse, false);
});

test('Arrêter: what still comes is dropped, the variables stay', async () => {
  const page = ouvrirPage();
  page.lancer(
    "from time import sleep_ms\nn = 0\nwhile True:\n    n += 1\n    print('tour', n)\n    sleep_ms(2)\n",
  );
  await page.attendreSortie('tour 20\n');
  page.simulateur.arreter();
  assert.equal(page.simulateur.fin, 'arret');
  // What was given to the console shows at the next frame.
  await pause(3 * IMAGE_MS);
  const { sortie } = page;
  await page.attendre(() => page.simulateur.etat === 'pret', 'ready');
  await pause(200);
  assert.equal(page.sortie, sortie);
  page.simulateur.commander('n > 19');
  await page.attendreSortie('True\n');
});

test('the notes of the buzzer reach the sound of the page', async () => {
  const page = ouvrirPage();
  page.simulateur.preparer();
  page.simulateur.activerSon();
  assert.equal(page.simulateur.sonActif, true);
  page.lancer(
    'from steami import buzzer\nfrom time import sleep_ms\nbuzzer.tone(440, 1500)\nsleep_ms(1500)\n',
  );
  await page.attendreFin('normale');
  await page.attendre(() => page.frequences.length > 0, 'a note');
  assert.ok(Math.abs(page.frequences[0] - 440) < 2, `${page.frequences}`);
});

test('the radio of two pages: an advertisement goes from one to the other', async () => {
  const air = nouvelAir();
  const une = ouvrirPage({ air });
  const autre = ouvrirPage({ air });
  une.lancer(`from time import sleep_ms
from steami import Radio
radio = Radio()
radio.set_group(4)
radio.receive()
print('pret')
recu = None
while not recu:
    recu = radio.receive()
    sleep_ms(50)
print('recu', recu[2])
`);
  await une.attendreSortie('pret\n');
  autre.lancer(`from time import sleep_ms
from steami import Radio
radio = Radio()
radio.set_group(4)
radio.send('Bonjour !')
sleep_ms(20000)
`);
  await une.attendreSortie('recu Bonjour !\n');
  assert.equal(une.simulateur.voisins.length, 1);
});
