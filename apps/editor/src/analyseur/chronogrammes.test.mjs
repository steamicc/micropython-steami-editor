import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvDeCapture, marches, mesurer, nomDuCsvCapture, zoomer } from './chronogrammes.mjs';

const nombre = (points) => (points === '' ? 0 : points.split(' ').length);

test('marches: a constant signal is 2 points', () => {
  const e = new Uint8Array(500).fill(1);
  assert.equal(marches(e, 0, { de: 0, a: 500 }), '0,4 1000,4');
  assert.equal(marches(new Uint8Array(500), 0, { de: 0, a: 500 }), '0,20 1000,20');
});

test('marches: a single sample and an empty range', () => {
  assert.equal(marches(Uint8Array.of(1), 0, { de: 0, a: 1 }), '0,4 1000,4');
  assert.equal(marches(Uint8Array.of(1), 0, { de: 0, a: 0 }), '');
});

test('marches: one level change gives a vertical step at the right column', () => {
  const e = new Uint8Array(100);
  e.fill(1, 50);
  assert.equal(marches(e, 0, { de: 0, a: 100 }), '0,20 500,20 500,4 1000,4');
});

test('marches: reads the bit of the channel and the sub-range', () => {
  const e = Uint8Array.of(2, 2, 0, 0);
  assert.equal(marches(e, 1, { de: 1, a: 4, largeur: 30 }), '0,4 10,4 10,20 30,20');
});

test('marches: 20000 alternating samples stay within 2000 points', () => {
  const e = new Uint8Array(20000).map((_, i) => i % 2);
  const p = marches(e, 0, { de: 0, a: 20000 });
  assert.ok(nombre(p) <= 2000);
  assert.ok(nombre(p) >= 1000);
  assert.ok(p.startsWith('0,'));
  // each column holds both levels: a full vertical line
  const [x1, y1, x2, y2] = p.split(' ').slice(0, 2).join(',').split(',');
  assert.equal(x1, x2);
  assert.notEqual(y1, y2);
});

test('marches: a decimated edge lands in its column', () => {
  const e = new Uint8Array(10000);
  e.fill(1, 5000);
  const points = marches(e, 0, { de: 0, a: 10000 }).split(' ');
  assert.ok(points.length <= 2000);
  assert.ok(points.includes('500,20') || points.includes('500,4'));
  assert.equal(points.at(-1), '1000,4');
});

test('zoomer keeps the centre in place and the bounds', () => {
  assert.deepEqual(zoomer({ de: 0, a: 1000 }, 0.5, 500, 1000), { de: 250, a: 750 });
  assert.deepEqual(zoomer({ de: 0, a: 1000 }, 0.5, 0, 1000), { de: 0, a: 500 });
  assert.deepEqual(zoomer({ de: 250, a: 750 }, 2, 500, 1000), { de: 0, a: 1000 });
  assert.deepEqual(zoomer({ de: 0, a: 1000 }, 2, 500, 1000), { de: 0, a: 1000 });
  assert.deepEqual(zoomer({ de: 100, a: 200 }, 2, 190, 1000), { de: 10, a: 210 });
});

test('zoomer never goes under 20 samples (or n)', () => {
  assert.deepEqual(zoomer({ de: 0, a: 40 }, 0.01, 20, 1000), { de: 10, a: 30 });
  assert.deepEqual(zoomer({ de: 0, a: 10 }, 0.01, 5, 10), { de: 0, a: 10 });
});

test('mesurer: PWM 25 % at 1 kHz', () => {
  const e = new Uint8Array(1000).map((_, i) => (i % 100 < 25 ? 1 : 0));
  const m = mesurer(
    { broches: ['P1'], frequence: 100000, echantillons: e },
    { a: 0, b: 100, voie: 0 },
  );
  assert.equal(m.duree, 0.001);
  assert.equal(m.frequence, 1000);
  assert.equal(m.rapportCyclique, 0.25);
  const inverse = mesurer(
    { broches: ['P1'], frequence: 100000, echantillons: e },
    { a: 100, b: 0, voie: 0 },
  );
  assert.deepEqual(inverse, m);
});

test('mesurer: a === b has no frequency nor duty cycle', () => {
  const c = { broches: ['P1'], frequence: 1000, echantillons: Uint8Array.of(1, 0) };
  assert.deepEqual(mesurer(c, { a: 1, b: 1, voie: 0 }), {
    duree: 0,
    frequence: null,
    rapportCyclique: null,
  });
});

test('csvDeCapture: BOM, semicolons, CRLF, decimal comma', () => {
  const c = { broches: ['P1', 'P3'], frequence: 1000, echantillons: Uint8Array.of(1, 0, 3) };
  assert.equal(
    csvDeCapture(c),
    '\uFEFFtemps (ms);P1;P3\r\n0,000;1;0\r\n1,000;0;0\r\n2,000;1;1\r\n',
  );
});

test('nomDuCsvCapture', () => {
  assert.equal(nomDuCsvCapture('Mon projet'), 'Mon projet-analyseur.csv');
});
