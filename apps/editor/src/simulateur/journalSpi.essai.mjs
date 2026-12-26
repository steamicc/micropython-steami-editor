// The SPI journal in the real engine: SPI(2), the bus of the edge connector.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { marquage } from '../observation/marques.mjs';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';
import { creerMemoire } from './memoire.mjs';

after(arreterTout);

// Runs a program, with the wire between P14 and P15 or not; gives what lancer() gives, the
// batches and their exchanges.
async function observer(programme, { fil = false, ...options } = {}) {
  const lots = [];
  const essai = await lancer(programme, {
    preparer: (page) => fil && page.regler('filP14P15', 1),
    courrier: { echangesSpi: (lot) => lots.push(lot) },
    ...options,
  });
  assert.equal(essai.fin, 'normale', essai.texte.slice(-800));
  return { ...essai, lots, echanges: () => lots.flatMap((lot) => lot.liste) };
}

const lus = ({ selection, parties: [{ envoyes, recus }] }) => [selection, envoyes, recus];
const octets = (texte) => [...new TextEncoder().encode(texte)];

const QUATRE = `from machine import SPI
spi = SPI(2)
spi.write(b'ab')
print(spi.read(2))
print(spi.read(1, 0x9f))
tampon = bytearray(b'xx')
spi.readinto(tampon, 0xff)
print(tampon)
recu = bytearray(6)
spi.write_readinto(b'STeaMi', recu)
print(bytes(recu))
`;

test('write, read, readinto and write_readinto: without the wire, zeros are read', async () => {
  const { texte, echanges } = await observer(QUATRE);
  assert.equal(
    texte,
    "b'\\x00\\x00'\nb'\\x00'\nbytearray(b'\\x00\\x00')\nb'\\x00\\x00\\x00\\x00\\x00\\x00'\n",
  );
  assert.deepEqual(echanges()[0], {
    ...{ bus: 'SPIEXT', origine: 'simule', coupe: false, selection: false, sansFil: true },
    parties: [{ sens: 'double', envoyes: octets('ab'), recus: [0, 0] }],
  });
  assert.deepEqual(echanges().map(lus), [
    [false, octets('ab'), [0, 0]],
    [false, [0, 0], [0, 0]],
    [false, [0x9f], [0]],
    [false, [0xff, 0xff], [0, 0]],
    [false, octets('STeaMi'), [0, 0, 0, 0, 0, 0]],
  ]);
});

test('with the wire between P14 and P15, each byte sent comes back', async () => {
  const { texte, echanges } = await observer(QUATRE, { fil: true });
  assert.equal(texte, "b'\\x00\\x00'\nb'\\x9f'\nbytearray(b'\\xff\\xff')\nb'STeaMi'\n");
  assert.deepEqual(echanges().map(lus).at(-1), [false, octets('STeaMi'), octets('STeaMi')]);
  assert.ok(echanges().every((e) => !e.sansFil));
});

test('the wire stays from one run to the next, until it is taken off', async () => {
  const programme = `from machine import SPI
print(SPI("SPIEXT").read(1, 5))
`;
  const page = creerMemoire();
  assert.equal(page.reglage('filP14P15'), 0);
  page.regler('filP14P15', 1);
  assert.equal((await observer(programme, { page, preparer() {} })).texte, "b'\\x05'\n");
  page.renouveler();
  assert.equal((await observer(programme, { page, preparer() {} })).texte, "b'\\x05'\n");
  page.renouveler();
  page.regler('filP14P15', 0);
  assert.equal((await observer(programme, { page, preparer() {} })).texte, "b'\\x00'\n");
});

test('SPI(1) and SoftSPI give no exchange, and read zeros even with the wire', async () => {
  const { texte, lots } = await observer(
    `from machine import SPI, SoftSPI, Pin
for bus in (SPI(1), SoftSPI(sck=Pin("P13"), mosi=Pin("P15"), miso=Pin("P14"))):
    bus.write(b'ab')
    print(bus.read(1, 7))
    recu = bytearray(2)
    bus.write_readinto(b'ab', recu)
    print(recu)
`,
    { fil: true },
  );
  assert.equal(texte, "b'\\x00'\nbytearray(b'\\x00\\x00')\n".repeat(2));
  assert.deepEqual(lots, []);
});

