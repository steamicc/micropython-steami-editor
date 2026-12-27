// The Jacdac modules of the simulated board, behind the real jacdac library: plugged for the
// kinds that the program names, set from the page, unplugged and plugged again; and the
// line of USART1, which reads back what the board writes.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';
import { messageNonSimule } from './nonSimules.mjs';

after(arreterTout);

const pause = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));

// Runs a program in the real worker; gestes(banc) is what the student does once it has
// printed "pret". Gives what it printed after "pret".
async function jouer(programme, gestes) {
  const banc = await lancerDansWorker(programme);
  await banc.attendreTexte('pret\n');
  await gestes(banc);
  const { raison } = await banc.attendreFin();
  await banc.arreter();
  assert.equal(raison, 'normale', banc.texte);
  return banc.texte.split('pret\n')[1];
}

test('the loopback of the line: UART(1) at 9600 reads back what it writes', async () => {
  const { fin, texte } = await lancer(`from time import sleep_ms
from machine import UART
uart = UART(1, 9600, timeout=100)
print(uart.read(), uart.any())
uart.write(b'STeaMi')
sleep_ms(20)
print('Relu :', uart.read())
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, "None 0\nRelu : b'STeaMi'\n");
});

test('another UART is not simulated', async () => {
  const { fin, texte } = await lancer('from machine import UART\nUART(2, 9600)\n');
  assert.equal(fin, 'erreur');
  assert.match(texte, /OSError: La fonction UART n’est pas encore simulée\n$/);
});

test('devices() lists the six modules of kit A, as on the board', async () => {
  const { fin, texte } = await lancer('import jacdac\nfor d in jacdac.devices(): pass\n');
  assert.equal(fin, 'normale', texte);
  const noms = texte
    .trim()
    .split('\n')
    .map((l) => l.split(' ').slice(1).join(' '));
  assert.deepEqual(noms, [
    'Keycap Button',
    '? 10fa29c9 1473a263',
    'Slider',
    'Light Sensor',
    'Magnet Sensor',
    '? 1609d4f0',
  ]);
});

test('a slider read as the page sets it, presses counted, a ring lit', async () => {
  const sortie = await jouer(
    `from time import sleep_ms
from jacdac import KeycapButton, RgbRing, Slider
curseur = Slider()
bouton = KeycapButton()
anneau = RgbRing()
print(round(curseur.position()), anneau.num_pixels())
anneau.fill((255, 0, 0))
bouton.get_presses()  # bound: it listens from now on
print('pret')
while round(curseur.position()) != 40:
    sleep_ms(20)
print('curseur', round(curseur.position()))
sleep_ms(1000)
print('appuis', bouton.get_presses())
`,
    async ({ kit }) => {
      kit.regler('Slider1', 40);
      await pause(200);
      for (let i = 0; i < 3; i++) {
        kit.appuyer('KeycapButton1');
        await pause(30);
        kit.relacher('KeycapButton1');
        await pause(30);
      }
    },
  );
  assert.equal(sortie, 'curseur 40\nappuis 3\n');
});

test('the ring shows what the program sends, at its brightness', async () => {
  const banc = await lancerDansWorker(`from time import sleep_ms
from jacdac import RgbRing
anneau = RgbRing()
anneau.set_brightness(50)
anneau.set_pixel(2, (0, 255, 0))
anneau.show()
print('pret')
sleep_ms(5000)
`);
  await banc.attendreTexte('pret\n');
  // Shown an image later at most.
  await banc.attendre(() => banc.kit.modules()[0].anneau.pixels.some(Boolean));
  const [module] = banc.kit.modules();
  assert.equal(module.nom, 'RGB Ring');
  assert.deepEqual(module.anneau.pixels.slice(3, 9), [0, 0, 0, 0, 255, 0]);
  assert.equal(module.anneau.luminosite, 128);
  await banc.arreter();
});

test('unplugged, a module is missing (J01); plugged again, it answers', async () => {
  const sortie = await jouer(
    `from time import sleep_ms
from jacdac import Slider
curseur = Slider()
curseur.position()
print('pret')
while curseur.is_connected():
    sleep_ms(50)
print('parti', curseur.position())
while not curseur.is_connected():
    sleep_ms(50)
print('revenu', curseur.position())
`,
    async ({ kit }) => {
      kit.regler('Slider1', 100);
      kit.brancher('Slider1', false);
      await pause(3000);
      kit.brancher('Slider1', true);
    },
  );
  assert.equal(
    sortie,
    '[STeaMi] Slider: not on the Jacdac bus (J01)\nparti nan\nrevenu 99.61089\n',
  );
});

test('identify() makes the module blink in the page', async () => {
  const banc = await lancerDansWorker(`from jacdac import Slider
Slider().identify()
print('pret')
`);
  await banc.attendreTexte('pret\n');
  assert.deepEqual(banc.kit.modules(), [
    { cle: 'Slider1', nom: 'Slider', branche: true, identifie: true, anneau: null },
  ]);
  await banc.arreter();
});

test('GPIOB_MODER: the pin of the Jacdac line only, as the library drives it', async () => {
  const { fin, texte } = await lancer(`from machine import mem32
mem32[0x48000400] ^= 0x3000
print(hex(mem32[0x48000400]))
mem32[0x48000400] ^= 0x3000
print(mem32[0x48000400])
mem32[0x48000400] ^= 1
`);
  assert.equal(fin, 'erreur');
  assert.match(texte, /^0x3000\n0\n/);
  assert.ok(texte.includes(messageNonSimule('mem32')), texte);
});
