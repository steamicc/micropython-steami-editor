import test from 'node:test';
import assert from 'node:assert/strict';
import { creerLimites, MAX_ADRESSES, SEUILS } from './limites.mjs';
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
  limites.lecture('10.0.0.1');
  limites.creation('10.0.0.2', 10);
  assert.equal(limites.adressesSuivies(), 2);
  horloge.t += 2 * MINUTE;
  limites.lecture('10.0.0.3');
  // '10.0.0.1' has no byte counter left to keep; '10.0.0.2' keeps today's bytes.
  assert.equal(limites.adressesSuivies(), 2);
  horloge.t += JOUR;
  limites.lecture('10.0.0.3');
  assert.equal(limites.adressesSuivies(), 1);
});

test('an invalid size gives 400 and touches no counter', async () => {
  const { limites } = await monter({ octetsJour: 100, octetsIpJour: 1000 });
  for (const taille of [NaN, -5, 1.5, Infinity, '10', undefined]) {
    assert.equal(limites.creation('a', taille), 400);
  }
  assert.equal(limites.creation('a', 100), null);
  assert.equal(limites.creation('a', 1), 507);
});

test('IPv6 addresses of one /64 share their counters', async () => {
  const { limites } = await monter({ lecturesMinute: 2 });
  assert.equal(limites.lecture('2001:db8:1:2::1'), null);
  assert.equal(limites.lecture('2001:0DB8:0001:0002:ffff:0:0:9'), null);
  assert.equal(limites.lecture('2001:DB8:1:2:1:2:3:4'), 429);
  assert.equal(limites.lecture('2001:db8:1:3::1'), null);
  assert.equal(limites.adressesSuivies(), 2);
});

test('an IPv4-mapped address counts as the IPv4 address', async () => {
  const { limites } = await monter({ lecturesMinute: 1 });
  assert.equal(limites.lecture('1.2.3.4'), null);
  assert.equal(limites.lecture('::ffff:1.2.3.4'), 429);
  assert.equal(limites.lecture('::FFFF:102:304'), 429);
  assert.equal(limites.adressesSuivies(), 1);
});

test('unparsable addresses share one key', async () => {
  const { limites } = await monter({ lecturesMinute: 1 });
  assert.equal(limites.lecture('pas une adresse'), null);
  assert.equal(limites.lecture(undefined), 429);
  assert.equal(limites.lecture('1:2:3'), 429);
  assert.equal(limites.adressesSuivies(), 1);
});

test('the map of addresses is capped: new keys get 429, known keys keep working', async () => {
  const { limites } = await monter();
  const plafonnee = creerLimites({ maintenant: () => Date.UTC(2026, 11, 19), maxAdresses: 2 });
  await plafonnee.recompter(creerStockageMemoire());
  assert.equal(plafonnee.lecture('1.1.1.1'), null);
  assert.equal(plafonnee.creation('2.2.2.2', 1), null);
  assert.equal(plafonnee.lecture('3.3.3.3'), 429);
  assert.equal(plafonnee.creation('3.3.3.3', 1), 429);
  assert.equal(plafonnee.adressesSuivies(), 2);
  assert.equal(plafonnee.lecture('1.1.1.1'), null);
  assert.equal(plafonnee.creation('2.2.2.2', 1), null);
  assert.equal(limites.adressesSuivies(), 0);
  assert.equal(MAX_ADRESSES, 100000);
});

test('recompter rejects when lister throws, and creations stay at 503', async () => {
  const limites = creerLimites({ maintenant: () => Date.UTC(2026, 11, 19) });
  const casse = {
    // eslint-disable-next-line require-yield
    async *lister() {
      throw new Error('store down');
    },
  };
  await assert.rejects(limites.recompter(casse), /store down/);
  assert.equal(limites.creation('a', 1), 503);
  await limites.recompter(creerStockageMemoire());
  assert.equal(limites.creation('a', 1), null);
});

test('overlapping recompter calls: only the latest publishes', async () => {
  const limites = creerLimites({ maintenant: () => Date.UTC(2026, 11, 19) });
  let liberer;
  const attente = new Promise((r) => (liberer = r));
  const lent = {
    async *lister() {
      await attente;
      yield { id: 'x', taille: 1000, date: 0 };
    },
  };
  const rapide = {
    async *lister() {
      yield { id: 'y', taille: 7, date: 0 };
    },
  };
  const premier = limites.recompter(lent);
  await limites.recompter(rapide);
  assert.equal(limites.creation('a', 1), null);
  liberer();
  await premier;
  // The slow, older count did not overwrite the total (a total of 1000 would not matter
  // here, so check with a small ceiling through a second instance of the same flow).
  const l2 = creerLimites({
    maintenant: () => Date.UTC(2026, 11, 19),
    seuils: { octetsTotal: 10 },
  });
  let liberer2;
  const attente2 = new Promise((r) => (liberer2 = r));
  const p1 = l2.recompter({
    async *lister() {
      await attente2;
      yield { id: 'x', taille: 1000, date: 0 };
    },
  });
  await l2.recompter(rapide);
  liberer2();
  await p1;
  assert.equal(l2.creation('a', 3), null);
  assert.equal(l2.creation('a', 1), 507);
});

test('a latest failing recompter is not rescued by an older success', async () => {
  const limites = creerLimites({ maintenant: () => Date.UTC(2026, 11, 19) });
  let liberer;
  const attente = new Promise((r) => (liberer = r));
  const p1 = limites.recompter({
    // eslint-disable-next-line require-yield
    async *lister() {
      await attente;
    },
  });
  await assert.rejects(
    limites.recompter({
      // eslint-disable-next-line require-yield
      async *lister() {
        throw new Error('boom');
      },
    }),
  );
  liberer();
  await p1;
  assert.equal(limites.creation('a', 1), 503);
});

test('a day rollover during the count: the bytes of the new day are counted', async () => {
  const horloge = { t: Date.UTC(2026, 11, 19, 23, 59) };
  const maintenant = () => horloge.t;
  const limites = creerLimites({ maintenant, seuils: { octetsJour: 50, octetsIpJour: 1000 } });
  const hier = horloge.t;
  await limites.recompter({
    async *lister() {
      yield { id: 'x', taille: 50, date: hier };
      horloge.t += 2 * MINUTE;
    },
  });
  // Yesterday's copy no longer counts against the quota of the new day.
  assert.equal(limites.creation('a', 50), null);
});

test('creationsEpuisees: says it without counting, until the next minute', async () => {
  let t = Date.UTC(2026, 11, 19);
  const limites = creerLimites({ maintenant: () => t, seuils: { creationsMinute: 2 } });
  await limites.recompter(creerStockageMemoire());
  for (let i = 0; i < 5; i += 1) assert.equal(limites.creationsEpuisees('203.0.113.1'), false);
  assert.equal(limites.adressesSuivies(), 0);
  limites.creation('203.0.113.1', 1);
  assert.equal(limites.creationsEpuisees('203.0.113.1'), false);
  limites.creation('203.0.113.1', 1);
  assert.equal(limites.creationsEpuisees('203.0.113.1'), true);
  assert.equal(limites.creationsEpuisees('203.0.113.2'), false);
  t += 60 * 1000;
  assert.equal(limites.creationsEpuisees('203.0.113.1'), false);
});