test('the errors of the board', async () => {
  const { texte, echanges } = await observer(`from machine import SPI
spi = SPI(2)
for essai in (
    lambda: spi.write_readinto(b'ab', bytearray(3)),
    lambda: spi.write_readinto(b'ab', b'cd'),
    lambda: spi.readinto(b'cd'),
    lambda: spi.write([1, 2]),
    lambda: SPI(1).write_readinto(b'ab', bytearray(1)),
):
    try:
        essai()
    except (TypeError, ValueError) as erreur:
        print(type(erreur).__name__, erreur if isinstance(erreur, ValueError) else "")
spi.write('é')
`);
  assert.equal(
    texte,
    [
      'ValueError buffers must be the same length',
      'TypeError ',
      'TypeError ',
      'TypeError ',
      'ValueError buffers must be the same length',
      '',
    ].join('\n'),
  );
  assert.deepEqual(echanges().map(lus), [[false, [0xc3, 0xa9], [0, 0]]]);
});

test('an empty transfer of SPI(2) raises OSError 5, as on the board', async () => {
  const { texte, lots } = await observer(
    `from machine import SPI, SoftSPI, Pin
spi = SPI(2)
for essai in (
    lambda: spi.write(b''),
    lambda: spi.read(0),
    lambda: spi.readinto(bytearray(0)),
    lambda: spi.write_readinto(b'', bytearray(0)),
):
    try:
        essai()
    except OSError as erreur:
        print(erreur.errno)
# After deinit(), the closed bus is told first.
spi.deinit()
try:
    spi.write(b'')
except OSError as erreur:
    print(erreur.errno)
for bus in (SPI(1), SoftSPI(sck=Pin("P13"), mosi=Pin("P15"), miso=Pin("P14"))):
    bus.write(b'')
    print(bus.read(0))
`,
    { fil: true },
  );
  assert.equal(texte, `${'5\n'.repeat(4)}16\n${"b''\n".repeat(2)}`);
  assert.deepEqual(lots, []);
});

test('an array of larger items: its bytes', async () => {
  const { texte, echanges } = await observer(
    `from machine import SPI
from array import array
spi = SPI(2)
recu = array('H', [0])
spi.write_readinto(array('H', [0x1234]), recu)
print(hex(recu[0]))
spi.readinto(recu, 0xab)
print(hex(recu[0]))
tampon = bytearray(b'abcd')
spi.write_readinto(b'xy', memoryview(tampon)[1:3])
print(tampon)
`,
    { fil: true },
  );
  assert.equal(texte, "0x1234\n0xabab\nbytearray(b'axyd')\n");
  assert.deepEqual(echanges().map(lus), [
    [false, [0x34, 0x12], [0x34, 0x12]],
    [false, [0xab, 0xab], [0xab, 0xab]],
    [false, octets('xy'), octets('xy')],
  ]);
});

test('one exchange for all the transfers while P16 is low', async () => {
  const { echanges } = await observer(`from machine import SPI, Pin
spi = SPI(2)
cs = Pin("P16", Pin.OUT, value=1)
spi.write(b'a')
for i in range(2):
    cs(0)
    spi.write(b'b')
    spi.read(1)
    cs(1)
cs(0)
cs(1)
spi.write(b'c')
cs.init(Pin.OUT, value=0)
spi.write(b'd')
cs.init(Pin.IN, Pin.PULL_UP)
spi.write(b'e')
`);
  assert.deepEqual(
    echanges().map(({ selection, parties: [p] }) => [selection, p.envoyes]),
    [
      [false, octets('a')],
      [true, [0x62, 0]],
      [true, [0x62, 0]],
      [false, octets('c')],
      [true, octets('d')],
      [false, octets('e')],
    ],
  );
});

test('the observed line is told by its exchanges', async () => {
  const { source, ...marques } = marquage(
    `from machine import SPI
spi = SPI(2)
spi.write(b'a')
spi.write(b'b')
`,
    3,
  );
  const { echanges } = await observer(source, { observer: marques });
  assert.deepEqual(
    echanges().map((e) => e.pendant),
    [{ ligne: 3, passage: 1 }, undefined],
  );
});

test('a loop without a pause: batches, not one message a transfer', async () => {
  const debut = Date.now();
  const { lots, echanges } = await observer(`from machine import SPI
spi = SPI(2)
for i in range(20000):
    spi.write(b'abcd')
`);
  const duree = Date.now() - debut;
  assert.ok(lots.length < 20 + duree / 50, `${lots.length} batches in ${duree} ms`);
  const { length } = echanges();
  assert.equal(length + lots.reduce((n, lot) => n + lot.oublies, 0), 20000);
});

