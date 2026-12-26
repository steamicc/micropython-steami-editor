import assert from 'node:assert/strict';
import test from 'node:test';
import { OCTETS_MAX, creerJournalSpi } from './journalSpi.mjs';

function banc() {
  const lots = [];
  const horloge = { t: 0 };
  const journal = creerJournalSpi({
    envoyer: (lot) => lots.push(lot),
    horloge: () => horloge.t,
  });
  const liste = () => lots.flatMap((lot) => lot.liste);
  return { journal, horloge, lots, liste };
}

const echange = (selection, envoyes, recus, coupe = false) => ({
  ...{ bus: 'SPIEXT', origine: 'simule', coupe, selection },
  parties: [{ sens: 'double', envoyes, recus }],
});

test('without the selection, one exchange per transfer', () => {
  const { journal, liste } = banc();
  journal.transferer([1, 2], [0, 0], false);
  journal.transferer([3], [3], false);
  journal.vider();
  assert.deepEqual(liste(), [echange(false, [1, 2], [0, 0]), echange(false, [3], [3])]);
});

test('one exchange per selection, ended by its release', () => {
  const { journal, liste } = banc();
  journal.transferer([1], [0], true);
  journal.transferer([2, 3], [2, 3], true);
  journal.expedier();
  assert.deepEqual(liste(), [], 'the selection is not released yet');
  journal.liberer();
  journal.transferer([4], [4], true);
  journal.liberer();
  journal.liberer();
  journal.vider();
  assert.deepEqual(liste(), [echange(true, [1, 2, 3], [0, 2, 3]), echange(true, [4], [4])]);
});

test('what ran is over with the selection held: its exchange leaves', () => {
  const { journal, liste } = banc();
  journal.transferer([1], [1], true);
  journal.vider();
  assert.deepEqual(liste(), [echange(true, [1], [1])]);
  journal.transferer([2], [2], true);
  journal.vider();
  assert.deepEqual(liste().at(-1), echange(true, [2], [2]));
});

test('a long one is cut, and goes on in another one', () => {
  const { journal, liste } = banc();
  const octets = Array.from({ length: 2 * OCTETS_MAX + 1 }, (_, i) => i & 0xff);
  journal.transferer(octets, octets, false);
  journal.vider();
  assert.deepEqual(
    liste().map((e) => [e.coupe, e.parties[0].envoyes.length, e.parties[0].recus.length]),
    [
      [true, OCTETS_MAX, OCTETS_MAX],
      [true, OCTETS_MAX, OCTETS_MAX],
      [false, 1, 1],
    ],
  );
  assert.deepEqual(
    liste().flatMap((e) => e.parties[0].envoyes),
    octets,
  );
});

test('a selection held for ever: its exchanges leave as they are full', () => {
  const { journal, liste } = banc();
  for (let i = 0; i <= OCTETS_MAX; i++) journal.transferer([i & 0xff], [0], true);
  journal.expedier();
  assert.deepEqual(
    liste().map((e) => [e.coupe, e.selection, e.parties[0].envoyes.length]),
    [[true, true, OCTETS_MAX]],
  );
});

test('the line that made an exchange, the observed one', () => {
  const { journal, liste } = banc();
  journal.pendant({ ligne: 3, passage: 1 });
  journal.transferer([1], [1], false);
  journal.sortir();
  journal.transferer([2], [2], false);
  journal.vider();
  assert.deepEqual(
    liste().map((e) => e.pendant),
    [{ ligne: 3, passage: 1 }, undefined],
  );
});

test('without a pause, batches every 100 ms with the last ones', () => {
  const { journal, horloge, lots } = banc();
  for (let i = 0; i < 2000; i++) {
    horloge.t = i;
    journal.transferer([i & 0xff], [0], false);
  }
  assert.ok(lots.length >= 19 && lots.length <= 21, `${lots.length} batches`);
  assert.ok(lots.every((lot) => lot.liste.length <= 500));
});
