// The IMP34DT05 of the simulated board behind the real drivers of the library: the sound
// of the panel (son, frequenceSon), the buzzer and a clap, as steami and im34dt05 read them.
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

test('the level and the frequency of the panel, as Microphone reads them', async () => {
  const programme = boucle(
    'from steami import Microphone\nm = Microphone()\nm.begin()',
    "'%.1f %.1f' % (m.read(), m.dbfs()), m.peak(), m.is_loud(), m.frequency()",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '40.0 -60.0 33 False nan', 'a quiet room: no frequency below 50 dB');
    page.regler('son', 80);
    page.regler('frequenceSon', 1000);
    await new Promise((resoudre) => setTimeout(resoudre, 150));
    assert.equal(await lire(), '80.0 -20.0 3277 True 1000.0');
  });
});

test('the microphone hears the buzzer of the board', async () => {
  const programme = boucle(
    // no_tone() says once, before pret, that the sound is silent.
    'from steami import Microphone, tone, no_tone\nm = Microphone()\nm.begin()\nm.set_window(20)\nno_tone()',
    "m.frequency(), '%.1f' % m.read()",
  ).replace(
    '    print(',
    "    tone(3000) if boutons.is_pressed('B') else no_tone()\n    sleep_ms(40)\n    print(",
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), 'nan 40.0');
    page.appuyer('B');
    assert.match(await lire(), /^3000\.0 90\.0$/);
    page.relacher('B');
    assert.match(await lire(), /^nan 40\.0$/);
  });
});

test('the IMP34DT05 driver alone: volume, samples of an array or a memoryview', async () => {
  const programme = boucle(
    `from steami import Steami
from array import array
mic = Steami.imp34dt05()
mic.begin()
trame = array('h', bytes(640))
def lire_vue():
    mic.clear()
    return mic.readinto(memoryview(trame)[160:], True)
def refuse():
    try:
        mic.readinto(bytearray(4))
    except TypeError as erreur:
        return str(erreur)`,
    'mic.set_volume(7), mic.set_volume(2), mic.volume(), lire_vue(), max(trame), refuse()',
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(
      await lire(),
      "False True 2 160 13 buffer must be array('h')",
      'volume 2: gain 4, 40 dB SPL: -68 dBFS',
    );
  });
});

test('a clap: one loud window, then the room again', async () => {
  const programme = boucle(
    'from steami import Microphone\nm = Microphone()\nm.begin()\nm.set_window(10)\nfort = []\ndef ecouter():\n    fort.clear()\n    for _ in range(60):\n        if m.level_ready():\n            fort.append(m.is_loud(80))\n        sleep_ms(2)\n    return fort.count(True)',
    'ecouter()',
  );
  await jouer(programme, async (page, lire) => {
    assert.equal(await lire(), '0');
    page.declencher('claquement');
    const n = Number(await lire());
    assert.ok(n >= 1 && n <= 4, `${n} windows of 10 ms over 80 dB: a clap of 30 ms`);
  });
});
