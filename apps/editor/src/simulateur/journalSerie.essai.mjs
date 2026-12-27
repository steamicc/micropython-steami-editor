// The serial journal in the real engine: what the program prints.
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { marquage } from '../observation/marques.mjs';
import { arreterTout, lancer, lancerDansWorker } from './banc.mjs';
import { ajouterLot } from './journalLots.mjs';

after(arreterTout);

// Runs a program; gives what lancer() gives and the batches, then what the page would keep.
async function observer(programme, options = {}) {
  const lots = [];
  const echanges = [];
  const essai = await lancer(programme, {
    ...options,
    courrier: { serie: (lot) => lots.push(lot), echanges: (lot) => echanges.push(lot) },
  });
  const messages = () => lots.flatMap((lot) => lot.liste);
  return { ...essai, lots, echanges, messages };
}

const texteDe = ({ parties }) => new TextDecoder().decode(Uint8Array.from(parties[0].octets));
const textes = (essai) => essai.messages().map(texteDe);

test('print() gives one message, with the bytes of the board', async () => {
  const essai = await observer('print("Bonjour")\nprint("é€")\n');
  assert.equal(essai.fin, 'normale', essai.texte);
  assert.equal(essai.messages()[0].parties[0].octets.length, 9);
  assert.deepEqual(textes(essai), ['Bonjour\r\n', 'é€\r\n']);
});

test('print() without end, then another: one message', async () => {
  const essai = await observer('print("a", end="")\nprint("b")\n');
  assert.deepEqual(textes(essai), ['ab\r\n']);
});

test('an unfinished line shows while the program waits', async () => {
  const essai = await observer(`from time import sleep
print("a", end="")
sleep(0.3)
print("b")
`);
  assert.equal(essai.lots[0].ouvert && texteDe(essai.lots[0].ouvert), 'a');
  assert.deepEqual(textes(essai), ['ab\r\n']);
});

test('10 000 lines without a pause: the last 500, and no exchange lost', async () => {
  const essai = await observer(`from steami import Steami
Steami.i2c().readfrom_mem(0x76, 0xD0, 1)
for i in range(10000):
    print(i)
`);
  assert.equal(essai.fin, 'normale', essai.texte.slice(-500));
  // What the page keeps.
  const gardes = essai.lots.reduce((g, lot) => ajouterLot(g, lot, 500), { liste: [], oublies: 0 });
  assert.equal(gardes.liste.length, 500);
  assert.equal(gardes.oublies, 9500);
  assert.equal(texteDe(gardes.liste.at(-1)), '9999\r\n');
  assert.ok(essai.lots.every((lot) => lot.liste.length <= 500));
  assert.equal(
    essai.echanges.reduce((n, lot) => n + lot.oublies, 0),
    0,
  );
  assert.ok(essai.echanges.flatMap((lot) => lot.liste).length > 0);
});

test('what is typed in the console after the program does not enter', async () => {
  const essai = await observer('print("a", end="")\n');
  essai.moteur.commander('print("console")');
  essai.moteur.commander('1 + 1');
  // Not even after what an input() of the console does.
  essai.moteur.commander('import steami_sim; steami_sim.serie_hors(False); print("x")');
  assert.deepEqual(textes(essai), ['a']);
});

test('the prompt of input() is printed by the program, not what is typed', async () => {
  const essai = await observer('nom = input("Nom ? ")\nprint("Salut", nom)\n', {
    preparer: (page) => page.taper('Ada\n'),
  });
  assert.equal(essai.fin, 'normale', essai.texte);
  assert.deepEqual(textes(essai), ['Nom ? ', 'Salut Ada\r\n']);
});

test('the traceback of an uncaught error and the messages of the simulator do not enter', async () => {
  const essai = await observer('import micropython\nprint("a")\n1 / 0\n');
  assert.equal(essai.fin, 'erreur');
  assert.match(essai.texte, /ZeroDivisionError/);
  assert.deepEqual(textes(essai), ['a\r\n']);
});

