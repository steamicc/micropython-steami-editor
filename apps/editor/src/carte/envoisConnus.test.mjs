import assert from 'node:assert/strict';
import test from 'node:test';
import { CLE_ENVOIS, LIMITE_ENVOIS, lireEnvoi, retenirEnvoi } from './envoisConnus.mjs';

function faux() {
  const m = new Map();
  return { getItem: (c) => m.get(c) ?? null, setItem: (c, v) => m.set(c, v), m };
}

test('what a project sent to a board is found again, whatever the case of the name', () => {
  const s = faux();
  retenirEnvoi({ projet: 'p', carte: 'A' }, 'main.py', 'h1', s);
  retenirEnvoi({ projet: 'p', carte: 'A' }, 'Capteurs.py', 'h2', s);
  assert.equal(lireEnvoi({ projet: 'p', carte: 'A' }, 'MAIN.PY', s), 'h1');
  assert.equal(lireEnvoi({ projet: 'p', carte: 'A' }, 'capteurs.py', s), 'h2');
  assert.equal(lireEnvoi({ projet: 'p', carte: 'B' }, 'main.py', s), null);
  assert.equal(lireEnvoi({ projet: 'q', carte: 'A' }, 'main.py', s), null);
});

test('a board without a serial number is never known', () => {
  const s = faux();
  retenirEnvoi({ projet: 'p', carte: null }, 'main.py', 'h1', s);
  assert.equal(lireEnvoi({ projet: 'p', carte: null }, 'main.py', s), null);
});

test('storage missing, refused or damaged: nothing is known, nothing breaks', () => {
  const refus = {
    getItem() {
      throw new Error('refused');
    },
    setItem() {
      throw new Error('refused');
    },
  };
  const abime = faux();
  abime.setItem(CLE_ENVOIS, '{"version":1,"envois":[null,3,{"projet":"p"}]}');
  for (const s of [refus, undefined, null, abime]) {
    assert.equal(lireEnvoi({ projet: 'p', carte: 'A' }, 'main.py', s ?? null), null);
    retenirEnvoi({ projet: 'p', carte: 'A' }, 'main.py', 'h', s ?? null);
  }
  assert.equal(lireEnvoi({ projet: 'p', carte: 'A' }, 'main.py', abime), 'h');
  // A name that objects have too is not "known".
  assert.equal(lireEnvoi({ projet: 'p', carte: 'A' }, 'constructor', abime), null);
});

test('the oldest are forgotten', () => {
  const s = faux();
  for (let i = 0; i <= LIMITE_ENVOIS; i++) {
    retenirEnvoi({ projet: `p${i}`, carte: 'A' }, 'main.py', 'h', s);
  }
  assert.equal(lireEnvoi({ projet: 'p0', carte: 'A' }, 'main.py', s), null);
  assert.equal(lireEnvoi({ projet: 'p1', carte: 'A' }, 'main.py', s), 'h');
});
