// The controller with a fake worker, driven as the panel and the engine do.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { creerJournal } from '../carte/journal.mjs';
import * as LECTURE from './capteursUtilises.mjs';
import { creerCourbes } from '@steamicc/board-connection/courbes';
import { creerBranchementJacdac } from './extensions/branchements/jacdac.mjs';
import { creerBranchementRadio } from './extensions/branchements/radio.mjs';
import { fermerPieces, modulesDeBanc } from './extensions/piece.banc.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { marquage, marquagePas, nomPris } from '../observation/marques.mjs';
import { CODE_VALEURS } from '../observation/valeurs.mjs';
import { LIMITE_NON_AFFICHE, coteMoteur, horlogeCommune } from './memoire.mjs';
import { ECHANGES_GARDES, creerJournalI2c } from './journalI2c.mjs';
import { creerModulesExternes } from './modulesExternes.mjs';
import { creerTemoin } from './retenus.mjs';
import { creerSimulateur } from './simulateur.mjs';
import { coteCarte } from './stockage.mjs';
import { creerVoisinage } from './voisinage.mjs';

const BASE = 'https://exemple.test/simulateur/';

afterEach(fermerPieces);

const projet = (contenu, id = 'p1') => ({
  id,
  nom: 'Serre',
  fichiers: [
    { nom: 'main.py', contenu },
    { nom: 'robot.py', contenu: 'x = 1' },
  ],
});

// A worker as the page sees it; the test plays its engine.
class FauxWorker extends EventTarget {
  recus = [];
  termine = false;
  postMessage(message) {
    this.recus.push(message);
    if (message.type === 'preparer') {
      this.moteur = coteMoteur(message.tampon);
      this.stockage = coteCarte(message.stockage);
    }
  }
  terminate() {
    this.termine = true;
  }
  envoyer(type, donnees = {}) {
    this.dispatchEvent(new MessageEvent('message', { data: { type, ...donnees } }));
  }
  casser(type, message) {
    this.dispatchEvent(Object.assign(new Event(type), { message }));
  }
  get programmes() {
    return this.recus.filter((m) => m.type === 'executer').map((m) => m.fichiers[0].contenu);
  }
}

function banc(options = {}) {
  const workers = [];
  let images = [];
  const planifier = (fn) => images.push(fn);
  const journal = creerJournal({ planifier });
  const courbes = creerCourbes({ planifier, maintenant: () => 0 });
  const simulateur = creerSimulateur({
    creerWorker() {
      workers.push(new FauxWorker());
      return workers.at(-1);
    },
    journal,
    courbes,
    isolation: 'ok',
    base: BASE,
    planifier,
    chargerLecture: () => LECTURE,
    ...options,
  });
  return {
    simulateur,
    journal,
    courbes,
    workers,
    get worker() {
      return workers.at(-1);
    },
    // One frame of the page.
    image() {
      const fns = images;
      images = [];
      for (const fn of fns) fn();
    },
    toutAfficher() {
      while (images.length) this.image();
    },
    demarrer(contenu = 'a') {
      simulateur.executer(projet(contenu));
      this.worker.envoyer('pret');
      return this.worker;
    },
  };
}

// A wait of the engine would block the test: it throws instead.
const sansAttente = (t) =>
  t.mock.method(Atomics, 'wait', () => {
    throw new Error('the program waits');
  });

test('nothing is loaded before the page asks for it, then once', () => {
  const b = banc();
  const vus = [];
  b.simulateur.abonner(() => vus.push(b.simulateur.etat));
  assert.equal(b.simulateur.etat, 'absent');
  assert.equal(b.workers.length, 0);
  b.simulateur.preparer();
  b.simulateur.preparer();
  assert.equal(b.workers.length, 1);
  b.worker.envoyer('pret');
  b.simulateur.preparer();
  assert.equal(b.workers.length, 1);
  assert.deepEqual(vus, ['chargement', 'pret']);
  assert.equal(b.worker.recus[0].base, BASE);
});

for (const cause of ['cadre', 'refusee']) {
  test(`without isolation (${cause}), nothing is loaded and the reason is told`, (t) => {
    // Such a page does not have it.
    const { SharedArrayBuffer } = globalThis;
    t.after(() => Object.assign(globalThis, { SharedArrayBuffer }));
    delete globalThis.SharedArrayBuffer;
    const b = banc({ isolation: cause });
    b.simulateur.preparer();
    b.simulateur.executer(projet('a'));
    b.simulateur.appuyer('A');
    b.simulateur.relacher('A');
    b.simulateur.regler('temperature', 3);
    b.simulateur.arreter();
    assert.equal(b.workers.length, 0);
    assert.equal(b.simulateur.etat, 'absent');
    assert.equal(b.simulateur.probleme.cause, cause);
    assert.ok(b.simulateur.probleme.message);
    assert.equal(b.simulateur.image.length, 28800);
    assert.deepEqual(b.simulateur.led, { rouge: false, vert: false, bleu: false });
  });
}

test('a run asked during the loading starts when the engine is ready', () => {
  const b = banc();
  b.simulateur.executer(projet('a'));
  assert.equal(b.simulateur.etat, 'chargement');
  assert.equal(b.simulateur.arretPossible, true);
  assert.deepEqual(b.worker.programmes, []);
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.etat, 'execution');
  assert.deepEqual(b.worker.recus.at(-1), {
    type: 'executer',
    fichiers: projet('a').fichiers,
  });
  assert.equal(b.simulateur.lancement.projet, 'p1');
});

test('the Jacdac modules that the program names go with it', () => {
  const b = banc();
  b.simulateur.executer(projet('from jacdac import Slider\ns = Slider()\n'));
  b.worker.envoyer('pret');
  const { externes, ...reste } = b.worker.recus.at(-1);
  assert.deepEqual(Object.keys(reste), ['type', 'fichiers']);
  assert.deepEqual(
    externes.map(({ cle, branche, services }) => [cle, branche, services[0].registres]),
    [['Slider1', true, [[0x101, Uint8Array.of(0, 0), false]]]],
  );
});

test('a program waits for its reading, loaded once for all the engines', async () => {
  let venir;
  let demandes = 0;
  const chargerLecture = () => {
    demandes += 1;
    return new Promise((resoudre) => (venir = () => resoudre(LECTURE)));
  };
  const b = banc({ chargerLecture });
  b.simulateur.executer(projet('a'));
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.etat, 'chargement');
  venir();
  await new Promise(setImmediate);
  assert.equal(b.simulateur.etat, 'execution');
  b.worker.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.etat, 'pret');
  assert.equal(demandes, 1);
});

test('a reading that cannot be loaded is told, and tried again with the next run', async () => {
  let venue = () => Promise.reject(new Error('offline'));
  const b = banc({ chargerLecture: () => venue() });
  b.simulateur.executer(projet('a'));
  b.worker.envoyer('pret');
  await new Promise(setImmediate);
  assert.equal(b.simulateur.etat, 'absent');
  assert.equal(b.simulateur.probleme.cause, 'chargement');
  venue = () => LECTURE;
  b.simulateur.executer(projet('b'));
  b.worker.envoyer('pret');
  assert.deepEqual(b.worker.programmes, ['b']);
});

test('two runs in a row give one program, the last one', () => {
  const b = banc();
  b.simulateur.executer(projet('a'));
  b.simulateur.executer(projet('b'));
  b.worker.envoyer('pret');
  assert.equal(b.workers.length, 1);
  assert.deepEqual(b.worker.programmes, ['b']);

  // Also when the first one already runs.
  const ancien = b.worker;
  b.simulateur.executer(projet('c'));
  assert.equal(ancien.termine, true);
  ancien.envoyer('sortie', { texte: 'old\n' });
  ancien.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  assert.deepEqual(b.worker.programmes, ['c']);
  assert.equal(b.simulateur.etat, 'execution');
  b.worker.envoyer('sortie', { texte: 'new\n' });
  b.toutAfficher();
  assert.equal(b.journal.texte, 'new\n');
});

test('a stop during the loading cancels the run', () => {
  const b = banc();
  b.simulateur.executer(projet('a'));
  b.simulateur.arreter();
  assert.equal(b.simulateur.arretPossible, false);
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.etat, 'pret');
  assert.deepEqual(b.worker.programmes, []);
});

test('nothing comes after a stop during a flood of output', () => {
  const b = banc();
  const ancien = b.demarrer();
  ancien.envoyer('sortie', { texte: '1\n' });
  b.toutAfficher();
  ancien.envoyer('sortie', { texte: '2\n' });
  b.simulateur.arreter();
  assert.equal(ancien.moteur.interrompu(), true);
  assert.equal(b.simulateur.arretPossible, false);
  assert.equal(b.simulateur.fin, 'arret');
  ancien.envoyer('sortie', { texte: '3\n' });
  b.toutAfficher();
  assert.equal(b.journal.texte, '1\n');
  assert.equal(b.simulateur.fin, 'arret');
  // The next engine is already on its way, for one program.
  assert.equal(b.workers.length, 2);
  assert.equal(b.simulateur.etat, 'chargement');
  ancien.envoyer('fin', { raison: 'erreur', perdu: false });
  assert.equal(b.simulateur.etat, 'pret');
  assert.equal(b.simulateur.traceback, null);
  b.worker.envoyer('pret');
  b.simulateur.executer(projet('b'));
  assert.equal(ancien.termine, true);
  assert.equal(b.workers.length, 2);
  assert.equal(b.simulateur.etat, 'execution');
  assert.deepEqual(b.worker.programmes, ['b']);
});

test('a program that does not listen to a stop is ended with its engine', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = banc({ delaiArret: 500 });
  const ancien = b.demarrer();
  b.simulateur.arreter();
  t.mock.timers.tick(499);
  assert.equal(ancien.termine, false);
  t.mock.timers.tick(1);
  assert.equal(ancien.termine, true);
  assert.equal(b.simulateur.etat, 'chargement');
  assert.equal(b.simulateur.fin, 'arret');
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.etat, 'pret');
  assert.equal(b.workers.length, 2);
});

test('a run just after a stop does not wait for it', () => {
  const b = banc();
  const ancien = b.demarrer();
  b.simulateur.arreter();
  b.worker.envoyer('pret');
  b.simulateur.executer(projet('b'));
  assert.equal(ancien.termine, true);
  assert.equal(b.simulateur.etat, 'execution');
  assert.deepEqual(b.worker.programmes, ['b']);
});

const commandes = (worker) =>
  worker.recus.filter((m) => m.type === 'commander').map(({ texte, mode }) => [texte, mode]);

test('a line typed after a program runs in its engine, and shows as at its prompt', () => {
  const b = banc();
  const moteur = b.demarrer();
  assert.equal(b.simulateur.saisie, 'programme');
  assert.equal(b.simulateur.commander('x'), false);
  moteur.envoyer('sortie', { texte: 'sans fin de ligne' });
  moteur.envoyer('fin', { raison: 'normale', perdu: false });
  assert.equal(b.simulateur.saisie, 'possible');
  assert.equal(b.simulateur.commander('1+1'), true);
  assert.deepEqual(commandes(moteur), [['1+1', 'single']]);
  assert.equal(b.simulateur.etat, 'execution');
  assert.equal(b.simulateur.saisie, 'possible'); // the next one can be typed
  assert.equal(b.simulateur.commander('2'), false); // but not sent
  moteur.envoyer('sortie', { texte: '2\n' });
  moteur.envoyer('fin', { raison: 'normale', perdu: false });
  b.toutAfficher();
  assert.equal(b.journal.texte, 'sans fin de ligne\n>>> 1+1\n2\n');
  assert.equal(b.simulateur.fin, null);
  assert.equal(moteur.termine, false);
});

test('a line typed before any program runs in the engine that is ready', () => {
  const b = banc();
  b.simulateur.preparer();
  assert.equal(b.simulateur.saisie, 'occupee');
  b.worker.envoyer('pret');
  const moteur = b.worker;
  b.simulateur.commander('a = 1\nb = 2');
  assert.deepEqual(commandes(moteur), [['a = 1\nb = 2', 'exec']]);
  moteur.envoyer('fin', { raison: 'normale', perdu: false });
  // The next program has a new board.
  b.worker.envoyer('pret');
  b.simulateur.executer(projet('b'));
  assert.equal(moteur.termine, true);
  assert.deepEqual(b.worker.programmes, ['b']);
});

test('a block is gathered line by line, and Ctrl-C leaves it', () => {
  const b = banc();
  b.simulateur.preparer();
  b.worker.envoyer('pret');
  b.simulateur.commander('for i in range(2):');
  assert.equal(b.simulateur.saisie, 'bloc');
  assert.deepEqual(b.simulateur.proposition, { texte: '    ' });
  b.simulateur.commander('    print(i)', b.simulateur.proposition);
  b.simulateur.commander('    ', b.simulateur.proposition);
  assert.deepEqual(commandes(b.workers[0]), [['for i in range(2):\n    print(i)\n', 'single']]);
  b.workers[0].envoyer('fin', { raison: 'normale', perdu: false });
  b.toutAfficher();
  assert.equal(b.journal.texte, '>>> for i in range(2):\n...     print(i)\n... \n');
  b.simulateur.commander('while True:');
  b.simulateur.interrompre();
  assert.equal(b.simulateur.saisie, 'possible');
  assert.equal(commandes(b.workers[0]).length, 1);
});

