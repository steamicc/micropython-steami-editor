// The step by step with the real engine in its worker, driven as the panel does.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { Worker } from 'node:worker_threads';
import { creerJournal } from '../carte/journal.mjs';
import { creerCourbes } from '../courbes/donnees.mjs';
import { marquage, marquagePas, nomPris } from '../observation/marques.mjs';
import { DOSSIER, verifierDossier } from './banc.mjs';
import * as LECTURE from './capteursUtilises.mjs';
import { creerSimulateur } from './simulateur.mjs';

// The worker of Node, as the page sees one.
const ouverts = new Set();
class Ouvrier extends EventTarget {
  termine = false;
  constructor() {
    super();
    this.fil = new Worker(new URL('./banc.worker.mjs', import.meta.url));
    ouverts.add(this);
    this.fil.on('message', (data) => {
      this.recus?.push(data);
      this.dispatchEvent(new MessageEvent('message', { data }));
    });
    this.fil.on('error', (err) =>
      this.dispatchEvent(Object.assign(new Event('error'), { message: String(err) })),
    );
    this.recus = [];
  }
  postMessage(message) {
    this.fil.postMessage(message);
  }
  terminate() {
    this.termine = true;
    return this.fil.terminate();
  }
}
after(() => Promise.all([...ouverts].map((o) => o.fil.terminate())));

const attendre = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

function banc() {
  verifierDossier();
  const planifier = (fn) => setImmediate(fn);
  const journal = creerJournal({ planifier });
  const workers = [];
  const simulateur = creerSimulateur({
    creerWorker() {
      workers.push(new Ouvrier());
      return workers.at(-1);
    },
    journal,
    courbes: creerCourbes({ planifier, maintenant: () => 0 }),
    isolation: 'ok',
    base: DOSSIER.href,
    planifier,
    chargerLecture: () => LECTURE,
    marquage,
    marquagePas,
    nomPris,
  });
  // Waits for what condition() looks at, 5 s at most.
  async function quand(condition) {
    const limite = performance.now() + 5000;
    while (!condition()) {
      if (performance.now() > limite) throw new Error(`never: ${condition}`);
      await attendre(2);
    }
  }
  const b = {
    simulateur,
    journal,
    workers,
    quand,
    // The engine that runs the program.
    moteur: null,
    lancer(contenu, pas = true) {
      const projet = { id: 'p', nom: 'p', fichiers: [{ nom: 'main.py', contenu }] };
      simulateur[pas ? 'lancerPas' : 'executer'](projet);
      b.moteur = workers.find((o) => !o.termine && o === workers.at(-1)) ?? workers[0];
    },
    async arret() {
      await quand(() => simulateur.pas?.arrete);
      return simulateur.pas;
    },
    async fin() {
      await quand(() => simulateur.fin !== null);
      // The output is shown a frame at a time.
      await attendre(10);
      return journal.texte.replaceAll('\r', '');
    },
    // The next stop, after « étape ».
    etape() {
      simulateur.etape();
      return b.arret();
    },
  };
  return b;
}

const valeurs = (pas) => Object.fromEntries(pas.variables.map((v) => [v.nom, v.texte]));

test('three steps: a stop at each line, with what it has set', async () => {
  const b = banc();
  b.lancer('a = 1\nb = a + 1\nprint(b)\n');
  let pas = await b.arret();
  assert.deepEqual([pas.ligne, pas.precedente, valeurs(pas)], [1, null, {}]);
  pas = await b.etape();
  assert.deepEqual([pas.ligne, pas.precedente, valeurs(pas)], [2, 1, { a: '1' }]);
  pas = await b.etape();
  assert.deepEqual([pas.ligne, pas.precedente, valeurs(pas)], [3, 2, { a: '1', b: '2' }]);
  assert.deepEqual(
    pas.variables.map((v) => v.change),
    [false, true],
  );
  b.simulateur.etape();
  assert.equal(await b.fin(), '2\n');
  assert.equal(b.simulateur.pas, null);
});

test('a step, then « continuer »: the program goes on to its end', async () => {
  const b = banc();
  b.lancer('for i in range(3):\n    print(i)\n');
  assert.equal((await b.arret()).ligne, 1);
  assert.equal((await b.etape()).ligne, 2);
  b.simulateur.continuer();
  assert.equal(await b.fin(), '0\n1\n2\n');
});

