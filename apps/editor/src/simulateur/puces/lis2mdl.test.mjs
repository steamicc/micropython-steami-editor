import assert from 'node:assert/strict';
import test from 'node:test';
import { creerLis2mdl } from './lis2mdl.mjs';

function puce() {
  const etat = { champ: [3, -1.5, 45], temperature: 29 };
  const mag = creerLis2mdl({ champ: () => etat.champ, temperature: () => etat.temperature });
  const lire = (registre, n = 1) => {
    mag.ecrire([registre]);
    return [...mag.lire(n)];
  };
  // As the driver: 0x68 | 0x80, six bytes.
  const vecteur = () => {
    const o = lire(0x68 | 0x80, 6);
    return [0, 2, 4].map((i) => (((o[i + 1] << 8) | o[i]) << 16) >> 16);
  };
  return { mag, etat, lire, vecteur };
}

test('it answers as a LIS2MDL, idle after a reset', () => {
  const { mag, lire } = puce();
  assert.deepEqual(lire(0x4f), [0x40]);
  assert.deepEqual(lire(0x60), [0x03]);
  mag.ecrire([0x60, 0x80]);
  assert.deepEqual(lire(0x60), [0x80], 'read back');
  mag.ecrire([0x62, 0x10]);
  mag.ecrire([0x60, 0x20]);
  assert.deepEqual(lire(0x60, 3), [0x03, 0, 0], 'soft reset');
  mag.ecrire([0x4f, 0]);
  assert.deepEqual(lire(0x4f), [0x40], 'read only');
});

test('continuous: each read has the field, 0.15 µT a unit; idle keeps it', () => {
  const { mag, etat, lire, vecteur } = puce();
  assert.deepEqual(lire(0x67), [0], 'idle: no data');
  mag.ecrire([0x60, 0x80]);
  assert.deepEqual(lire(0x67), [0x08]);
  assert.deepEqual(vecteur(), [20, -10, 300]);
  etat.champ = [0, 20, 43];
  assert.deepEqual(vecteur(), [0, 133, 287]);
  mag.ecrire([0x60, 0x83]);
  etat.champ = [10, 10, 10];
  assert.deepEqual(vecteur(), [0, 133, 287], 'kept');
});

test('single: one measure, then idle again', () => {
  const { mag, lire, vecteur } = puce();
  mag.ecrire([0x60, 0x81]);
  assert.deepEqual(lire(0x67), [0x08]);
  assert.deepEqual(vecteur(), [20, -10, 300]);
  assert.deepEqual(lire(0x60), [0x83]);
  assert.deepEqual(lire(0x67), [0]);
});

test('the hard-iron offsets come off; the temperature has 8 units a degree from 25 °C', () => {
  const { mag, lire, vecteur } = puce();
  mag.ecrire([0x45, 20, 0, 0xf6, 0xff, 0, 0]);
  mag.ecrire([0x60, 0x80]);
  assert.deepEqual(vecteur(), [0, 0, 300]);
  assert.deepEqual([lire(0x6e)[0], lire(0x6f)[0]], [32, 0]);
});