test('the messages of the observed line tell it', async () => {
  const source = 'print("a")\nprint("b")\nprint("c")\n';
  const { source: contenu, ...pourLeMoteur } = marquage(source, 2);
  const essai = await observer(contenu, { observer: pourLeMoteur });
  assert.deepEqual(
    essai.messages().map((m) => m.pendant ?? null),
    [null, { ligne: 2, passage: 1 }, null],
  );
});

// What the page got of a program that runs for ever, once its console has shown extrait.
async function sansFinirAvec(programme, extrait) {
  const banc = await lancerDansWorker(programme);
  await banc.attendreTexte(extrait);
  // The serial batch follows the packet of the console at once.
  await new Promise((resoudre) => setTimeout(resoudre, 300));
  // With the packets of the output, or alone.
  const messages = banc.messages.flatMap((m) => (m.type === 'serie' ? m : m.serie)?.liste ?? []);
  await banc.arreter();
  return messages.map(texteDe).join('').replaceAll('\r', '');
}

test('what the console got before an endless computation, the list got too', async () => {
  const seul = await sansFinirAvec('print("calcul")\nwhile True:\n    pass\n', 'calcul');
  assert.equal(seul, 'calcul\n');
  const plusieurs = await sansFinirAvec(
    'for i in range(30):\n    print(i)\nwhile True:\n    pass\n',
    '29\n',
  );
  assert.equal(plusieurs, Array.from({ length: 30 }, (_, i) => `${i}\n`).join(''));
});

// The tracebacks that a program or a callback prints, with frames of the simulator.
const TRACES = `import sys
from time import sleep, sleep_ms
from machine import Timer
try:
    sleep("a")
except TypeError as erreur:
    sys.print_exception(erreur)

def rate(_):
    sleep("b")

Timer(period=1, mode=Timer.ONE_SHOT, callback=rate)
sleep_ms(50)
print("fin")
`;

test('the frames of the simulator are not sent, as in the console', async () => {
  const essai = await observer(TRACES);
  assert.equal(essai.fin, 'normale', essai.texte);
  const recu = textes(essai).join('').replaceAll('\r', '');
  assert.equal(recu.split('Traceback').length, 3, recu);
  assert.ok(!recu.includes('/lib/'), recu);
  assert.equal(recu, essai.texte);
});

test('a traceback printed by the observed line: its messages tell it', async () => {
  const source = `import sys
from time import sleep
try:
    sleep("a")
except TypeError as erreur:
    sys.print_exception(erreur)
print("apres")
`;
  const { source: contenu, ...pourLeMoteur } = marquage(source, 6);
  const essai = await observer(contenu, { observer: pourLeMoteur });
  const marques = essai.messages().map((m) => Boolean(m.pendant));
  assert.ok(marques.length > 2, JSON.stringify(textes(essai)));
  assert.deepEqual(
    marques,
    marques.map((_, i) => i < marques.length - 1),
  );
});

test('an observed line in a loop does not send a batch at each pass', async () => {
  const source = 'for i in range(5000):\n    print(".", end="")\n';
  const { source: contenu, ...pourLeMoteur } = marquage(source, 2);
  const essai = await observer(contenu, { observer: pourLeMoteur });
  assert.equal(essai.fin, 'normale', essai.texte.slice(-500));
  assert.equal(textes(essai).join(''), '.'.repeat(5000));
  assert.ok(essai.lots.length < 500, `${essai.lots.length} batches`);
});

test('text without its end of line, then an endless computation: in the list', async () => {
  const banc = await lancerDansWorker(
    "print('é', end='')\nprint('b', end='')\nwhile True:\n    pass\n",
  );
  // Its start may come first, alone.
  await banc.attendre((m) => m.type === 'serie' && m.ouvert && texteDe(m.ouvert) === 'éb');
  await banc.arreter();
});

for (const ligne of [1, 2]) {
  test(`a line of text printed by two lines, line ${ligne} observed: it is of it`, async () => {
    const { source, ...marques } = marquage('print("a", end="")\nprint("b")\n', ligne);
    const essai = await observer(source, { observer: marques });
    assert.deepEqual(
      essai.messages().map((m) => [texteDe(m), m.pendant]),
      [['ab\r\n', { ligne, passage: 1 }]],
    );
  });
}