test('the error of a line stays in the output, after that of the program', () => {
  const b = banc();
  const moteur = b.demarrer();
  moteur.envoyer('sortie', { texte: TRACE });
  moteur.envoyer('fin', { raison: 'erreur', perdu: false });
  assert.equal(b.simulateur.traceback, TRACE);
  b.simulateur.commander('1/0');
  assert.equal(b.simulateur.traceback, null);
  moteur.envoyer('sortie', { texte: TRACE });
  moteur.envoyer('fin', { raison: 'erreur', perdu: false });
  b.toutAfficher();
  assert.equal(b.simulateur.traceback, null);
  assert.equal(b.simulateur.traceConsole, TRACE);
  assert.equal(b.journal.texte, `${TRACE}>>> 1/0\n${TRACE}`);
});

test('Ctrl-C stops a line, and a line that restarts the board gives a new one', () => {
  const b = banc();
  const moteur = b.demarrer();
  moteur.envoyer('fin', { raison: 'normale', perdu: false });
  b.simulateur.commander('f()');
  b.simulateur.interrompre();
  assert.equal(moteur.moteur.interrompu(), true);
  moteur.envoyer('fin', { raison: 'erreur', perdu: false });
  assert.equal(b.simulateur.saisie, 'possible');
  assert.equal(moteur.termine, false);
  b.simulateur.commander('machine.reset()');
  moteur.envoyer('fin', { raison: 'normale', perdu: true });
  assert.equal(moteur.termine, true);
  assert.equal(b.simulateur.saisie, 'occupee');
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.saisie, 'possible');
});

test('a program that reads the keyboard gets the line, until its end', () => {
  const b = banc();
  const moteur = b.demarrer();
  assert.equal(b.simulateur.saisie, 'programme');
  moteur.envoyer('clavier', { attend: true });
  assert.equal(b.simulateur.saisie, 'entree');
  assert.equal(b.simulateur.attendReponse, true);
  assert.equal(b.simulateur.commander('Zoé'), true);
  const typed = moteur.moteur.frappes().map((o) => new TextDecoder().decode(o));
  assert.deepEqual(typed, ['Zoé\n']);
  moteur.envoyer('clavier', { attend: false });
  assert.equal(b.simulateur.attendReponse, false);
  assert.equal(b.simulateur.saisie, 'entree'); // typed before it is asked for
  b.simulateur.interrompre();
  assert.equal(moteur.moteur.interrompu(), true);
  moteur.envoyer('fin', { raison: 'erreur', perdu: false });
  assert.equal(b.simulateur.saisie, 'possible');
  // Another one does not read it.
  b.simulateur.commander('f()');
  assert.equal(b.simulateur.saisie, 'possible');
});

test('Ctrl-D runs the last program again on a new board', () => {
  const b = banc();
  const moteur = b.demarrer('a');
  moteur.envoyer('fin', { raison: 'normale', perdu: false });
  b.worker.envoyer('pret');
  const { redemarrer } = b.simulateur;
  redemarrer();
  assert.equal(moteur.termine, true);
  assert.deepEqual(b.worker.programmes, ['a']);
});

test('the output of a program shown or not, its engine does not wait for it afterwards', (t) => {
  sansAttente(t);
  const b = banc();
  const { moteur } = b.demarrer();
  const texte = 'x'.repeat(LIMITE_NON_AFFICHE - 1);
  moteur.envoye(texte);
  b.worker.envoyer('sortie', { texte });
  b.worker.envoyer('fin', { raison: 'normale', perdu: false });
  moteur.envoye(texte);
});

test('the end of a program shows all its output and prepares the next engine', () => {
  const b = banc();
  const ancien = b.demarrer();
  ancien.envoyer('sortie', { texte: 'Temp: 21\n' });
  ancien.envoyer('fin', { raison: 'normale' });
  assert.equal(b.simulateur.fin, 'normale');
  assert.equal(ancien.termine, false); // for the console
  assert.equal(b.workers.length, 2);
  assert.equal(b.simulateur.arretPossible, false);
  b.toutAfficher();
  assert.equal(b.journal.texte, 'Temp: 21\n');
  assert.deepEqual(b.courbes.etat.graphiques[0].series[0].v, [21]);
  // Only the next run empties them.
  b.worker.envoyer('pret');
  assert.equal(b.journal.texte, 'Temp: 21\n');
  b.simulateur.executer(projet('b'));
  assert.equal(b.journal.texte, '');
  assert.deepEqual(b.courbes.etat.graphiques, []);
  assert.equal(b.simulateur.fin, null);
});

const TRACE =
  'Traceback (most recent call last):\n  File "main.py", line 3, in <module>\nOSError: 5\n';

test('the error of a program is apart from its output, as with the board', () => {
  const b = banc();
  b.demarrer();
  b.worker.envoyer('sortie', { texte: `bonjour\n${TRACE.slice(0, 50)}` });
  b.toutAfficher();
  b.worker.envoyer('sortie', { texte: TRACE.slice(50) });
  b.worker.envoyer('fin', { raison: 'erreur' });
  b.toutAfficher();
  assert.equal(b.simulateur.fin, 'erreur');
  assert.equal(b.simulateur.traceback, TRACE);
  assert.equal(b.journal.texte, 'bonjour\n');
  b.simulateur.effacer();
  assert.equal(b.simulateur.traceback, null);
  assert.equal(b.journal.texte, '');
});

test('an error without a line, or whose message has several lines, is whole', () => {
  for (const trace of [
    'Traceback (most recent call last):\nMemoryError: \n',
    `${TRACE}second line\n\nthird\n`,
  ]) {
    const b = banc();
    b.demarrer();
    b.worker.envoyer('sortie', { texte: `${TRACE}handled\n${trace}` });
    b.worker.envoyer('fin', { raison: 'erreur' });
    b.toutAfficher();
    assert.equal(b.simulateur.traceback, trace);
    assert.equal(b.journal.texte, `${TRACE}handled\n`);
  }
});

test('a trace that the program prints itself is only output', () => {
  const b = banc();
  b.demarrer();
  b.worker.envoyer('sortie', { texte: TRACE });
  b.worker.envoyer('fin', { raison: 'normale' });
  b.toutAfficher();
  assert.equal(b.simulateur.traceback, null);
  assert.equal(b.journal.texte, TRACE);

  const arret = `${TEXTES.simulateurArrete('memory access out of bounds')}\n`;
  b.demarrer();
  b.worker.envoyer('sortie', { texte: TRACE + arret });
  b.worker.envoyer('fin', { raison: 'erreur' });
  b.toutAfficher();
  assert.equal(b.simulateur.traceback, null);
  assert.equal(b.journal.texte, TRACE + arret);
});

for (const type of ['error', 'messageerror']) {
  test(`a worker that breaks (${type}) ends the program with an error`, () => {
    const b = banc();
    const ancien = b.demarrer();
    ancien.envoyer('sortie', { texte: 'abc' });
    ancien.casser(type, type === 'error' ? 'out of memory' : undefined);
    assert.equal(b.simulateur.fin, 'erreur');
    assert.equal(ancien.termine, true);
    assert.equal(b.simulateur.etat, 'chargement');
    b.toutAfficher();
    assert.ok(b.journal.texte.startsWith(`abc\n${TEXTES.simulateurArrete('')}`));
    b.worker.envoyer('pret');
    b.simulateur.executer(projet('b'));
    assert.deepEqual(b.worker.programmes, ['b']);
  });
}

test('a failed loading is told, and a new run tries again', () => {
  const echouer = [
    (w) => w.envoyer('echec', { message: 'lib.json: HTTP 404' }),
    (w) => w.casser('error', 'script'),
  ];
  for (const echec of echouer) {
    const b = banc();
    b.simulateur.executer(projet('a'));
    const ancien = b.worker;
    echec(ancien);
    assert.equal(b.simulateur.etat, 'absent');
    assert.equal(b.simulateur.arretPossible, false);
    assert.deepEqual(b.simulateur.probleme, {
      cause: 'chargement',
      message: TEXTES.simulateurEchec,
    });
    assert.equal(ancien.termine, true);
    assert.equal(b.workers.length, 1); // no endless new tries
    b.simulateur.executer(projet('b'));
    assert.equal(b.simulateur.probleme, null);
    b.worker.envoyer('pret');
    assert.deepEqual(b.worker.programmes, ['b']);
  }
});

test('a failed loading that nobody asked for is not told', () => {
  const b = banc();
  b.simulateur.preparer();
  b.worker.envoyer('echec', { message: 'HTTP 404' });
  assert.equal(b.simulateur.etat, 'absent');
  assert.equal(b.simulateur.probleme, null);
  // The next run loads it again, and tells this time.
  b.simulateur.executer(projet('a'));
  assert.equal(b.workers.length, 2);
  b.worker.envoyer('echec', { message: 'HTTP 404' });
  assert.equal(b.simulateur.probleme.cause, 'chargement');
});

test('after a program, the failed loading of the next engine is not told', () => {
  const b = banc();
  b.demarrer().envoyer('fin', { raison: 'normale' });
  b.worker.casser('error', 'offline');
  assert.equal(b.simulateur.probleme, null);
  assert.equal(b.simulateur.fin, 'normale');
  // Nor for a run cancelled before.
  b.simulateur.executer(projet('b'));
  b.simulateur.arreter();
  b.worker.envoyer('echec', { message: 'HTTP 404' });
  assert.equal(b.simulateur.probleme, null);
});

test('a loading that hangs fails after a time counted from the run', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = banc({ delaiChargement: 1000 });
  b.simulateur.preparer();
  t.mock.timers.tick(900);
  b.simulateur.executer(projet('a'));
  t.mock.timers.tick(900);
  assert.equal(b.simulateur.etat, 'chargement');
  t.mock.timers.tick(100);
  assert.equal(b.simulateur.etat, 'absent');
  assert.equal(b.simulateur.probleme.cause, 'chargement');
  assert.equal(b.worker.termine, true);
  assert.equal(b.workers.length, 1);
});

test('a program is never stopped by the time limit of the loading', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = banc({ delaiChargement: 1000 });
  b.demarrer();
  t.mock.timers.tick(5000);
  assert.equal(b.simulateur.etat, 'execution');
});

test('a worker that cannot be made is a failed loading', () => {
  const b = banc({
    creerWorker() {
      throw new Error('blocked');
    },
  });
  b.simulateur.executer(projet('a'));
  assert.equal(b.simulateur.etat, 'absent');
  assert.equal(b.simulateur.probleme.cause, 'chargement');
});

test('the image and the LED stay until the next program starts', () => {
  const b = banc();
  const ancien = b.demarrer();
  const { moteur } = ancien;
  const noire = b.simulateur.image;
  assert.equal(b.simulateur.image, noire);
  moteur.montrer(new Uint8Array(120).fill(0x57), 0);
  moteur.allumer(1);
  const image = b.simulateur.image;
  assert.equal(image[0], 0x57);
  assert.notEqual(image, noire);
  assert.equal(b.simulateur.image, image); // the same while nothing changes
  const { led } = b.simulateur;
  assert.deepEqual(led, { rouge: true, vert: false, bleu: false });
  assert.equal(b.simulateur.led, led);
  b.worker.envoyer('fin', { raison: 'normale' });
  assert.equal(b.simulateur.image[0], 0x57);
  assert.deepEqual(b.simulateur.led, led);
  // Until the next program, a line typed may change them.
  moteur.allumer(3);
  assert.equal(b.simulateur.led.vert, true);
  b.worker.envoyer('pret');
  b.simulateur.executer(projet('b'));
  // What the former engine still writes is not seen.
  moteur.allumer(7);
  assert.equal(b.simulateur.led.bleu, false);
  b.worker.moteur.demarrer();
  assert.equal(b.simulateur.image[0], 0);
  assert.equal(b.simulateur.led.rouge, false);
});

test('the pins of the program: their signals while it runs, the others until the next', () => {
  const b = banc();
  const { moteur } = b.demarrer();
  moteur.analogique(2);
  moteur.signal(10, 1000, 0.5);
  const { broches } = b.simulateur;
  assert.deepEqual(broches, {
    entrees: [],
    analogiques: ['P2'],
    signaux: ['P10 : PWM 1 kHz, 50 %'],
  });
  assert.equal(b.simulateur.broches, broches); // the same while nothing changes
  b.worker.envoyer('fin', { raison: 'normale' });
  assert.deepEqual(b.simulateur.broches, { entrees: [], analogiques: ['P2'], signaux: [] });
});

