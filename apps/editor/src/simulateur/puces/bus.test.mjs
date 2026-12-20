import assert from 'node:assert/strict';
import test from 'node:test';
import { creerAccesRegistres, creerBus } from './bus.mjs';

function creerPuce(taille = 256) {
  const registres = new Uint8Array(taille);
  return creerAccesRegistres({
    taille,
    lireRegistre: (r) => registres[r],
    ecrireRegistre: (r, v) => (registres[r] = v),
  });
}

test('a chip answers at its address only', () => {
  const bus = creerBus({ 0x76: creerPuce() });
  assert.equal(bus.repond(0x76), true);
  assert.equal(bus.repond(0x20), false);
  assert.equal(bus.ecrire(0x76, []), true);
  assert.equal(bus.ecrire(0x20, []), false);
  assert.equal(bus.lire(0x20, 1), null);
});

test('the registers are written and read one after the other', () => {
  const bus = creerBus({ 1: creerPuce() });
  bus.ecrire(1, [0x10, 5, 6, 7]);
  bus.ecrire(1, [0x11]);
  assert.deepEqual([...bus.lire(1, 2)], [6, 7]);
  assert.deepEqual([...bus.lire(1, 1)], [0]);
  const petite = creerBus({ 1: creerPuce(3) });
  petite.ecrire(1, [2, 8, 9]);
  petite.ecrire(1, [2]);
  assert.deepEqual([...petite.lire(1, 2)], [8, 9]);
});

test('a chip held in reset does not answer', () => {
  let presente = false;
  const bus = creerBus({ 1: { ...creerPuce(), presente: () => presente } });
  assert.equal(bus.repond(1), false);
  presente = true;
  assert.equal(bus.repond(1), true);
});
