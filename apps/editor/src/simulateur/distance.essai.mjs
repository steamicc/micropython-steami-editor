// The VL53L1X and the BQ27441 of the simulated board behind the real drivers of the
// library: the settings of the panel (distance, batterie, enCharge) as steami reads them.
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

test('the distance and the proximity of the panel', async () => {
  const programme = boucle(
    'from steami import Distance, Proximity\nd = Distance()\np = Proximity()',
    'd.read(), d.cm(), p.read(), p.is_near()',
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '500 50.0 0 False');
    page.regler('distance', 80);
    assert.equal(await lire(), '80 8.0 175 True');
    page.regler('distance', 0);
    assert.equal(await lire(), '-1 nan 0 False', '0 mm is not a valid measure for the driver');
    page.regler('distance', 2000);
    assert.equal(await lire(), '-1 nan 0 False', 'nothing in front');
  });
});

test('the VL53L1X driver alone: its id, ranging and data ready', async () => {
  const programme = boucle(
    'from steami import Steami\nv = Steami.vl53l1x()\nv.start_ranging()',
    'hex(v.device_id()), v.distance_mm(), v.range_status()',
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0xeacc 500 0');
    page.regler('distance', 2000);
    assert.equal(await lire(), '0xeacc 0 2');
  });
});

test('the battery: charge, voltage, current, and the USB cable', async () => {
  const programme = boucle(
    'from steami import Battery\nb = Battery()',
    "b.percent(), '%.2f' % b.voltage(), b.current(), b.is_charging(), b.capacity(), b.full_capacity(), b.health(), b.minutes_left()",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '80 4.02 -75 False 520 650 100 416');
    page.regler('batterie', 30);
    page.regler('enCharge', 1);
    assert.equal(await lire(), '30 3.62 250 True 195 650 100 -1');
  });
});

test('the BQ27441 driver alone: its id and a capacity written in its memory', async () => {
  const programme = boucle(
    'from steami import Steami\nfrom bq27441 import BQ27441\ng = BQ27441(Steami.i2c(), capacity_mAh=1000)',
    "hex(g.device_id()), g.capacity_full(), g.state_of_charge(), '%.1f' % g.temperature()",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0x421 1000 80 21.6', 'in tenths of kelvin: 294.7 K');
  });
});