for (const [nom, suite] of [
  ['computes', 'while True:\n    pass\n'],
  ['computes in one instruction', 'sum(range(10**9))\n'],
]) {
  test(`the last exchange of a burst, then a program that ${nom}: soon on the page`, async () => {
    const essai = await lancerDansWorker(`from machine import SPI
spi = SPI(2)
for i in range(100):
    spi.write(b'a')
spi.write(b'fin')
print('fait')
${suite}`);
    await essai.attendreTexte('fait');
    const debut = Date.now();
    const derniere = ({ parties: [p] }) => p.envoyes.length === 3;
    await essai.attendre((m) => m.type === 'echangesSpi' && m.liste.some(derniere));
    assert.ok(Date.now() - debut < 1000, `${Date.now() - debut} ms`);
    const recus = essai.messages.filter((m) => m.type === 'echangesSpi').flatMap((m) => m.liste);
    assert.equal(recus.length, 101);
    await essai.arreter();
  });
}

// What the page shows from the messages of a worker: the ended ones, then the held one.
const montres = (messages) => {
  const lots = messages.filter((m) => m.type === 'echangesSpi');
  const ouvert = lots.at(-1)?.ouvert;
  return lots.flatMap((lot) => lot.liste).concat(ouvert ? [ouvert] : []);
};

for (const [nom, programme] of [
  [
    'waits, P16 never released',
    "while True:\n    cs.off()\n    spi.write(b'abc')\n    time.sleep_ms(200)\n",
  ],
  ['computes for ever', "cs.off()\nspi.write(b'abc')\nwhile True:\n    pass\n"],
  ['computes in one instruction', "cs.off()\nspi.write(b'abc')\nsum(range(10**9))\n"],
]) {
  test(
    `a held selection, then a program that ${nom}: on the page`,
    { timeout: 20000 },
    async () => {
      const essai = await lancerDansWorker(`from machine import SPI, Pin
import time
spi = SPI(2)
cs = Pin("P16", Pin.OUT, value=1)
print('pret')
${programme}`);
      await essai.attendreTexte('pret');
      const debut = Date.now();
      await essai.attendre((m) => m.type === 'echangesSpi' && m.ouvert);
      assert.ok(Date.now() - debut < 2000, `${Date.now() - debut} ms`);
      const [premier] = montres(essai.messages);
      assert.deepEqual([premier.coupe, premier.selection], [true, true]);
      assert.deepEqual(premier.parties[0].envoyes.slice(0, 3), octets('abc'));
      await essai.arreter();
    },
  );
}

test('the selection is never released: its exchange ends as cut', async () => {
  const { echanges, lots } = await observer(`from machine import SPI, Pin
spi = SPI(2)
Pin("P16", Pin.OUT, value=0)
spi.write(b'ab')
`);
  assert.deepEqual(
    echanges().map((e) => [e.coupe, e.suite]),
    [[true, undefined]],
  );
  assert.equal(lots.at(-1).ouvert, null);
});

for (const ligne of [6, 7]) {
  test(`line ${ligne} observed within a selection: the exchange is of it`, async () => {
    const { source, ...marques } = marquage(
      `from machine import SPI, Pin
spi = SPI(2)
cs = Pin("P16", Pin.OUT, value=1)

cs.off()
spi.write(b'\\x9f')
r = spi.read(3)
cs.on()
`,
      ligne,
    );
    const { echanges } = await observer(source, { observer: marques });
    assert.deepEqual(
      echanges().map((e) => [e.parties[0].envoyes, e.pendant]),
      [[[0x9f, 0, 0, 0], { ligne, passage: 1 }]],
    );
  });
}

test('a long loop with P16 held: batches, not one message a transfer', async () => {
  const debut = Date.now();
  const { lots, echanges } = await observer(`from machine import SPI, Pin
spi = SPI(2)
Pin("P16", Pin.OUT, value=0)
for i in range(20000):
    spi.write(b'a')
`);
  const duree = Date.now() - debut;
  assert.ok(lots.length < 100 + duree / 50, `${lots.length} batches in ${duree} ms`);
  assert.equal(echanges().length, Math.ceil(20000 / 256));
});

test('after deinit(), SPI(2) raises as on the board, until it is set up again', async () => {
  const { texte, echanges } = await observer(`from machine import SPI, SoftSPI, Pin
spi = SPI(2)
autre = SPI("SPIEXT")
spi.deinit()
for essai in (
    lambda: spi.write(b'a'),
    lambda: autre.read(1),
    lambda: spi.readinto(bytearray(1)),
    lambda: spi.write_readinto(b'a', bytearray(1)),
):
    try:
        essai()
    except OSError as erreur:
        print(erreur.errno)
spi.init()
spi.write(b'b')
spi.deinit()
SPI(2).write(b'c')
for bus in (SPI(1), SoftSPI(sck=Pin("P13"), mosi=Pin("P15"), miso=Pin("P14"))):
    bus.deinit()
    bus.write(b'd')
`);
  assert.equal(texte, '16\n'.repeat(4));
  assert.deepEqual(
    echanges().map((e) => e.parties[0].envoyes),
    [octets('b'), octets('c')],
  );
});
