import assert from 'node:assert/strict';
import test from 'node:test';
import { creerJournalI2c, marquerPlages } from './journalI2c.mjs';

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

const LIGNE = { ligne: 6, passage: 1 };
const lit = (journal, n) => journal.ecrire('I2CINT', 0x76, [n], true, true);
const pendantDe = ({ pendant }) => pendant ?? null;

test('the end of a long line arrives: all since its entry is of it, told by numbers', () => {
  const { journal, envois, horloge } = banc();
  lit(journal, 1);
  journal.pendant(LIGNE);
  lit(journal, 2);
  horloge.t = 200; // sent already
  lit(journal, 3);
  horloge.t = 210;
  lit(journal, 4);
  journal.sortir();
  lit(journal, 5);
  journal.vider();
  const liste = envois.flatMap((lot) => lot.liste);
  assert.deepEqual(liste.map(pendantDe), [null, LIGNE, null, null, null]);
  assert.deepEqual(
    envois.flatMap((lot) => lot.plages ?? []),
    [{ de: 1, a: 4, pendant: LIGNE }],
  );
  assert.deepEqual(marquerPlages(liste, 0, envois.at(-1).plages).map(pendantDe), [
    null,
    LIGNE,
    LIGNE,
    LIGNE,
    null,
  ]);
  assert.equal(envois.at(-1).sansFin ?? false, false, 'its end was seen');
});

test('short passages: nothing to tell beside the exchanges', () => {
  const { journal, envois, horloge } = banc();
  for (let i = 0; i < 100; i++) {
    horloge.t = i;
    journal.pendant({ ligne: 6, passage: i + 1 });
    lit(journal, i);
    journal.sortir();
  }
  journal.vider();
  assert.ok(envois.every((lot) => !('plages' in lot) && !('sansFin' in lot)));
});

test('a line whose end is not seen: at its next entry, or when all is over', () => {
  for (const fin of [(j) => j.pendant({ ligne: 6, passage: 2 }), (j) => j.pendant(null)]) {
    const { journal, envois } = banc();
    journal.pendant(LIGNE);
    lit(journal, 1);
    fin(journal);
    journal.vider();
    assert.equal(envois.at(-1).sansFin, true);
  }
  // Said even without anything else to send.
  const { journal, envois } = banc();
  journal.pendant(LIGNE);
  lit(journal, 1);
  journal.vider();
  journal.pendant(null);
  journal.vider();
  assert.deepEqual(envois.at(-1), { liste: [], oublies: 0, sansFin: true });
});

test('a line without an end mark says it at once, and takes it back when an error ends it', () => {
  const { journal, envois } = banc();
  journal.pendant(LIGNE, false);
  lit(journal, 1);
  journal.vider();
  assert.equal(envois.at(-1).sansFin, true);
  journal.sortir();
  journal.pendant(null);
  journal.vider();
  assert.equal(envois.at(-1).sansFin, false);
});

test('a line without an end mark whose earlier passage missed it: nothing is taken back', () => {
  const { journal, envois } = banc();
  journal.pendant(LIGNE, false);
  journal.pendant({ ligne: 6, passage: 2 }, false);
  lit(journal, 1);
  journal.sortir();
  journal.vider();
  assert.equal(envois.at(-1).sansFin, true);
});

test('a line that runs for long: nothing says that its end was not seen', () => {
  const { journal, envois, horloge } = banc();
  journal.pendant(LIGNE);
  horloge.t = 60;
  journal.ecrire('I2CINT', 0x76, [0xf7], true, false);
  horloge.t = 200;
  lit(journal, 2);
  horloge.t = 300;
  journal.relancer();
  assert.equal(envois.length, 1);
  // One still open when the line ends is of it too.
  journal.ecrire('I2CEXT', 0x3c, [0], true, false);
  journal.sortir();
  journal.vider();
  assert.ok(envois.every((lot) => !('sansFin' in lot)));
  assert.deepEqual(envois.at(-1).liste.map(pendantDe), [LIGNE]);
});

test('before a wait, the numbers of a long line are sent without waiting for another one', () => {
  const { journal, envois, horloge } = banc();
  journal.pendant(LIGNE);
  horloge.t = 60;
  lit(journal, 1);
  horloge.t = 200;
  journal.relancer();
  assert.equal(envois.length, 1);
  journal.sortir();
  assert.ok(journal.avantAttente() <= 100);
  horloge.t = 400;
  journal.avantAttente();
  assert.equal(envois.length, 2);
  assert.equal(envois[1].plages.length, 1);
});