test('what was printed before a stop is there at the stop', async () => {
  const b = banc();
  b.lancer("print('x', end='')\npass\n");
  await b.arret();
  await b.etape();
  await b.quand(() => b.journal.texte === 'x');
});

test('the time of a stop does not exist for the program', async () => {
  const b = banc();
  b.lancer('import time\nt = time.ticks_ms()\nu = time.ticks_ms()\nprint(time.ticks_diff(u, t))\n');
  await b.arret();
  await b.etape();
  await b.etape();
  await attendre(2000);
  await b.etape();
  b.simulateur.continuer();
  const ecart = Number(await b.fin());
  assert.ok(ecart >= 0 && ecart < 50, `${ecart} ms`);
});

const BOUCLE = 'n = 0\nwhile True:\n    n += 1\n';

test('« mettre en pause » stops a loop that never waits, in less than 200 ms', async () => {
  const b = banc();
  b.lancer(BOUCLE);
  await b.arret();
  b.simulateur.continuer();
  await attendre(200);
  const debut = performance.now();
  b.simulateur.mettreEnPause();
  const pas = await b.arret();
  assert.ok(performance.now() - debut < 200);
  assert.ok(Number(valeurs(pas).n) > 0);
  assert.equal((await b.etape()).precedente, pas.ligne);
});

for (const quand of ['at a stop', 'after « continuer »']) {
  test(`« Arrêter » ${quand}: over in less than 500 ms, with the console`, async () => {
    const b = banc();
    b.lancer(BOUCLE);
    await b.arret();
    await b.etape();
    if (quand !== 'at a stop') {
      b.simulateur.continuer();
      await attendre(100);
    }
    const [moteur] = b.workers;
    const debut = performance.now();
    b.simulateur.arreter();
    await b.quand(() => b.simulateur.etat === 'pret');
    assert.ok(performance.now() - debut < 500);
    assert.equal(moteur.termine, false);
    assert.equal(b.simulateur.saisie, 'possible');
    b.simulateur.commander('print(n >= 0)');
    await b.quand(() => b.journal.texte.includes('\nTrue'));
  });
}

test('no stop in the callback of a timer', async () => {
  const b = banc();
  b.lancer(`from machine import Timer
import time
vus = []
def tic(t):
    vus.append(1)
    x = 1
Timer(-1, period=10, callback=tic)
time.sleep_ms(50)
print(len(vus) > 0)
`);
  const lignes = [(await b.arret()).ligne];
  while (lignes.at(-1) !== 9) lignes.push((await b.etape()).ligne);
  assert.ok(!lignes.includes(5) && !lignes.includes(6), lignes.join());
  b.simulateur.etape();
  assert.equal(await b.fin(), 'True\n');
});

test('no stop in a handler of the radio called by the program', async () => {
  const b = banc();
  b.lancer(`import bluetooth
ble = bluetooth.BLE()
def recu(evenement, donnees):
    x = 1
ble.irq(recu)
ble._appeler(4, (0, 0))
pass
`);
  const lignes = [(await b.arret()).ligne];
  while (lignes.at(-1) !== 7) lignes.push((await b.etape()).ligne);
  assert.ok(!lignes.includes(4), lignes.join());
});

test('no stop in a function called from the console after the program', async () => {
  const b = banc();
  b.lancer('def f():\n    print(7)\npass\n');
  await b.arret();
  b.simulateur.etape();
  await b.fin();
  b.simulateur.commander('f()');
  await b.quand(() => b.journal.texte.includes('\n7') && b.simulateur.etat === 'pret');
  assert.equal(b.simulateur.pas, null);
});

test('a line of a function shows what it has set, then the globals again', async () => {
  const b = banc();
  b.lancer('x = 1\ndef f():\n    x = 2\n    y = 3\n    return y\nz = f()\npass\n');
  const vus = [];
  let pas = await b.arret();
  while (pas.ligne !== 7) {
    pas = await b.etape();
    vus.push([pas.ligne, valeurs(pas)]);
  }
  // « def » has no mark: nothing of it is shown to run.
  assert.deepEqual(vus, [
    [6, { x: '1' }],
    [3, { x: '1' }],
    [4, { x: '2' }],
    [5, { x: '1', y: '3' }],
    [7, { x: '1', z: '3' }],
  ]);
});

