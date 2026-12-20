// The ISM330DL of the simulated board behind the real driver of the library: the settings
// of the panel (tangage, roulis, secousse, chute) as the classes of steami read them.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, lancerDansWorker } from './banc.mjs';

after(arreterTout);

// Runs a program that prints "pret", then reads a line at each "lire" that the test sends
// by pressing A. gestes(page, lire) plays the board; lire() gives the next line.
async function jouer(programme, gestes) {
  const banc = await lancerDansWorker(programme);
  await banc.attendreTexte('pret\n');
  let vues = 0;
  async function lire() {
    banc.page.appuyer('A');
    const ligne = await new Promise((resoudre, rejeter) => {
      const debut = Date.now();
      const regarder = () => {
        const lignes = banc.texte
          .split('pret\n')[1]
          .split('\n')
          .filter((l) => !l.startsWith('[STeaMi]'));
        if (lignes.length - 1 > vues) resoudre(lignes[vues]);
        else if (Date.now() - debut > 5000) rejeter(new Error(banc.texte));
        else setTimeout(regarder, 10);
      };
      regarder();
    });
    vues += 1;
    banc.page.relacher('A');
    await new Promise((resoudre) => setTimeout(resoudre, 50));
    return ligne;
  }
  try {
    await gestes(banc.page, lire);
  } finally {
    await banc.arreter();
  }
}

// One line a press of A: what the program prints from mesure().
const boucle = (avant, mesure) => `
from steami import Buttons
from time import sleep_ms
${avant}
boutons = Buttons()
print('pret')
while True:
    while not boutons.is_pressed('A'):
        sleep_ms(5)
    print(${mesure})
    while boutons.is_pressed('A'):
        sleep_ms(5)
`;

test('the accelerometer reads the attitude, as orientation() names it', async () => {
  const programme = boucle(
    'from steami import Accelerometer\na = Accelerometer()',
    "a.orientation(), ' '.join('%.2f' % v for v in a.read())",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), 'SCREEN_UP 0.00 0.00 -1.00');
    page.regler('tangage', 180);
    assert.equal(await lire(), 'SCREEN_DOWN 0.00 0.00 1.00');
    page.regler('tangage', 90);
    assert.equal(await lire(), 'TOP_EDGE_DOWN 1.00 0.00 0.00');
    page.regler('tangage', -90);
    assert.equal(await lire(), 'BOTTOM_EDGE_DOWN -1.00 0.00 0.00');
    page.regler('tangage', 0);
    page.regler('roulis', 90);
    assert.equal(await lire(), 'RIGHT_EDGE_DOWN 0.00 1.00 0.00');
    page.regler('roulis', -60);
    assert.equal(await lire(), 'LEFT_EDGE_DOWN 0.00 -0.87 -0.50');
    page.regler('roulis', -30);
    assert.equal(await lire(), 'SCREEN_UP 0.00 -0.50 -0.87', 'z still under -0.75 g');
    page.regler('roulis', 0);
    page.regler('tangage', 45);
    assert.equal(await lire(), 'MOVING 0.71 0.00 -0.71');
  });
});

test('a shake goes over 2 g and a fall under 0.3 g, for a second', async () => {
  const programme = boucle(
    'from steami import Accelerometer\na = Accelerometer()',
    'a.is_shaken(), a.is_falling()',
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), 'False False');
    page.declencher('secousse');
    assert.equal(await lire(), 'True False');
    await new Promise((resoudre) => setTimeout(resoudre, 1000));
    assert.equal(await lire(), 'False False');
    page.declencher('chute');
    assert.equal(await lire(), 'False True');
  });
});

test('the gyroscope reads the board turning, then still', async () => {
  const programme = boucle(
    'from steami import Gyroscope\ng = Gyroscope()',
    "' '.join('%d' % ((v > 5) - (v < -5)) for v in g.read())",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0 0 0');
    page.regler('tangage', 20);
    assert.equal(await lire(), '0 1 0', 'the top edge goes down: about R');
    await new Promise((resoudre) => setTimeout(resoudre, 200));
    page.regler('roulis', 20);
    assert.equal(await lire(), '-1 0 0', 'the right edge goes down: about T');
    await new Promise((resoudre) => setTimeout(resoudre, 200));
    assert.equal(await lire(), '0 0 0');
  });
});

test('the driver alone stays at ±2 g, and wakes up after power_off()', async () => {
  const programme = boucle(
    "from ism330dl import ISM330DL\nfrom machine import I2C\nimu = ISM330DL(I2C('I2CINT'))",
    "' '.join('%.2f' % v for v in imu.acceleration_g()), imu.power_off()",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0.00 0.00 -1.00 None');
    page.declencher('secousse');
    const [x, y] = (await lire()).split(' ').map(Number);
    assert.equal(Math.abs(x), 2, 'saturated at 2 g');
    assert.ok(Math.abs(y) > 1.5);
  });
});
