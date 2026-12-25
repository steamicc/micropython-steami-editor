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
    // autres: the other files of the project, which have no stops.
    lancer(contenu, pas = true, autres = []) {
      const fichiers = [{ nom: 'main.py', contenu }, ...autres];
      const projet = { id: 'p', nom: 'p', fichiers };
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

const SOMMEILS = {
  'finally around a sleep': [
    'import time\nn = 7\nwhile True:\n    try:\n        time.sleep(3)\n    finally:\n        n = 8\n',
    5,
    '8',
  ],
  'except around a sleep': [
    'import time\nn = 7\ntry:\n    time.sleep(3)\nexcept KeyboardInterrupt:\n    n = 8\n',
    4,
    '8',
  ],
  'except around input()': [
    "n = 7\ntry:\n    a = input('nom ? ')\nexcept KeyboardInterrupt:\n    n = 8\n",
    3,
    '8',
  ],
};
for (const [quoi, [programme, ligne, n]] of Object.entries(SOMMEILS)) {
  for (const pause of [false, true]) {
    const titre = `« Arrêter » in a wait, ${quoi}${pause ? ', a pause asked' : ''}`;
    test(`${titre}: the engine is kept and the cleanup runs`, async () => {
      const b = banc();
      b.lancer(programme);
      await jusqua(b, ligne);
      if (pause) {
        b.simulateur.continuer();
        await attendre(50);
        b.simulateur.mettreEnPause();
      } else b.simulateur.etape();
      await attendre(100);
      const [moteur] = b.workers;
      const debut = performance.now();
      b.simulateur.arreter();
      await b.quand(() => b.simulateur.etat === 'pret');
      assert.ok(performance.now() - debut < 500);
      assert.equal(moteur.termine, false);
      b.simulateur.commander('print(n)');
      await b.quand(() => b.journal.texte.includes(`\n${n}`));
    });
  }
}

// A click of the mouse on a button of the drawing, while the program is stopped.
async function cliquer(b, nom) {
  b.simulateur.appuyer(nom);
  await attendre(60);
  b.simulateur.relacher(nom);
  await attendre(20);
}

const SONDES = {
  'a pin': ['from machine import Pin\nb = Pin("A_BUTTON")\n', 'b.value() == 0', 'A'],
  'the D-pad': ['from steami import Buttons\nb = Buttons()\n', 'b.is_pressed("UP")', 'UP'],
  'a keycap of Jacdac': [
    // Read once before: the first read waits for the module, longer than a click lasts.
    'from jacdac import KeycapButton\nb = KeycapButton()\nb.is_pressed()\n',
    'b.is_pressed()',
    'KeycapButton1',
  ],
};
for (const [quoi, [avant, condition, nom]] of Object.entries(SONDES)) {
  test(`a click during a stop is seen by a program that polls ${quoi}`, async () => {
    const b = banc();
    const debut = `${avant}import time\nn = 0\ntime.sleep_ms(600)\n`;
    const boucle = `while n == 0:\n    if ${condition}:\n        n += 1\n    time.sleep_ms(10)\npass\n`;
    b.lancer(debut + boucle);
    const si = (debut + boucle).split('\n').findIndex((l) => l.includes('if ')) + 1;
    await jusqua(b, si);
    await cliquer(b, nom);
    // The D-pad is debounced and a module tells its button on its line: a few turns of 10 ms.
    let pas = await b.etape();
    let pris = 1;
    for (; pris < 30 && pas.ligne !== si + 1; pris++) pas = await b.etape();
    assert.equal(pas.ligne, si + 1, 'the branch is entered');
  });
}

// The line that starts with debut, from 1.
const ligneDe = (source, debut) => source.split('\n').findIndex((l) => l.startsWith(debut)) + 1;
// Steps until line is shown: how many it took.
async function jusquaCompter(b, ligne) {
  let pas = b.simulateur.pas;
  let pris = 0;
  for (; pris < 30 && pas.ligne !== ligne; pris++) pas = await b.etape();
  assert.equal(pas.ligne, ligne);
  return pris;
}

const PIN = 'from machine import Pin\nb = Pin("A_BUTTON")\nn = 0\npass\n';
const PAVE = 'from steami import Buttons\nb = Buttons()\nn = 0\npass\n';
// A library that reads twice (a debounce): the two reads are in the same step.
const ANTI_REBOND = {
  nom: 'antirebond.py',
  contenu: `from machine import Pin
import time
b = Pin("A_BUTTON")
def appuye():
    if b.value():
        return False
    time.sleep_ms(20)
    return b.value() == 0
`,
};
// steami.Buttons ignores a change for 20 ms of board time after the one before.
const BOUTONS = 'from steami import Buttons\nb = Buttons()\nn = b.get_presses("A")\npass\n';
const DEUX_FOIS = 'from antirebond import appuye\nn = 0\npass\n';

// Each loop, and the steps from the click to its end. The click is made before its first read.
const BOUCLES = {
  'while b.value() == 0: n += 1': [PIN, 'while b.value() == 0:\n    n += 1\n', 3],
  'if, then while b.value() == 0: pass': [
    PIN,
    'if b.value() == 0:\n    n += 1\n    while b.value() == 0:\n        pass\n',
    5,
  ],
  'a library that reads twice': [DEUX_FOIS, 'while appuye():\n    n += 1\n', 3],
  'the D-pad': [PAVE, 'while b.is_pressed("UP"):\n    n += 1\n', 3, 'UP'],
  'steami.Buttons on A': [BOUTONS, 'while b.is_pressed("A"):\n    n += 1\n', 3],
  'if, then while on steami.Buttons': [
    BOUTONS,
    'if b.is_pressed("A"):\n    n += 1\n    while b.is_pressed("A"):\n        pass\n',
    5,
  ],
  'a loop on was_released()': [BOUTONS, 'while not b.was_released("A"):\n    n += 1\n', 3],
};
for (const [quoi, [avant, boucle, pas, nom = 'A']] of Object.entries(BOUCLES)) {
  test(`a click during a stop, ${quoi}: the loop is left in ${pas} steps`, async () => {
    const b = banc();
    const programme = `${avant}${boucle}print(n)\n`;
    b.lancer(programme, true, [ANTI_REBOND]);
    await jusqua(b, ligneDe(programme, 'pass'));
    await b.etape();
    await cliquer(b, nom);
    assert.equal(await jusquaCompter(b, ligneDe(programme, 'print')), pas);
    assert.equal(valeurs(b.simulateur.pas).n, '1');
  });
}

// The body of « while True: », the line where the click is made, the button. The click is counted
// once, in the first turn that reads the button (at most `pas` steps after the click), and
// never again.
const SI_A = 'if b.is_pressed("A"):\n    n += 1\n';
const CROIX = ['UP', 'DOWN', 'LEFT', 'RIGHT'].map(
  (nom, i) => `if b.is_pressed("${nom}"):\n    n += ${10 ** i}\n`,
);
const TOURS = {
  'if b.value() == 0': [PIN, 'if b.value() == 0:\n    n += 1\n', 'if', 'A', 1, 2],
  'a debounce': [
    PIN,
    'if b.value() == 0:\n    time.sleep_ms(20)\n    if b.value() == 0:\n        n += 1\n',
    'if',
    'A',
    1,
    4,
  ],
  'a busy debounce': [
    PIN,
    'if b.value() == 0:\n    for i in range(3):\n        x = i\n    if b.value() == 0:\n        n += 1\n',
    'if',
    'A',
    1,
    7,
  ],
  'a function that reads, called twice': [
    `${PIN}def lit():\n    return b.value() == 0\n`,
    'if lit():\n    time.sleep_ms(20)\n    if lit():\n        n += 1\n',
    'if',
    'A',
    1,
    6,
  ],
  'a print of the level before': [
    PIN,
    'print(b.value())\nx = 1\nif b.value() == 0:\n    n += 1\n',
    'print',
    'A',
    1,
    4,
  ],
  'a Timer that reads it too': [
    `${PIN}from machine import Timer\nt = Timer(-1, period=5, callback=lambda t: b.value())\n`,
    'time.sleep_ms(6)\nx = 1\ny = 1\nif b.value() == 0:\n    n += 1\n',
    'time',
    'A',
    1,
    5,
  ],
  'Buttons after a sleep': [
    BOUTONS,
    `time.sleep_ms(100)\nx = 1\ny = 2\n${SI_A}`,
    'time',
    'A',
    1,
    5,
  ],
  'Buttons before a sleep': [BOUTONS, `${SI_A}time.sleep_ms(100)\n`, 'time', 'A', 1, 4],
  'Buttons, no sleep': [BOUTONS, `x = 1\n${SI_A}`, 'x', 'A', 1, 3],
  'Buttons after a loop that does not read': [
    BOUTONS,
    `for i in range(3):\n    x = i\n${SI_A}`,
    'for',
    'A',
    1,
    6,
  ],
  'Buttons, MENU tested last': [
    BOUTONS,
    `${SI_A}if b.is_pressed("B"):\n    n += 10\nif b.is_pressed("MENU"):\n    n += 100\ntime.sleep_ms(50)\n`,
    'time',
    'MENU',
    100,
    6,
  ],
  'the D-pad, LEFT tested third': [BOUTONS, CROIX.join(''), 'if', 'LEFT', 100, 4],
  'the D-pad, RIGHT tested last': [BOUTONS, CROIX.join(''), 'if', 'RIGHT', 1000, 5],
  'the D-pad, if and elif': [
    BOUTONS,
    `${CROIX.join('el')}time.sleep_ms(10)\n`,
    'if',
    'RIGHT',
    1000,
    5,
  ],
  'a loop on the names, the last one': [
    BOUTONS,
    'for nom in ("A", "B", "UP", "RIGHT"):\n    if b.is_pressed(nom):\n        n += 1\n',
    'for',
    'RIGHT',
    1,
    6,
  ],
};
for (const [quoi, [avant, corps, ou, nom, n, pas]] of Object.entries(TOURS)) {
  test(`a click during a stop is counted once in while True: ${quoi}`, async () => {
    const b = banc();
    const boucle = corps.replace(/^(?=.)/gm, '    ');
    const programme = `import time\n${avant}while True:\n${boucle}`;
    b.lancer(programme);
    const tete = ligneDe(programme, 'while True');
    // In the second turn: every line has run once.
    const clic = tete + corps.split('\n').findIndex((l) => l.trim().startsWith(ou)) + 1;
    await jusqua(b, clic);
    await b.etape();
    await jusqua(b, clic);
    await cliquer(b, nom);
    let pris = 0;
    for (; pris < 30 && valeurs(b.simulateur.pas).n === '0'; pris++) await b.etape();
    assert.deepEqual([valeurs(b.simulateur.pas).n, pris], [`${n}`, pas]);
    for (let i = 0; i < 30; i++) await b.etape();
    assert.equal(valeurs(b.simulateur.pas).n, `${n}`);
  });
}

test('a click during a stop, read by a Timer only: released after a turn of the program', async () => {
  const b = banc();
  const programme = `${PIN}import time
from machine import Timer
def h(t):
    global n
    n += b.value() == 0
t = Timer(-1, period=5, callback=h)
while True:
    time.sleep_ms(5)
    x = 1
`;
  b.lancer(programme);
  await jusqua(b, ligneDe(programme, '    x'));
  await cliquer(b, 'A');
  for (let i = 0; i < 20; i++) await b.etape();
  const n = Number(valeurs(b.simulateur.pas).n);
  assert.ok(n >= 1 && n <= 3, `counted ${n} times`);
});

test('a click during a stop, an interrupt on the release only: given after a turn', async () => {
  const b = banc();
  const programme = `${PIN}def h(p):
    global n
    n += 1
b.irq(h, Pin.IRQ_RISING)
import time
while True:
    x = 1
    y = time.ticks_ms()
`;
  b.lancer(programme);
  await jusqua(b, ligneDe(programme, '    x'));
  await cliquer(b, 'A');
  let pris = 0;
  for (; pris < 30 && valeurs(b.simulateur.pas).n === '0'; pris++) await b.etape();
  assert.deepEqual([valeurs(b.simulateur.pas).n, pris], ['1', 5]);
});

test('an unknown name for steami.Buttons: the error of a plain run', async () => {
  const programme = `${BOUTONS}b.is_pressed("X")\n`;
  const textes = [];
  for (const pas of [false, true]) {
    const b = banc();
    b.lancer(programme, pas);
    if (pas) {
      await b.arret();
      b.simulateur.continuer();
    }
    await b.fin();
    textes.push(b.simulateur.traceback);
  }
  assert.match(textes[0], /ValueError: unknown button 'X'/);
  assert.equal(textes[1], textes[0]);
});

test('two clicks during one stop are two presses for steami.Buttons', async () => {
  const b = banc();
  const programme = `${BOUTONS}b.get_presses("A")\nimport time\ntime.sleep_ms(400)\nn = b.get_presses("A")\npass\n`;
  b.lancer(programme);
  await jusqua(b, ligneDe(programme, 'time.sleep'));
  await cliquer(b, 'A');
  await cliquer(b, 'A');
  for (let i = 0; i < 2; i++) await b.etape();
  assert.equal(valeurs(b.simulateur.pas).n, '2');
});

// The board time hardly moves from a stop to the next: without the release after a read, the
// loop on a keycap goes on for more than a thousand steps.
test('a click on a keycap of Jacdac during a stop, a loop on is_pressed()', async () => {
  const b = banc();
  const programme = `from jacdac import KeycapButton
b = KeycapButton()
b.is_pressed()
n = 0
pass
while not b.is_pressed():
    pass
while b.is_pressed():
    n += 1
print(n)
`;
  b.lancer(programme);
  await jusqua(b, 5);
  await b.etape();
  await cliquer(b, 'KeycapButton1');
  let pas = b.simulateur.pas;
  let pris = 0;
  for (; pris < 30 && pas.ligne !== 10; pris++) pas = await b.etape();
  assert.deepEqual([pas.ligne, pris, valeurs(pas).n], [10, 4, '1']);
});

test('two clicks during one stop: an interrupt on both edges gets the four of them', async () => {
  const b = banc();
  b.lancer(`from machine import Pin
vus = []
b = Pin("A_BUTTON")
b.irq(lambda p: vus.append(p.value()), Pin.IRQ_FALLING | Pin.IRQ_RISING)
pass
import time
time.sleep_ms(400)
print(vus)
`);
  await jusqua(b, 5);
  await cliquer(b, 'A');
  await cliquer(b, 'A');
  b.simulateur.continuer();
  assert.equal(await b.fin(), '[0, 1, 0, 1]\n');
});

test('a shake asked during a long stop is measured at the resume', async () => {
  const b = banc();
  b.lancer(`from machine import I2C
from ism330dl import ISM330DL
import time
imu = ISM330DL(I2C(1))
pass
fort = 0
for i in range(20):
    x, y, z = imu.acceleration_g()
    fort = max(fort, abs(x))
    time.sleep_ms(20)
print(fort > 1)
`);
  await jusqua(b, 5);
  b.simulateur.declencher('secousse');
  await attendre(1500);
  b.simulateur.continuer();
  assert.equal(await b.fin(), 'True\n');
});

test('the exchanges made after a call in a line are of that line', async () => {
  const b = banc();
  b.lancer(`from machine import I2C
i2c = I2C(1)
def adresse():
    return 0x76
def registre():
    r = b'\\xd0'
    if r:
        pass
    return r
i2c.writeto(adresse(), b'\\xd0')
i2c.writeto(0x76, registre())
def lit(a):
    v = i2c.readfrom(a, 1)[0]
    return v
if lit(0x76) + i2c.readfrom(0x76, 1)[0] >= 0:
    pass
def vide():
    return
def ecrit():
    i2c.writeto(0x76, b'\\xd0')
vide(); ecrit(); i2c.writeto(0x76, b'\\xd0')
pass
`);
  await jusqua(b, 22);
  assert.deepEqual(
    b.simulateur.echanges.liste.map((e) => e.pendant?.ligne),
    [10, 11, 13, 15, 20, 21],
  );
});
