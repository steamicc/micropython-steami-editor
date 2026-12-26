import assert from 'node:assert/strict';
import test from 'node:test';
import { creerJournalI2c } from './journalI2c.mjs';
import { creerJournalSpi } from './journalSpi.mjs';
import { ajouterLot } from './journalLots.mjs';
import { coteMoteur, creerMemoire } from './memoire.mjs';
import { creerReception, creerTemoin } from './retenus.mjs';

// The journal of an engine and what a page keeps of it. transit: the messages on their way.
function banc() {
  const memoire = creerMemoire();
  const horloge = { t: 0 };
  const transit = [];
  const recus = []; // what the page is told
  const page = { liste: [], oublies: 0 };
  const journal = creerJournalI2c({
    envoyer: (lot) => transit.push(lot),
    horloge: () => horloge.t,
    temoin: creerTemoin(coteMoteur(memoire.tampon).retenus),
  });
  const reception = creerReception({
    lire: memoire.lireRetenus,
    garder(lot) {
      recus.push(lot);
      Object.assign(page, ajouterLot(page, lot, 500));
    },
  });
  const livrer = () => transit.splice(0).forEach(reception.recevoir);
  return { journal, reception, horloge, transit, livrer, recus, page };
}

const lit = (journal, n) => journal.ecrire('I2CINT', 0x76, [n], true, true);
const numeros = ({ liste }) => liste.map((e) => e.parties[0].octets[0]);

test('what the page takes in the memory is what the message has', () => {
  const { journal, reception, transit, page } = banc();
  journal.pendant({ ligne: 70_000, passage: 3_000_000_000 });
  journal.ecrire('I2CINT', 0x76, [0xf7], true, false);
  journal.lire('I2CINT', 0x76, [1, 2, 255], true);
  journal.sortir();
  journal.ecrire('I2CEXT', 0x3c, Array(1025).fill(7), true, true);
  journal.lire('I2CINT', 0x77, null, true);
  journal.ecrire('I2CINT', 0x77, [1], false, true);
  journal.balayer('I2CINT', [0x20, 0x76]);
  journal.balayer('I2CEXT', []);
  for (let i = 0; i < 17; i++) journal.ecrire('I2CINT', 0x20, [i], true, i === 16);
  reception.regarder();
  assert.equal(transit.length, 0);
  journal.vider();
  assert.deepEqual(page.liste, transit[0].liste);
});

test('the message that comes later adds only what was not taken', () => {
  const { journal, reception, horloge, livrer, recus, page } = banc();
  lit(journal, 1);
  lit(journal, 2);
  reception.regarder();
  assert.deepEqual(numeros(page), [1, 2]);
  reception.regarder();
  assert.equal(recus.length, 1, 'nothing new');
  lit(journal, 3);
  reception.regarder();
  assert.deepEqual(numeros(page), [1, 2, 3]);
  horloge.t = 200;
  lit(journal, 4);
  livrer();
  assert.deepEqual(numeros(page), [1, 2, 3, 4]);
  assert.equal(page.oublies, 0);
  lit(journal, 5);
  reception.regarder(true);
  journal.vider();
  const avant = recus.length;
  livrer();
  assert.equal(recus.length, avant, 'a message with nothing new is not told');
  assert.deepEqual(numeros(page), [1, 2, 3, 4, 5]);
});

test('more exchanges than are kept, taken then sent: each one is counted once', () => {
  const { journal, reception, livrer, page } = banc();
  for (let i = 0; i < 700; i++) lit(journal, i & 0xff);
  reception.regarder();
  assert.deepEqual([page.liste.length, page.oublies], [500, 200]);
  for (let i = 700; i < 1250; i++) lit(journal, i & 0xff);
  journal.vider();
  livrer();
  assert.deepEqual([page.liste.length, page.oublies], [500, 750]);
  assert.equal(numeros(page).at(-1), 1249 & 0xff);
});

test('a message still on its way: the page waits for it', () => {
  const { journal, reception, livrer, page } = banc();
  lit(journal, 1);
  journal.expedier();
  lit(journal, 2);
  reception.regarder(true);
  reception.regarder(true);
  assert.equal(page.liste.length, 0);
  livrer();
  reception.regarder(true);
  assert.deepEqual(numeros(page), [1, 2]);
});

test('messages that go on: the page is told by them only', () => {
  const { journal, reception, horloge, livrer, recus } = banc();
  for (let t = 0; t < 1000; t += 5) {
    horloge.t = t;
    lit(journal, 1);
    livrer();
    if (t % 100 === 50) reception.regarder();
  }
  assert.ok(recus.length <= 11, `${recus.length} batches in a second`);
});

test('without room, all leaves at once', () => {
  const { journal, transit, reception, livrer, page } = banc();
  const gros = (n) => journal.ecrire('I2CEXT', 0x3c, Array(100_000).fill(n), true, true);
  for (const n of [1, 2]) gros(n);
  assert.equal(transit.length, 0);
  gros(3);
  assert.equal(transit.length, 1);
  livrer();
  gros(4);
  reception.regarder(true);
  assert.deepEqual(numeros(page), [1, 2, 3, 4]);
});

