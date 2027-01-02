import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { arreterTout, creerHorlogeSimulee, lancer, lancerDansWorker } from './banc.mjs';
import { PALETTE } from './palette.mjs';
import { TEXTES } from '../textes/fr.mjs';
import { messageNonSimule } from './nonSimules.mjs';

after(arreterTout);

// What a program printed, without the messages of the library.
const lignes = (texte) =>
  texte
    .trim()
    .split('\n')
    .filter((l) => !l.startsWith('[STeaMi]'));
const nombres = (texte) => lignes(texte).map(Number);
const proche = (valeur, attendue, ecart) =>
  assert.ok(Math.abs(valeur - attendue) <= ecart, `${valeur} instead of ${attendue}`);

test('a sensor gives what the page sets, to 0.1', async () => {
  const programme = `from steami import Temperature, Humidity, Pressure
print(Temperature().read())
print(Humidity().read())
print(Pressure().read())
`;
  const defaut = await lancer(programme);
  assert.equal(defaut.fin, 'normale');
  const [t, h, p] = nombres(defaut.texte);
  proche(t, 21.5, 0.1);
  proche(h, 45, 0.1);
  proche(p, 1013, 0.1);

  const regle = await lancer(programme, {
    preparer(page) {
      page.regler('temperature', -8.3);
      page.regler('humidite', 92);
      page.regler('pression', 870);
    },
  });
  const [t2, h2, p2] = nombres(regle.texte);
  proche(t2, -8.3, 0.1);
  proche(h2, 92, 0.1);
  proche(p2, 870, 0.1);
});

test('a V1c is detected, and a sensor that it does not have answers as on the board', async () => {
  const { texte, fin } = await lancer(`from steami import Steami, Light
print(Steami.release())
print(Light().read())
`);
  assert.equal(fin, 'normale', texte);
  assert.match(texte, /Board V1c/);
  assert.match(texte, /E20/);
  assert.deepEqual(lignes(texte), ['V1c', '0']);
});

test('the colours of the page are those of the library', async () => {
  const { texte } = await lancer('from steami_screen.gc9a01 import _PALETTE\nprint(_PALETTE)');
  assert.deepEqual(JSON.parse(texte.replaceAll('(', '[').replaceAll(')', ']')), PALETTE);
});