test('the storage: nothing to show on a prepared board, then the file and the zone', () => {
  const b = banc();
  const { stockage } = b.demarrer();
  assert.equal(b.simulateur.stockage, null);
  const octets = (texte) => new TextEncoder().encode(texte);
  stockage.ecrireNom(octets('TEMP    CSV'));
  stockage.ajouter(octets('a;b\n'));
  const vu = b.simulateur.stockage;
  assert.deepEqual(vu, { nom: 'TEMP.CSV', taille: 4, fin: 'a;b\n', config: '{"rev":131}' });
  assert.equal(b.simulateur.stockage, vu); // the same while nothing changes
  // Kept for the next program, with its own engine.
  b.worker.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.stockage, vu);
  // A long file: its last whole lines only.
  const ligne = `${'x'.repeat(99)}\n`;
  b.worker.stockage.ajouter(octets(ligne.repeat(30)));
  const { fin, taille } = b.simulateur.stockage;
  assert.equal(taille, 3004);
  assert.equal(fin, ligne.repeat(20));
  assert.equal(new TextDecoder().decode(b.simulateur.contenuFichier()).length, 3004);
  b.simulateur.effacerFichier();
  assert.deepEqual(b.simulateur.stockage, {
    nom: 'TEMP.CSV',
    taille: 0,
    fin: '',
    config: '{"rev":131}',
  });
});

test('the Jacdac modules of the program: plugged, set and pressed from the page', () => {
  const b = banc();
  assert.deepEqual(b.simulateur.jacdac, { modules: [] });
  const PROGRAMME = 'from jacdac import KeycapButton, Slider\nKeycapButton()\nSlider()\n';
  const worker = b.demarrer(PROGRAMME);
  const { moteur, recus } = worker;
  moteur.demarrer();
  assert.deepEqual(
    recus.at(-1).externes.map(({ cle }) => cle),
    ['KeycapButton1', 'Slider1'],
  );
  const { jacdac } = b.simulateur;
  assert.deepEqual(
    jacdac.modules.map((m) => [m.nom, m.branche]),
    [
      ['Keycap Button', true],
      ['Slider', true],
    ],
  );
  assert.equal(b.simulateur.jacdac, jacdac); // the same while nothing changes
  let appels = 0;
  b.simulateur.abonner(() => appels++);
  b.simulateur.brancherJacdac('Slider1', false);
  assert.equal(appels, 1);
  assert.equal(b.simulateur.jacdac.modules[1].branche, false);
  b.simulateur.regler('Slider1', 60);
  assert.equal(appels, 2);
  assert.equal(b.simulateur.reglage('Slider1'), 60);
  // What the engine gets of it with a line of the console.
  const bouton = () => {
    b.simulateur.commander('1');
    const [{ cle, branche, services }] = recus.at(-1).externes;
    worker.envoyer('fin', { raison: 'normale' });
    return [cle, branche, ...services[0].registres[0][1]];
  };
  worker.envoyer('fin', { raison: 'normale' });
  b.simulateur.brancherJacdac('KeycapButton1', false);
  assert.deepEqual(bouton(), ['KeycapButton1', false, 0, 0]);
  b.simulateur.brancherJacdac('KeycapButton1', true);
  assert.equal(b.simulateur.appuyerJacdac('KeycapButton1'), true);
  assert.deepEqual(bouton(), ['KeycapButton1', true, 0xff, 0xff]);
  b.simulateur.relacherJacdac('KeycapButton1');
  assert.deepEqual(bouton(), ['KeycapButton1', true, 0, 0]);
  assert.equal(moteur.changement(Infinity), null, 'not a button of the board');
});

test('a module of kit A set while nothing runs, or unplugged: what the next program finds', () => {
  const b = banc();
  const PROGRAMME = 'from jacdac import Slider\nSlider()\n';
  const lu = (worker) => {
    const [{ branche, services }] = worker.recus.at(-1).externes;
    return [branche, ...services[0].registres[0][1]];
  };
  const premier = b.demarrer(PROGRAMME);
  b.simulateur.brancherJacdac('Slider1', false);
  b.simulateur.regler('Slider1', 60);
  premier.envoyer('fin', { raison: 'normale' });
  // A line of the console: nothing moves.
  b.simulateur.commander('1');
  assert.deepEqual([premier.recus.at(-1).type, lu(premier)[0]], ['commander', false]);
  premier.envoyer('fin', { raison: 'normale' });
  // Nor does the next program plug it: the pupil does.
  const second = b.demarrer(PROGRAMME);
  assert.equal(lu(second)[0], false);
  assert.equal(b.simulateur.jacdac.modules[0].branche, false);
  second.envoyer('fin', { raison: 'normale' });
  b.simulateur.brancherJacdac('Slider1', true);
  assert.deepEqual(lu(b.demarrer(PROGRAMME)), [true, 0, 0x99]);
  // One that does not name it: its row leaves, its cursor stays.
  b.demarrer('a');
  assert.deepEqual(b.simulateur.jacdac, { modules: [] });
  assert.equal(b.simulateur.reglage('Slider1'), 60);
});

test('a program cancelled while its engine loads: its modules of kit A are there for the console', () => {
  const b = banc();
  let worker; // that of the board: the next one is loaded after the first line
  const annuler = (contenu) => {
    b.simulateur.executer(projet(contenu));
    b.simulateur.arreter();
    ({ worker } = b);
    worker.envoyer('pret');
    assert.equal(b.simulateur.etat, 'pret');
  };
  const taper = () => {
    b.simulateur.commander('1');
    const { type, externes = [] } = worker.recus.at(-1);
    assert.equal(type, 'commander');
    worker.envoyer('fin', { raison: 'normale' });
    return externes.filter(({ branche }) => branche).map(({ cle }) => cle);
  };
  annuler('from jacdac import Slider\nSlider()\n');
  assert.deepEqual(taper(), ['Slider1']);
  assert.deepEqual(
    b.simulateur.jacdac.modules.map(({ nom }) => nom),
    ['Slider'],
  );
  // The next lines move nothing.
  b.simulateur.brancherJacdac('Slider1', false);
  assert.deepEqual(taper(), []);
  // Another one, cancelled too: the board has its modules, not those of the one before.
  annuler('from jacdac import Slider\nSlider(0), Slider(1)\n');
  assert.deepEqual(taper(), ['Slider2'], 'the first one is still unplugged');
  b.simulateur.brancherJacdac('Slider1', true);
  assert.deepEqual(taper(), ['Slider1', 'Slider2']);
  annuler('a');
  assert.deepEqual(taper(), []);
  assert.deepEqual(b.simulateur.jacdac, { modules: [] });
});

test('buttons and settings reach the program, whenever they change', () => {
  const b = banc();
  let appels = 0;
  b.simulateur.abonner(() => appels++);
  b.simulateur.regler('temperature', -5);
  assert.equal(appels, 1);
  assert.equal(b.simulateur.reglage('temperature'), -5);
  b.demarrer();
  assert.equal(b.worker.moteur.reglage('temperature'), -5);
  assert.deepEqual(b.worker.moteur.demarrer(), []);
  b.simulateur.appuyer('A');
  assert.equal(b.worker.moteur.changement(Infinity).bouton, 'A');
  b.simulateur.arreter();
  b.worker.envoyer('pret');
  b.simulateur.executer(projet('b'));
  assert.deepEqual(b.worker.moteur.demarrer(), ['A']); // still held
  b.simulateur.relacher('A');
  assert.equal(b.worker.moteur.changement(Infinity).appuye, false);
});

test('the program waits until its output is displayed, not only received', (t) => {
  sansAttente(t);
  const b = banc();
  const { moteur } = b.demarrer();
  const texte = 'x'.repeat(LIMITE_NON_AFFICHE);
  moteur.envoye(texte);
  b.worker.envoyer('sortie', { texte });
  assert.throws(() => moteur.envoye('y'), /the program waits/);
  b.worker.envoyer('sortie', { texte: 'y' });
  b.image(); // given to the console, which shows it at the next frame
  assert.equal(b.journal.texte, '');
  assert.throws(() => moteur.envoye('z'), /the program waits/);
  b.toutAfficher();
  assert.ok(b.journal.texte.length > 0);
  moteur.envoye(texte.slice(2));
});

test('a flood of output is displayed a part at a time, in order', () => {
  const b = banc();
  b.demarrer();
  let tout = '';
  for (let i = 0; i < 40; i++) {
    const texte = `${String(i).padEnd(3999, '.')}\n`;
    tout += texte;
    b.worker.envoyer('sortie', { texte });
  }
  b.image();
  b.image();
  const debut = b.journal.texte;
  assert.ok(debut.length > 0 && debut.length < tout.length / 2);
  assert.ok(tout.startsWith(debut));
  b.toutAfficher();
  assert.ok(tout.endsWith(b.journal.texte));
  assert.ok(b.journal.texte.length <= 100_000); // as the console of the board
});

// What the page has, whose frames stop when its tab is hidden.
function fausseFenetre(t, { hidden }) {
  const noms = ['document', 'requestAnimationFrame'];
  const avant = noms.map((nom) => Object.getOwnPropertyDescriptor(globalThis, nom));
  t.after(() =>
    noms.forEach((nom, i) => {
      if (avant[i]) Object.defineProperty(globalThis, nom, avant[i]);
      else delete globalThis[nom];
    }),
  );
  globalThis.document = { hidden };
  globalThis.requestAnimationFrame = () => 0;
}

test('in a hidden tab, the program goes on', (t) => {
  sansAttente(t);
  fausseFenetre(t, { hidden: true });
  const b = banc({ planifier: undefined });
  const { moteur } = b.demarrer();
  const texte = 'x'.repeat(200 * 1024);
  for (let i = 0; i < 5; i++) {
    moteur.envoye(texte);
    b.worker.envoyer('sortie', { texte });
  }
  b.toutAfficher();
  assert.ok(b.journal.texte.length > 0);
});

test('a tab hidden while a frame was awaited does not block the program', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  sansAttente(t);
  fausseFenetre(t, { hidden: false });
  const b = banc({ planifier: undefined });
  const { moteur } = b.demarrer();
  const texte = 'x'.repeat(200 * 1024);
  moteur.envoye(texte);
  b.worker.envoyer('sortie', { texte });
  globalThis.document.hidden = true;
  t.mock.timers.tick(1000);
  moteur.envoye(texte);
});

const CAPTURE = { broches: ['P5'], frequence: 1000, echantillons: 2000, declenchement: null };

// The timer of the analyser, that the test fires.
function bancAnalyseur() {
  let t = 0;
  let sonner = null;
  const b = banc({
    horloge: () => t,
    minuteur(fn, ms) {
      sonner = () => {
        t += ms;
        fn();
      };
      return () => {
        sonner = null;
      };
    },
  });
  return Object.assign(b, { sonner: () => sonner?.() });
}

test('a capture stops the program, sees the buttons and leaves the output', () => {
  const b = bancAnalyseur();
  const worker = b.demarrer();
  worker.envoyer('sortie', { texte: 'vu\n' });
  b.toutAfficher();
  b.simulateur.appuyer('A');
  b.simulateur.capturer(CAPTURE);
  assert.equal(worker.moteur.interrompu(), true);
  assert.equal(b.simulateur.saisie, 'occupee');
  assert.equal(b.simulateur.fin, 'arret');
  assert.equal(b.simulateur.analyse.enCours, true);
  const avant = b.simulateur.version;
  b.sonner();
  assert.ok(b.simulateur.version > avant);
  assert.ok(b.simulateur.analyse.capture.echantillons.every((e) => e === 0));
  assert.equal(b.journal.texte, 'vu\n');
});

test('a run takes the place of a capture, and so does a stop', () => {
  const b = bancAnalyseur();
  b.simulateur.capturer(CAPTURE);
  b.simulateur.executer(projet('a'));
  assert.equal(b.simulateur.analyse.enCours, false);
  b.worker.envoyer('pret');
  b.simulateur.capturer(CAPTURE);
  b.simulateur.arreter();
  assert.equal(b.simulateur.analyse.enCours, false);
  assert.equal(b.simulateur.analyse.capture, null);
});

test('without isolation, no capture', () => {
  const b = banc({ isolation: 'cadre' });
  b.simulateur.capturer(CAPTURE);
  assert.equal(b.simulateur.analyse.enCours, false);
});

// For the mirror (miroir.mjs): the board may ask its question while the engine loads.
test('an answer given while the program waits for the engine is kept for it', () => {
  const b = banc();
  const lire = (worker) =>
    worker.moteur
      .frappes()
      .map((o) => new TextDecoder().decode(o))
      .join('');
  assert.equal(b.simulateur.repondre('personne'), false);
  b.simulateur.executer(projet('a'));
  assert.equal(b.simulateur.repondre('Zoe'), true);
  assert.equal(b.simulateur.repondre('12'), true);
  b.worker.envoyer('pret');
  assert.deepEqual(b.worker.programmes, ['a']);
  assert.equal(lire(b.worker), 'Zoe\n12\n');
  // Stopped before the engine is there: they are not for the next program.
  b.simulateur.executer(projet('b'));
  b.simulateur.repondre('perdu');
  b.simulateur.arreter();
  b.simulateur.executer(projet('c'));
  b.worker.envoyer('pret');
  assert.deepEqual(b.worker.programmes, ['c']);
  assert.equal(lire(b.worker), '');
});

