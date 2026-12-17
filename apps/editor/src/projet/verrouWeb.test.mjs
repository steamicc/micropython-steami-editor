import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FauxLocks } from './fauxLocks.mjs';
import { creerVerrouProjet } from './verrouWeb.mjs';

const attendre = () => new Promise((r) => setTimeout(r, 5));

test('the first tab gets the lock, the second one is read-only', async () => {
  const locks = new FauxLocks();
  const a = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  assert.equal(await a.initial, false);
  const b = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  assert.equal(await b.initial, true);
  await a.fermer();
  await b.fermer();
});

test('another project has its own lock', async () => {
  const locks = new FauxLocks();
  creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  const b = creerVerrouProjet({ projetId: 'q', locks, surPromotion() {} });
  assert.equal(await b.initial, false);
});

test('when the holder leaves, the waiting tab is promoted after reloading', async () => {
  const locks = new FauxLocks();
  const a = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  await a.initial;
  const journal = [];
  const b = creerVerrouProjet({
    projetId: 'p',
    locks,
    async surPromotion() {
      await attendre();
      journal.push('relu');
    },
  });
  assert.equal(await b.initial, true);
  assert.deepEqual(journal, []);
  await a.fermer();
  await attendre();
  await attendre();
  assert.deepEqual(journal, ['relu']);
  // It now holds the lock: a third tab is read-only.
  const c = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  assert.equal(await c.initial, true);
  await b.fermer();
  await c.fermer();
});

test('closing a waiting tab drops its request: no promotion', async () => {
  const locks = new FauxLocks();
  const a = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  await a.initial;
  let promu = false;
  const b = creerVerrouProjet({
    projetId: 'p',
    locks,
    surPromotion() {
      promu = true;
    },
  });
  await b.initial;
  await b.fermer();
  await a.fermer();
  await attendre();
  assert.equal(promu, false);
  assert.equal(locks.tenus.size, 0);
});

test('fermer resolves only when the lock is really free', async () => {
  const locks = new FauxLocks();
  const a = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  await a.initial;
  await a.fermer();
  assert.equal(locks.tenus.size, 0);
  const b = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  assert.equal(await b.initial, false);
});

test('an API that fails does not block the editor', async () => {
  const locks = {
    request: () => Promise.reject(new Error('SecurityError')),
  };
  const a = creerVerrouProjet({ projetId: 'p', locks, surPromotion() {} });
  assert.equal(await a.initial, false);
});
