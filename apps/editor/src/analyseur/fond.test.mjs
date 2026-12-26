import assert from 'node:assert/strict';
import test from 'node:test';
import { separerFond } from './fond.mjs';

const [a, b, fond1, fond2] = ['lecture', 'evenement', 'fond', 'fond'].map((genre, n) => ({
  genre,
  n,
}));

test('one list, as the board gives: the background goes apart, both in their order', () => {
  assert.deepEqual(separerFond({ liste: [fond1, a, fond2, b], oublies: 0 }), {
    liste: [a, b],
    oublies: 0,
    fond: { liste: [fond1, fond2], oublies: 0 },
  });
});

test('already apart, as the simulator gives: the same, with what is forgotten of each', () => {
  const venu = { liste: [a], oublies: 3, fond: { liste: [fond1], oublies: 7 } };
  const { liste, oublies, fond } = separerFond(venu);
  assert.equal(liste, venu.liste, 'the same list: nothing is drawn again');
  assert.equal(fond, venu.fond);
  assert.equal(oublies, 3);
});

test('a wrong or cut frame of a capture is with the background', () => {
  const douteuse = { genre: 'fond', douteux: true };
  const { liste, fond } = separerFond({ liste: [douteuse, a], oublies: 0 });
  assert.deepEqual([liste, fond.liste], [[a], [douteuse]]);
});