test('the observed line: its late end, its missing end and its value are taken too', () => {
  const { journal, reception, horloge, transit, livrer, recus, page } = banc();
  const ligne = { ligne: 6, passage: 1 };
  lit(journal, 0);
  journal.expedier();
  livrer();
  journal.pendant(ligne);
  horloge.t = 60; // the end is late
  lit(journal, 1);
  journal.sortir();
  journal.valeur({ ...ligne, textes: ["'é'"] });
  journal.pendant({ ligne: 6, passage: 2 }, false);
  assert.equal(transit.length, 0);
  reception.regarder(true);
  assert.deepEqual(page.liste[1].pendant, ligne);
  assert.deepEqual(recus.at(-1).valeur, { ...ligne, textes: ["'é'"] });
  assert.equal(recus.at(-1).sansFin, true);
});

for (const [cas, fin] of [
  ['the end of the program', ({ journal }) => journal.vider()],
  [
    'the next message',
    ({ journal, horloge }) => {
      for (horloge.t = 200; horloge.t < 500; horloge.t += 150) lit(journal, 2);
    },
  ],
])
  test(`an end said to be missing, then taken back: ${cas} tells it`, () => {
    const b = banc();
    lit(b.journal, 1);
    b.journal.expedier();
    b.livrer();
    b.journal.pendant({ ligne: 6, passage: 1 }, false);
    b.reception.regarder(true);
    assert.equal(b.recus.at(-1).sansFin, true);
    b.journal.sortir(); // an uncaught error, before the page looks again
    fin(b);
    b.livrer();
    const dits = b.recus.map((lot) => lot.sansFin).filter((v) => v !== undefined);
    assert.equal(dits.at(-1), false);
  });

test('a mistyped address, too large for a byte, stays as it was typed', () => {
  const { journal, reception, page } = banc();
  journal.ecrire('I2CINT', 0x176, [1], false, true);
  journal.lire('I2CINT', 0x12345678, null, true);
  reception.regarder(true);
  assert.deepEqual(
    page.liste.map((e) => e.parties[0].adresse),
    [0x176, 0x12345678],
  );
});

test('the SPI exchanges too, from their own memory', () => {
  const memoire = creerMemoire();
  const transit = [];
  const page = { liste: [], oublies: 0 };
  const journal = creerJournalSpi({
    envoyer: (lot) => transit.push(lot),
    horloge: () => 0,
    temoin: creerTemoin(coteMoteur(memoire.tampon).retenusSpi),
  });
  const reception = creerReception({
    lire: memoire.lireRetenusSpi,
    garder: (lot) => Object.assign(page, ajouterLot(page, lot, 500)),
  });
  journal.pendant({ ligne: 70_000, passage: 3_000_000_000 });
  journal.transferer([1, 2, 255], [0, 0, 0], false, true);
  journal.sortir();
  journal.transferer(Array(300).fill(7), Array(300).fill(9), true);
  journal.liberer();
  reception.regarder();
  assert.equal(transit.length, 0);
  assert.equal(memoire.lireRetenus().octets.length, 0);
  assert.equal(page.liste.length, 3);
  journal.vider();
  assert.deepEqual(page.liste, transit[0].liste);
  assert.deepEqual(
    page.liste.map((e) => [e.sansFil, e.reprise]),
    [
      [true, undefined],
      [undefined, undefined],
      [undefined, true],
    ],
  );
});

test('a held selection: the page has it before the program computes for ever', () => {
  const memoire = creerMemoire();
  const transit = [];
  let page = { liste: [], oublies: 0 };
  let ouvert = null;
  const journal = creerJournalSpi({
    envoyer: (lot) => transit.push(lot),
    horloge: () => 0,
    temoin: creerTemoin(coteMoteur(memoire.tampon).retenusSpi),
  });
  const reception = creerReception({
    lire: memoire.lireRetenusSpi,
    garder: (lot) => {
      page = ajouterLot(page, lot, 500);
      if (lot.ouvert !== undefined) ({ ouvert } = lot);
    },
  });
  const tenu = (envoyes, pendant) => ({
    ...{ bus: 'SPIEXT', origine: 'simule', coupe: true, selection: true },
    ...(pendant && { pendant }),
    parties: [{ sens: 'double', envoyes, recus: envoyes.map(() => 0) }],
  });
  journal.transferer([1], [0], true);
  journal.transferer([2], [0], true);
  reception.regarder(true);
  assert.equal(transit.length, 0);
  assert.deepEqual([page.liste, ouvert], [[], tenu([1, 2])]);
  journal.liberer();
  reception.regarder(true);
  assert.deepEqual([page.liste.length, ouvert], [1, null]);
  // More than the memory holds: what does not fit leaves by a message.
  for (let i = 0; i < 3000; i++) journal.transferer([i & 0xff], [0], true);
  assert.ok(transit.length > 0);
  for (const lot of transit) reception.recevoir(lot);
  reception.regarder(true);
  assert.equal(ouvert.parties[0].envoyes.at(-1), 2999 & 0xff);
  assert.equal(page.liste.length, 1 + Math.floor(2999 / 256));
  assert.ok(page.liste.slice(1).every((e) => e.coupe && e.suite));
});
