import test from 'node:test';
import assert from 'node:assert/strict';
import { creerPlaces } from './places.mjs';

test('caps: 429 for an address at its maximum, 503 when the service is full', () => {
  const places = creerPlaces({ total: 3, parAdresse: 2 });
  const prises = ['a', 'a', 'b'].map((cle) => places.prendre(cle));
  assert.ok(prises.every(({ refus }) => refus === undefined));
  assert.equal(places.prendre('c').refus, 503);
  prises[2].rendre();
  assert.equal(places.prendre('a').refus, 429);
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
  assert.equal(places.prendre('a').refus, 503);
});

test('defaults: 80 for the service, 40 per address', () => {
  const places = creerPlaces();
  const prendre = (cle) => Array.from({ length: 41 }, () => places.prendre(cle).refus);
  assert.equal(prendre('a').indexOf(429), 40);
  assert.equal(prendre('b').indexOf(429), 40);
  assert.equal(places.occupees(), 80);
  assert.equal(places.prendre('c').refus, 503);
});
