// The step by step with the real engine in its worker, driven as the panel does.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { Worker } from 'node:worker_threads';
import { decrire } from '../bus/phrases.mjs';
import { creerJournal } from '../carte/journal.mjs';
import { creerCourbes } from '@steamicc/board-connection/courbes';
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
  b.lancer(`import time, asyncio, sys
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
  b.lancer(`${noms.map((nom) => `${nom} = 0`).join('\n')}\npass\npass\n`);
  const pas = await jusqua(b, 42);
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

// A click on a button of the drawing, while the program is stopped: the button stays held, and
// the next click releases it.
async function cliquer(b, nom) {
  b.simulateur.appuyer(nom);
  await attendre(60);
  b.simulateur.relacher(nom);
  await attendre(20);
}

const BROCHE = 'from machine import Pin\nb = Pin("A_BUTTON")\n';
const BOUTONS = 'from steami import Buttons\nb = Buttons()\nb.is_pressed("A")\n';
const SONDES = {
  'a pin': [BROCHE, 'b.value() == 0', 'A'],
  'steami.Buttons': [BOUTONS, 'b.is_pressed("A")', 'A'],
  'the D-pad': [BOUTONS, 'b.is_pressed("UP")', 'UP'],
  'a keycap of Jacdac': [
    // Read once before: the first read waits for the module.
    'from jacdac import KeycapButton\nb = KeycapButton()\nb.is_pressed()\n',
    'b.is_pressed()',
    'KeycapButton1',
  ],
};
for (const [quoi, [avant, condition, nom]] of Object.entries(SONDES)) {
  test(`${quoi}: held by a click at a stop, released by one at the next`, async () => {
    const b = banc();
    const lignes = Array.from({ length: 6 }, (_, i) => `v${i} = ${condition}\n`).join('');
    b.lancer(`${avant}${lignes}pass\n`);
    await jusqua(b, avant.split('\n').length);
    await cliquer(b, nom);
    await b.etape();
    await b.etape();
    await cliquer(b, nom);
    await b.etape();
    await cliquer(b, nom);
    await b.etape();
    await cliquer(b, nom);
    await b.etape();
    const vus = valeurs(await b.etape());
    assert.deepEqual(
      Array.from({ length: 6 }, (_, i) => vus[`v${i}`]),
      ['True', 'True', 'False', 'True', 'False', 'False'],
    );
  });
}

// Lines that do not look at the board, between the clicks and the line that reads the button.
for (const [quoi, [avant, condition, nom]] of Object.entries(SONDES)) {
  test(`${quoi}: read some lines after the clicks`, async () => {
    const b = banc();
    b.lancer(`${avant}x = 1
x = 2
x = 3
v = ${condition}
x = 4
x = 5
x = 6
w = ${condition}
pass
`);
    const n = avant.split('\n').length;
    // Pressed, then released, a line later; the other way round before the second reading.
    await jusqua(b, n);
    await cliquer(b, nom);
    await b.etape();
    await cliquer(b, nom);
    await jusqua(b, n + 4);
    await cliquer(b, nom);
    await b.etape();
    await cliquer(b, nom);
    await b.etape();
    await cliquer(b, nom);
    const { v, w } = valeurs(await jusqua(b, n + 8));
    assert.deepEqual([v, w], ['False', 'True']);
  });
}

test('steami.Buttons counts a release and a press made before plain lines', async () => {
  const b = banc();
  b.lancer(`${BOUTONS}n = b.get_presses("A")
x = 1
x = 2
x = 3
print(n, b.get_presses("A"), b.is_pressed("A"))
`);
  await jusqua(b, 4);
  for (let i = 0; i < 3; i++) {
    await cliquer(b, 'A');
    await b.etape();
  }
  b.simulateur.continuer();
  assert.match(await b.fin(), /\n1 1 True\n$/);
});

test('an interrupt with its own debounce sees a press and a release made before plain lines', async () => {
  const b = banc();
  b.lancer(`${BROCHE}import time
tenu = []
d = time.ticks_ms()
def f(p):
    global d
    n = time.ticks_ms()
    if time.ticks_diff(n, d) > 20:
        d = n
        tenu.append(p.value() == 0)
b.irq(f, Pin.IRQ_FALLING | Pin.IRQ_RISING)
time.sleep_ms(30)
x = 1
x = 2
time.sleep_ms(1)
print(tenu)
`);
  await jusqua(b, 14);
  await cliquer(b, 'A');
  await b.etape();
  await cliquer(b, 'A');
  b.simulateur.continuer();
  assert.equal(await b.fin(), '[True, False]\n');
});

test('a button held at a stop stays held after « continuer », and an interrupt sees it once', async () => {
  const b = banc();
  b.lancer(`${BROCHE}import time
vus = []
b.irq(lambda p: vus.append(p.value()), Pin.IRQ_FALLING | Pin.IRQ_RISING)
pass
while len(vus) < 2:
    time.sleep_ms(5)
print(vus)
`);
  await jusqua(b, 6);
  await cliquer(b, 'A');
  b.simulateur.continuer();
  await attendre(300);
  assert.equal(b.simulateur.fin, null);
  b.simulateur.appuyer('A');
  assert.equal(await b.fin(), '[0, 1]\n');
});

test('two clicks during one stop: an interrupt on both edges gets the four of them', async () => {
  const b = banc();
  b.lancer(`${BROCHE}vus = []
b.irq(lambda p: vus.append(p.value()), Pin.IRQ_FALLING | Pin.IRQ_RISING)
pass
b.value()
print(vus)
`);
  await jusqua(b, 5);
  for (let i = 0; i < 4; i++) await cliquer(b, 'A');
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

const lignesDes = (pas) => pas.echanges.map((e) => e.pendant?.ligne);
// Three exchanges, two of them in a function that line 6 calls.
const APPEL = `from machine import I2C
i2c = I2C(1)
def lire():
    i2c.writeto(0x76, b'\\xd0')
    return i2c.readfrom(0x76, 1)[0]
v = lire(); i2c.writeto(0x76, b'\\xd0')
w = 1
`;

test('a step shows all the exchanges since the stop before, whichever line made them', async () => {
  const b = banc();
  b.lancer(APPEL);
  await jusqua(b, 6);
  assert.deepEqual(lignesDes(await b.etape()), []);
  assert.deepEqual(lignesDes(await b.etape()), [4]);
  const pas = await b.etape();
  assert.equal(pas.ligne, 7);
  assert.deepEqual(lignesDes(pas), [5, 6]);
  assert.equal(pas.avant, 1);
});

test('after « continuer », only the last passage of the line that has just run', async () => {
  const b = banc();
  b.lancer(`from machine import I2C
import time
i2c = I2C(1)
while True:
    i2c.writeto(0x76, b'\\xd0'); time.sleep_ms(20)
    time.sleep_ms(1)
`);
  await jusqua(b, 5);
  b.simulateur.continuer();
  await attendre(300);
  b.simulateur.mettreEnPause();
  let pas = await b.arret();
  while (pas.precedente !== 5) {
    b.simulateur.continuer();
    await attendre(5);
    b.simulateur.mettreEnPause();
    pas = await b.arret();
  }
  assert.deepEqual(lignesDes(pas), [5]);
});

// After « continuer », to the end: the exchanges of the last passage of the last line.
const REGISTRE = 'i2c.readfrom_mem(0x76, 0xD0, 1)[0]';
for (const [quoi, programme, attendus] of [
  ['that made none', `for n in range(5):\n    x = ${REGISTRE} if n == 1 else n\n`, []],
  ['that made one', `for n in range(5):\n    x = ${REGISTRE} if n != 1 else n\n`, [4]],
  ['that called a function', `def lire():\n    return ${REGISTRE}\nv = lire()\n`, [4]],
  [
    'that called a function twice, in a loop',
    `def lire():\n    a = ${REGISTRE}\n    return a\nfor n in range(3):\n    v = lire() + ${REGISTRE} + lire()\n`,
    [4, 7, 4],
  ],
  [
    'that calls itself',
    `def f(n):\n    x = ${REGISTRE} if n else f(n + 1)\n    return x\nv = f(0)\n`,
    [4],
  ],
  [
    'where a generator goes on',
    `def g():\n    a = yield ${REGISTRE}; b = ${REGISTRE}\n    yield b\ns = g()\nu = next(s)\nv = next(s)\n`,
    [8],
  ],
]) {
  test(`the end after « continuer », last passage of a line ${quoi}`, async () => {
    const b = banc();
    b.lancer(`from machine import I2C\ni2c = I2C(1)\n${programme}`);
    await b.arret();
    b.simulateur.continuer();
    await b.fin();
    assert.deepEqual(lignesDes(b.simulateur.bilan), attendus);
  });
}

test('« continuer » from a function: the whole passage of the line that called it', async () => {
  const b = banc();
  b.lancer(APPEL.replace('w = 1\n', ''));
  await jusqua(b, 5);
  b.simulateur.continuer();
  await b.fin();
  assert.deepEqual(lignesDes(b.simulateur.bilan), [4, 5, 6]);
  assert.equal(b.simulateur.bilan.avant, 0);
});

test('a pause long after the last exchange of a line: that one is not shown', async () => {
  const b = banc();
  b.lancer(`from machine import I2C
import time
i2c = I2C(1)
n = 0
while True:
    x = i2c.readfrom(0x76, 1) if n == 2 else time.sleep_ms(10); n += 1
`);
  await jusqua(b, 6);
  b.simulateur.continuer();
  await b.quand(() => b.simulateur.echanges.liste.length > 0);
  await attendre(100);
  b.simulateur.mettreEnPause();
  // Before the line, its last passage is over; before the condition, it is too.
  assert.deepEqual(lignesDes(await b.arret()), []);
});

test('the end of the program tells its last line: variables and exchanges', async () => {
  const b = banc();
  b.lancer(`${APPEL}x = i2c.readfrom(0x76, 1)[0] > 0\n`);
  await jusqua(b, 8);
  assert.equal(b.simulateur.bilan, null);
  b.simulateur.etape();
  await b.fin();
  const { bilan } = b.simulateur;
  assert.equal(b.simulateur.pas, null);
  assert.deepEqual([bilan.erreur, bilan.precedente, lignesDes(bilan)], [false, 8, [8]]);
  assert.equal(valeurs(bilan).x, 'True');
  assert.deepEqual(
    bilan.variables.filter((v) => v.change).map((v) => v.nom),
    ['x'],
  );
});

test('the end after « continuer »: the final variables', async () => {
  const b = banc();
  b.lancer('n = 0\nfor i in range(5):\n    n += i\nfini = n\n');
  await b.arret();
  b.simulateur.continuer();
  await b.fin();
  assert.deepEqual(valeurs(b.simulateur.bilan), { n: '10', i: '4', fini: '10' });
  assert.equal(b.simulateur.bilan.precedente, 4);
});

test('the end tells the globals, not what a function that is over had set', async () => {
  const b = banc();
  b.lancer(`n = 0
def g():
    for i in range(3):
        yield i
        n = 100 + i
for v in g():
    print(v)
`);
  await b.arret();
  b.simulateur.continuer();
  await b.fin();
  assert.deepEqual(valeurs(b.simulateur.bilan), { n: '0', v: '2' });
});

for (const [quoi, fin, erreur] of [
  ['an error', '1 / 0', true],
  ['sys.exit()', 'import sys; sys.exit()', false],
]) {
  test(`the end by ${quoi}, in a function: what was known then`, async () => {
    const b = banc();
    b.lancer(`from machine import I2C
i2c = I2C(1)
def f():
    global a
    a = 2
    i2c.writeto(0x76, b'\\xd0'); ${fin}
f()
`);
    await jusqua(b, 6);
    b.simulateur.etape();
    await b.quand(() => b.simulateur.fin !== null);
    const { bilan } = b.simulateur;
    assert.deepEqual([bilan.erreur, bilan.precedente, lignesDes(bilan)], [erreur, 6, [6]]);
    assert.equal(valeurs(bilan).a, '2');
  });
}

for (const [quoi, programme] of [
  ['', BOUCLE],
  [', by a program that cleans up', 'try:\n    while True:\n        pass\nfinally:\n    n = 1\n'],
]) {
  test(`« Arrêter » tells nothing of the end${quoi}`, async () => {
    const b = banc();
    b.lancer(programme);
    await b.arret();
    await b.etape();
    b.simulateur.arreter();
    await b.quand(() => b.simulateur.etat === 'pret');
    assert.equal(b.simulateur.bilan, null);
    assert.ok(!b.moteur.recus.some((m) => m.type === 'bilan'));
  });
}

test('a variable that has just changed is among the thirty', async () => {
  const b = banc();
  const noms = Array.from({ length: 40 }, (_, i) => `v${i}`);
  b.lancer(`${noms.join(' = ')} = 0
v35 = 7
pass
`);
  await b.arret();
  await b.etape();
  let pas = await b.etape();
  assert.deepEqual(
    pas.variables.map((v) => v.nom),
    [...noms.slice(0, 29), 'v35'],
  );
  assert.equal(pas.variables.at(-1).change, true);
  assert.equal(pas.total, 40);
  b.simulateur.etape();
  await b.fin();
  // Back to the first thirty: v29 has not changed.
  pas = b.simulateur.bilan;
  assert.deepEqual(
    pas.variables.map((v) => v.nom),
    noms.slice(0, 30),
  );
  assert.ok(pas.variables.every((v) => !v.change));
});

test('hundreds of variables: a step stays short', async () => {
  const b = banc();
  b.lancer(`d = {'v%d' % i: [i] * 8 for i in range(600)}
globals().update(d)
${'x = 1\n'.repeat(12)}v599 = 0
pass
`);
  await b.arret();
  await b.etape();
  await b.etape();
  const debut = performance.now();
  for (let i = 0; i < 11; i++) await b.etape();
  const duree = (performance.now() - debut) / 11;
  // About 30 on a laptop.
  assert.ok(duree < 200, `${duree} ms`);
});

const texteDesMessages = ({ messages }) =>
  messages.liste
    .map((m) => String.fromCharCode(...m.parties[0].octets))
    .join('')
    .replaceAll('\r', '');

test('the message of the line that has just run is there at each stop', async () => {
  const b = banc();
  b.lancer('for i in range(3):\n    print(".", end="")\n    print(i)\n');
  let pas = await b.arret();
  const attendus = { 2: '.', 3: '0\n' };
  let attendu = '';
  while (pas.ligne) {
    pas = await b.etape();
    attendu += attendus[pas.precedente] ?? '';
    if (attendu.endsWith('0\n')) attendus[3] = '1\n';
    // Time for the page to draw it: the program stands still.
    await attendre(20);
    assert.equal(texteDesMessages(b.simulateur), attendu, `before line ${pas.ligne}`);
    if (attendu.endsWith('1\n')) break;
  }
  assert.equal(attendu, '.0\n.1\n');
});

test('« continuer » over a loop that prints does not send a batch at each pass', async () => {
  const b = banc();
  b.lancer('for i in range(5000):\n    print(".", end="")\n');
  await b.arret();
  b.simulateur.continuer();
  assert.equal((await b.fin()).length, 5000);
  const lots = b.workers[0].recus.filter((m) => m.type === 'serie').length;
  assert.ok(lots < 500, `${lots} batches`);
});

test('a module that does not answer: every question of a line is there at the stop after it', async () => {
  const b = banc();
  b.lancer(`from jacdac import LightSensor, RgbRing
from time import sleep_ms
capteur = LightSensor()
anneau = RgbRing()
a = capteur.light_level()
sleep_ms(60); b = capteur.light_level()
sleep_ms(60); c = capteur.light_level()
anneau.fill((1, 2, 3))
d = 1
`);
  const muettes = () =>
    b.simulateur.echangesJacdac.liste.map(decrire).filter(({ etat }) => etat === 'personne').length;
  let pas = await b.arret();
  while (pas.ligne < 6) pas = await b.etape();
  assert.equal(muettes(), 0);
  b.simulateur.brancherJacdac('LightSensor1', false);
  // The library asks three times, then once: it waits no more for a module that is silent.
  for (const [ligne, attendues] of [
    [7, 3],
    [8, 4],
    [9, 4],
  ]) {
    pas = await b.etape();
    assert.equal(pas.ligne, ligne);
    await attendre(50);
    assert.equal(muettes(), attendues, `at the stop before line ${ligne}`);
  }
  // A write whose acknowledge is on its way at the stop has it.
  const derniere = b.simulateur.echangesJacdac.liste.at(-1);
  assert.deepEqual([derniere.genre, derniere.parties.length], ['ecriture', 2]);
  b.simulateur.arreter();
});

test('a module that the page answers for, set or unplugged at a stop: the next line has it', async () => {
  const b = banc();
  b.lancer(`from jacdac import Slider
from time import sleep_ms
c = Slider()
print('a', round(c.position()))
sleep_ms(60); print('b', round(c.position()))
sleep_ms(60); print('c', c.position())
`);
  let pas = await b.arret();
  while (pas.ligne < 5) pas = await b.etape();
  b.simulateur.regler('Slider1', 60);
  await b.etape();
  b.simulateur.brancherJacdac('Slider1', false);
  b.simulateur.continuer();
  const texte = (await b.fin()).replace(/^\[STeaMi\].*\n/m, '');
  assert.equal(texte, 'a 0\nb 60\nc nan\n');
});

test('a ring that the page answers for: at the stop after a line, what the line wrote', async () => {
  const b = banc();
  b.lancer(`from jacdac import RgbRing
anneau = RgbRing()
anneau.set_brightness(100)
anneau.fill((255, 0, 0))
anneau.fill((0, 255, 0)); anneau.fill((0, 0, 255))
d = 1
`);
  const premiere = () => {
    const [{ panneau }] = b.simulateur.jacdac.modules;
    return [...panneau.controles[0].valeur.slice(0, 3)];
  };
  let pas = await b.arret();
  while (pas.ligne < 5) pas = await b.etape();
  await attendre(50);
  assert.deepEqual(premiere(), [255, 0, 0]);
  pas = await b.etape();
  assert.equal(pas.ligne, 6);
  await attendre(50);
  assert.deepEqual(premiere(), [0, 0, 255]);
  b.simulateur.arreter();
});
