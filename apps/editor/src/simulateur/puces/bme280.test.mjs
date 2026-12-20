// What the driver reads is checked by moteur.essai.mjs; here, the modes of the chip.
import assert from 'node:assert/strict';
import test from 'node:test';
import { creerBme280 } from './bme280.mjs';

function creer() {
  const valeurs = { temperature: 20, humidite: 50, pression: 1000 };
  const puce = creerBme280((nom) => valeurs[nom]);
  return {
    valeurs,
    ecrire: (...octets) => puce.ecrire(octets),
    lire(registre, n = 1) {
      puce.ecrire([registre]);
      return [...puce.lire(n)];
    },
  };
}

test('the chip says what it is, and has measured nothing at power-on', () => {
  const puce = creer();
  assert.deepEqual(puce.lire(0xd0), [0x60]);
  assert.deepEqual(puce.lire(0xf7, 8), [0x80, 0, 0, 0x80, 0, 0, 0x80, 0]);
});

test('a forced measure is kept, and the chip sleeps again', () => {
  const puce = creer();
  puce.ecrire(0xf2, 1);
  puce.ecrire(0xf4, 0x25);
  assert.deepEqual(puce.lire(0xf4), [0x24]);
  const mesure = puce.lire(0xf7, 8);
  puce.valeurs.temperature = 30;
  assert.deepEqual(puce.lire(0xf7, 8), mesure);
  puce.ecrire(0xf4, 0x25);
  assert.notDeepEqual(puce.lire(0xf7, 8), mesure);
});

test('in normal mode, each read has new measures', () => {
  const puce = creer();
  puce.ecrire(0xf4, 0x27);
  const mesure = puce.lire(0xfa, 3);
  puce.valeurs.temperature = 30;
  assert.notDeepEqual(puce.lire(0xfa, 3), mesure);
});

test('a channel that is not asked for is not measured; a reset forgets all', () => {
  const puce = creer();
  puce.ecrire(0xf4, 0x21); // temperature only
  const [p, , , t] = puce.lire(0xf7, 8);
  assert.equal(p, 0x80);
  assert.notEqual(t, 0x80);
  puce.ecrire(0xe0, 0xb6);
  assert.deepEqual(puce.lire(0xf4), [0]);
  assert.equal(puce.lire(0xfa)[0], 0x80);
});