test('the screen starts black, and the page gets the image when it changes', async () => {
  const dessin = `from steami import Screen
from steami_screen import RED
ecran = Screen()
ecran.clear()
ecran._d.fill_rect(100, 50, 4, 2, RED)
`;
  const vide = await lancer(dessin);
  assert.equal(vide.fin, 'normale', vide.texte);
  assert.ok(vide.page.lireImage().every((octet) => octet === 0));

  const { page, texte, fin } = await lancer(`${dessin}ecran.show()\n`);
  assert.equal(fin, 'normale', texte);
  const image = page.lireImage();
  const couleur = (x, y) => (image[y * 120 + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15;
  assert.deepEqual(PALETTE[couleur(100, 50)], [255, 85, 85]);
  assert.deepEqual(PALETTE[couleur(103, 51)], [255, 85, 85]);
  assert.equal(couleur(99, 50), 0);
  assert.equal(couleur(104, 51), 0);
  assert.equal(couleur(100, 52), 0);
  assert.equal(page.lireImage(), null, 'nothing new');
});

test('a title lights pixels', async () => {
  const { page, fin, texte } = await lancer(`from steami import Screen
ecran = Screen()
ecran.clear()
ecran.title('Serre')
ecran.show()
`);
  assert.equal(fin, 'normale', texte);
  assert.ok(page.lireImage().some((octet) => octet !== 0));
});

test('the LED takes the colours of the program, and is off at the start', async () => {
  const led = async (suite) =>
    (await lancer(`from steami import Led\nled = Led()\n${suite}`)).page.lireLed();
  assert.deepEqual(await led(''), { rouge: false, vert: false, bleu: false });
  assert.deepEqual(await led('led.on(Led.RED)'), { rouge: true, vert: false, bleu: false });
  assert.deepEqual(await led('led.on(Led.GREEN); led.on(Led.BLUE); led.off(Led.GREEN)'), {
    rouge: false,
    vert: false,
    bleu: true,
  });
});

test('an error names main.py and the line, without the lines of the simulator', async () => {
  const { fin, texte } = await lancer("from machine import UART, Pin\n\nUART(Pin('P0'))\n");
  assert.equal(fin, 'erreur');
  assert.equal(
    texte,
    `Traceback (most recent call last):
  File "main.py", line 3, in <module>
OSError: ${messageNonSimule('UART')}
`,
  );
});

test('a wrong wait is an error at the line of the program', async () => {
  const { fin, texte } = await lancer('from time import sleep_ms\nsleep_ms(1.5)\n');
  assert.equal(fin, 'erreur');
  assert.equal(
    texte,
    `Traceback (most recent call last):
  File "main.py", line 2, in <module>
TypeError: can't convert float to int
`,
  );
});

test('an argument of a wrong type is refused, as on the board', async () => {
  for (const [instruction, message] of [
    ["time.sleep('1')", "can't convert str to float"],
    ["time.sleep('a')", "can't convert str to float"],
    ["time.sleep_ms('1')", "can't convert str to int"],
    ['machine.I2C(1).writeto_mem(0x20, 6, 5)', 'object with buffer protocol required'],
    ['machine.I2C(1).writeto_mem(0x20, 6, [1])', 'object with buffer protocol required'],
    ['machine.I2C(1).writeto(0x20, [1])', 'object with buffer protocol required'],
    ['machine.Timer(period=10.5, callback=print)', "can't convert float to int"],
    ["machine.Pin('P0', 'OUT')", "can't convert str to int"],
    ["machine.Pin('P0').value(1, 2)", 'function expected at most 2 arguments, got 3'],
    ["machine.Pin('P0')(1, 2)", 'function expected at most 1 arguments, got 2'],
  ]) {
    const { fin, texte } = await lancer(`import machine, time\n${instruction}\nprint('accepte')`);
    assert.equal(fin, 'erreur', instruction);
    assert.ok(texte.endsWith(`line 2, in <module>\nTypeError: ${message}\n`), texte);
  }
});

test('a bus carries the bytes of an array, whatever its type', async () => {
  const { texte } = await lancer(`from machine import I2C
from array import array
print(I2C(1).writeto(0x20, array('H', [0x0606])))
lu = array('H', [0])
I2C(1).readfrom_mem_into(0x20, 5, lu)
print(lu)
`);
  // IOCON, 0, then GPPU, 6 as the first line wrote it.
  assert.deepEqual(lignes(texte), ['2', "array('H', [1536])"]);
});

test('a pin that the program has not configured is analog, and reads 0', async () => {
  // Except A, that the firmware makes an input at the start (MICROPY_HW_USRSW_PIN), and
  // the LEDs, outputs.
  const { texte } = await lancer(`from machine import Pin
for nom in ('A_BUTTON', 'B_BUTTON', 'MENU_BUTTON', 'P0', 'LED_RED'):
    print(Pin(nom).value(), Pin(nom))
print(Pin('B_BUTTON', Pin.IN).value())
`);
  assert.deepEqual(lignes(texte), [
    '1 Pin(Pin.cpu.A7, mode=Pin.IN, pull=Pin.PULL_UP)',
    '0 Pin(Pin.cpu.A8, mode=Pin.ANALOG)',
    '0 Pin(Pin.cpu.A0, mode=Pin.ANALOG)',
    '0 Pin(Pin.cpu.C4, mode=Pin.ANALOG)',
    '0 Pin(Pin.cpu.C12, mode=Pin.OUT)',
    '1',
  ]);
});

test('a syntax error names its line', async () => {
  const { fin, texte } = await lancer('x = 1\nif x\n    print(x)\n');
  assert.equal(fin, 'erreur');
  assert.match(texte, /File "main.py", line 2\nSyntaxError: invalid syntax\n$/);
});

test('an error of the library shows its file as on the board', async () => {
  const { texte } = await lancer("from steami import Led\nLed().on('VIOLET')\n");
  assert.match(
    texte,
    /File "main.py", line 2, in <module>\n {2}File "steami\/led.py", line \d+, in/,
  );
});

test('UART and RTC say that they are not simulated yet', async () => {
  for (const nom of ['UART', 'RTC']) {
    const { fin, texte } = await lancer(`from machine import ${nom}, Pin\n${nom}(Pin('P0'))\n`);
    assert.equal(fin, 'erreur');
    assert.ok(texte.endsWith(`line 2, in <module>\nOSError: ${messageNonSimule(nom)}\n`), texte);
  }
});

test('a module or a driver that is not simulated says so, where the program asks for it', async () => {
  const cas = {
    'import dht': 'dht',
    'from pyb import Switch': 'Switch',
  };
  for (const [instruction, nom] of Object.entries(cas)) {
    const { fin, texte } = await lancer(`print('avant')\n${instruction}\n`);
    assert.equal(fin, 'erreur', instruction);
    assert.equal(
      texte.replace(/^\[STeaMi\].*\n/gm, ''),
      `avant\nTraceback (most recent call last):\n  File "main.py", line 2, in <module>\nOSError: ${messageNonSimule(nom)}\n`,
      instruction,
    );
  }
});

test('a module of the project wins over the one that is not simulated', async () => {
  const { fin, texte } = await lancer({
    'main.py': 'import dht, jacdac\nprint(dht.QUI, jacdac.QUI)\n',
    'dht.py': "QUI = 'le mien'\n",
    'jacdac/__init__.py': "QUI = 'aussi'\n",
  });
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, 'le mien aussi\n');
  // A file of data is not a module.
  const donnees = await lancer({ 'main.py': 'import dht\n', 'dht.txt': '' });
  assert.ok(donnees.texte.endsWith(`OSError: ${messageNonSimule('dht')}\n`), donnees.texte);
});

test('the drivers of the simulated chips answer, and a wrong address is still an error', async () => {
  const { fin, texte } = await lancer(`from machine import I2C, Pin
from bme280 import BME280
from mcp23009e import MCP23009E
from steami import Steami
print(round(BME280(I2C(1)).temperature()))
MCP23009E(I2C(1), 0x20, Pin('RST_EXPANDER', Pin.OUT))
print(round(Steami.bme280().temperature()), Steami.mcp23009e() is None)
BME280(I2C(1), 0x77)
`);
  assert.equal(fin, 'erreur');
  const [a, b] = lignes(texte);
  assert.match(a, /^2[12]$/);
  assert.match(b, /^2[12] False$/);
  assert.match(texte, /BME280NotFound: .*0x77\n$/);
});

test('input() gets the lines typed, and shows them', async () => {
  const ecoutes = [];
  const { fin, texte } = await lancer(
    "nom = input('Nom ? ')\nage = int(input())\nprint(nom, age + 1)\n",
    {
      preparer: (page) => page.taper('Zoé\n12\n'),
      courrier: { clavier: (attend) => ecoutes.push(attend) },
    },
  );
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, 'Nom ? Zoé\n12\nZoé 13\n');
  assert.deepEqual(ecoutes, [], 'nothing to wait for');
});

