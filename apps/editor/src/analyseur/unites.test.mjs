import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formaterFrequence,
  formaterInstant,
  formaterMesure,
  formaterTemps,
  graduations,
  pourcent,
} from './unites.mjs';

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

test('formaterMesure: 4 significant digits, trailing zeros kept', () => {
  assert.equal(formaterMesure(0.001), '1,000 ms');
  assert.equal(formaterMesure(0.00095), '950,0 µs');
  assert.equal(formaterMesure(2), '2,000 s');
  assert.equal(formaterMesure(0.1), '100,0 ms');
});

test('formaterFrequence of a measure keeps 3 significant digits', () => {
  assert.equal(formaterFrequence(1000, { zeros: true }), '1,00 kHz');
  assert.equal(formaterFrequence(1 / 0.00095, { zeros: true }), '1,05 kHz');
  assert.equal(formaterFrequence(50, { zeros: true }), '50,0 Hz');
});

test('formaterInstant: a sample from the start, in ms with 3 decimals, none lost', () => {
  assert.equal(formaterInstant(400, 100000), '4,000 ms');
  assert.equal(formaterInstant(15004, 1e6), '15,004 ms');
  assert.equal(formaterInstant(12345, 1e4), '1\u202f234,500 ms');
  assert.equal(formaterInstant(20000, 1000), '20\u202f000,000 ms');
});

test('before the edge of a triggered capture, the times are negative', () => {
  assert.equal(formaterInstant(900, 100000, 1000), '\u22121,000 ms');
  assert.equal(formaterInstant(1000, 100000, 1000), '0,000 ms');
  assert.deepEqual(graduations({ de: 0, a: 10000 }, 100000, 1000), [
    '\u221210 ms',
    '10 ms',
    '30 ms',
    '50 ms',
    '70 ms',
    '90 ms',
  ]);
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
    '1\u202f000 µs',
    '1\u202f100 µs',
    '1\u202f200 µs',
    '1\u202f300 µs',
    '1\u202f400 µs',
    '1\u202f500 µs',
  ]);
});

test('graduations deep in a capture keep every digit, at the sample resolution', () => {
  assert.deepEqual(graduations({ de: 15000, a: 15020 }, 1e6), [
    '15\u202f000 µs',
    '15\u202f004 µs',
    '15\u202f008 µs',
    '15\u202f012 µs',
    '15\u202f016 µs',
    '15\u202f020 µs',
  ]);
  assert.deepEqual(graduations({ de: 12345, a: 12395 }, 1e4), [
    '1\u202f234,5 ms',
    '1\u202f235,5 ms',
    '1\u202f236,5 ms',
    '1\u202f237,5 ms',
    '1\u202f238,5 ms',
    '1\u202f239,5 ms',
  ]);
  // One decimal count for all the labels of a window.
  assert.deepEqual(graduations({ de: 3506, a: 4756 }, 1e5), [
    '35,06 ms',
    '37,56 ms',
    '40,06 ms',
    '42,56 ms',
    '45,06 ms',
    '47,56 ms',
  ]);
  assert.deepEqual(graduations({ de: 0, a: 1250 }, 1e5), [
    '0,0 ms',
    '2,5 ms',
    '5,0 ms',
    '7,5 ms',
    '10,0 ms',
    '12,5 ms',
  ]);
  // A step that falls between samples: rounded to the sample period.
  assert.deepEqual(graduations({ de: 0, a: 21 }, 1e6), [
    '0 µs',
    '4 µs',
    '8 µs',
    '13 µs',
    '17 µs',
    '21 µs',
  ]);
});

test('graduations of a window of 1 s or more are in seconds', () => {
  assert.deepEqual(graduations({ de: 0, a: 20000 }, 1000), [
    '0 s',
    '4 s',
    '8 s',
    '12 s',
    '16 s',
    '20 s',
  ]);
});

test('pourcent: one decimal at most', () => {
  assert.equal(pourcent(0.25), '25');
  assert.equal(pourcent(1 / 3), '33,3');
});
