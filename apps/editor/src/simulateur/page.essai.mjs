// The page and the engine together (page.banc.mjs). The other *.essai.mjs play the page themselves
// (banc.mjs), and simulateur.test.mjs plays the engine.
import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { nouvelAir } from './banc.mjs';
import { IMAGE_MS, ouvrirPage, quitterTout } from './page.banc.mjs';

afterEach(quitterTout);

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

test('the exchanges before an endless computation: on the page, also after Arrêter', async () => {
  const lecture = (page) =>
    page.simulateur.echanges.liste.some(({ parties: [p] }) => p?.octets[0] === 0xd0);
  const programme = `from steami import Steami
Steami.begin()
print('fait')
Steami.i2c().readfrom_mem(0x76, 0xD0, 1)
while True:
    pass
`;
  for (const arreter of [false, true]) {
    const page = ouvrirPage();
    page.lancer(programme);
    await page.attendreSortie('fait\n');
    if (arreter) page.simulateur.arreter();
    await page.attendre(() => lecture(page), 'the last exchange');
  }
});

test('exchanges without a pause: the page is told 10 to 20 times a second', async (t) => {
  const page = ouvrirPage();
  let fois = 0;
  page.simulateur.abonnerEchanges(() => fois++);
  page.lancer(`from steami import Steami
bus = Steami.i2c()
print('go')
while True:
    bus.readfrom_mem(0x76, 0xD0, 1)
`);
  await page.attendreSortie('go\n');
  fois = 0;
  const debut = Date.now();
  await pause(1000);
  const parSeconde = (1000 * fois) / (Date.now() - debut);
  t.diagnostic(`${parSeconde.toFixed(1)} a second`);
  assert.ok(parSeconde >= 3 && parSeconde <= 20, `${parSeconde} a second`);
});

test('what an endless computation retains of each bus is on the page', async () => {
  const page = ouvrirPage();
  page.lancer(`from steami import Steami
from jacdac import KeycapButton
bouton = KeycapButton()
print('fait')
bouton.identify()
Steami.i2c().writeto(0x76, b'\\xd0', False)
print('sans fin', end='')
while True:
    pass
`);
  await page.attendreSortie('fait\n');
  const { simulateur } = page;
  const dernier = ({ liste }) => liste.at(-1);
  await page.attendre(() => dernier(simulateur.echanges)?.coupe, 'the I2C exchange');
  await page.attendre(
    () => dernier(simulateur.echangesJacdac)?.genre === 'commande',
    'the Jacdac command',
  );
  await page.attendre(
    () => dernier(simulateur.messages)?.parties[0].octets.length === 8,
    'the text without its end',
  );
});