test('sys.stdin gives characters, bytes and lines', async () => {
  const { fin, texte } = await lancer(
    `import select
from sys import stdin
print(stdin.read(3), repr(stdin.readline()), stdin.buffer.read(2))
b = bytearray(2)
stdin.readinto(b)
print(b)
p = select.poll()
p.register(stdin, select.POLLIN)
while p.poll(0):
    print(stdin.read(1), end='-')
`,
    { preparer: (page) => page.taper('éàxyz\nabcdef') },
  );
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, "éàx 'yz\\n' b'ab'\nbytearray(b'cd')\ne-f-");
});

test('a program that looks for a key without waiting goes on', async () => {
  const { fin, texte } = await lancer(`import select, sys
p = select.poll()
p.register(sys.stdin, select.POLLIN)
print(p.poll(0), sys, sys.platform)
sys.exit()
`);
  assert.equal(fin, 'normale', texte);
  assert.match(texte, /^\[\] <module 'sys'> /);
});

test('input() waits for its line, tells the page, and can be interrupted', async () => {
  const banc = await lancerDansWorker("print('>', input('A ? '))\ninput('B ? ')\n");
  await banc.attendreTexte('A ? ');
  await banc.attendre((m) => m.type === 'clavier' && m.attend);
  banc.page.taper('o');
  banc.page.taper('ui\n');
  await banc.attendreTexte('A ? oui\n> oui\nB ? ');
  banc.page.interrompre();
  assert.deepEqual(await banc.attendreFin(), { type: 'fin', raison: 'erreur', perdu: false });
  assert.match(banc.texte, /KeyboardInterrupt/);
  await banc.arreter();
});