test('a line of the console is not an answer for the program that waits for the engine', () => {
  const b = banc();
  b.demarrer('a').envoyer('clavier', { attend: true });
  b.simulateur.executer(projet('b'));
  assert.equal(b.simulateur.commander('1 + 1'), false);
  b.worker.envoyer('pret');
  assert.deepEqual(b.worker.moteur.frappes(), []);
});

// For the mirror (miroir.mjs): an engine already loaded once in the page is loaded again for
// each program; a loading that failed, even unasked for, is known.
test('what the page knows of the loadings: once ready, and a failure', () => {
  const b = banc();
  assert.equal(b.simulateur.dejaCharge, false);
  assert.equal(b.simulateur.echecChargement, false);
  b.simulateur.preparer();
  assert.equal(b.simulateur.dejaCharge, false);
  b.worker.envoyer('echec', { message: 'HTTP 404' });
  assert.equal(b.simulateur.echecChargement, true);
  assert.equal(b.simulateur.probleme, null);
  b.simulateur.preparer();
  assert.equal(b.simulateur.echecChargement, false);
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.dejaCharge, true);
  b.simulateur.executer(projet('a'));
  b.worker.envoyer('fin', { raison: 'normale' });
  // The next engine fails: the board of the program is still there.
  b.worker.envoyer('echec', { message: 'offline' });
  assert.equal(b.simulateur.etat, 'pret');
  assert.equal(b.simulateur.echecChargement, false);
  b.simulateur.executer(projet('b'));
  assert.equal(b.simulateur.etat, 'chargement');
  b.worker.casser('error', 'offline');
  assert.equal(b.simulateur.echecChargement, true);
  assert.equal(b.simulateur.dejaCharge, true);
});

// The air of a tab of the editor.
const entourer = (options) => ({ air: (simule) => creerVoisinage({ ...simule, ...options }) });

// A channel between two tabs of the same browser, without a real BroadcastChannel.
function canaux() {
  const tous = [];
  return () => {
    const canal = {
      onmessage: null,
      ferme: false,
      postMessage(data) {
        for (const autre of tous) {
          if (autre !== canal && !autre.ferme) autre.onmessage?.({ data: structuredClone(data) });
        }
      },
      close() {
        canal.ferme = true;
      },
    };
    tous.push(canal);
    return canal;
  };
}

test('the radio: what the program advertises reaches the other tabs, with their distance', () => {
  const ouvrirCanal = canaux();
  const a = banc(entourer({ ouvrirCanal }));
  const b = banc(entourer({ ouvrirCanal }));
  assert.equal(a.simulateur.radio, false);
  assert.deepEqual(a.simulateur.voisins, []);
  const { moteur } = a.demarrer();
  moteur.demarrer();
  moteur.radio();
  assert.equal(a.simulateur.radio, true);
  let appels = 0;
  b.simulateur.abonner(() => appels++);
  const nom = [7, 0x09, ...new TextEncoder().encode('STeaMi')];
  a.worker.envoyer('annonce', {
    etat: { depuis: 1, intervalle: 100, connectable: false, adv: Uint8Array.from(nom), resp: null },
  });
  assert.equal(appels, 1);
  const [voisin] = b.simulateur.voisins;
  assert.deepEqual(voisin, {
    adresse: voisin.adresse,
    nom: 'STeaMi',
    distance: 1,
    connectee: false,
  });
  assert.equal(a.simulateur.voisins.length, 0); // it does not hear itself
  // The distance of the pair, set in one tab, is the same in the other.
  b.simulateur.reglerDistance(voisin.adresse, 0.5);
  assert.equal(b.simulateur.voisins[0].distance, 0.5);
  // The program ends: its board is silent.
  a.worker.envoyer('fin', { raison: 'normale' });
  assert.deepEqual(b.simulateur.voisins, []);
  assert.equal(a.simulateur.radio, true); // until the next program
  a.demarrer().moteur.demarrer();
  assert.equal(a.simulateur.radio, false);
  b.simulateur.fermer();
  b.simulateur.fermer();
});

test('the radio: the messages of a connection go to the other tab, which shows it', () => {
  const ouvrirCanal = canaux();
  const a = banc(entourer({ ouvrirCanal }));
  const b = banc(entourer({ ouvrirCanal }));
  const moteurs = [a, b].map((x) => x.demarrer().moteur);
  for (const moteur of moteurs) moteur.demarrer();
  const [adresseA, adresseB] = moteurs.map((moteur) => moteur.adresse());
  a.worker.envoyer('lien', { a: adresseB, message: { type: 'connecter', lien: 7 } });
  assert.deepEqual(
    moteurs[1].messages().map(({ adresse, message }) => [adresse, message.type, message.lien]),
    [[adresseA, 'connecter', 7]],
  );
  assert.deepEqual(b.simulateur.voisins, []);
  b.worker.envoyer('lien', { a: adresseA, message: { type: 'accepter', lien: 7 } });
  assert.equal(moteurs[0].messages()[0].message.type, 'accepter');
  for (const x of [a, b]) {
    assert.deepEqual(
      x.simulateur.voisins.map((v) => v.connectee),
      [true],
    );
  }
  // The pupil stops the program of a: the engine of b hears that the connection is over.
  a.simulateur.arreter();
  assert.deepEqual(a.simulateur.voisins, []);
  assert.deepEqual(b.simulateur.voisins, []);
  const [{ message }] = moteurs[1].messages();
  assert.deepEqual([message.type, message.lien], ['rompre', 7]);
});

// A browser without BroadcastChannel, and a page that does not want any neighbour.
const SEULES = { 'a channel': entourer({ ouvrirCanal: () => null }), 'an air': {} };

for (const [quoi, options] of Object.entries(SEULES)) {
  test(`without ${quoi}, the radio is alone`, () => {
    const b = banc(options);
    const { moteur } = b.demarrer();
    moteur.demarrer();
    moteur.radio();
    assert.equal(b.simulateur.radio, true);
    b.worker.envoyer('annonce', { etat: { depuis: 1, intervalle: 100, adv: new Uint8Array(0) } });
    b.worker.envoyer('lien', { a: 'c0:00:00:00:00:01', message: { type: 'connecter', lien: 7 } });
    assert.deepEqual(b.simulateur.voisins, []);
    b.simulateur.reglerDistance('c0:00:00:00:00:01', 2);
    b.simulateur.arreter();
    b.simulateur.fermer();
  });

  test(`without ${quoi}, no device`, () => {
    const b = banc(options);
    assert.deepEqual(b.simulateur.appareils, []);
    assert.equal(b.simulateur.extensions, null);
    b.simulateur.lireProgramme([]);
    b.simulateur.deplierAppareil(1, true);
    b.simulateur.retirerAppareil(1);
  });
}

test('a device added is a neighbour of the board, and of the other tabs', async () => {
  const ouvrirCanal = canaux();
  const modules = async () => ({
    ...{ creerBranchementRadio, creerBranchementJacdac },
    // It asks for its radio at once.
    creerAppareil({ branchements, surPret }) {
      const { depart, fermer } = branchements.radio.ouvrir({ envoyer() {} });
      queueMicrotask(() => surPret({ nom: 'X' }));
      return { adresse: depart.adresse, programme() {}, fermer };
    },
  });
  const extensions = {
    modules,
    lireSite: async () => '',
    catalogue: [{ id: 'x', nom: 'X' }],
  };
  const a = banc(entourer({ ouvrirCanal, extensions }));
  const b = banc(entourer({ ouvrirCanal }));
  assert.deepEqual(a.simulateur.appareils, []);
  await a.simulateur.extensions.ajouterDuSite('x');
  const [{ cle, adresse, nom }] = a.simulateur.appareils;
  assert.equal(nom, 'X');
  for (const x of [a, b])
    assert.deepEqual(
      x.simulateur.voisins.map((v) => v.adresse),
      [adresse],
    );
  assert.deepEqual(b.simulateur.appareils, [], 'its settings are in the tab that added it');
  // It stays when a program starts and ends.
  a.demarrer().moteur.demarrer();
  a.worker.envoyer('fin', { raison: 'normale' });
  assert.equal(a.simulateur.appareils.length, 1);
  a.simulateur.deplierAppareil(cle, false);
  assert.equal(a.simulateur.appareils[0].ouvert, false);
  a.simulateur.retirerAppareil(cle);
  for (const x of [a, b]) assert.deepEqual(x.simulateur.voisins, []);
  await a.simulateur.extensions.ajouterDuSite('x');
  a.simulateur.fermer();
  assert.deepEqual(b.simulateur.voisins, []);
});

// The least of an AudioContext: the gains asked for.
class FauxContexte extends EventTarget {
  state = 'running';
  currentTime = 0;
  gains = [];
  #parametre = (appels) => ({
    cancelScheduledValues() {},
    setValueAtTime() {},
    setTargetAtTime: (valeur) => appels.push(valeur),
  });
  createOscillator = () => ({
    frequency: this.#parametre([]),
    connect: (noeud) => noeud,
    start() {},
  });
  createGain = () => ({ gain: this.#parametre(this.gains), connect: (noeud) => noeud });
  resume = async () => {};
  close = async () => (this.state = 'closed');
}

test('the sound: muted, then asked for, kept by the next programs, silent when stopped', () => {
  const contextes = [];
  const b = banc({ creerContexte: () => contextes[contextes.push(new FauxContexte()) - 1] });
  const { simulateur } = b;
  const jouer = () => {
    if (b.worker.moteur.noter(horlogeCommune(), 440, Infinity)) b.worker.envoyer('son');
  };
  b.demarrer();
  jouer();
  assert.equal(simulateur.sonActif, false);
  assert.equal(contextes.length, 0);
  const { version } = simulateur;
  simulateur.activerSon();
  assert.equal(simulateur.sonActif, true);
  assert.ok(simulateur.version > version);
  assert.equal(b.worker.moteur.ecoute(), true);
  const [{ gains }] = contextes;
  assert.ok(gains.at(-1) > 0, 'the note that sounds');
  simulateur.arreter();
  assert.equal(gains.at(-1), 0);
  b.demarrer();
  assert.equal(b.worker.moteur.ecoute(), true);
  jouer();
  assert.ok(gains.at(-1) > 0);
  b.worker.casser('error', 'x');
  assert.equal(gains.at(-1), 0);
  b.demarrer();
  jouer();
  assert.ok(gains.at(-1) > 0);
  b.demarrer('b');
  assert.equal(gains.at(-1), 0, 'another program takes its place');
  jouer();
  simulateur.fermer();
  assert.equal(gains.at(-1), 0);
  assert.equal(contextes[0].state, 'closed');
  assert.equal(simulateur.sonActif, false);
  assert.equal(contextes.length, 1);
});

test('a note that outlasts its program goes on, until the next run', () => {
  const contexte = new FauxContexte();
  const b = banc({ creerContexte: () => contexte });
  b.demarrer();
  b.simulateur.activerSon();
  b.worker.moteur.noter(horlogeCommune(), 440, horlogeCommune() + 500);
  b.worker.envoyer('son');
  const { length } = contexte.gains;
  assert.ok(contexte.gains.at(-2) > 0, 'its start, then its end');
  b.worker.envoyer('fin', { raison: 'normale' });
  assert.equal(contexte.gains.length, length);
  b.demarrer();
  assert.deepEqual(contexte.gains.slice(length), [0]);
});

test('without isolation, the sound cannot be turned on', () => {
  const b = banc({ isolation: 'cadre', creerContexte: () => assert.fail('a context') });
  b.simulateur.activerSon();
  assert.equal(b.simulateur.sonActif, false);
});

// The simulated board with a module of the page: what it is told goes to appels.
function bancModules() {
  let externes;
  const b = banc({
    air(simule) {
      externes = creerModulesExternes(simule);
      return { externes };
    },
  });
  const appels = [];
  const poser = () =>
    externes.poser(
      { nom: 'Servo', produit: 1, services: [{ classe: 7, registres: [[2, [90], true]] }] },
      { surEcriture: (_, numero, octets) => appels.push([numero, ...octets]) },
    );
  const ecrire = (cle, valeur) =>
    b.worker.envoyer('jacdac', {
      ...{ cle, service: 0, genre: 'registre', code: 2 },
      ...{ octets: Uint8Array.of(valeur), duProgramme: true },
    });
  const angle = () => externes.etat()[0].services[0].registres[0][1][0];
  return Object.assign(b, { externes, appels, poser, ecrire, angle });
}

test('the modules of the page go with a program and with a line of the console', () => {
  const b = bancModules();
  b.demarrer();
  assert.equal('externes' in b.worker.recus.at(-1), false, 'none');
  b.worker.envoyer('fin', { raison: 'normale' });
  const cle = b.poser();
  b.simulateur.commander('1');
  assert.deepEqual(b.workers[0].recus.at(-1).externes, b.externes.etat());
  // Changed while the line runs: by the shared memory.
  b.externes.changer(cle, 0, 2, [5]);
  assert.equal(b.workers[0].moteur.lotsModules()[0][0].cle, cle);
  b.workers[0].envoyer('fin', { raison: 'normale' });
  // The engine loaded in advance gets the state of the moment when it starts.
  assert.equal(b.workers.length, 2);
  b.externes.changer(cle, 0, 2, [6]);
  b.demarrer();
  const { externes } = b.workers[1].recus.at(-1);
  assert.equal(externes[0].services[0].registres[0][1][0], 6);
  assert.deepEqual(b.workers[1].moteur.lotsModules(), []);
});

test('after a stop, the modules of the page still hear the program', () => {
  const b = bancModules();
  const cle = b.poser();
  const worker = b.demarrer();
  b.simulateur.arreter();
  b.externes.changer(cle, 0, 2, [5]);
  worker.moteur.lotsModules();
  worker.envoyer('place', { quoi: 'modules' });
  worker.envoyer('jacdac', {
    ...{ cle, service: 0, genre: 'registre', code: 2 },
    ...{ octets: Uint8Array.of(0), duProgramme: true },
  });
  worker.envoyer('fin', { raison: 'erreur' });
  assert.deepEqual(b.appels, [[2, 0]]);
  assert.equal(b.angle(), 0, 'the batch was read before');
  b.externes.changer(cle, 0, 2, [7]);
  assert.equal(b.angle(), 7, 'nothing runs any more');
});

test('a batch larger than the queue goes through during a stop, before the last writes', () => {
  const b = bancModules();
  const { moteur } = b.demarrer();
  const worker = b.worker;
  const cle = b.poser();
  moteur.lotsModules();
  worker.envoyer('place', { quoi: 'modules' });
  b.simulateur.arreter();
  const gros = Array.from({ length: 40 }, (_, i) => [i + 1, new Array(236).fill(200), true]);
  b.externes.reposer(cle, [{ classe: 7, registres: gros }]);
  let lots = [];
  for (let i = 0; i < 20 && lots.length === 0; i++) {
    lots = moteur.lotsModules();
    if (moteur.placeAttendue()) worker.envoyer('place');
  }
  assert.equal(lots.length, 1);
  worker.envoyer('place', { quoi: 'modules' });
  worker.envoyer('jacdac', {
    ...{ cle, service: 0, genre: 'registre', code: 2 },
    ...{ octets: Uint8Array.of(0), duProgramme: true },
  });
  worker.envoyer('fin', { raison: 'erreur' });
  assert.deepEqual([...b.externes.lire(cle, 0, 2)], [0]);
});

test('an engine ended because it goes on, or broken: the last state stays', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = bancModules();
  const cle = b.poser();
  b.demarrer();
  b.ecrire(cle, 1);
  b.simulateur.arreter();
  b.externes.changer(cle, 0, 2, [5]);
  t.mock.timers.tick(1000);
  assert.equal(b.angle(), 5, 'never read');

  b.worker.envoyer('pret');
  b.simulateur.executer(projet('b'));
  b.ecrire(cle, 8);
  b.worker.casser('error', 'boum');
  assert.equal(b.angle(), 8);
  b.externes.changer(cle, 0, 2, [9]);
  assert.equal(b.angle(), 9);
});

