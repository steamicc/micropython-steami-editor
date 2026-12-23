import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';
import { creerMemoire, horlogeCommune } from './memoire.mjs';

after(arreterTout);

const pause = (ms) => new Promise((resoudre) => setTimeout(resoudre, ms));
const lignes = (texte) =>
  texte
    .trim()
    .split('\n')
    .filter((l) => !l.startsWith('[STeaMi]'));

// Runs a program in the real worker. Once it has printed "pret", gestes(page) is what
// the student does. Gives the lines printed after "pret".
async function jouer(programme, gestes) {
  const banc = await lancerDansWorker(programme);
  await banc.attendreTexte('pret\n');
  await gestes(banc.page);
  const { raison } = await banc.attendreFin();
  await banc.arreter();
  assert.equal(raison, 'normale', banc.texte);
  return lignes(banc.texte.split('pret\n')[1]);
}

// Gives the real time between the press and the release, longer on a loaded machine.
async function taper(page, nom, duree = 30) {
  const debut = performance.now();
  page.appuyer(nom);
  await pause(duree);
  page.relacher(nom);
  return performance.now() - debut;
}

const DEBUT = `from steami import Buttons
from time import sleep_ms, ticks_ms, ticks_diff
b = Buttons()
b.is_pressed('A')
print('pret')
`;

for (const nom of ['A', 'UP']) {
  test(`a press and a release of ${nom} during a long wait count once`, async () => {
    const sortie = await jouer(
      `${DEBUT}sleep_ms(400)
print(b.was_pressed('${nom}'), b.was_pressed('${nom}'), b.is_pressed('${nom}'))
print(b.get_presses('${nom}'), b.get_presses('${nom}'))
`,
      (page) => taper(page, nom),
    );
    assert.deepEqual(sortie, ['True False False', '1 0']);
  });

  test(`a held ${nom} is pressed until it is released`, async () => {
    const sortie = await jouer(
      `${DEBUT}while not b.is_pressed('${nom}'): sleep_ms(5)
print('tenu')
t = ticks_ms()
while b.is_pressed('${nom}'): sleep_ms(5)
print(ticks_diff(ticks_ms(), t) > 100)
`,
      (page) => taper(page, nom, 250),
    );
    assert.deepEqual(sortie, ['tenu', 'True']);
  });
}

test('two presses of A 50 ms apart during a wait count twice', async () => {
  const sortie = await jouer(`${DEBUT}sleep_ms(500)\nprint(b.get_presses('A'))\n`, async (page) => {
    await taper(page, 'A', 25);
    await pause(25);
    await taper(page, 'A', 25);
  });
  assert.deepEqual(sortie, ['2']);
});

test('two presses of UP count twice when the program reads between them', async () => {
  const sortie = await jouer(
    `${DEBUT}n = 0
while n < 1 or b.is_pressed('UP'): n += b.get_presses('UP')
print(n)
sleep_ms(300)
print(b.get_presses('UP'))
`,
    async (page) => {
      await taper(page, 'UP');
      await pause(100);
      await taper(page, 'UP');
    },
  );
  assert.deepEqual(sortie, ['1', '1']);
});

test('wait_for_press() gives the button, and the processor rests', async () => {
  for (const nom of ['B', 'MENU', 'LEFT']) {
    const sortie = await jouer(`${DEBUT}print(b.wait_for_press())\n`, async (page) => {
      await pause(30);
      await taper(page, nom);
    });
    assert.deepEqual(sortie, [nom]);
  }
});

test('a press has the time of the page, not the one when the program sees it', async () => {
  let duree;
  const sortie = await jouer(
    `from machine import Pin
from time import ticks_ms, ticks_diff
import steami_sim
instants = []
p = Pin('A_BUTTON', Pin.IN, Pin.PULL_UP)
p.irq(lambda p: instants.append((p.value(), ticks_ms())), Pin.IRQ_FALLING | Pin.IRQ_RISING, hard=True)
debut = ticks_ms()
print('pret')
steami_sim.patienter_us(1000000)
print(p.value(), [n for n, t in instants])
print(ticks_diff(instants[1][1], instants[0][1]))
`,
    async (page) => (duree = await taper(page, 'A', 60)),
  );
  assert.equal(sortie[0], '1 [0, 1]');
  assert.ok(Math.abs(sortie[1] - duree) < 50, `${sortie[1]} ms instead of ${duree}`);
});

test('a press while the program prints without pause counts once, with its time', async () => {
  let duree;
  const sortie = await jouer(
    `from machine import Pin
from time import ticks_ms, ticks_diff
instants = []
p = Pin('A_BUTTON', Pin.IN, Pin.PULL_UP)
p.irq(lambda p: instants.append(ticks_ms()), hard=True)
print('pret')
for i in range(200): print('x')
p.value()
print(len(instants))
print(ticks_diff(instants[1], instants[0]))
`,
    async (page) => (duree = await taper(page, 'A', 60)),
  );
  assert.equal(sortie.at(-2), '2');
  assert.ok(Math.abs(sortie.at(-1) - duree) < 50, `${sortie.at(-1)} ms instead of ${duree}`);
});

test('a button held when the program starts is not a press', async () => {
  const { texte } = await lancer(
    `from steami import Buttons
b = Buttons()
print(b.is_pressed('A'), b.was_pressed('A'), b.is_pressed('DOWN'), b.is_pressed('B'))
`,
    {
      preparer(page) {
        page.appuyer('A');
        page.appuyer('DOWN');
        page.appuyer('B');
        page.relacher('B');
      },
    },
  );
  assert.deepEqual(lignes(texte), ['True False True False']);
});