const valeur = (passage, texte) => ({ ligne: 1, passage, textes: [texte] });

test('a value goes at once after a period without any sending', () => {
  const { journal, envois, horloge } = banc();
  journal.valeur(valeur(1, '1'));
  assert.deepEqual(envois, [{ liste: [], oublies: 0, valeur: valeur(1, '1') }]);
  horloge.t = 100;
  journal.valeur(valeur(2, '2'));
  assert.equal(envois.length, 2);
  // What waits leaves with it.
  horloge.t = 250;
  lit(journal, 1);
  journal.valeur(valeur(3, '3'));
  assert.equal(envois.length, 3);
  assert.equal(envois[2].liste.length, 1);
});

test('two values before the end of the period: one sending, with the last one', () => {
  const { journal, envois, horloge } = banc();
  journal.valeur(valeur(1, '1'));
  horloge.t = 10;
  journal.valeur(valeur(2, '2'));
  journal.valeur(valeur(3, '3'));
  assert.equal(envois.length, 1);
  horloge.t = 110;
  journal.relancer();
  assert.deepEqual(envois[1], { liste: [], oublies: 0, valeur: valeur(3, '3') });
  // Said once.
  horloge.t = 300;
  journal.relancer();
  journal.vider();
  assert.equal(envois.length, 2);
});

test('before a wait, a value that waits says when it is due', () => {
  const { journal, envois, horloge } = banc();
  horloge.t = 500;
  journal.valeur(valeur(1, '1'));
  horloge.t = 530;
  journal.valeur(valeur(2, '2'));
  assert.equal(journal.avantAttente(), 100);
  // An exchange that comes meanwhile does not put it off.
  horloge.t = 560;
  lit(journal, 1);
  assert.equal(journal.avantAttente(), 70);
  horloge.t = 630;
  journal.avantAttente();
  assert.equal(envois.length, 2);
  assert.equal(envois[1].liste.length, 1);
});

test('the last value always leaves when what ran is over', () => {
  const { journal, envois } = banc();
  journal.valeur(valeur(3, '4'));
  journal.valeur(valeur(4, '6'));
  journal.vider();
  assert.deepEqual(envois.at(-1), { liste: [], oublies: 0, valeur: valeur(4, '6') });
});

test('expedier(): what is finished leaves at once, an open exchange goes on', () => {
  const lots = [];
  const journal = creerJournalI2c({ envoyer: (lot) => lots.push(lot), horloge: () => 0 });
  journal.ecrire('I2CINT', 0x76, [1], true, true);
  journal.ecrire('I2CINT', 0x76, [2], true, false);
  journal.expedier();
  assert.equal(lots.length, 1);
  assert.equal(lots[0].liste.length, 1);
  journal.lire('I2CINT', 0x76, [3], true);
  journal.vider();
  assert.deepEqual(
    lots[1].liste.map((e) => [e.parties.length, e.coupe]),
    [[2, false]],
  );
});

test('a writing open at the entry of a long line, that the line does not touch: not of it', () => {
  const { journal, envois, horloge, tout } = banc();
  journal.ecrire('I2CINT', 0x76, [1], true, false);
  journal.pendant(LIGNE);
  horloge.t = 60;
  journal.balayer('I2CINT', [0x76]);
  journal.sortir();
  const liste = tout();
  assert.deepEqual(marquerPlages(liste, 0, envois.at(-1).plages).map(pendantDe), [null, LIGNE]);
});

for (const [quoi, attente] of [
  ['short', 0],
  ['long', 60],
])
  test(`a ${quoi} line that goes on with an open exchange: it is of the line`, () => {
    const { journal, envois, horloge, tout } = banc();
    journal.ecrire('I2CINT', 0x76, [0xf7], true, false);
    journal.pendant(LIGNE);
    horloge.t = attente;
    journal.lire('I2CINT', 0x76, [1], true);
    journal.sortir();
    const liste = tout();
    assert.deepEqual(marquerPlages(liste, 0, envois.at(-1).plages).map(pendantDe), [LIGNE]);
  });
