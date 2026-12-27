// The Jacdac journal in the real engine, with the real library and the modules of kit A.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { decrire } from '../bus/phrases.mjs';
import { marquage } from '../observation/marques.mjs';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';
import { FONDS_GARDES } from './journalJacdac.mjs';
import { ajouterLot } from './journalLots.mjs';

after(arreterTout);

const VIDE = { liste: [], oublies: 0 };
const garder = (lots) =>
  lots.reduce(
    (g, { fond, ...lot }) => ({
      jacdac: ajouterLot(g.jacdac, lot, 500),
      fond: fond ? ajouterLot(g.fond, fond, FONDS_GARDES) : g.fond,
    }),
    { jacdac: VIDE, fond: VIDE },
  );

// Runs a program, a line of it observed; gives what lancer() gives and what the page would keep.
async function observer(programme, { ligne = null, ...options } = {}) {
  const lots = [];
  const i2c = [];
  const serie = [];
  let demande = { programme };
  if (ligne) {
    const { source, ...observer } = marquage(programme, ligne);
    demande = { programme: source, observer };
  }
  const essai = await lancer(demande.programme, {
    ...options,
    observer: demande.observer,
    courrier: {
      echangesJacdac: (lot) => lots.push(lot),
      echanges: (lot) => i2c.push(lot),
      serie: (lot) => serie.push(lot),
    },
  });
  assert.equal(essai.fin, 'normale', essai.texte.slice(-800));
  const { jacdac, fond } = garder(lots);
  return { ...essai, lots, i2c, serie, ...jacdac, fond, dits: jacdac.liste.map(decrire) };
}

const genres = ({ liste }) => liste.map((e) => e.genre);
const trames = ({ fond }) => fond.oublies + fond.liste.length;

test('a reading of the light sensor: the value of the panel, with its module', async () => {
  const programme = `from jacdac import LightSensor
capteur = LightSensor()
print(round(capteur.light_level()))
`;
  // Its cursor is there once a program has named it.
  const { page, externes, kit } = await lancer(programme);
  kit.regler('LightSensor1', 60);
  const essai = await observer(programme, { ligne: 3, page, externes });
  assert.equal(essai.texte, '60\n');
  assert.deepEqual(genres(essai), ['lecture']);
  const [{ resume, phrase, acteurs }] = essai.dits;
  assert.equal(resume, '60 %');
  assert.match(phrase, /capteur de lumière .*Le module répond 60 %./);
  assert.match(acteurs, /^capteur de lumière [0-9a-f]{4} → carte$/);
  // After the 0.6 s that the bus takes to start, so far longer than a capture.
  assert.deepEqual(essai.liste[0].pendant, { ligne: 3, passage: 1 });
  assert.ok(trames(essai) >= 2, 'the call to the modules and their announces');
  assert.ok(essai.fond.liste.every((e) => !e.pendant));
});

test('fill() of the ring: writes with their acknowledge', async () => {
  const essai = await observer(`from jacdac import RgbRing
anneau = RgbRing()
anneau.fill((255, 0, 0))
`);
  const derniere = essai.liste.at(-1);
  assert.deepEqual([derniere.genre, derniere.parties.length], ['ecriture', 2]);
  assert.equal(essai.dits.at(-1).resume, '8 couleurs');
  assert.ok(essai.liste.filter((e) => e.genre === 'ecriture').length >= 3);
  assert.ok(essai.dits.every((d) => d.etat === 'normal'));
});

test('was_pressed() puts nothing on the line; without a call, the background alone', async () => {
  const essai = await observer(
    `from time import sleep_ms
from jacdac import KeycapButton
bouton = KeycapButton()
print(bouton.was_pressed())
sleep_ms(1500)
print(bouton.was_pressed())
`,
    { ligne: 4 },
  );
  assert.deepEqual(essai.liste, []);
  // The announces of the module and of the board, and the call of the start.
  assert.ok(trames(essai) >= 6, `${trames(essai)} frames`);
});

test('ten seconds without any call: the background grows, the list stays empty', async () => {
  const essai = await observer(`from time import sleep
import jacdac
jacdac.get_bus()
sleep(10)
`);
  assert.deepEqual(essai.liste, []);
  assert.ok(trames(essai) > 18, `${trames(essai)} frames`);
  assert.ok(essai.fond.liste.length <= FONDS_GARDES);
  assert.ok(essai.lots.length < 110, `${essai.lots.length} batches`);
});