test('a long text typed at once arrives whole', async () => {
  const banc = await lancerDansWorker('t = input()\nprint(len(t), t[-1])\n');
  await banc.attendre((m) => m.type === 'clavier');
  banc.page.taper(`${'a'.repeat(20000)}b\n`);
  await banc.attendreTexte('20001 b');
  await banc.arreter();
});

test('a program that ends itself ends normally', async () => {
  for (const programme of [
    'import sys\nprint("a")\nsys.exit()\nprint("b")',
    'raise SystemExit',
    'import machine\nprint("a")\ntry:\n    machine.reset()\nexcept BaseException:\n    pass\nprint("b")',
    'import machine\nmachine.soft_reset()',
  ]) {
    const { fin, texte } = await lancer(programme);
    assert.equal(fin, 'normale', programme);
    assert.ok(!texte.includes('b') && !texte.includes('Traceback'), texte);
  }
});

test('an interruption raised by the program is shown, as on the board', async () => {
  const { fin, texte } = await lancer('raise KeyboardInterrupt');
  assert.equal(fin, 'erreur');
  assert.match(texte, /line 1, in <module>\nKeyboardInterrupt: ?\n$/);
});

// The processor used by a program, beyond the start of the engine.
async function processeur(programme) {
  let debut;
  const r = await lancer(programme, { pret: () => (debut = process.cpuUsage()) });
  const { user, system } = process.cpuUsage(debut);
  return { ...r, ms: (user + system) / 1000 };
}

test('a wait lasts what it says, and leaves the processor at rest', async () => {
  for (const attente of ['time.sleep_ms(1000)', 'time.sleep(1)', 'time.sleep_us(1000000)']) {
    const { texte, ms } = await processeur(`import time
t = time.ticks_ms()
${attente}
print(time.ticks_diff(time.ticks_ms(), t))
`);
    const [duree] = nombres(texte);
    assert.ok(duree >= 1000 && duree < 2000, `${attente}: ${duree} ms`);
    // A busy wait takes more, even with a third of a core.
    assert.ok(ms < 200, `${attente}: ${ms} ms of processor`);
  }
});

test('asyncio runs several tasks, the processor at rest while they wait', async () => {
  const { texte, fin, ms } = await processeur(`import asyncio

async def tache(nom, periode, n):
    for i in range(n):
        print(nom, i)
        await asyncio.sleep_ms(periode)
    return nom

async def main():
    print(await asyncio.gather(tache('a', 200, 3), tache('b', 320, 2)))

asyncio.run(main())
`);
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(lignes(texte), ['a 0', 'b 0', 'a 1', 'b 1', 'a 2', "['a', 'b']"]);
  assert.ok(ms < 200, `${ms} ms of processor`);
});

