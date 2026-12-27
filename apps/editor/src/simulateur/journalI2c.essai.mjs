// The I2C journal in the real engine, with the drivers of the library.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { decrire } from '../bus/phrases.mjs';
import { marquage } from '../observation/marques.mjs';
import { arreterTout, creerHorlogeSimulee, lancer, lancerDansWorker } from './banc.mjs';
import { marquerPlages } from './journalI2c.mjs';

afterEach(arreterTout);

// Runs a program; gives what lancer() gives, the batches and their exchanges.
async function observer(programme, { surLot, ...options } = {}) {
  const lots = [];
  const essai = await lancer(programme, {
    ...options,
    courrier: {
      echanges(lot) {
        lots.push(lot);
        surLot?.();
      },
    },
  });
  return { ...essai, lots, echanges: () => lots.flatMap((lot) => lot.liste) };
}

const BME280 = 0x76;
const partiesDe = (echange) =>
  echange.parties.map(({ adresse, sens, octets }) => ({ adresse, sens, octets }));
const vide = ({ parties, balayage }) => parties.length === 0 && !balayage;

test('a measure of the BME280: it is started, then read in one exchange', async () => {
  const { fin, texte, moteur, lots, echanges } = await observer(`from steami import Temperature
capteur = Temperature()
capteur.read()
`);
  assert.equal(fin, 'normale', texte);
  const avant = echanges().length;
  assert.equal(moteur.commander('capteur.read()').fin, 'normale', texte);
  const second = lots.flatMap((lot) => lot.liste).slice(avant);
  assert.ok(!second.some(vide), 'no empty exchange');
  assert.ok(second.every((e) => e.origine === 'simule' && e.bus === 'I2CINT' && !e.coupe));

  const lance = second.findIndex(({ parties: [p] }) => {
    const [registre, valeur] = p.octets;
    return p.adresse === BME280 && p.sens === 'ecriture' && registre === 0xf4 && (valeur & 3) === 1;
  });
  assert.ok(lance >= 0, JSON.stringify(second));
  const lu = second.slice(lance).find(({ parties: [p] }) => p.octets[0] === 0xf7);
  assert.deepEqual(partiesDe(lu)[0], { adresse: BME280, sens: 'ecriture', octets: [0xf7] });
  assert.equal(lu.parties.length, 2);
  assert.equal(lu.parties[1].sens, 'lecture');
  assert.equal(lu.parties[1].octets.length, 8);
});

test('a scan gives the same list, and one line in the journal', async () => {
  const { fin, texte, echanges } = await observer(`from steami import Steami
print(Steami.i2c().scan())
`);
  assert.equal(fin, 'normale', texte);
  const liste = JSON.parse(texte.trim().split('\n').at(-1));
  assert.deepEqual(liste, [0x1e, 0x20, 0x29, 0x3b, 0x55, 0x6b, 0x76]);
  const balayages = echanges().filter((e) => e.balayage);
  assert.equal(balayages.length, 1, JSON.stringify(echanges()));
  assert.deepEqual(balayages[0].balayage, liste);
});