// The stop before the last line, « pass ».
async function jusqua(b, ligne) {
  let pas = await b.arret();
  while (pas.ligne !== ligne) pas = await b.etape();
  return pas;
}

test('neither modules, functions nor classes, and no code runs to show a value', async () => {
  const b = banc();
  b.lancer(`import time, asyncio
from time import sleep
class Robot:
    def __repr__(self):
        print('repr')
        return 'x'
    def avancer(self):
        pass
def fermeture():
    k = 1
    def g():
        return k
    return g
def gen():
    yield 1
_cache = 1
lam = lambda: 0; g = fermeture(); p = print; s = time.sleep
r = Robot(); m = r.avancer; it = gen(); v = 1
pass
`);
  const pas = await jusqua(b, 19);
  assert.deepEqual(valeurs(pas), { r: '<Robot>', it: '<generator>', v: '1' });
  assert.equal(pas.total, 3);
  assert.equal(b.journal.texte, '');
});

test('thirty variables at most, in the order of the program, and how many there are', async () => {
  const b = banc();
  const noms = Array.from({ length: 40 }, (_, i) => `v${39 - i}`);
  b.lancer(`${noms.map((nom) => `${nom} = 0`).join('\n')}\npass\n`);
  await b.arret();
  b.simulateur.continuer();
  await b.fin();
  b.lancer(`${noms.map((nom) => `${nom} = 0`).join('\n')}\npass\n`);
  const pas = await jusqua(b, 41);
  assert.equal(pas.total, 40);
  assert.deepEqual(
    pas.variables.map((v) => v.nom),
    noms.slice(0, 30),
  );
});

test('an error of the program is the same as without the step by step', async () => {
  const programme = 'v = 1\nv = 1 / 0\n';
  const b = banc();
  b.lancer(programme, false);
  await b.quand(() => b.simulateur.fin === 'erreur');
  const attendu = b.simulateur.traceback;
  b.lancer(programme);
  await b.arret();
  await b.etape();
  b.simulateur.etape();
  await b.quand(() => b.simulateur.fin === 'erreur');
  assert.equal(b.simulateur.traceback, attendu);
  assert.match(attendu, /line 2/);
});

test('every exchange tells its line and its passage', async () => {
  const b = banc();
  b.lancer(`from machine import I2C
i2c = I2C(1)
for i in range(2):
    i2c.writeto(0x76, b'\\xd0')
pass
`);
  let pas = await b.arret();
  while (pas.ligne !== 5) {
    pas = await b.etape();
  }
  assert.deepEqual(
    b.simulateur.echanges.liste.map((e) => e.pendant),
    [
      { ligne: 4, passage: 1 },
      { ligne: 4, passage: 2 },
    ],
  );
  assert.ok(!b.simulateur.echanges.sansFin);
  b.simulateur.etape();
  await b.fin();
  assert.ok(!b.simulateur.echanges.sansFin);
});

test('a condition of a while stops at each turn, and keeps its value', async () => {
  const b = banc();
  b.lancer('n = 0\nwhile n < 2:\n    n += 1\nprint(n)\n');
  const lignes = [(await b.arret()).ligne];
  while (lignes.at(-1) !== 4) lignes.push((await b.etape()).ligne);
  assert.deepEqual(lignes, [1, 2, 3, 2, 3, 2, 4]);
  b.simulateur.etape();
  assert.equal(await b.fin(), '2\n');
});

test('a button pressed during a stop is seen at the resume, once', async () => {
  const b = banc();
  b.lancer(`from machine import Pin
import time
appuis = 0
def vu(p):
    global appuis
    appuis += 1
bouton = Pin('A_BUTTON')
bouton.irq(handler=vu, trigger=Pin.IRQ_FALLING)
pass
time.sleep_ms(100)
print(appuis, bouton.value())
`);
  await jusqua(b, 9);
  b.simulateur.appuyer('A');
  await attendre(20);
  b.simulateur.continuer();
  assert.equal(await b.fin(), '1 0\n');
  b.simulateur.relacher('A');
});