// The simulated board of a page that plugs the modules that a program names: what it is asked
// (suivis), and the end of each wait (finir). names: those of these programs are waited for.
function bancNommes({ attendus = ['Servo'], ...options } = {}) {
  const suivis = [];
  const finir = [];
  const renonces = []; // the projects whose wait ran out
  const b = banc({
    air: () => ({
      extensions: { classesJacdac: ['Servo'] },
      suivreProgramme({ projet: id, noms }) {
        suivis.push([id, noms.jacdac]);
        if (!noms.jacdac.some((nom) => attendus.includes(nom))) {
          return { pret: true, attendre: Promise.resolve() };
        }
        return {
          ...{ pret: false, attendre: new Promise((resolve) => finir.push(resolve)) },
          renoncer: () => renonces.push(id),
        };
      },
    }),
    ...options,
  });
  return Object.assign(b, { suivis, finir, renonces });
}
const SERVO = 'from jacdac import Servo\nServo().set_angle(90)\n';

test('a program that names a module of an extension waits for it', async () => {
  const b = bancNommes();
  b.simulateur.executer(projet(SERVO));
  assert.deepEqual(b.suivis, [['p1', ['Servo']]], 'asked for while the engine loads');
  b.worker.envoyer('pret');
  assert.deepEqual([b.simulateur.etat, b.simulateur.arretPossible], ['chargement', true]);
  assert.equal(b.simulateur.dejaCharge, true, 'the board is there');
  assert.deepEqual(b.worker.programmes, []);
  b.finir[0]();
  await new Promise(setImmediate);
  assert.equal(b.simulateur.etat, 'execution');
  assert.deepEqual(b.worker.programmes, [SERVO]);
  assert.equal(b.suivis.length, 1);

  // There before the engine: no wait after it.
  b.simulateur.executer(projet(SERVO));
  b.finir[1]();
  await new Promise(setImmediate);
  b.worker.envoyer('pret');
  assert.deepEqual(b.worker.programmes, [SERVO]);
});

test('the objects that a program makes of each class go with its names', () => {
  const demandes = [];
  const air = () => ({
    extensions: { classesJacdac: ['Servo'] },
    suivreProgramme(demande) {
      demandes.push(demande.nombres);
      return { pret: true, attendre: Promise.resolve() };
    },
  });
  const deux = `${SERVO}Servo(output=2)\n`;
  banc({ air }).simulateur.executer(projet(deux));
  // That of the demo does not count them.
  const chargerLecture = () => ({ lireProgramme: LECTURE.lireProgramme });
  banc({ air, chargerLecture }).simulateur.executer(projet(deux));
  assert.deepEqual(demandes, [{ Servo: 2 }, undefined]);
});

test('after 3 s without its module, counted from the engine, the program starts', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = bancNommes();
  b.simulateur.executer(projet(SERVO));
  t.mock.timers.tick(10_000);
  b.worker.envoyer('pret');
  t.mock.timers.tick(2900);
  assert.equal(b.simulateur.etat, 'chargement');
  assert.deepEqual(b.renonces, []);
  t.mock.timers.tick(100);
  assert.equal(b.simulateur.etat, 'execution');
  assert.deepEqual(b.renonces, ['p1']);
  // The module comes at last: nothing more.
  b.finir[0]();
  await Promise.resolve();
  t.mock.timers.tick(200_000);
  assert.deepEqual([b.simulateur.etat, b.worker.programmes], ['execution', [SERVO]]);
});

test('a program without such a module starts at once, in the call', () => {
  const b = bancNommes();
  b.simulateur.preparer();
  b.worker.envoyer('pret');
  for (const contenu of ['a', 'from jacdac import Slider\nSlider()\n']) {
    b.simulateur.executer(projet(contenu));
    assert.equal(b.simulateur.etat, 'execution');
    assert.deepEqual(b.worker.programmes, [contenu]);
    b.worker.envoyer('fin', { raison: 'normale' });
    b.worker.envoyer('pret');
  }
  assert.deepEqual(b.suivis, [
    ['p1', []],
    ['p1', ['Slider']],
  ]);
});

test('two runs during the wait: one program, the last one', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = bancNommes();
  b.simulateur.preparer();
  b.worker.envoyer('pret');
  b.simulateur.executer(projet(SERVO));
  t.mock.timers.tick(2000);
  b.simulateur.executer(projet(`${SERVO}# 2\n`, 'p2'));
  assert.deepEqual(
    b.suivis.map(([id]) => id),
    ['p1', 'p2'],
  );
  t.mock.timers.tick(2000);
  b.finir[0]();
  await new Promise(setImmediate);
  assert.equal(b.simulateur.etat, 'chargement', 'the wait is that of the second one');
  t.mock.timers.tick(1000);
  assert.equal(b.simulateur.etat, 'execution');
  b.finir[1]();
  await new Promise(setImmediate);
  t.mock.timers.tick(200_000);
  assert.equal(b.workers.length, 1);
  assert.deepEqual(b.worker.programmes, [`${SERVO}# 2\n`]);

  // Then one that names none.
  b.worker.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  b.simulateur.executer(projet(SERVO));
  b.simulateur.executer(projet('a'));
  assert.deepEqual(b.worker.programmes, ['a']);
  b.finir[2]();
  await new Promise(setImmediate);
  assert.deepEqual(b.worker.programmes, ['a']);
});

test('a stop during the wait cancels the run, and leaves the board ready', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = bancNommes();
  b.simulateur.executer(projet(SERVO));
  b.worker.envoyer('pret');
  b.simulateur.repondre('Lina');
  b.simulateur.arreter();
  assert.deepEqual(
    [b.simulateur.etat, b.simulateur.fin, b.simulateur.arretPossible, b.simulateur.saisie],
    ['pret', 'arret', false, 'possible'],
  );
  b.finir[0]();
  await new Promise(setImmediate);
  t.mock.timers.tick(200_000);
  assert.deepEqual([b.simulateur.etat, b.worker.programmes], ['pret', []]);
  b.simulateur.executer(projet('a'));
  assert.deepEqual(b.worker.programmes, ['a']);
});

test('Ctrl-D and the console after a run cancelled during its wait: that run, not the one before', () => {
  const b = bancNommes({ attendus: ['Servo'] });
  b.demarrer('a');
  b.worker.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  b.simulateur.executer(projet(SERVO, 'p2'));
  b.simulateur.arreter();
  assert.deepEqual([b.simulateur.lancement.projet, b.renonces], ['p2', []]);
  b.simulateur.commander('1');
  assert.equal(b.worker.recus.at(-1).fichiers[0].contenu, SERVO);
  b.simulateur.arreter();
  b.worker.envoyer('fin', { raison: 'arret' });
  b.simulateur.redemarrer();
  assert.deepEqual(b.suivis.at(-1), ['p2', ['Servo']]);
});

test('a worker that breaks during the wait is a failed loading', async () => {
  const b = bancNommes();
  b.simulateur.executer(projet(SERVO));
  b.worker.envoyer('pret');
  b.worker.casser('error', 'boum');
  assert.deepEqual([b.simulateur.etat, b.simulateur.probleme.cause], ['absent', 'chargement']);
  b.finir[0]();
  await new Promise(setImmediate);
  assert.equal(b.simulateur.etat, 'absent');
});

test('Servo with devices(): not the modules of kit A', () => {
  const b = bancNommes({ attendus: [] });
  b.demarrer('from jacdac import Servo, devices\ns = Servo()\nprint(devices())\n');
  assert.equal('externes' in b.worker.recus.at(-1), false);
  b.demarrer('from jacdac import devices\nprint(devices())\n');
  assert.equal(b.worker.recus.at(-1).externes.length, 6);
});

test('a device removed: for the project shown, else for the last one that ran', () => {
  const retires = [];
  const b = banc({
    air: () => ({ extensions: { retirer: (...args) => retires.push(args) } }),
  });
  b.simulateur.retirerAppareil(1);
  b.demarrer();
  b.simulateur.retirerAppareil(2);
  b.simulateur.retirerAppareil(3, 'p2');
  assert.deepEqual(retires, [
    [1, undefined],
    [2, 'p1'],
    [3, 'p2'],
  ]);
});

// --- The I2C exchanges ---------------------------------------------------------------

const lot = (n, oublies = 0, premier = 0) => ({
  liste: Array.from({ length: n }, (_, i) => ({ numero: premier + i })),
  oublies,
});

test('the exchanges: the last 500 of the batches, and how many are forgotten', () => {
  const b = banc();
  let appels = 0;
  let autres = 0;
  b.simulateur.abonnerEchanges(() => appels++);
  const worker = b.demarrer();
  const vides = b.simulateur.echanges;
  assert.deepEqual(vides, { liste: [], oublies: 0, valeur: null });
  b.simulateur.abonner(() => autres++);

  worker.envoyer('echanges', lot(300));
  const premier = b.simulateur.echanges;
  assert.equal(premier.liste.length, 300);
  assert.equal(b.simulateur.echanges, premier, 'the same object while nothing changes');
  worker.envoyer('echanges', lot(400, 7, 300));
  const { liste, oublies } = b.simulateur.echanges;
  assert.equal(liste.length, 500);
  assert.equal(oublies, 207);
  assert.equal(liste[0].numero, 200);
  assert.equal(liste.at(-1).numero, 699);
  assert.equal(appels, 2);
  assert.equal(autres, 0, 'the rest of the page is not told of a batch');
});

