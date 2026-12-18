import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formaterFrequence, formaterTemps, graduations, pourcent } from './unites.mjs';

test('formaterFrequence: Hz, kHz or MHz', () => {
  assert.equal(formaterFrequence(1000), '1 kHz');
  assert.equal(formaterFrequence(10000), '10 kHz');
  assert.equal(formaterFrequence(100000), '100 kHz');
  assert.equal(formaterFrequence(1000000), '1 MHz');
  assert.equal(formaterFrequence(50), '50 Hz');
  assert.equal(formaterFrequence(1 / 0.00099), '1,01 kHz');
});

test('formaterTemps: s, ms or µs, with a decimal comma', () => {
  assert.equal(formaterTemps(2), '2 s');
  assert.equal(formaterTemps(0.1), '100 ms');
  assert.equal(formaterTemps(0.0025), '2,5 ms');
  assert.equal(formaterTemps(0.00002), '20 µs');
  assert.equal(formaterTemps(20), '20 s');
});

test('formaterTemps in a given unit', () => {
  assert.equal(formaterTemps(0, 'ms'), '0 ms');
  assert.equal(formaterTemps(0.0004, 'ms'), '0,4 ms');
  assert.equal(formaterTemps(20, 'ms'), '20000 ms');
});

test('graduations: 6 times from the start to the end of the window, one unit', () => {
  assert.deepEqual(graduations({ de: 0, a: 1000 }, 100000), [
    '0 ms',
    '2 ms',
    '4 ms',
    '6 ms',
    '8 ms',
    '10 ms',
  ]);
  assert.deepEqual(graduations({ de: 100, a: 150 }, 100000), [
    '1000 µs',
    '1100 µs',
    '1200 µs',
    '1300 µs',
    '1400 µs',
    '1500 µs',
  ]);
});

test('pourcent: one decimal at most', () => {
  assert.equal(pourcent(0.25), '25');
  assert.equal(pourcent(1 / 3), '33,3');
});