test('uasyncio is the former name of asyncio', async () => {
  const { fin, texte } = await lancer(`import uasyncio
async def tache():
    await uasyncio.sleep_ms(1)
    return 'faite'
print(uasyncio.run(tache()))
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, 'faite\n');
});

test('asyncio.Queue exchanges values between tasks', async () => {
  const { fin, texte } = await lancer(`import asyncio

async def producteur(file):
    await file.put('a')
    await file.put('b')

async def main():
    file = asyncio.Queue()
    asyncio.create_task(producteur(file))
    print(await file.get(), await file.get())

asyncio.run(main())
`);
  assert.equal(fin, 'normale', texte);
  assert.equal(texte, 'a b\n');
});

test('a task starts at once, however long ago the engine was loaded', async () => {
  const programme = `import asyncio
from time import ticks_ms, ticks_diff

async def tache():
    print(ticks_diff(ticks_ms(), debut) < 400)

async def main():
    asyncio.create_task(tache())
    await asyncio.sleep_ms(1200)

debut = ticks_ms()
asyncio.run(main())
`;
  const attendre = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 800);
  const { texte } = await lancer(programme, { pret: attendre });
  assert.deepEqual(lignes(texte), ['True']);
});

test('a periodic timer calls back during a wait, at its own times', async () => {
  const { texte, fin } = await lancer(`from machine import Timer
from time import sleep_ms, ticks_ms, ticks_diff
debut = ticks_ms()
instants = []
t = Timer(period=100, callback=lambda t: instants.append(ticks_diff(ticks_ms(), debut)))
sleep_ms(350)
t.deinit()
sleep_ms(150)
print(instants)
`);
  assert.equal(fin, 'normale', texte);
  const instants = JSON.parse(texte);
  // One more when a loaded machine ends the wait late.
  assert.ok(instants.length === 3 || instants.length === 4, texte);
  [0, ...instants].slice(0, -1).forEach((avant, i) => {
    assert.ok(Math.abs(instants[i] - avant - 100) <= 50, texte);
  });
});

test('a timer that the program was too busy for is called at its own times later', async () => {
  const { texte } = await lancer(`from machine import Timer, Pin
import time, steami_sim
debut = time.ticks_ms()
instants = []
t = Timer(period=20, callback=lambda t: instants.append(time.ticks_diff(time.ticks_ms(), debut)))
steami_sim.patienter_us(90000)
Pin('P0').value()
print(instants[:4])
`);
  const instants = JSON.parse(texte);
  assert.equal(instants.length, 4);
  // All of them were called after 90 ms.
  instants.forEach((t, i) => assert.ok(t >= 20 * (i + 1) - 1, texte));
  assert.ok(instants[0] < 60, texte);
});

test('a one-shot timer calls back once', async () => {
  const { texte } = await lancer(`from machine import Timer
from time import sleep_ms
t = Timer(-1, mode=Timer.ONE_SHOT, period=30, callback=lambda t: print('fini'))
sleep_ms(150)
`);
  assert.deepEqual(lignes(texte), ['fini']);
});

test('a callback is not called again while it runs, nor with the interrupts disabled', async () => {
  const { texte, fin } = await lancer(`from machine import Timer, disable_irq, enable_irq
from time import sleep_ms
niveau = 0
def rappel(t):
    global niveau
    niveau += 1
    print(niveau)
    sleep_ms(30)
    niveau -= 1
t = Timer(period=20, callback=rappel)
etat = disable_irq()
sleep_ms(50)
print('masque')
enable_irq(etat)
sleep_ms(100)
t.deinit()
`);
  assert.equal(fin, 'normale', texte);
  const [premiere, ...autres] = lignes(texte);
  assert.equal(premiere, 'masque');
  assert.ok(autres.length >= 2 && autres.every((l) => l === '1'), texte);
});

test('a callback slower than its period leaves time to the program', async () => {
  const { texte, fin } = await lancer(`from machine import Timer, Pin
from time import sleep_ms
t = Timer(period=1, callback=lambda t: sleep_ms(5))
p = Pin('P0')
for i in range(20):
    p.value()
print('fin')
`);
  assert.equal(fin, 'normale');
  assert.deepEqual(lignes(texte), ['fin']);
});

test('an error in a callback is shown, and the program goes on', async () => {
  const { texte, fin } = await lancer(`from machine import Timer
from time import sleep_ms
def rappel(t):
    print(1 / 0)
t = Timer(mode=Timer.ONE_SHOT, period=10, callback=rappel)
sleep_ms(50)
print('suite')
`);
  assert.equal(fin, 'normale');
  assert.equal(
    texte,
    `Traceback (most recent call last):
  File "main.py", line 4, in rappel
ZeroDivisionError: divide by zero
suite
`,
  );
});

test('muted, tone() returns at once, and how to hear it is said once per run', async () => {
  const programme = `from steami import tone, no_tone
from time import ticks_ms, ticks_diff
no_tone()
tone(0)
tone(30000, 5)
print('rien', end='')
t = ticks_ms()
tone(440, 2000)
tone(880)
no_tone()
print(ticks_diff(ticks_ms(), t) < 1000)
`;
  for (let i = 0; i < 2; i++) {
    const { texte } = await lancer(programme);
    assert.deepEqual(lignes(texte), ['rien', TEXTES.simulateurSonCoupe, 'True']);
  }
});

// The notes of a program that the page hears, in the simulated time: [hz, start in ms from the first one, length].
async function notesDe(programme, sortie = /^$/) {
  let recu;
  const { texte, page } = await lancer(programme, {
    temps: creerHorlogeSimulee(),
    preparer: (p) => {
      recu = p;
      p.ecouter(true);
    },
  });
  assert.match(texte, sortie);
  assert.equal(page, recu);
  const notes = page.lireNotes();
  return notes
    .map(({ debut, hz, fin }, i) => [
      Math.round(hz),
      debut - notes[0].debut,
      Math.min(fin, notes[i + 1]?.debut ?? Infinity) - debut,
    ])
    .filter(([hz]) => hz > 0);
}
// Within ms: the clock of the board counts whole ones.
function verifierNotes(notes, attendues, ms = 2) {
  assert.deepEqual(
    notes.map(([hz]) => hz),
    attendues.map(([hz]) => hz),
  );
  notes.forEach(([, ...temps], i) => {
    temps.forEach((t, j) => {
      const attendu = attendues[i][j + 1];
      assert.ok(Math.abs(t - attendu) <= ms, `note ${i}: ${temps} instead of ${attendues[i]}`);
    });
  });
}

test('a melody of short notes keeps its frequencies and its rhythm', async () => {
  const notes = await notesDe(`from steami import tone
from time import sleep_ms, ticks_ms, ticks_add, ticks_diff
t = ticks_ms()
for i, f in enumerate((262, 262, 330, 392, 392)):
    sleep_ms(max(0, ticks_diff(ticks_add(t, 30 * i), ticks_ms())))
    tone(f, 20)
sleep_ms(30)
`);
  verifierNotes(notes, [
    [262, 0, 20],
    [262, 30, 20],
    [330, 60, 20],
    [392, 90, 20],
    [392, 120, 20],
  ]);
});

test('tone() lasts until no_tone(), the next note or the end of the program', async () => {
  const notes = await notesDe(`from steami import tone, no_tone
from time import sleep_ms
tone(440)
tone(440)
sleep_ms(40)
no_tone()
no_tone()
sleep_ms(40)
tone(500.5, 1000)
sleep_ms(40)
tone(600)
sleep_ms(40)
`);
  verifierNotes(notes, [
    [440, 0, 40],
    [501, 80, 40],
    [600, 120, 40],
  ]);
});

test('after the program, a note that has an end plays up to it, but after an error or a reset', async () => {
  const debut = 'from steami import tone\ntone(440, 500)\n';
  verifierNotes(await notesDe(debut), [[440, 0, 500]]);
  verifierNotes(await notesDe(`${debut}raise SystemExit\n`), [[440, 0, 500]]);
  verifierNotes(await notesDe('from steami import tone\ntone(440)\n'), [[440, 0, 0]]);
  verifierNotes(await notesDe(`${debut}import machine\nmachine.reset()\n`), [[440, 0, 0]]);
  verifierNotes(await notesDe(`${debut}1 / 0\n`, /ZeroDivisionError/), [[440, 0, 0]]);
});

test('a register read is one transfer: no callback between its address and its data', async () => {
  const { texte, fin } = await lancer(`from machine import I2C, Timer
import time
i2c = I2C(1)
rappels = 0
def rappel(t):
    global rappels
    rappels += 1
    i2c.readfrom_mem(0x76, 0x88, 1)
t = Timer(period=1, callback=rappel)
fausses = 0
debut = time.ticks_ms()
while time.ticks_diff(time.ticks_ms(), debut) < 1000:
    for _ in range(50):
        if i2c.readfrom_mem(0x76, 0xD0, 1) != b'\\x60':
            fausses += 1
t.deinit()
print(rappels > 100, fausses)
`);
  assert.equal(fin, 'normale', texte);
  assert.deepEqual(lignes(texte), ['True 0']);
});

test('SPEAKER is heard without tone(): pyb.Timer, machine.PWM', async () => {
  const notes = await notesDe(`from pyb import Pin, Timer
from machine import PWM
import machine
from time import sleep_ms
t = Timer(1, freq=440)
c = t.channel(4, Timer.PWM, pin=Pin('SPEAKER'), pulse_width_percent=50)
sleep_ms(40)
c.pulse_width_percent(0)
sleep_ms(40)
t.freq(880)
c.pulse_width_percent(50)
sleep_ms(40)
t.deinit()
sleep_ms(40)
p = PWM(machine.Pin('SPEAKER'), freq=1000, duty_u16=32768)
sleep_ms(40)
p.duty_u16(0)
sleep_ms(40)
p.duty_u16(10000)
sleep_ms(40)
machine.Pin('SPEAKER', machine.Pin.OUT)
sleep_ms(40)
`);
  verifierNotes(notes, [
    [440, 0, 40],
    [880, 80, 40],
    [1000, 160, 40],
    [1000, 240, 40],
  ]);
});

test('notes played by a timer keep its rhythm', async () => {
  const notes = await notesDe(`from machine import Timer
from steami import tone
from time import sleep_ms
Timer(-1, period=50, callback=lambda t: tone(700, 20))
for _ in range(23):
    sleep_ms(10)
`);
  verifierNotes(
    notes,
    [0, 1, 2, 3].map((i) => [700, 50 * i, 20]),
  );
});

test('the files of a project are found, and an error names them', async () => {
  const { texte, fin } = await lancer({
    'main.py': 'import robot\nrobot.avancer(0)\n',
    'robot.py': 'def avancer(v):\n    return 1 / v\n',
  });
  assert.equal(fin, 'erreur');
  assert.match(
    texte,
    /File "main.py", line 2, in <module>\n {2}File "robot.py", line 2, in avancer\n/,
  );
});

test('time.py and machine.py of the project win for the program, not for the drivers', async () => {
  const { texte, fin } = await lancer({
    'main.py': `import time, machine
from steami import Temperature, Screen, Buttons
print(time.QUI, machine.QUI)
print(round(Temperature().read()))
ecran = Screen()
ecran.clear()
ecran.show()
print(Buttons().is_pressed('A'))
import steami.board
print(time.QUI, machine.QUI)
`,
    'time.py': "QUI = 'mon temps'\n",
    'machine.py': "QUI = 'ma machine'\n",
  });
  assert.equal(fin, 'normale', texte);
  const sortie = lignes(texte);
  assert.equal(sortie[0], 'mon temps ma machine');
  assert.ok(Math.abs(Number(sortie[1]) - 21.5) <= 0.5);
  assert.deepEqual(sortie.slice(2), ['False', 'mon temps ma machine']);
});

test('files that cannot be written end the program with a message', async () => {
  const projet = { 'main.py': 'print(1)', a: 'x', 'a/b.py': 'y' };
  const { fin, texte } = await lancer(projet);
  assert.equal(fin, 'erreur');
  assert.equal(texte, `${TEXTES.simulateurArrete(TEXTES.simulateurFichierRefuse('a/b.py'))}\n`);
  const banc = await lancerDansWorker(projet);
  assert.deepEqual(await banc.attendreFin(), { type: 'fin', raison: 'erreur', perdu: true });
  await banc.arreter();
});

test('a program writes and reads files, forgotten at the next run', async () => {
  const programme = `try:
    print(open('mesures.csv').read())
except OSError as e:
    print(e)
with open('mesures.csv', 'w') as f:
    f.write('21')
print(open('/flash/mesures.csv').read())
`;
  for (let i = 0; i < 2; i++) {
    const { texte } = await lancer(programme);
    assert.deepEqual(lignes(texte), ['[Errno 2] ENOENT', '21']);
  }
});

test('an engine runs one program only', async () => {
  const { moteur } = await lancer('print(1)');
  assert.throws(() => moteur.executer([]), /one program only/);
});

test('a character is never cut between two packets', async () => {
  const { paquets, texte } = await lancer("print('é€🙂' * 2000, end='')\nprint('fin')");
  assert.ok(paquets.length > 1);
  assert.equal(texte, `${'é€🙂'.repeat(2000)}fin\n`);
});

test('what is printed before a long computation is sent before it', async () => {
  const { paquets } = await lancer("print('un')\nprint('deux')\nfor i in range(200000): pass\n");
  assert.deepEqual(
    paquets.map((p) => p.trim()),
    ['un', 'deux'],
  );
});

test('the output comes before a wait', async () => {
  const banc = await lancerDansWorker(
    "from time import sleep_ms\nprint('avant', end='')\nsleep_ms(60000)\n",
  );
  await banc.attendreTexte('avant');
  await banc.arreter();
});

test('a program that prints without pause waits for the page', async () => {
  const banc = await lancerDansWorker("while True: print('x' * 999)", { accuser: false });
  const recu = () => banc.texte.length;
  // Full: nothing more comes while the page displays nothing.
  while (recu() < 256 * 1024) await new Promise(setImmediate);
  await new Promise((resoudre) => setTimeout(resoudre, 100));
  const bloque = recu();
  assert.ok(bloque <= 256 * 1024 + 8192, `${bloque} characters`);
  await new Promise((resoudre) => setTimeout(resoudre, 100));
  assert.equal(recu(), bloque);

  for (const m of banc.messages.filter((m) => m.type === 'sortie')) banc.page.accuser(m.texte);
  while (recu() < bloque + 100 * 1024) await new Promise(setImmediate);
  await banc.arreter();
});

test('every line printed before an endless computation reaches the page', async () => {
  const banc = await lancerDansWorker('for i in range(200): print(i)\nwhile True: pass\n');
  await banc.attendreTexte('\n199\n');
  await banc.arreter();
  assert.equal(banc.texte, Array.from({ length: 200 }, (_, i) => `${i}\n`).join(''));
});

test('a program that prints without pause sends few messages, and stops at once', async () => {
  const banc = await lancerDansWorker('while True: print(1)');
  await banc.attendreTexte('1');
  const avant = banc.messages.length;
  const debut = performance.now();
  await new Promise((resoudre) => setTimeout(resoudre, 1000));
  const parSeconde = ((banc.messages.length - avant) * 1000) / (performance.now() - debut);
  assert.ok(parSeconde > 5 && parSeconde < 600, `${parSeconde} messages a second`);

  const arret = performance.now();
  await banc.arreter();
  assert.ok(performance.now() - arret < 2000);
  const recus = banc.messages.length;
  await new Promise((resoudre) => setTimeout(resoudre, 50));
  assert.equal(banc.messages.length, recus);
});

test('the worker says the end of a program, and why', async () => {
  const normale = await lancerDansWorker("print('ok')");
  assert.deepEqual(await normale.attendreFin(), { type: 'fin', raison: 'normale', perdu: false });
  assert.equal(normale.texte, 'ok\n');
  const erreur = await lancerDansWorker('1/0');
  assert.deepEqual(await erreur.attendreFin(), { type: 'fin', raison: 'erreur', perdu: false });
  await Promise.all([normale.arreter(), erreur.arreter()]);
});

test('a loading that fails is told to the page', async () => {
  await assert.rejects(
    lancerDansWorker('', { base: new URL('absent/', import.meta.url).href }),
    /absent/,
  );
});

test('the Bluetooth pairing says that it is not simulated, where the program asks for it', async () => {
  const { fin, texte } = await lancer(
    'import bluetooth\nble = bluetooth.BLE()\nble.active(True)\nble.gap_pair(0)\n',
  );
  assert.equal(fin, 'erreur');
  assert.ok(
    texte.endsWith(`line 4, in <module>\nOSError: ${messageNonSimule('gap_pair')}\n`),
    texte,
  );
});

test('a stop that comes while a callback runs is for the program, after it', async () => {
  const banc = await lancerDansWorker(`from machine import Timer
from time import sleep_ms
def rappel(t):
    print('rappel')
    sleep_ms(300)
    print('fini')
Timer(-1, mode=Timer.ONE_SHOT, period=10, callback=rappel)
try:
    while True:
        sleep_ms(1000)
finally:
    print('finally')
`);
  await banc.attendreTexte('rappel\n');
  banc.page.interrompre();
  await banc.attendreFin();
  await banc.arreter();
  assert.match(banc.texte, /^rappel\nfini\nfinally\nTraceback[\s\S]*KeyboardInterrupt: \n$/);
});