test('the exchanges: those of a stopped program still arrive, a new run empties them', () => {
  const b = banc();
  const worker = b.demarrer();
  worker.envoyer('echanges', lot(1));
  b.simulateur.arreter();
  worker.envoyer('echanges', lot(2));
  assert.equal(b.simulateur.echanges.liste.length, 3);
  worker.envoyer('fin', { raison: 'normale' });
  let appels = 0;
  b.simulateur.abonnerEchanges(() => appels++);
  b.simulateur.executer(projet('b'));
  assert.deepEqual(b.simulateur.echanges, { liste: [], oublies: 0, valeur: null });
  assert.equal(appels, 1);
  worker.envoyer('echanges', lot(2));
  assert.equal(b.simulateur.echanges.liste.length, 0, 'the engine before is gone');
});

test('the Jacdac exchanges: the last 500, the background apart, emptied by a new run', () => {
  const b = banc();
  const vide = { liste: [], oublies: 0, fond: { liste: [], oublies: 0 } };
  let appels = 0;
  let autres = 0;
  b.simulateur.abonnerEchangesJacdac(() => appels++);
  const worker = b.demarrer();
  assert.deepEqual(b.simulateur.echangesJacdac, vide);
  b.simulateur.abonner(() => autres++);
  worker.envoyer('echangesJacdac', lot(499));
  worker.envoyer('echangesJacdac', { ...lot(0), fond: lot(50) });
  const premier = b.simulateur.echangesJacdac;
  assert.equal(b.simulateur.echangesJacdac, premier, 'the same object while nothing changes');
  worker.envoyer('echangesJacdac', { ...lot(2, 0, 499), fond: lot(7, 100, 50) });
  const { liste, oublies, fond } = b.simulateur.echangesJacdac;
  assert.deepEqual([liste.length, oublies, liste.at(-1).numero], [500, 1, 500]);
  assert.deepEqual([fond.liste.length, fond.oublies, fond.liste.at(-1).numero], [50, 107, 56]);
  assert.deepEqual([appels, autres], [3, 0]);
  assert.equal(b.simulateur.echanges.liste.length, 0);
  assert.equal(b.simulateur.messages.liste.length, 0);

  const pendant = { ligne: 2, passage: 1 };
  worker.envoyer('echangesJacdac', { ...lot(0), plages: [{ de: 500, a: 501, pendant }] });
  assert.deepEqual(b.simulateur.echangesJacdac.liste.at(-1).pendant, pendant);
  b.simulateur.arreter();
  worker.envoyer('echangesJacdac', lot(1));
  assert.equal(b.simulateur.echangesJacdac.oublies, 2, 'those of a stopped program still arrive');
  worker.envoyer('fin', { raison: 'normale' });
  b.simulateur.executer(projet('b'));
  assert.deepEqual(b.simulateur.echangesJacdac, vide);
  assert.equal(appels, 6);
});

test('the SPI exchanges: the last 500, emptied by a new run; the wire stays', () => {
  const b = banc();
  const vide = { liste: [], oublies: 0 };
  let appels = 0;
  let autres = 0;
  b.simulateur.abonnerEchangesSpi(() => appels++);
  b.simulateur.regler('filP14P15', 1);
  const worker = b.demarrer();
  assert.deepEqual(b.simulateur.echangesSpi, vide);
  b.simulateur.abonner(() => autres++);
  worker.envoyer('echangesSpi', lot(499));
  worker.envoyer('echangesSpi', lot(2, 0, 499));
  const { liste, oublies } = b.simulateur.echangesSpi;
  assert.deepEqual([liste.length, oublies, liste.at(-1).numero], [500, 1, 500]);
  assert.deepEqual([appels, autres], [2, 0]);
  assert.equal(b.simulateur.echanges.liste.length, 0);

  b.simulateur.arreter();
  worker.envoyer('echangesSpi', lot(1));
  assert.equal(b.simulateur.echangesSpi.oublies, 2, 'those of a stopped program still arrive');
  worker.envoyer('fin', { raison: 'normale' });
  b.simulateur.executer(projet('b'));
  assert.deepEqual(b.simulateur.echangesSpi, vide);
  assert.equal(appels, 4);
  assert.equal(b.simulateur.reglage('filP14P15'), 1);
});

test('the SPI exchange of a held selection is the last one, and stays when the engine is lost', () => {
  const b = banc();
  const worker = b.demarrer();
  const numeros = () => b.simulateur.echangesSpi.liste.map((e) => e.numero);
  worker.envoyer('echangesSpi', { ...lot(1), ouvert: { numero: 'ouvert' } });
  assert.deepEqual(numeros(), [0, 'ouvert']);
  worker.envoyer('echangesSpi', { ...lot(0), ouvert: { numero: 'suite' } });
  assert.deepEqual(numeros(), [0, 'suite']);
  worker.envoyer('echangesSpi', { ...lot(1, 0, 1), ouvert: null });
  assert.deepEqual(numeros(), [0, 1]);
  worker.envoyer('echangesSpi', { ...lot(0), ouvert: { numero: 'ouvert' } });
  // The engine breaks: what it held stays, also when another one says what it has.
  worker.casser('error', 'boum');
  assert.deepEqual(numeros(), [0, 1, 'ouvert']);
  b.simulateur.executer(projet('b'));
  assert.deepEqual(numeros(), []);
});

test('the items that are open say after how many, those that have ended say nothing', () => {
  const b = banc();
  const worker = b.demarrer();
  const marques = (quoi) => b.simulateur[quoi].liste.map((e) => e.ouvertApres);
  const tenus = { I2CINT: { numero: 'a' }, I2CEXT: { numero: 'b' } };
  worker.envoyer('echanges', { ...lot(1), ouverts: tenus });
  assert.deepEqual(marques('echanges'), [undefined, 1, 1]);
  worker.envoyer('echanges', { ...lot(1, 0, 1), ouverts: { I2CINT: tenus.I2CINT } });
  assert.deepEqual(marques('echanges'), [undefined, undefined, 2]);
  worker.envoyer('echangesSpi', { ...lot(1, 4), ouvert: { numero: 'ouvert' } });
  assert.deepEqual(marques('echangesSpi'), [undefined, 5]);
  worker.envoyer('serie', { ...lot(0), ouvert: { numero: 'ouvert' } });
  b.image();
  assert.deepEqual(marques('messages'), [0]);
  worker.envoyer('serie', lot(1));
  b.image();
  assert.deepEqual(marques('messages'), [undefined]);
  // The engine breaks: what it held will not go on, before the exchanges of the console.
  worker.casser('error', 'boum');
  b.simulateur.commander('1');
  b.worker.envoyer('pret');
  b.worker.envoyer('echanges', lot(1));
  b.worker.envoyer('echangesSpi', { ...lot(1), ouvert: null });
  assert.deepEqual(marques('echanges'), [undefined, undefined, undefined, undefined]);
  assert.deepEqual(marques('echangesSpi'), [undefined, undefined, undefined]);
});

test('the line of text that is open stays when the engine is lost, before those of the console', () => {
  const b = banc();
  const worker = b.demarrer();
  worker.envoyer('serie', lotSerie(1, 0, 0, 'ouvert'));
  b.image();
  worker.casser('error', 'boum');
  b.simulateur.commander('1');
  b.worker.envoyer('pret');
  b.worker.envoyer('serie', lotSerie(1, 0, 1));
  b.image();
  assert.deepEqual(b.simulateur.messages.liste, [
    { numero: 0 },
    { numero: 'ouvert' },
    { numero: 1 },
  ]);
  b.simulateur.executer(projet('b'));
  assert.deepEqual(b.simulateur.messages.liste, []);
});

const lotSerie = (n, oublies = 0, premier = 0, ouvert) => ({
  ...lot(n, oublies, premier),
  ...(ouvert !== undefined && { ouvert: { numero: ouvert } }),
});

test('the messages: the last 500, with the line that is still open', () => {
  const b = banc();
  let appels = 0;
  let autres = 0;
  b.simulateur.abonnerMessages(() => appels++);
  const worker = b.demarrer();
  assert.deepEqual(b.simulateur.messages, { liste: [], oublies: 0 });
  b.simulateur.abonner(() => autres++);
  const numeros = () => b.simulateur.messages.liste.map(({ numero }) => numero);

  worker.envoyer('serie', lotSerie(0, 0, 0, 0));

  b.image();
  const premier = b.simulateur.messages;
  assert.deepEqual(numeros(), [0]);
  assert.equal(b.simulateur.messages, premier, 'the same object while nothing changes');
  worker.envoyer('serie', lotSerie(2, 0, 0, 2));
  b.image();
  assert.deepEqual(numeros(), [0, 1, 2]);
  worker.envoyer('serie', lotSerie(498, 0, 2, 500));
  b.image();
  assert.equal(b.simulateur.messages.liste.length, 500);
  assert.equal(b.simulateur.messages.oublies, 1);
  assert.equal(numeros().at(-1), 500);
  worker.envoyer('serie', lotSerie(1, 7, 500));
  b.image();
  assert.equal(b.simulateur.messages.liste.length, 500);
  assert.equal(b.simulateur.messages.oublies, 8);
  assert.equal(numeros().at(-1), 500);
  assert.equal(appels, 4);
  assert.equal(autres, 0);
  assert.equal(b.simulateur.echanges.liste.length, 0);
});

test('the messages: those of a stopped program still arrive, a new run empties them', () => {
  const b = banc();
  const worker = b.demarrer();
  worker.envoyer('serie', lotSerie(1));
  b.image();
  b.simulateur.arreter();
  worker.envoyer('serie', lotSerie(2));
  b.image();
  assert.equal(b.simulateur.messages.liste.length, 3);
  worker.envoyer('fin', { raison: 'normale' });
  let appels = 0;
  b.simulateur.abonnerMessages(() => appels++);
  b.simulateur.executer(projet('b'));
  assert.deepEqual(b.simulateur.messages, { liste: [], oublies: 0 });
  assert.equal(appels, 1);
  worker.envoyer('serie', lotSerie(2));
  b.image();
  assert.equal(b.simulateur.messages.liste.length, 0, 'the engine before is gone');
});

test('the messages that a later batch says are of the line', () => {
  const b = banc();
  const worker = b.demarrer();
  const pendant = { ligne: 2, passage: 1 };
  worker.envoyer('serie', lotSerie(2));
  b.image();
  worker.envoyer('serie', { ...lotSerie(1, 0, 2), plages: [{ de: 1, a: 3, pendant }] });
  b.image();
  assert.deepEqual(
    b.simulateur.messages.liste.map((m) => m.pendant ?? null),
    [null, pendant, pendant],
  );
});

test('the messages that come with a packet of the output, also once stopped', () => {
  const b = banc();
  const worker = b.demarrer();
  worker.envoyer('sortie', { texte: '0\n', serie: lotSerie(1) });
  b.simulateur.arreter();
  worker.envoyer('sortie', { texte: '1\n', serie: lotSerie(1, 0, 1) });
  b.toutAfficher();
  assert.equal(b.simulateur.messages.liste.length, 2);
});

test('the messages: told to the page once a frame, however many batches come', () => {
  const b = banc();
  const worker = b.demarrer();
  b.toutAfficher();
  let appels = 0;
  b.simulateur.abonnerMessages(() => appels++);
  for (let i = 0; i < 50; i++) worker.envoyer('serie', lotSerie(1, 0, i));
  assert.equal(appels, 0);
  b.image();
  assert.equal(appels, 1);
  assert.equal(b.simulateur.messages.liste.length, 50);
  // A run that starts empties them at once, and the frame that was asked for says no more.
  worker.envoyer('serie', lotSerie(1, 0, 50));
  b.simulateur.executer(projet('b'));
  assert.equal(appels, 2);
  b.toutAfficher();
  assert.equal(appels, 2);
  assert.deepEqual(b.simulateur.messages, { liste: [], oublies: 0 });
});

test('a line to observe: main.py leaves marked, the project of the page does not', () => {
  const b = banc({ marquage });
  const attendu = { ligne: 2, sortie: true, suite: false, noms: [], affecte: false };
  const observer = { ...attendu, lecture: CODE_VALEURS };
  b.simulateur.executer(projet('a()\nb()\n'), { observer: 2 });
  b.worker.envoyer('pret');
  const envoye = () => b.worker.recus.at(-1);
  assert.equal(envoye().fichiers[0].contenu, 'a()\n_steami_pt(2); b(); _steami_pt(-2)\n');
  assert.equal(envoye().fichiers[1].contenu, 'x = 1');
  assert.deepEqual(envoye().observer, observer);

  // Ctrl-D runs it again; what is typed afterwards takes the files as they are.
  b.simulateur.redemarrer();
  b.worker.envoyer('pret');
  assert.deepEqual(envoye().observer, observer);
  const moteur = b.worker;
  moteur.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  b.simulateur.commander('b()');
  assert.equal(moteur.recus.at(-1).fichiers[0].contenu, 'a()\nb()\n');

  // Essayer: nothing is added.
  b.simulateur.executer(projet('a()\nb()\n'));
  b.worker.envoyer('pret');
  assert.deepEqual(envoye(), {
    type: 'executer',
    fichiers: projet('a()\nb()\n').fichiers,
  });
});

