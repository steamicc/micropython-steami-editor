// The LIS2MDL of the simulated board behind the real driver of the library: the settings
// of the panel (cap, tangage, roulis, aimant, tourner) as Compass and Magnetometer read them.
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

test('the compass reads the direction of the panel, flat or tilted', async () => {
  const programme = boucle(
    'from steami import Compass\nc = Compass()',
    "'%d %d %s' % (round(c.heading()) % 360, round(c.heading_tilt_compensated()) % 360, c.direction())",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0 0 N');
    page.regler('cap', 90);
    assert.equal(await lire(), '90 90 E');
    page.regler('cap', 225);
    assert.equal(await lire(), '225 225 SW');
    page.regler('tangage', 30);
    page.regler('roulis', -20);
    const [, compense] = (await lire()).split(' ');
    assert.equal(Number(compense), 225, 'tilt-compensated heading');
  });
});

test('the magnetometer reads the field of the Earth, and of a magnet near the board', async () => {
  const programme = boucle(
    'from steami import Magnetometer\nm = Magnetometer()',
    "' '.join('%.0f' % v for v in m.read()), '%.0f' % m.strength()",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0 20 43 47');
    page.regler('aimant', 100);
    assert.equal(await lire(), '0 20 143 144', 'a magnet under the board adds to z');
    page.regler('aimant', 3000);
    assert.equal(await lire(), '0 20 3043 3043', 'the strongest one stays in the range');
  });
});

test('calibrate() succeeds while the board turns in every direction', async () => {
  const programme = boucle(
    'from steami import Compass\nc = Compass()',
    'c.calibrate(4), round(c.heading()) % 360',
  );
  await jouer(programme, async (page, lire) => {
    page.declencher('tourner');
    const [reussi] = (await lire()).split(' ');
    assert.equal(reussi, 'True');
  });
});

test('the LIS2MDL driver alone: its id, a single measure and the temperature', async () => {
  const programme = boucle(
    'from steami import Steami\nd = Steami.lis2mdl()',
    "hex(d.device_id()), '%.1f' % d.temperature()",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0x40 21.5');
  });
});
