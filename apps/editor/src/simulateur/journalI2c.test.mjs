import assert from 'node:assert/strict';
import test from 'node:test';
import { creerJournalI2c } from './journalI2c.mjs';

function banc(options) {
  const envois = [];
  const horloge = { t: 0 };
  const journal = creerJournalI2c({
    envoyer: (lot) => envois.push(lot),
    horloge: () => horloge.t,
    ...options,
  });
  // What has been sent after all has left.
  const tout = () => {
    journal.vider();
    return envois.flatMap(({ liste }) => liste);
  };
  return { journal, envois, horloge, tout };
}

const huit = [1, 2, 3, 4, 5, 6, 7, 8];

test('a writing without stop, then a reading: one exchange of two parts', () => {
  const { journal, tout } = banc();
  journal.ecrire('I2CINT', 0x76, [0xf7], true, false);
  journal.lire('I2CINT', 0x76, huit, true);
  assert.deepEqual(tout(), [
    {
      bus: 'I2CINT',
      origine: 'simule',
      coupe: false,
      parties: [
        { adresse: 0x76, sens: 'ecriture', octets: [0xf7], accuses: [true, true] },
        {
          adresse: 0x76,
          sens: 'lecture',
          octets: huit,
          // The board does not acknowledge the last byte: its end.
          accuses: [true, true, true, true, true, true, true, true, false],
        },
      ],
    },
  ]);
});

test('two writings with a stop: two exchanges', () => {
  const { journal, tout } = banc();
  journal.ecrire('I2CINT', 0x76, [0xf2, 1], true, true);
  journal.ecrire('I2CINT', 0x76, [0xf4, 1], true, true);
  assert.deepEqual(
    tout().map((e) => e.parties.map((p) => p.octets)),
    [[[0xf2, 1]], [[0xf4, 1]]],
  );
});

test('nobody at the address: the exchange is over, stop or not', () => {
  const { journal, tout } = banc();
  journal.ecrire('I2CINT', 0x77, [0xd0], false, false);
  journal.lire('I2CINT', 0x77, null, true);
  assert.deepEqual(
    tout().map((e) => [e.coupe, e.parties]),
    [
      [false, [{ adresse: 0x77, sens: 'ecriture', octets: [], accuses: [false] }]],
      [false, [{ adresse: 0x77, sens: 'lecture', octets: [], accuses: [false] }]],
    ],
  );
});

test('each bus has its own exchange without stop', () => {
  const { journal, tout } = banc();
  journal.ecrire('I2CINT', 0x76, [0xf7], true, false);
  journal.ecrire('I2CEXT', 0x3c, [0], true, true);
  journal.lire('I2CINT', 0x76, [1], true);
  assert.deepEqual(
    tout().map((e) => [e.bus, e.parties.length]),
    [
      ['I2CEXT', 1],
      ['I2CINT', 2],
    ],
  );
});

test('700 exchanges in 50 ms: one sending, of the last 500', () => {
  const { journal, envois, horloge } = banc();
  for (let i = 0; i < 700; i++) {
    horloge.t = (i * 50) / 700;
    journal.ecrire('I2CINT', 0x76, [i & 0xff], true, true);
  }
  assert.equal(envois.length, 0);
  journal.vider();
  assert.equal(envois.length, 1);
  assert.equal(envois[0].liste.length, 500);
  assert.equal(envois[0].oublies, 200);
  assert.deepEqual(envois[0].liste.at(-1).parties[0].octets, [699 & 0xff]);
  assert.deepEqual(envois[0].liste[0].parties[0].octets, [200]);
  journal.vider();
  assert.equal(envois.length, 1, 'nothing left');
});

test('the period over, the next exchange sends them all', () => {
  const { journal, envois, horloge } = banc();
  journal.ecrire('I2CINT', 0x76, [1], true, true);
  assert.equal(envois.length, 0);
  horloge.t = 120;
  journal.ecrire('I2CINT', 0x76, [2], true, true);
  assert.equal(envois.length, 1);
  assert.equal(envois[0].liste.length, 2);
  assert.equal(envois[0].oublies, 0);
});

test('relancer() sends what has waited for the period', () => {
  const { journal, envois, horloge } = banc();
  journal.ecrire('I2CINT', 0x76, [1], true, true);
  horloge.t = 99;
  journal.relancer();
  assert.equal(envois.length, 0);
  horloge.t = 100;
  journal.relancer();
  assert.equal(envois.length, 1);
});

test('before a wait: nothing before the period, and when to wake up for it', () => {
  const { journal, envois, horloge } = banc();
  assert.equal(journal.avantAttente(), Infinity, 'nothing to send');
  journal.ecrire('I2CINT', 0x76, [1], true, true);
  horloge.t = 40;
  assert.equal(journal.avantAttente(), 60);
  assert.equal(envois.length, 0);
  horloge.t = 100;
  assert.equal(journal.avantAttente(), Infinity);
  assert.equal(envois.length, 1);
});

test('a wait does not cut an exchange without its stop', () => {
  const { journal, envois, tout } = banc();
  journal.ecrire('I2CINT', 0x76, [0xf7], true, false);
  journal.avantAttente();
  assert.equal(envois.length, 0);
  journal.lire('I2CINT', 0x76, [1], true);
  assert.deepEqual(
    tout().map((e) => [e.coupe, e.parties.length]),
    [[false, 2]],
  );
});

test('vider() sends a writing left without stop, as cut', () => {
  const { journal, tout } = banc();
  journal.ecrire('I2CINT', 0x76, [0xf7], true, false);
  assert.deepEqual(
    tout().map((e) => [e.coupe, e.parties.length]),
    [[true, 1]],
  );
});

test('a scan is one exchange; the line of the program is kept while given', () => {
  const { journal, tout } = banc();
  journal.pendant({ ligne: 6, passage: 2 });
  journal.balayer('I2CINT', [0x20, 0x76]);
  journal.pendant(null);
  journal.ecrire('I2CINT', 0x76, [], true, true);
  const [balayage, sonde] = tout();
  assert.deepEqual(balayage, {
    bus: 'I2CINT',
    origine: 'simule',
    coupe: false,
    pendant: { ligne: 6, passage: 2 },
    parties: [],
    balayage: [0x20, 0x76],
  });
  assert.equal('pendant' in sonde, false);
});

test('an exchange of more than 16 parts is cut, and goes on in another one', () => {
  const { journal, tout } = banc();
  for (let i = 0; i < 40; i++) journal.ecrire('I2CINT', 0x76, [i], true, false);
  assert.deepEqual(
    tout().map((e) => [e.coupe, e.parties.length, e.parties[0].octets[0]]),
    [
      [true, 16, 0],
      [true, 16, 16],
      [true, 8, 32],
    ],
  );
});

test('16 parts with their stop are not cut', () => {
  const { journal, tout } = banc();
  for (let i = 0; i < 16; i++) journal.ecrire('I2CINT', 0x76, [i], true, i === 15);
  assert.deepEqual(
    tout().map((e) => [e.coupe, e.parties.length]),
    [[false, 16]],
  );
});