test('a line to observe: every file of the project tells whether code runs after an error', () => {
  const b = banc({ marquage });
  const { id, fichiers } = projet('a()\n');
  const outils = { nom: 'outils.py', contenu: 'from machine import Timer\n' };
  b.simulateur.executer({ id, fichiers: [...fichiers, outils] }, { observer: 1 });
  b.worker.envoyer('pret');
  assert.equal(b.worker.recus.at(-1).observer.suite, true);
});

test('a line that cannot be marked: the program leaves as it is', () => {
  const b = banc({ marquage });
  b.simulateur.executer(projet('if a\n'), { observer: 1 });
  assert.deepEqual(b.simulateur.echanges.observe, {
    ligne: 1,
    refusee: true,
    noms: [],
    affecte: false,
  });
  b.worker.envoyer('pret');
  assert.equal(b.worker.recus.at(-1).fichiers[0].contenu, 'if a\n');
  assert.equal(b.worker.recus.at(-1).observer, undefined);
});

test('the page marks the exchanges that a later batch says are of the line', () => {
  const b = banc({ marquage });
  b.simulateur.executer(projet('a = 1\nb()\n'), { observer: 2 });
  assert.deepEqual(b.simulateur.echanges.observe, {
    ligne: 2,
    refusee: false,
    noms: [],
    affecte: false,
  });
  const { worker } = b;
  worker.envoyer('pret');
  const pendant = { ligne: 2, passage: 1 };
  const nu = { bus: 'I2CINT', parties: [] };
  worker.envoyer('echanges', { liste: [nu, nu], oublies: 0 });
  worker.envoyer('echanges', {
    liste: [nu],
    oublies: 0,
    plages: [{ de: 1, a: 3, pendant }],
    sansFin: true,
  });
  const { liste, sansFin } = b.simulateur.echanges;
  assert.deepEqual(
    liste.map((e) => e.pendant ?? null),
    [null, pendant, pendant],
  );
  assert.equal(sansFin, true);
});

test('the lines told by a later batch keep their numbers when exchanges are forgotten', () => {
  const b = banc();
  const worker = b.demarrer();
  const pendant = { ligne: 2, passage: 1 };
  const marques = () =>
    b.simulateur.echanges.liste.filter((e) => e.pendant).map(({ numero }) => numero);
  worker.envoyer('echanges', lot(500, 0, 1));
  // 501 to 503 are forgotten by the engine; the range starts before and ends after them.
  worker.envoyer('echanges', { ...lot(2, 3, 504), plages: [{ de: 498, a: 504, pendant }] });
  assert.equal(b.simulateur.echanges.oublies, 5);
  assert.deepEqual(marques(), [499, 500, 504]);
  // Counted from the first one of all, not from the first one kept.
  worker.envoyer('echanges', { liste: [], oublies: 0, plages: [{ de: 504, a: 505, pendant }] });
  assert.deepEqual(marques(), [499, 500, 504, 505]);
});

test('the value of the observed line: the last one, with the names that the line sets', () => {
  const b = banc({ marquage });
  b.simulateur.executer(projet('a, b = 1, 2\n'), { observer: 1 });
  assert.deepEqual(b.simulateur.echanges.observe.noms, ['a', 'b']);
  assert.equal(b.simulateur.echanges.observe.affecte, true);
  assert.equal(b.simulateur.echanges.valeur, null);
  const { worker } = b;
  worker.envoyer('pret');
  const valeur = (passage) => ({ ligne: 1, passage, textes: ['1', '2'] });
  worker.envoyer('echanges', { liste: [], oublies: 0, valeur: valeur(1) });
  worker.envoyer('echanges', { liste: [], oublies: 0, valeur: valeur(2) });
  // A batch without one keeps it.
  worker.envoyer('echanges', { liste: [], oublies: 0 });
  assert.deepEqual(b.simulateur.echanges.valeur, valeur(2));
  // A run without observation forgets it.
  b.simulateur.executer(projet('a = 1\n'));
  assert.equal(b.simulateur.echanges.valeur, null);
});

// --- Step by step -------------------------------------------------------------------------

const PROGRAMME = 'a = 1\nb = a + 1\n';
const pasAPas = (options) => banc({ marquage, marquagePas, nomPris, ...options });

function lancerPas(contenu = PROGRAMME) {
  const b = pasAPas();
  b.simulateur.lancerPas(projet(contenu));
  b.worker.envoyer('pret');
  return b;
}
const arretSur = (
  worker,
  ligne,
  variables = [],
  precedente = null,
  total = variables.length,
  debut = 0,
) => worker.envoyer('pause', { ligne, precedente, debut, variables, total });

test('step by step: main.py leaves marked on every line, a plain run as today', () => {
  const b = lancerPas();
  const { source, noms, portees, ordre, lecture } = marquagePas(PROGRAMME);
  const envoye = b.worker.recus.at(-1);
  assert.deepEqual(envoye, {
    type: 'executer',
    fichiers: [{ nom: 'main.py', contenu: source }, projet('').fichiers[1]],
    pas: { noms, portees, ordre, lecture },
  });
  assert.deepEqual(b.simulateur.pas, {
    ...{ arrete: false, ligne: null, precedente: null, variables: [], total: 0 },
    ...{ echanges: [], avant: 0, tronques: false },
  });
  b.simulateur.executer(projet(PROGRAMME));
  b.worker.envoyer('pret');
  assert.deepEqual(b.worker.recus.at(-1), {
    type: 'executer',
    fichiers: projet(PROGRAMME).fichiers,
  });
  assert.equal(b.simulateur.pas, null);
});

test('step by step: a stop says the line and the variables, and what changed', () => {
  const b = lancerPas();
  let vues = 0;
  b.simulateur.abonner(() => vues++);
  arretSur(b.worker, 1);
  const premier = b.simulateur.pas;
  assert.equal(premier.arrete, true);
  assert.equal(premier.ligne, 1);
  assert.ok(vues > 0);
  b.simulateur.etape();
  assert.equal(b.worker.moteur.attendreOrdre(), 'etape');
  assert.equal(b.simulateur.pas.arrete, false);
  assert.notEqual(b.simulateur.pas, premier, 'a frozen object is replaced');
  assert.ok(Object.isFrozen(b.simulateur.pas));
  arretSur(b.worker, 2, [['a', '1', true]], 1);
  assert.deepEqual(b.simulateur.pas.variables, [{ nom: 'a', texte: '1', change: true }]);
  assert.equal(b.simulateur.pas.precedente, 1);
  b.simulateur.continuer();
  assert.equal(b.worker.moteur.attendreOrdre(), 'continuer');
  b.simulateur.mettreEnPause();
  assert.equal(b.worker.moteur.pauseDemandee(), true);
  arretSur(
    b.worker,
    2,
    [
      ['a', '1', false],
      ['b', '2', true],
    ],
    2,
    40,
  );
  assert.deepEqual(b.simulateur.pas.variables, [
    { nom: 'a', texte: '1', change: false },
    { nom: 'b', texte: '2', change: true },
  ]);
  assert.equal(b.simulateur.pas.total, 40);
});

const echange = (n, ligne, passage) => ({ n, ...(ligne && { pendant: { ligne, passage } }) });
const envoyerEchanges = (b, ...liste) =>
  b.worker.envoyer('echanges', { liste, oublies: 0, plages: [] });
const numeros = ({ echanges }) => echanges.map((e) => e.n);

test('step by step: after a step, all the exchanges since the stop before', () => {
  const b = lancerPas();
  envoyerEchanges(b, echange(1));
  arretSur(b.worker, 1);
  assert.deepEqual([numeros(b.simulateur.pas), b.simulateur.pas.avant], [[1], 0]);
  b.simulateur.etape();
  envoyerEchanges(b, echange(2, 4, 1), echange(3), echange(4, 1, 1));
  arretSur(b.worker, 2, [], 1);
  const { echanges, avant, tronques } = b.simulateur.pas;
  assert.deepEqual([numeros(b.simulateur.pas), avant, tronques], [[2, 3, 4], 1, false]);
  // What comes while the program runs again is not of this stop.
  b.simulateur.etape();
  envoyerEchanges(b, echange(5, 1, 3));
  assert.equal(b.simulateur.pas.echanges, echanges);
  arretSur(b.worker, 1, [], 2);
  assert.deepEqual(numeros(b.simulateur.pas), [5]);
  b.simulateur.etape();
  arretSur(b.worker, 1, [], 2);
  assert.deepEqual(numeros(b.simulateur.pas), []);
});

test('step by step: after « continuer », those of the last passage of the line that ran', () => {
  const b = lancerPas();
  arretSur(b.worker, 1);
  b.simulateur.continuer();
  envoyerEchanges(
    b,
    ...[echange(2, 1, 1), echange(3, 2, 1), echange(4, 1, 2), echange(5), echange(6, 3, 1)],
  );
  // Its last passage has called line 3.
  arretSur(b.worker, 2, [], 1, 0, 2);
  assert.deepEqual([numeros(b.simulateur.pas), b.simulateur.pas.avant], [[4, 6], 2]);
  // The next one is a step again.
  b.simulateur.etape();
  envoyerEchanges(b, echange(7, 3, 1), echange(8, 2, 2));
  arretSur(b.worker, 1, [], 2);
  assert.deepEqual(numeros(b.simulateur.pas), [7, 8]);
  // A last passage without any: not those of an older one.
  b.simulateur.continuer();
  envoyerEchanges(b, echange(9, 1, 3));
  arretSur(b.worker, 2, [], 1, 0, 8);
  assert.deepEqual([numeros(b.simulateur.pas), b.simulateur.pas.avant], [[], 0]);
});

test('step by step: more exchanges in a step than are kept', () => {
  const b = lancerPas();
  arretSur(b.worker, 1);
  b.simulateur.etape();
  const n = ECHANGES_GARDES + 20;
  envoyerEchanges(b, ...Array.from({ length: n }, (_, i) => echange(i, 1, 1)));
  arretSur(b.worker, 2, [], 1);
  const { echanges, avant, tronques } = b.simulateur.pas;
  assert.deepEqual([echanges.length, avant, tronques], [ECHANGES_GARDES, 20, true]);
});

const finirSur = (b, raison = 'normale', precedente = 2) => {
  b.worker.envoyer('bilan', { precedente, debut: 0, variables: [['a', '2', true]], total: 1 });
  b.worker.envoyer('fin', { raison });
};

test('step by step: the end keeps the last variables and exchanges, until the next run', () => {
  const b = lancerPas();
  arretSur(b.worker, 2, [], 1);
  b.simulateur.etape();
  envoyerEchanges(b, echange(1, 2, 1));
  finirSur(b);
  assert.equal(b.simulateur.pas, null);
  const { bilan } = b.simulateur;
  assert.deepEqual(bilan, {
    ...{ erreur: false, precedente: 2, total: 1, avant: 0, tronques: false },
    echanges: [echange(1, 2, 1)],
    variables: [{ nom: 'a', texte: '2', change: true }],
  });
  assert.ok(Object.isFrozen(bilan));
  // A line typed in the console is not another run.
  b.simulateur.commander('a');
  b.worker.envoyer('fin', { raison: 'normale' });
  assert.equal(b.simulateur.bilan, bilan);
  b.simulateur.executer(projet('c'));
  assert.equal(b.simulateur.bilan, null);
});

test('step by step: an end by an error, and an engine that says nothing of its end', () => {
  const b = lancerPas();
  arretSur(b.worker, 2, [], 1);
  b.simulateur.etape();
  finirSur(b, 'erreur');
  assert.equal(b.simulateur.bilan.erreur, true);
  const c = lancerPas();
  c.worker.envoyer('fin', { raison: 'normale' });
  assert.equal(c.simulateur.bilan, null);
});

test('step by step: nothing of the end after « Arrêter », a refusal or a plain run', () => {
  const b = lancerPas();
  arretSur(b.worker, 1);
  b.simulateur.arreter();
  finirSur(b);
  assert.equal(b.simulateur.bilan, null);
  const c = lancerPas();
  finirSur(c);
  c.simulateur.lancerPas(projet('v = (\n'));
  assert.equal(c.simulateur.bilan, null);
});

test('step by step: an order without a stop to leave does nothing', () => {
  const b = lancerPas();
  // An order would take back the pause that is asked.
  b.simulateur.mettreEnPause();
  b.simulateur.etape();
  b.simulateur.continuer();
  assert.equal(b.worker.moteur.pauseDemandee(), true);
});