test('a program without Jacdac gives nothing', async () => {
  const essai = await observer('from time import sleep_ms\nprint("a")\nsleep_ms(1200)\n');
  assert.deepEqual(essai.lots, []);
});

test('two calls in 50 ms: one reading on the line', async () => {
  const essai = await observer(`from jacdac import LightSensor
capteur = LightSensor()
capteur.light_level()
capteur.light_level()
`);
  assert.deepEqual(genres(essai), ['lecture']);
});

test('a command that ends the program is there, without a wait for its frame', async () => {
  const essai = await observer(
    `from jacdac import KeycapButton
bouton = KeycapButton()
bouton.identify()
`,
    { ligne: 3 },
  );
  assert.deepEqual(genres(essai), ['commande']);
  assert.deepEqual(essai.liste[0].pendant, { ligne: 3, passage: 1 });
});

// The questions as the library makes them, without its pace: 20 a second for a register.
const BRUT = `import jacdac
from machine import UART
from steami import Steami
Steami.i2c().readfrom_mem(0x76, 0xD0, 1)
print("avant")
bus = jacdac.get_bus()
capteur = jacdac.LightSensor()
capteur.light_level()
service = capteur._services[0]
question = jacdac.pack_frame(capteur._device.id, 1, service._index, 0x1101)
for i in range(10000):
    getattr(bus, "_port", bus)._uart.write(question)
`;

test('10 000 readings without a pause: the last 500, the other lists intact', async () => {
  const essai = await observer(BRUT);
  assert.equal(essai.liste.length, 500);
  assert.ok(essai.oublies >= 9500 && essai.oublies <= 9502, `${essai.oublies} forgotten`);
  assert.ok(essai.liste.every((e) => e.genre === 'lecture'));
  assert.equal(
    essai.i2c.reduce((n, lot) => n + lot.oublies, 0),
    0,
  );
  assert.ok(essai.i2c.flatMap((lot) => lot.liste).length > 0);
  assert.equal(essai.serie.flatMap((lot) => lot.liste).length, 1);
});

test('unplugged, a module does not answer: said while the program goes on', async () => {
  const banc = await lancerDansWorker(`from time import sleep
from jacdac import LightSensor
capteur = LightSensor()
capteur.light_level()
print("pret")
sleep(0.3)
capteur.light_level()
while True:
    sleep(1)
`);
  await banc.attendreTexte('pret');
  banc.kit.brancher('LightSensor1', false);
  const etats = () =>
    garder(banc.messages.filter((m) => m.type === 'echangesJacdac')).jacdac.liste.map(
      (e) => decrire(e).etat,
    );
  await banc.attendre(() => etats().length >= 4);
  await banc.arreter();
  assert.deepEqual(etats(), ['normal', 'personne', 'personne', 'personne']);
});

test('a module that talks while the board is being made: the program runs', async (t) => {
  // A slow computer: the time jumps at each of its first readings.
  const lire = performance.now.bind(performance);
  let retard = 0;
  const pret = () =>
    t.mock.method(performance, 'now', () => lire() + (retard = Math.min(retard + 40, 400)));
  const PROGRAMME = "from jacdac import MagnetSensor\naimant = MagnetSensor()\nprint('fini')\n";
  const { kit, page, externes } = await lancer(PROGRAMME);
  kit.regler('MagnetSensor1', 80);
  page.renouveler();
  const { fin, texte } = await lancer(PROGRAMME, { page, externes, pret });
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, 'fini\n');
});

for (const [nom, module, appel, genre] of [
  ['a reading', 'LightSensor', 'light_level', 'lecture'],
  ['a command, whose frame has just left', 'KeycapButton', 'identify', 'commande'],
]) {
  test(`${nom}, then an endless computation: on the page`, async () => {
    const banc = await lancerDansWorker(`from jacdac import ${module}
${module}().${appel}()
while True:
    pass
`);
    await banc.attendre((m) => m.type === 'echangesJacdac' && m.liste.at(-1)?.genre === genre);
    await banc.arreter();
  });
}
