import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAiguille } from './aiguille.mjs';

// The images of the browser, one at a time, every 10 ms.
function banc() {
  let t = 1000;
  let prevue = null;
  const dessins = [];
  const aiguille = creerAiguille({
    dessiner: (part) => dessins.push(Math.round(part * 1000) / 1000),
    maintenant: () => t,
    planifier(fn) {
      assert.equal(prevue, null, 'one image at a time');
      prevue = fn;
      return 7;
    },
    annuler(n) {
      assert.equal(n, 7);
      prevue = null;
    },
  });
  return {
    ...{ aiguille, dessins },
    attend: () => prevue !== null,
    passer: (ms) => (t += ms),
    image(ms = 10) {
      t += ms;
      const fn = prevue;
      prevue = null;
      fn();
      return dessins.at(-1);
    },
  };
}

test('the needle goes to its value at its speed, then asks for no image', () => {
  const b = banc();
  b.aiguille.montrer(true);
  b.aiguille.viser(0, 1);
  assert.deepEqual(b.dessins, [0], 'the first one at once');
  assert.ok(!b.attend());
  b.aiguille.viser(0.5, 1);
  assert.equal(b.image(100), 0.1);
  assert.equal(b.image(200), 0.3);
  assert.equal(b.image(1000), 0.5);
  assert.ok(!b.attend());
  // The same again.
  b.aiguille.viser(0.5, 1);
  assert.ok(!b.attend());
  assert.equal(b.dessins.at(-1), 0.5);
});

test('a new value: it stops where it is, and goes there', () => {
  const b = banc();
  b.aiguille.montrer(true);
  b.aiguille.viser(0, 1);
  b.aiguille.viser(1, 1);
  b.image(300);
  b.passer(100);
  b.aiguille.viser(0.2, 1);
  assert.equal(b.dessins.at(-1), 0.4);
  assert.equal(b.image(100), 0.3);
  assert.equal(b.image(100), 0.2);
  assert.ok(!b.attend());
  // Without a speed: at once.
  b.aiguille.viser(1, null);
  assert.equal(b.dessins.at(-1), 1);
  assert.ok(!b.attend());
});

test('out of sight: no image, and the time goes on', () => {
  const b = banc();
  b.aiguille.viser(0, 1);
  b.aiguille.viser(1, 1);
  assert.ok(!b.attend(), 'nobody has seen it yet');
  b.passer(200);
  b.aiguille.montrer(true);
  assert.equal(b.dessins.at(-1), 0.2);
  assert.ok(b.attend());
  b.aiguille.montrer(false);
  assert.ok(!b.attend());
  b.passer(2000);
  b.aiguille.montrer(true);
  assert.equal(b.dessins.at(-1), 1);
  assert.ok(!b.attend());
  b.aiguille.viser(0, 1);
  b.aiguille.fermer();
  assert.ok(!b.attend());
});

test('a speed too great to be a number: at once', () => {
  const b = banc();
  b.aiguille.montrer(true);
  b.aiguille.viser(0, Infinity);
  b.aiguille.viser(1, Infinity);
  b.aiguille.viser(0.5, Infinity);
  assert.deepEqual(b.dessins, [0, 1, 0.5]);
  assert.ok(!b.attend());
});
