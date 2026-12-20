import assert from 'node:assert/strict';
import test from 'node:test';
import { creerIsm330dl } from './ism330dl.mjs';

function puce(mesure = { acceleration: [0, 0, -1], rotation: [0, 0, 0] }) {
  const etat = { mesure, temperature: 30 };
  const imu = creerIsm330dl({ mesurer: () => etat.mesure, temperature: () => etat.temperature });
  const lire = (registre, n = 1) => {
    imu.ecrire([registre]);
    return [...imu.lire(n)];
  };
  const vecteur = (registre) => {
    const o = lire(registre, 6);
    return [0, 2, 4].map((i) => (((o[i + 1] << 8) | o[i]) << 16) >> 16);
  };
  return { imu, etat, lire, vecteur };
}

test('it answers as an ISM330DL, and a reset brings its registers back', () => {
  const { imu, lire } = puce();
  assert.deepEqual(lire(0x0f), [0x6a]);
  imu.ecrire([0x10, 0x4c, 0x40]);
  assert.deepEqual(lire(0x10, 2), [0x4c, 0x40], 'CTRL1_XL and CTRL2_G read back');
  imu.ecrire([0x12, 0x01]);
  assert.deepEqual(lire(0x10, 3), [0, 0, 0x04]);
  imu.ecrire([0x0f, 0]);
  assert.deepEqual(lire(0x0f), [0x6a], 'read only');
});

test('the status says new data for each part that is on', () => {
  const { imu, lire } = puce();
  assert.deepEqual(lire(0x1e), [0]);
  imu.ecrire([0x10, 0x40]);
  assert.deepEqual(lire(0x1e), [0b101]);
  imu.ecrire([0x11, 0x40]);
  assert.deepEqual(lire(0x1e), [0b111]);
});

test('the acceleration follows the range and saturates', () => {
  const { imu, etat, vecteur } = puce();
  imu.ecrire([0x10, 0x40]); // 104 Hz, ±2 g
  assert.deepEqual(vecteur(0x28), [0, 0, Math.round(-1000 / 0.061)]);
  imu.ecrire([0x10, 0x4c]); // ±8 g
  assert.deepEqual(vecteur(0x28), [0, 0, Math.round(-1000 / 0.244)]);
  etat.mesure = { acceleration: [3, -3, 0], rotation: [0, 0, 0] };
  assert.deepEqual(vecteur(0x28), [Math.round(3000 / 0.244), Math.round(-3000 / 0.244), 0]);
  imu.ecrire([0x10, 0x40]);
  assert.deepEqual(vecteur(0x28), [32767, -32768, 0], 'beyond ±2 g');
});

test('the rotation follows its range, and a part that is off keeps its values', () => {
  const { imu, etat, vecteur } = puce({ acceleration: [0, 0, -1], rotation: [100, -20, 0] });
  assert.deepEqual(vecteur(0x22), [0, 0, 0], 'off');
  imu.ecrire([0x11, 0x40]); // 250 dps
  assert.deepEqual(vecteur(0x22), [Math.round(100000 / 8.75), Math.round(-20000 / 8.75), 0]);
  imu.ecrire([0x11, 0x42]); // 125 dps
  assert.deepEqual(vecteur(0x22)[0], 22857);
  etat.mesure = { acceleration: [0, 0, -1], rotation: [400, 0, 0] };
  assert.deepEqual(vecteur(0x22)[0], 32767);
  imu.ecrire([0x11, 0x00]);
  etat.mesure = { acceleration: [0, 0, -1], rotation: [0, 0, 0] };
  assert.deepEqual(vecteur(0x22)[0], 32767, 'kept');
});

test('the temperature of the board, 256 LSB a degree from 25 °C', () => {
  const { imu, lire } = puce();
  imu.ecrire([0x10, 0x40]);
  assert.deepEqual(lire(0x20, 2), [0x00, 0x05]);
});
