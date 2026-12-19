import test from 'node:test';
import assert from 'node:assert/strict';
import { creerLimites, SEUILS } from './limites.mjs';
import { creerStockageMemoire } from './stockageMemoire.mjs';

const Mo = 1024 * 1024;
const JOUR = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

async function monter(seuils) {
  const horloge = { t: Date.UTC(2026, 11, 19, 10) };
  const maintenant = () => horloge.t;
  const limites = creerLimites({ maintenant, seuils });
  await limites.recompter(creerStockageMemoire({ maintenant }));
  return { horloge, limites, maintenant };
}

test('thresholds are the ones of the design', () => {
  assert.deepEqual(SEUILS, {
    creationsMinute: 60,
    lecturesMinute: 300,
    octetsIpJour: 50 * Mo,
    octetsJour: 200 * Mo,
    octetsTotal: 10 * 1024 * Mo,
  });
});

test('the 61st creation in a minute gives 429, then it is possible again', async () => {
  const { limites, horloge } = await monter();
  for (let i = 0; i < 60; i += 1) assert.equal(limites.creation('1.1.1.1', 10), null);
  assert.equal(limites.creation('1.1.1.1', 10), 429);
  assert.equal(limites.creation('2.2.2.2', 10), null);
  horloge.t += MINUTE;
  assert.equal(limites.creation('1.1.1.1', 10), null);
});

test('reads: 300 per minute per address', async () => {
  const { limites, horloge } = await monter();
  for (let i = 0; i < 300; i += 1) assert.equal(limites.lecture('1.1.1.1'), null);
  assert.equal(limites.lecture('1.1.1.1'), 429);
  assert.equal(limites.lecture('2.2.2.2'), null);
  horloge.t += MINUTE;
  assert.equal(limites.lecture('1.1.1.1'), null);
});

test('bytes per address and per day, refused ones consume nothing', async () => {
  const { limites, horloge } = await monter();
  assert.equal(limites.creation('1.1.1.1', 30 * Mo), null);
  assert.equal(limites.creation('1.1.1.1', 21 * Mo), 429);
  assert.equal(limites.creation('1.1.1.1', 20 * Mo), null);
  assert.equal(limites.creation('1.1.1.1', 1), 429);
  horloge.t += JOUR;
  assert.equal(limites.creation('1.1.1.1', 50 * Mo), null);
});

test('a refused creation counts in the per-minute rate', async () => {
  const { limites } = await monter({ creationsMinute: 3, octetsIpJour: 10 });
  assert.equal(limites.creation('a', 100), 429);
  assert.equal(limites.creation('a', 100), 429);
  assert.equal(limites.creation('a', 100), 429);
  assert.equal(limites.creation('a', 1), 429);
});

test('day quota gives 507 while reads still pass, and resets the next day', async () => {
  const { limites, horloge } = await monter({ octetsJour: 100, octetsIpJour: 1000 });
  assert.equal(limites.creation('a', 60), null);
  assert.equal(limites.creation('b', 60), 507);
  assert.equal(limites.lecture('b'), null);
  assert.equal(limites.creation('b', 40), null);
  horloge.t += JOUR;
  assert.equal(limites.creation('b', 60), null);
});

test('total quota gives 507', async () => {
  const { limites } = await monter({ octetsTotal: 100, octetsJour: 1000, octetsIpJour: 1000 });
  assert.equal(limites.creation('a', 70), null);
  assert.equal(limites.creation('b', 40), 507);
  assert.equal(limites.lecture('b'), null);
});

test('recompter finds the total and the bytes of today from the store', async () => {
  const horloge = { t: Date.UTC(2026, 11, 19, 10) };
  const maintenant = () => horloge.t;
  const stockage = creerStockageMemoire({ maintenant });
  await stockage.creer('vieux', new Uint8Array(60), { etat: 'copie', empreinte: 'x' });
  horloge.t += 3 * JOUR;
  await stockage.creer('neuf', new Uint8Array(30), { etat: 'copie', empreinte: 'x' });
  const limites = creerLimites({
    maintenant,
    seuils: { octetsTotal: 100, octetsJour: 50, octetsIpJour: 1000 },
  });
  await limites.recompter(stockage);
  assert.equal(limites.creation('a', 21), 507); // today: 30 + 21 > 50
  assert.equal(limites.creation('a', 10), null); // today 40, total 100
  assert.equal(limites.creation('a', 1), 507); // total 101 > 100
});

test('total counts every object, not only today', async () => {
  const horloge = { t: Date.UTC(2026, 11, 19, 10) };
  const maintenant = () => horloge.t;
  const stockage = creerStockageMemoire({ maintenant });
  await stockage.creer('vieux', new Uint8Array(90), { etat: 'copie', empreinte: 'x' });
  horloge.t += 3 * JOUR;
  const limites = creerLimites({ maintenant, seuils: { octetsTotal: 100, octetsIpJour: 1000 } });
  await limites.recompter(stockage);
  assert.equal(limites.creation('a', 11), 507);
  assert.equal(limites.creation('a', 10), null);
});

test('before the end of recompter, creations answer 503 and reads pass', async () => {
  const maintenant = () => Date.UTC(2026, 11, 19);
  const limites = creerLimites({ maintenant });
  assert.equal(limites.creation('a', 1), 503);
  let liberer;
  const attente = new Promise((r) => (liberer = r));
  const stockage = {
    async *lister() {
      await attente;
      yield { id: 'x', taille: 5, date: maintenant() };
    },
  };
  const fin = limites.recompter(stockage);
  assert.equal(limites.creation('a', 1), 503);
  assert.equal(limites.lecture('a'), null);
  liberer();
  await fin;
  assert.equal(limites.creation('a', 1), null);
});

test('addresses are forgotten once their counters are over', async () => {
  const { limites, horloge } = await monter();
  limites.lecture('r1');
  limites.creation('c1', 10);
  assert.equal(limites.adressesSuivies(), 2);
  horloge.t += 2 * MINUTE;
  limites.lecture('autre');
  // 'r1' has no byte counter left to keep; 'c1' keeps today's bytes.
  assert.equal(limites.adressesSuivies(), 2);
  horloge.t += JOUR;
  limites.lecture('autre');
  assert.equal(limites.adressesSuivies(), 1);
});
