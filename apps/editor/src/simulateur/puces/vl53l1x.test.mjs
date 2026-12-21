import assert from 'node:assert/strict';
import test from 'node:test';
import { creerVl53l1x, PERIODE_MS } from './vl53l1x.mjs';

function puce(mm = 500) {
  let t = 0;
  const etat = { mm };
  const vl = creerVl53l1x({ distance: () => etat.mm, maintenant: () => t });
  const lire = (registre, n) => {
    vl.ecrire([registre >> 8, registre & 0xff]);
    return [...vl.lire(n)];
  };
  const ecrire = (registre, ...valeurs) => vl.ecrire([registre >> 8, registre & 0xff, ...valeurs]);
  return { etat, lire, ecrire, attendre: (ms) => (t += ms) };
}

test('the model id, on 16-bit addresses', () => {
  assert.deepEqual(puce().lire(0x010f, 2), [0xea, 0xcc]);
});

test('a measure is ready a period after the start, and again after each clear', () => {
  const p = puce(1234);
  assert.equal(p.lire(0x0031, 1)[0] & 1, 0, 'not ranging');
  p.ecrire(0x0087, 0x40);
  p.attendre(PERIODE_MS - 1);
  assert.equal(p.lire(0x0031, 1)[0] & 1, 0);
  p.attendre(1);
  assert.equal(p.lire(0x0031, 1)[0] & 1, 1);
  const bloc = p.lire(0x0089, 17);
  assert.equal(bloc[0] & 0x1f, 9, 'valid');
  assert.equal((bloc[13] << 8) | bloc[14], 1234);
  p.ecrire(0x0086, 0x01);
  assert.equal(p.lire(0x0031, 1)[0] & 1, 0, 'cleared');
  p.etat.mm = Infinity;
  p.attendre(PERIODE_MS);
  assert.equal(p.lire(0x0089, 1)[0] & 0x1f, 4, 'nothing seen: signal failed');
});

test('stopped by the soft reset or by SYSTEM_START', () => {
  const p = puce();
  p.ecrire(0x0087, 0x40);
  p.ecrire(0x0000, 0x00);
  p.attendre(PERIODE_MS);
  assert.equal(p.lire(0x0031, 1)[0] & 1, 0);
  p.ecrire(0x0000, 0x01);
  p.ecrire(0x0087, 0x40);
  p.ecrire(0x0087, 0x00);
  p.attendre(PERIODE_MS);
  assert.equal(p.lire(0x0031, 1)[0] & 1, 0);
});

test('an active-low interrupt reverses data ready', () => {
  const p = puce();
  p.ecrire(0x0030, 0x11);
  assert.equal(p.lire(0x0031, 1)[0] & 1, 1, 'not ready: high');
});
