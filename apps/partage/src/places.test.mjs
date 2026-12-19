import test from 'node:test';
import assert from 'node:assert/strict';
import { creerPlaces } from './places.mjs';

test('caps: 429 for an address at its maximum, 503 when the service is full', () => {
  const places = creerPlaces({ total: 3, parAdresse: 2 });
  const prises = ['a', 'a', 'b'].map((cle) => places.prendre(cle));
  assert.ok(prises.every(({ refus }) => refus === undefined));
  assert.deepEqual(places.prendre('c').refus, { code: 503, erreur: 'occupe' });
  prises[2].rendre();
  assert.deepEqual(places.prendre('a').refus, { code: 429, erreur: 'trop-a-la-fois' });
  assert.equal(places.prendre('c').refus, undefined);
  assert.equal(places.occupees(), 3);
});

test('a place given back twice counts once', () => {
  const places = creerPlaces({ total: 2, parAdresse: 3 });
  const { rendre } = places.prendre('a');
  places.prendre('a');
  rendre();
  rendre();
  assert.equal(places.occupees(), 1);
  assert.equal(places.prendre('a').refus, undefined);
  assert.equal(places.prendre('a').refus.code, 503);
});

test('defaults: 30 for the service, 20 per address', () => {
  const places = creerPlaces();
  const prendre = (cle) => Array.from({ length: 31 }, () => places.prendre(cle).refus?.code);
  assert.equal(prendre('a').indexOf(429), 20);
  assert.equal(prendre('b').indexOf(503), 10);
  assert.equal(places.occupees(), 30);
});
