// The serial journal in the real engine: what the program prints.
import assert from 'node:assert/strict';
import test from 'node:test';
import { marquage } from '../observation/marques.mjs';
import { lancer } from './banc.mjs';
import { ajouterLot } from './journalLots.mjs';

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