test('step by step: the page is told that the program has left its stop', () => {
  const b = lancerPas();
  arretSur(b.worker, 1);
  let vues = 0;
  b.simulateur.abonner(() => vues++);
  b.simulateur.etape();
  assert.equal(vues, 1);
});

// What the engine sees of the buttons since the last look: ['+A', '-A'].
function changements({ worker }) {
  const vus = [];
  for (let c; (c = worker.moteur.changement(Infinity));)
    vus.push(`${c.appuye ? '+' : '-'}${c.bouton}`);
  return vus;
}
const cliquer = ({ simulateur }, nom) => {
  const tenu = simulateur.appuyer(nom);
  simulateur.relacher(nom);
  return tenu;
};

test('step by step: at a stop, a click holds a button and the next one releases it', () => {
  const b = lancerPas(`from jacdac import KeycapButton\n${PROGRAMME}`);
  // The button of a module, which the page plays: held or not.
  const module = () => b.simulateur.jacdac.modules[0].panneau.controles[0].valeur;
  // Nothing is stopped yet: a click as ever.
  assert.equal(cliquer(b, 'A'), true);
  assert.deepEqual(changements(b), ['+A', '-A']);
  arretSur(b.worker, 1);
  let vues = 0;
  b.simulateur.abonner(() => vues++);
  assert.equal(cliquer(b, 'A'), true);
  b.simulateur.appuyerJacdac('KeycapButton1');
  b.simulateur.relacherJacdac('KeycapButton1');
  assert.deepEqual(b.simulateur.gardes, ['A', 'KeycapButton1']);
  assert.equal(vues, 3, 'the module says its own too');
  assert.deepEqual([changements(b), module()], [['+A'], true]);
  // Kept through a step, whatever the focus does (relacher() again).
  b.simulateur.etape();
  arretSur(b.worker, 2);
  b.simulateur.relacher('A');
  assert.deepEqual(changements(b), []);
  // Released at the press, not when the finger is lifted.
  assert.equal(b.simulateur.appuyer('A'), false);
  assert.deepEqual(changements(b), ['-A']);
  b.simulateur.relacher('A');
  // And after « continuer ».
  b.simulateur.continuer();
  b.simulateur.appuyerJacdac('KeycapButton1');
  assert.deepEqual([changements(b), module()], [[], false]);
  assert.deepEqual(b.simulateur.gardes, []);
  cliquer(b, 'B');
  assert.deepEqual(changements(b), ['+B', '-B']);
});

test('step by step: a button pressed before the stop is released with the finger', () => {
  const b = lancerPas();
  b.simulateur.appuyer('A');
  arretSur(b.worker, 1);
  b.simulateur.relacher('A');
  assert.deepEqual(changements(b), ['+A', '-A']);
});

test('step by step refused: the program that runs is stopped, and the refusal can be left', () => {
  const b = pasAPas();
  b.simulateur.executer(projet(PROGRAMME));
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.etat, 'execution');
  b.simulateur.lancerPas(projet('v = (\n'));
  assert.notEqual(b.simulateur.etat, 'execution');
  let vues = 0;
  b.simulateur.abonner(() => vues++);
  b.simulateur.arreter();
  assert.equal(b.simulateur.pas, null);
  assert.ok(vues > 0);
});

for (const [quoi, faire] of [
  ['the end of the program', (b) => b.worker.envoyer('fin', { raison: 'normale' })],
  ['a stop', (b) => b.simulateur.arreter()],
  ['a reset', (b) => b.simulateur.redemarrer()],
  ['another program', (b) => b.simulateur.executer(projet('c'))],
  ['a capture', (b) => b.simulateur.capturer(CAPTURE)],
  ['a broken engine', (b) => b.worker.casser('error', 'boom')],
]) {
  test(`step by step: nothing is left of it after ${quoi}`, (t) => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const b = lancerPas();
    arretSur(b.worker, 1);
    const { moteur } = b.worker;
    cliquer(b, 'A');
    faire(b);
    assert.equal(b.simulateur.pas, null);
    assert.deepEqual(b.simulateur.gardes, []);
    assert.deepEqual(changements({ worker: { moteur } }), ['+A', '-A']);
    b.simulateur.annulerCapture();
  });
}

test('step by step: nothing is left of it when the engine cannot be loaded', () => {
  const b = pasAPas();
  b.simulateur.lancerPas(projet(PROGRAMME));
  b.worker.envoyer('echec', { message: 'x' });
  assert.equal(b.simulateur.pas, null);
});

test('step by step: a stop that the engine says after « Arrêter » is dropped', () => {
  const b = lancerPas();
  b.simulateur.arreter();
  arretSur(b.worker, 1);
  assert.equal(b.simulateur.pas, null);
});

test('step by step: another one starts with the buttons released', () => {
  const b = lancerPas();
  arretSur(b.worker, 1);
  cliquer(b, 'A');
  b.simulateur.lancerPas(projet('c = 1\n'));
  assert.deepEqual(b.simulateur.gardes, []);
});

for (const [refus, contenu] of [
  ['marques', 'v = (\n'],
  ['marques', '# rien\n'],
  ['nom', '_steami_pt = 1\n'],
]) {
  test(`step by step refused (${refus}) for ${JSON.stringify(contenu)}: nothing runs`, () => {
    const b = pasAPas();
    b.simulateur.preparer();
    b.worker.envoyer('pret');
    b.simulateur.lancerPas(projet(contenu));
    assert.deepEqual(b.simulateur.pas, { refus });
    assert.equal(b.simulateur.etat, 'pret');
    assert.deepEqual(b.worker.programmes, []);
    b.simulateur.arreter();
    assert.equal(b.simulateur.pas, null);
  });
}

test('an engine that computes: its last exchanges are read before it is ended', async () => {
  const b = banc({ delaiArret: 10 });
  const worker = b.demarrer();
  const { retenus } = worker.moteur;
  const journal = creerJournalI2c({
    ...{ envoyer: (lot) => worker.envoyer('echanges', lot), horloge: horlogeCommune },
    temoin: creerTemoin(retenus),
  });
  journal.ecrire('I2CINT', 0x76, [1], true, true);
  journal.expedier();
  journal.ecrire('I2CINT', 0x76, [2], true, true);
  b.simulateur.arreter();
  await new Promise((resoudre) => setTimeout(resoudre, 50));
  assert.equal(worker.termine, true);
  const octets = b.simulateur.echanges.liste.map((e) => e.parties[0].octets[0]);
  assert.deepEqual(octets, [1, 2]);
});

// The same page with a real extension of the site: a servo whose angle has a cursor. It says it
// again when it is plugged, as docs/interface.md of the extensions asks. avant: its first lines.
function bancCurseur(avant = '') {
  const code = `${avant}
    export default { interface: 2, nom: 'Servo', branchements: ['jacdac'],
      demarrer({ jacdac, panneau }) {
        const module = jacdac.brancher({ services: ['servo'] });
        const dire = () => module.services[0].changer('angle', panneau.lire('t'));
        panneau.decrire([
          { type: 'curseur', id: 't', nom: 'Angle', min: 0, max: 180, action: dire }]);
        module.surBranchement((oui) => oui && dire());
      } };`;
  const catalogue = [
    { id: 'servo', nom: 'Servo', utile: { classes: ['Servo'] }, branchements: ['jacdac'] },
  ];
  let voisinage;
  const b = banc({
    ...{ marquage, marquagePas, nomPris },
    air: (simule) =>
      (voisinage = creerVoisinage({
        ...{ ...simule, ouvrirCanal: canaux() },
        extensions: { modules: modulesDeBanc, catalogue, lireSite: async () => code },
      })),
  });
  // An angle (i16.16) in the state that the engine is given.
  const angleDe = ([{ services }]) => services[0].registres.find(([numero]) => numero === 2)[1][2];
  return Object.assign(b, {
    angleDe,
    externes: voisinage.externes,
    appareil: () => b.simulateur.appareils[0].appareil,
    // Until something else than the timers of the page has run.
    async jusqua(condition) {
      const limite = performance.now() + 8000;
      while (!condition()) {
        assert.ok(performance.now() < limite, String(condition));
        await new Promise(setImmediate);
      }
    },
    // This program runs, in a new engine.
    async lancer(contenu = SERVO, partir = b.simulateur.executer) {
      partir(projet(contenu));
      b.worker.envoyer('pret');
      await this.jusqua(() => b.simulateur.etat === 'execution');
      return b.worker.recus.findLast((m) => m.type === 'executer').externes;
    },
  });
}

test('the state given to the engine has the value of the cursor from the start', async () => {
  const b = bancCurseur();
  assert.equal(b.angleDe(await b.lancer()), 0);
  b.appareil().agir('t', 60);
  // The program has written there since.
  const [{ cle }] = b.externes.liste;
  const ecrire = (angle) =>
    b.worker.envoyer('jacdac', {
      ...{ cle, service: 0, genre: 'registre', code: 2, duProgramme: true },
      octets: Uint8Array.of(0, 0, angle, 0),
    });
  ecrire(12);
  assert.equal(b.angleDe(await b.lancer()), 60);
  // It leaves with a program without it, and comes back.
  assert.equal(await b.lancer('a'), undefined);
  assert.equal(b.angleDe(await b.lancer()), 60);
  assert.equal(b.appareil().controles[0].valeur, 60);
});

test('step by step, with a line observed, by Ctrl-D: afresh too; a capture moves nothing', async () => {
  const b = bancCurseur();
  await b.lancer();
  b.appareil().agir('t', 60);
  const { simulateur } = b;
  const [{ cle }] = b.externes.liste;
  const ecrire = () => {
    b.worker.envoyer('jacdac', {
      ...{ cle, service: 0, genre: 'registre', code: 2, duProgramme: true },
      octets: Uint8Array.of(0, 0, 12, 0),
    });
    assert.equal(b.angleDe(b.externes.etat()), 12);
  };
  for (const partir of [
    simulateur.lancerPas,
    (p) => simulateur.executer(p, { observer: 1 }),
    simulateur.redemarrer,
  ]) {
    ecrire();
    assert.equal(b.angleDe(await b.lancer(SERVO, partir)), 60);
  }
  ecrire();
  b.worker.envoyer('fin', { raison: 'normale' });
  const avant = b.externes.etat();
  simulateur.capturer(CAPTURE);
  simulateur.annulerCapture();
  assert.deepEqual(b.externes.etat(), avant);
});

test('an extension that never answers: the program starts after 3 s', async (t) => {
  // It goes on, without a sign of life.
  const b = bancCurseur(`const envoyer = MessagePort.prototype.postMessage;
    MessagePort.prototype.postMessage = function (m) {
      if (m.type !== 'vivant') envoyer.call(this, m);
    };`);
  await b.lancer();
  b.worker.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  b.simulateur.executer(projet(SERVO));
  t.mock.timers.tick(2900);
  await new Promise(setImmediate);
  assert.equal(b.simulateur.etat, 'chargement');
  t.mock.timers.tick(100);
  assert.equal(b.simulateur.etat, 'execution');
  // The next one does not wait.
  b.worker.envoyer('fin', { raison: 'normale' });
  b.worker.envoyer('pret');
  b.simulateur.executer(projet(SERVO));
  assert.equal(b.simulateur.etat, 'execution');
});

test('a line of the console after a forced stop: the modules do not move', async () => {
  const b = bancCurseur();
  await b.lancer();
  const [{ cle }] = b.externes.liste;
  b.worker.envoyer('jacdac', {
    ...{ cle, service: 0, genre: 'registre', code: 2, duProgramme: true },
    octets: Uint8Array.of(0, 0, 12, 0),
  });
  const { version } = b.externes.etat()[0];
  const { worker } = b;
  b.simulateur.arreter();
  worker.envoyer('fin', { raison: 'erreur', perdu: true });
  b.worker.envoyer('pret');
  assert.equal(b.simulateur.commander('1'), true);
  const { type, externes } = b.worker.recus.at(-1);
  assert.deepEqual([type, b.angleDe(externes), externes[0].version], ['commander', 12, version]);
});

test('an I2C exchange without its stop: the last of the list, until a message says it ended', () => {
  const b = banc();
  const worker = b.demarrer();
  const numeros = () => b.simulateur.echanges.liste.map((e) => e.numero);
  worker.envoyer('echanges', { ...lot(1), ouverts: { I2CINT: { numero: 'ouvert' } } });
  assert.deepEqual(numeros(), [0, 'ouvert']);
  worker.envoyer('echanges', lot(1, 0, 1));
  assert.deepEqual(numeros(), [0, 1]);
  worker.envoyer('echanges', { ...lot(0), ouverts: { I2CEXT: { numero: 'ouvert' } } });
  // The engine breaks: it stays, and a new run empties the list.
  worker.casser('error', 'boum');
  assert.deepEqual(numeros(), [0, 1, 'ouvert']);
  b.simulateur.executer(projet('b'));
  assert.deepEqual(numeros(), []);
});
