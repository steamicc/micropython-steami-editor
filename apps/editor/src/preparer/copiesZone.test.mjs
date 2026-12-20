import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerCopiesZone } from './copiesZone.mjs';

test('one copy per board, kept until it is removed', () => {
  const m = new Map();
  const copies = creerCopiesZone({
    getItem: (cle) => m.get(cle) ?? null,
    setItem: (cle, v) => m.set(cle, v),
    removeItem: (cle) => m.delete(cle),
  });
  assert.equal(copies('A').garder('7b7d'), true);
  assert.equal(copies('B').lire(), null);
  assert.equal(copies('A').lire(), '7b7d');
  assert.equal(copies('A').garder(null), true);
  assert.equal(m.size, 0);
  m.set('steami-preparer-zone-A', 'pas une copie');
  assert.equal(copies('A').lire(), null);
});

test('without a storage, or a full one: garder() says that nothing is kept', () => {
  const pleine = {
    getItem: () => null,
    setItem() {
      throw new Error('QuotaExceededError');
    },
  };
  assert.equal(creerCopiesZone(null)('A').garder('7b7d'), false);
  assert.equal(creerCopiesZone(pleine)('A').garder('7b7d'), false);
});