test('a button is not stuck after more changes than the queue holds', async () => {
  const sortie = await jouer(
    `import steami_sim
${DEBUT}steami_sim.patienter_us(300000)
print(b.is_pressed('A'), b.is_pressed('B'), b.is_pressed('UP'))
`,
    (page) => {
      for (let i = 0; i < 100; i++) {
        page.appuyer('A');
        page.relacher('A');
      }
      page.appuyer('B');
      page.appuyer('UP');
    },
  );
  assert.deepEqual(sortie, ['False True True']);
});

test('a change during disable_irq() calls back once they are enabled again', async () => {
  const sortie = await jouer(
    `from machine import Pin, disable_irq, enable_irq
from time import sleep_ms
p = Pin('B_BUTTON', Pin.IN, Pin.PULL_UP)
p.irq(lambda p: print('rappel'), Pin.IRQ_FALLING)
etat = disable_irq()
print('pret')
while p.value(): sleep_ms(5)
print('vu')
enable_irq(etat)
print('suite')
`,
    (page) => page.appuyer('B'),
  );
  assert.deepEqual(sortie, ['vu', 'rappel', 'suite']);
});

test('a callback that waits for the release of its button ends', async () => {
  const sortie = await jouer(
    `from machine import Pin
from time import sleep_ms
def rappel(p):
    while not p.value(): pass
    print('relache')
p = Pin('A_BUTTON', Pin.IN, Pin.PULL_UP)
p.irq(rappel, Pin.IRQ_FALLING)
print('pret')
sleep_ms(500)
`,
    (page) => taper(page, 'A', 150),
  );
  assert.deepEqual(sortie, ['relache']);
});

test('the interrupt of the D-pad calls back, with the direction', async () => {
  const sortie = await jouer(
    `from machine import Pin, I2C
from mcp23009e import MCP23009E
from mcp23009e.const import *
from time import sleep_ms
m = MCP23009E(I2C('I2CINT'), 0x20, Pin('RST_EXPANDER', Pin.OUT), Pin('INT_EXPANDER'))
m.setup(MCP23009_BTN_RIGHT, MCP23009_DIR_INPUT, MCP23009_PULLUP)
m.interrupt_on_change(MCP23009_BTN_RIGHT, lambda niveau: print('RIGHT', niveau))
print('pret')
sleep_ms(300)
`,
    (page) => taper(page, 'RIGHT'),
  );
  assert.deepEqual(sortie, ['RIGHT 0', 'RIGHT 1']);
});

test('the D-pad reads 1 at rest without the pull-ups of its expander', async () => {
  const { texte } = await lancer(
    `from machine import I2C, Pin
i2c = I2C(1)
print(hex(i2c.readfrom_mem(0x20, 9, 1)[0]))
`,
    { preparer: (page) => page.appuyer('UP') },
  );
  assert.deepEqual(lignes(texte), ['0x70']);
});

test('two pins of the same interrupt line are refused, as on the board', async () => {
  const { texte } = await lancer(`from machine import Pin
Pin('MENU_BUTTON', Pin.IN).irq(print)
Pin('INT_EXPANDER', Pin.IN).irq(print)
`);
  assert.match(texte, /line 3, in <module>\nOSError: IRQ resource already taken by Pin\('A0'\)\n$/);
});

for (const avance of [5, -5]) {
  test(`a press ends a long wait, the clock of the page at ${avance} ms`, async () => {
    const page = creerMemoire({ horloge: () => horlogeCommune() + avance });
    const banc = await lancerDansWorker(
      `from machine import Pin
from time import sleep_ms
Pin('A_BUTTON', Pin.IN, Pin.PULL_UP).irq(lambda p: print('rappel'), Pin.IRQ_FALLING)
print('pret')
sleep_ms(5000)
`,
      { page },
    );
    await banc.attendreTexte('pret\n');
    await pause(100);
    const debut = performance.now();
    page.appuyer('A');
    await banc.attendreTexte('rappel\n');
    // Far from the end of the wait, even on a loaded machine.
    const duree = performance.now() - debut;
    assert.ok(duree < 2000, `${duree} ms`);
    await banc.arreter();
  });
}

test('lightsleep() lasts until a press, not until the page shows what was printed', async () => {
  const banc = await lancerDansWorker(`import machine
print('pret')
machine.lightsleep()
print('reveil')
`);
  await banc.attendreTexte('pret\n');
  await pause(100);
  banc.page.accuser('');
  await pause(100);
  assert.ok(!banc.texte.includes('reveil'));
  banc.page.appuyer('A');
  await banc.attendreTexte('reveil\n');
  await banc.arreter();
});

test('asyncio waits at rest for a flag that a button sets', async () => {
  const banc = await lancerDansWorker(`import asyncio
from machine import Pin
drapeau = asyncio.ThreadSafeFlag()
Pin('A_BUTTON', Pin.IN, Pin.PULL_UP).irq(lambda p: drapeau.set(), Pin.IRQ_FALLING)

async def main():
    print('pret')
    for i in range(3):
        await drapeau.wait()
        print('appui', i)
    try:
        await asyncio.wait_for_ms(drapeau.wait(), 1000)
    except asyncio.TimeoutError:
        print('delai')

asyncio.run(main())
`);
  await banc.attendreTexte('pret\n');
  const debut = process.cpuUsage();
  for (let i = 0; i < 3; i++) {
    await pause(50);
    await taper(banc.page, 'A');
    await banc.attendreTexte(`appui ${i}\n`);
  }
  assert.deepEqual(await banc.attendreFin(), { type: 'fin', raison: 'normale', perdu: false });
  const { user, system } = process.cpuUsage(debut);
  assert.ok(banc.texte.endsWith('delai\n'), banc.texte);
  // Of more than 1200 ms.
  assert.ok((user + system) / 1000 < 300, `${(user + system) / 1000} ms of processor`);
  await banc.arreter();
});