test('a missing device raises the same error, and is in the journal', async () => {
  const { fin, texte, echanges } = await observer(`from steami import Steami
try:
    Steami.i2c().readfrom_mem(0x77, 0xD0, 1)
except OSError as erreur:
    print(repr(erreur))
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(texte.trim().split('\n').at(-1), 'OSError(19,)');
  const absents = echanges().filter((e) => e.parties[0]?.adresse === 0x77);
  assert.deepEqual(
    absents.map((e) => [e.coupe, e.parties]),
    [[false, [{ adresse: 0x77, sens: 'ecriture', octets: [], accuses: [false] }]]],
  );
});

test('a program that reads without a pause: batches of the last 500', async () => {
  let debut = null;
  let page = null;
  const { lots } = await observer(
    `from steami import Steami
bus = Steami.i2c()
while True:
    bus.readfrom_mem(0x76, 0xD0, 1)
`,
    {
      preparer: (laPage) => (page = laPage),
      // As « Arrêter », after a second of exchanges.
      surLot() {
        debut ??= Date.now();
        if (Date.now() - debut >= 900) page.interrompre();
      },
    },
  );
  assert.ok(lots.length <= 15, `${lots.length} batches`);
  assert.ok(lots.every((lot) => lot.liste.length <= 500));
  assert.ok(lots.reduce((n, lot) => n + lot.oublies, 0) > 0);
});

test('a timer that reads during a long wait: about one batch per 100 ms, nothing lost', async (t) => {
  const debut = Date.now();
  const { fin, texte, lots, echanges } = await observer(`from machine import Timer
from time import sleep
from steami import Steami
bus = Steami.i2c()
n = 0
def lire(_):
    global n
    n += 1
    bus.readfrom_mem(0x76, 0xF3, 1)
Timer(period=2, callback=lire)
sleep(1)
print(n)
`);
  const duree = Date.now() - debut;
  assert.equal(fin, 'normale', texte);
  const appels = Number(texte.trim().split('\n').at(-1));
  assert.ok(appels > 100, `${appels} calls`);
  t.diagnostic(`${lots.length} batches, ${appels} readings in ${duree} ms`);
  // The first one, then one per period, and the last one.
  assert.ok(lots.length <= duree / 100 + 2, `${lots.length} batches in ${duree} ms`);
  const lues = echanges().filter((e) => e.parties[0]?.octets[0] === 0xf3);
  assert.equal(lues.length + lots.reduce((n, lot) => n + lot.oublies, 0), appels);
});

test('what the program did before a long wait does not wait for its end', async () => {
  let recu = null;
  const { fin, texte } = await observer(
    `from steami import Steami
from time import sleep
bus = Steami.i2c()
bus.readfrom_mem(0x76, 0xF3, 1)
sleep(1)
`,
    { surLot: () => (recu ??= Date.now()) },
  );
  assert.equal(fin, 'normale', texte);
  assert.ok(Date.now() - recu >= 700, `${Date.now() - recu} ms before the end`);
});

test('writings without any stop: exchanges of 16 parts, cut', async () => {
  const { fin, texte, echanges } = await observer(`from steami import Steami
bus = Steami.i2c()
for i in range(100):
    bus.writeto(0x76, b'\\xd0', False)
`);
  assert.equal(fin, 'normale', texte);
  const coupes = echanges().filter((e) => e.coupe);
  assert.ok(echanges().every((e) => e.parties.length <= 16));
  assert.equal(
    coupes.reduce((n, e) => n + e.parties.length, 0),
    100,
  );
  assert.equal(coupes.length, 7);
});

test('two addresses in one exchange: each byte is told with its chip', async () => {
  const { fin, texte, echanges } = await observer(`from steami import Steami
bus = Steami.i2c()
bus.writeto(0x76, b'\\xf7', False)
bus.readfrom_mem(0x20, 0x09, 1)
`);
  assert.equal(fin, 'normale', texte);
  const echange = echanges().at(-1);
  assert.deepEqual(
    partiesDe(echange).map(({ adresse, sens }) => [adresse, sens]),
    [
      [BME280, 'ecriture'],
      [0x20, 'ecriture'],
      [0x20, 'lecture'],
    ],
  );
  assert.equal(
    decrire(echange).phrase,
    'La carte écrit 0xF7 dans le BME280 (0x76), puis écrit 0x09 dans le MCP23009E (0x20), puis lit 1 octet dans le MCP23009E (0x20).',
  );
});

// The line observed, as the page sends it: main.py marked (simulateur.mjs).
const observerLigne = (source, ligne, autres = [], options = {}) => {
  const principal = { nom: 'main.py', contenu: source };
  const { source: contenu, ...pourLeMoteur } = marquage(source, ligne, [principal, ...autres]);
  return observer([{ ...principal, contenu }, ...autres], { observer: pourLeMoteur, ...options });
};
const passages = (echanges) =>
  echanges.map(({ parties, pendant }) => [parties[0].adresse, pendant ?? null]);
const LECTURE = 'bus.readfrom_mem(0x76, 0xD0, 1)';
const AUTRE = 'bus.readfrom_mem(0x20, 0x09, 1)';
const PRESENT = 'try:\n    _steami_pt\n    print(True)\nexcept NameError:\n    print(False)\n';

test('the exchanges of the observed line tell it, with its passage, the others do not', async () => {
  const { fin, texte, echanges } = await observerLigne(
    `from steami import Steami; bus = Steami.i2c()
for i in range(2):
    ${LECTURE}
    ${AUTRE}
`,
    3,
  );
  assert.equal(fin, 'normale', texte);
  const lus = passages(echanges()).filter((_, i) => echanges()[i].parties.length > 1);
  assert.deepEqual(lus.slice(-4), [
    [BME280, { ligne: 3, passage: 1 }],
    [0x20, null],
    [BME280, { ligne: 3, passage: 2 }],
    [0x20, null],
  ]);
});

test('without an observation, builtins has no name of the mark', async () => {
  const sans = await observer(PRESENT);
  assert.equal(sans.texte.trim(), 'False', sans.texte);
  const avec = await observerLigne(PRESENT, 3);
  assert.equal(avec.texte.trim(), 'True', avec.texte);
});

test('a line left by return: its mark does not go on for long', async () => {
  const { fin, texte, echanges } = await observerLigne(
    `from steami import Steami; from time import sleep
bus = Steami.i2c()
def lire():
    return ${LECTURE}
lire()
sleep(0.2)
${AUTRE}
`,
    4,
  );
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(passages(echanges()).slice(-2), [
    [BME280, { ligne: 4, passage: 1 }],
    [0x20, null],
  ]);
});

test('a line that fails: what the console runs afterwards is not of it', async () => {
  const { fin, moteur, echanges } = await observerLigne(
    `from steami import Steami; bus = Steami.i2c()
bus.readfrom_mem(0x77, 0xD0, 1)
`,
    2,
  );
  assert.equal(fin, 'erreur');
  assert.deepEqual(passages(echanges()).at(-1), [0x77, { ligne: 2, passage: 1 }]);
  moteur.commander(AUTRE);
  assert.deepEqual(passages(echanges()).at(-1), [0x20, null]);
});

test('a line whose error the program catches: its mark does not go on for long', async () => {
  const { fin, texte, echanges } = await observerLigne(
    `from steami import Steami; from time import sleep
bus = Steami.i2c()
try:
    bus.readfrom_mem(0x77, 0xD0, 1)
except OSError:
    pass
sleep(0.2)
${AUTRE}
`,
    4,
  );
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(passages(echanges()).slice(-2), [
    [0x77, { ligne: 4, passage: 1 }],
    [0x20, null],
  ]);
});

// What the page keeps: the exchanges of the batches, with the lines that their ends tell.
const gardes = (lots) =>
  lots.reduce((liste, lot) => marquerPlages(liste.concat(lot.liste), 0, lot.plages), []);

test('a line longer than the limit: all of it, when its end comes, in both passages', async () => {
  const { fin, texte, lots } = await observerLigne(
    `from steami import Distance
d = Distance()
for i in range(2):
    v = d.read()
`,
    4,
  );
  assert.equal(fin, 'normale', texte);
  const mesures = gardes(lots).filter(({ parties }) =>
    parties.some((p) => p.sens === 'lecture' && p.octets.length === 17),
  );
  assert.deepEqual(
    mesures.map(({ pendant }) => pendant),
    [
      { ligne: 4, passage: 1 },
      { ligne: 4, passage: 2 },
    ],
  );
  // Not even while the line runs: the page would say it, then take it back, at each turn.
  assert.ok(
    lots.every((lot) => !lot.sansFin),
    JSON.stringify(lots.map((lot) => lot.sansFin)),
  );
});

const sansFin = (lots) => lots.some((lot) => lot.sansFin);

test('an uncaught error on the observed line: its end is not missed', async () => {
  const { fin, lots } = await observerLigne(
    `from steami import Steami; bus = Steami.i2c()
bus.readfrom_mem(0x77, 0xD0, 1)
`,
    2,
  );
  assert.equal(fin, 'erreur');
  assert.ok(!sansFin(lots));
});

test('a caught error on the observed line, then an uncaught one later: the end was missed', async () => {
  const { fin, lots } = await observerLigne(
    `from steami import Steami; bus = Steami.i2c()
try:
    bus.readfrom_mem(0x77, 0xD0, 1)
except OSError:
    pass
bus.readfrom_mem(0x77, 0xD0, 1)
`,
    3,
  );
  assert.equal(fin, 'erreur');
  assert.ok(sansFin(lots));
});

test('an error on the observed line, with code that runs after it: cautious', async () => {
  const { fin, lots } = await observerLigne(
    `from steami import Steami; bus = Steami.i2c()
try:
    bus.readfrom_mem(0x77, 0xD0, 1)
finally:
    bus.readfrom_mem(0x20, 0x09, 1)
`,
    3,
  );
  assert.equal(fin, 'erreur');
  assert.ok(sansFin(lots));
});

test('asyncio.gather: another task runs before the error comes up, cautious', async () => {
  const { fin, texte, lots } = await observerLigne(
    `import asyncio; from steami import Steami; bus = Steami.i2c()
async def casse():
    bus.readfrom_mem(0x77, 0xD0, 1)
async def autre():
    bus.readfrom_mem(0x20, 0x09, 1)
async def principal():
    await asyncio.gather(casse(), autre())
asyncio.run(principal())
`,
    8,
  );
  assert.equal(fin, 'erreur', texte);
  assert.ok(sansFin(lots));
});

test('a finally in another file of the project: cautious', async () => {
  const outils = `def faire(bus):
    try:
        bus.readfrom_mem(0x77, 0xD0, 1)
    finally:
        bus.readfrom_mem(0x20, 0x09, 1)
`;
  const { fin, texte, lots } = await observerLigne(
    `from steami import Steami; import outils
outils.faire(Steami.i2c())
`,
    2,
    [{ nom: 'outils.py', contenu: outils }],
  );
  assert.equal(fin, 'erreur', texte);
  assert.ok(sansFin(lots));
});

test('a line left by return: an uncaught error on it misses no end, a normal return does', async () => {
  const programme = (adresse) => `from steami import Steami; bus = Steami.i2c()
def lire():
    return bus.readfrom_mem(${adresse}, 0xD0, 1)
lire()
`;
  const echec = await observerLigne(programme('0x77'), 3);
  assert.equal(echec.fin, 'erreur', echec.texte);
  // It may have been announced while the line ran.
  assert.equal(dernierSansFin(echec.lots), false);
  const normal = await observerLigne(programme('0x76'), 3);
  assert.equal(normal.fin, 'normale', normal.texte);
  assert.ok(sansFin(normal.lots));
});

// The last value of sansFin that the page was told.
const dernierSansFin = (lots) => lots.findLast((lot) => 'sansFin' in lot)?.sansFin ?? false;

test('a line left by return, then an endless loop: said from the first batch', async () => {
  let page = null;
  let debut = null;
  const principal = `from steami import Steami; from time import sleep_ms; bus = Steami.i2c()
def lire():
    return bus.readfrom_mem(0x76, 0xD0, 1)
def f():
    lire()
f()
while True:
    bus.readfrom_mem(0x20, 0x09, 1)
    sleep_ms(20)
`;
  const { source, ...pourLeMoteur } = marquage(principal, 3);
  const { lots } = await observer(source, {
    observer: pourLeMoteur,
    preparer: (laPage) => (page = laPage),
    surLot() {
      debut ??= Date.now();
      if (Date.now() - debut >= 500) page.interrompre();
    },
  });
  assert.ok(lots.length > 2, `${lots.length} batches`);
  assert.equal(lots[0].sansFin, true);
  assert.equal(dernierSansFin(lots), true);
});

test('a failing return, sent before its error: taken back', async () => {
  const { fin, texte, lots } = await observerLigne(
    `from steami import Steami; from time import sleep_ms; bus = Steami.i2c()
def lire():
    return (sleep_ms(200), bus.readfrom_mem(0x77, 0xD0, 1))
lire()
`,
    3,
  );
  assert.equal(fin, 'erreur', texte);
  assert.ok(
    lots.some((lot) => lot.sansFin === true),
    'announced while the line runs',
  );
  assert.equal(dernierSansFin(lots), false);
});

// The values that the batches told, the last one last.
const valeurs = (lots) => lots.flatMap((lot) => (lot.valeur ? [lot.valeur] : []));

test('the value that the observed line put in its variable, with its passage', async () => {
  const { fin, texte, lots } = await observerLigne('for i in range(3):\n    v = i * 2\n', 2);
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(valeurs(lots).at(-1), { ligne: 2, passage: 3, textes: ['4'] });
});

test('a line that fails gives no value, and the error of the program is that of before', async () => {
  const source = 'v = 1 / 0\n';
  const sans = await observer(source);
  const avec = await observerLigne(source, 1);
  assert.equal(avec.fin, 'erreur');
  assert.equal(avec.texte, sans.texte);
  assert.deepEqual(valeurs(avec.lots), []);
});

test('a local variable is read', async () => {
  const { fin, texte, lots } = await observerLigne('def f():\n    x = 1\n    return x\nf()\n', 2);
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(valeurs(lots).at(-1).textes, ['1']);
});

test('a line without any variable: no value', async () => {
  const principal = "print('a')\n";
  assert.deepEqual(marquage(principal, 1).noms, []);
  const { fin, texte, lots } = await observerLigne(principal, 1);
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(valeurs(lots), []);
});

test('None is a value, several names keep their order', async () => {
  const seul = await observerLigne('v = None\n', 1);
  assert.deepEqual(valeurs(seul.lots).at(-1).textes, ['None']);
  const plusieurs = await observerLigne("a, b, c, d = None, 'x', 2.5, False\n", 1);
  assert.deepEqual(valeurs(plusieurs.lots).at(-1).textes, ['None', "'x'", '2.5', 'False']);
});

test('the observation runs no code of the value and adds no name to the program', async () => {
  const { fin, texte, lots } = await observerLigne(
    `class Robot:
    def __repr__(self):
        print('called')
        return 'x'
r = Robot()
print([n for n in ('_texte', '_un') if n in globals()])
`,
    5,
  );
  assert.equal(fin, 'normale', texte);
  assert.equal(texte.trim(), '[]');
  assert.deepEqual(valeurs(lots).at(-1).textes, ['<Robot>']);
});

test('the marks raise nothing with the memory locked, even with four values', async () => {
  const { fin, texte, lots } = await observerLigne(
    `import micropython
def f():
    micropython.heap_lock()
    try:
        a = b = c = d = 'abc'
        r = 'passed'
    except MemoryError:
        r = 'raised'
    micropython.heap_unlock()
    print(r)
f()
`,
    5,
  );
  assert.equal(fin, 'normale', texte);
  assert.equal(texte.trim(), 'passed');
  // Nothing to write them with.
  assert.deepEqual(valeurs(lots), []);
});

test('a value reaches the page before a long computation ends', async () => {
  const ordre = [];
  const source = `v = 7
for i in range(300000):
    pass
print('end')
`;
  const principal = { nom: 'main.py', contenu: source };
  const { source: contenu, ...observer } = marquage(source, 1);
  const { fin, texte } = await lancer([{ ...principal, contenu }], {
    observer,
    courrier: {
      sortie: (recu) => ordre.push(recu),
      echanges: (lot) => lot.valeur && ordre.push(lot.valeur),
    },
  });
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(ordre[0], { ligne: 1, passage: 1, textes: ['7'] });
});

test('a value whose passage is not known is not sent', async () => {
  const { fin, texte, lots } = await observerLigne(
    `import micropython
def f():
    micropython.heap_lock()
    v = micropython.heap_unlock()
f()
`,
    4,
  );
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(valeurs(lots), []);
});

test('a line entered again before its end: only the exit that follows an entry tells', async () => {
  const source = `def f(n):
    r = 5 if n == 0 else 100 + f(n - 1)
    return r
f(1)
`;
  const { fin, texte, lots } = await observerLigne(source, 2);
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(valeurs(lots), [{ ligne: 2, passage: 2, textes: ['5'] }]);
});

// In its worker, a program that never gives the hand back once it has made its last exchange.
const SONDE = `from steami import Steami
Steami.begin()
bus = Steami.i2c()
for i in range(100):
    bus.writeto(0x20, b'\\x09')
bus.readfrom_mem(0x76, 0xD0, 1)
print('fait')
`;
for (const [nom, suite] of [
  ['computes', 'while True:\n    pass\n'],
  ['prints', 'while True:\n    print(1)\n'],
  ['computes in one instruction', 'sum(range(10**9))\n'],
]) {
  test(`the last exchange of a burst, then a program that ${nom}: soon on the page`, async (t) => {
    const essai = await lancerDansWorker(SONDE + suite);
    await essai.attendreTexte('fait');
    const debut = Date.now();
    const derniere = ({ parties: [p] }) => p?.adresse === BME280 && p.octets[0] === 0xd0;
    await essai.attendre((m) => m.type === 'echanges' && m.liste.some(derniere));
    t.diagnostic(`${Date.now() - debut} ms`);
    // 200 ms, and a busy machine.
    assert.ok(Date.now() - debut < 1000, `${Date.now() - debut} ms`);
    const lues = essai.messages.filter((m) => m.type === 'echanges').flatMap((m) => m.liste);
    assert.equal(lues.filter(({ parties: [p] }) => p?.octets[0] === 0x09).length, 100);
  });
}

test('two asyncio tasks on the same line: each value with its own passage', async () => {
  const { fin, texte, lots } = await observerLigne(
    `import asyncio
async def attendre(ms, v):
    await asyncio.sleep_ms(ms)
    return v
async def tache(ms, nom):
    v = await attendre(ms, nom)
    print(nom)
async def principal():
    await asyncio.gather(tache(300, 'a'), tache(600, 'b'))
asyncio.run(principal())
`,
    6,
    [],
    { temps: creerHorlogeSimulee() },
  );
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(valeurs(lots), [
    { ligne: 6, passage: 1, textes: ["'a'"] },
    { ligne: 6, passage: 2, textes: ["'b'"] },
  ]);
});

for (const [nom, autres] of [
  ['25 tasks cancelled meanwhile', 'delais()'],
  ['25 other tasks in it', '*[releve(1000 + i) for i in range(25)]'],
]) {
  test(`a task that stays in the line, with ${nom}: its value is told`, async () => {
    const { fin, texte, lots } = await observerLigne(
      `import asyncio
async def mesurer(ms):
    await asyncio.sleep_ms(ms)
    return ms
async def releve(ms):
    v = await mesurer(ms)
async def delais():
    for i in range(25):
        try:
            await asyncio.wait_for_ms(releve(500), 20)
        except asyncio.TimeoutError:
            pass
async def principal():
    await asyncio.gather(releve(3000), ${autres})
asyncio.run(principal())
`,
      6,
      [],
      { temps: creerHorlogeSimulee() },
    );
    assert.equal(fin, 'normale', texte);
    assert.deepEqual(valeurs(lots).at(-1), { ligne: 6, passage: 1, textes: ['3000'] });
  });
}

test('a value set just after a sending, then an endless computation: soon on the page', async () => {
  const source = `from time import sleep_ms
for v in (1, 2, 3):
    w = v
    sleep_ms(20)
while True:
    pass
`;
  const { source: contenu, ...observer } = marquage(source, 3);
  const essai = await lancerDansWorker(contenu, { observer });
  await essai.attendre((m) => m.valeur?.textes[0] === '3');
});

test('an exchange without its stop, then an endless computation: on the page, as cut', async () => {
  const essai = await lancerDansWorker(`from steami import Steami
Steami.i2c().writeto(0x76, b'\\xd0', False)
while True:
    pass
`);
  const { ouverts } = await essai.attendre((m) => m.type === 'echanges' && m.ouverts?.I2CINT);
  assert.equal(ouverts.I2CINT.coupe, true);
  assert.deepEqual(partiesDe(ouverts.I2CINT), [
    { adresse: BME280, sens: 'ecriture', octets: [0xd0] },
  ]);
});
