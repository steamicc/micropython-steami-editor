import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  allerAuFront,
  changeEntre,
  csvDeCapture,
  deplacer,
  etatA,
  marches,
  mesurer,
  niveauA,
  nomDuCsvCapture,
  zoomer,
} from './chronogrammes.mjs';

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

test('csvDeCapture: 0 ms at the edge of a triggered capture', () => {
  const c = { broches: ['P1'], frequence: 1000, echantillons: Uint8Array.of(1, 0), front: 1 };
  assert.equal(csvDeCapture(c), '\uFEFFtemps (ms);P1\r\n-1,000;1\r\n0,000;0\r\n');
});

test('nomDuCsvCapture', () => {
  assert.equal(nomDuCsvCapture('Mon projet'), 'Mon projet-analyseur.csv');
});

test('niveauA: the level of one channel, null past the last sample', () => {
  const capture = { echantillons: Uint8Array.from([0, 2]) };
  assert.equal(niveauA(capture, 0, 1), 0);
  assert.equal(niveauA(capture, 1, 1), 1);
  assert.equal(niveauA(capture, 1, 2), null);
});

test('changeEntre: an edge between the cursors, in either order', () => {
  const capture = { echantillons: Uint8Array.from([0, 0, 0, 1, 1, 1]) };
  assert.equal(changeEntre(capture, 0, 2), false);
  assert.equal(changeEntre(capture, 3, 6), false);
  assert.equal(changeEntre(capture, 2, 3), true);
  assert.equal(changeEntre(capture, 6, 0), true);
});

test('deplacer: steps of the window, kept in the capture, the window follows', () => {
  const vue = { de: 0, a: 2000 };
  assert.deepEqual(deplacer(vue, 500, 'ArrowRight', 2000), { i: 510, ...vue });
  assert.deepEqual(deplacer(vue, 500, 'PageDown', 2000), { i: 300, ...vue });
  assert.deepEqual(deplacer(vue, 5, 'ArrowLeft', 2000), { i: 0, ...vue });
  assert.deepEqual(deplacer(vue, null, 'ArrowRight', 2000), { i: 1010, ...vue });
  assert.equal(deplacer(vue, 500, 'Tab', 2000), null);
  const zoom = { de: 100, a: 120 };
  assert.deepEqual(deplacer(zoom, 110, 'ArrowLeft', 2000), { i: 109, ...zoom });
  assert.deepEqual(deplacer(zoom, 120, 'ArrowRight', 2000), { i: 121, de: 101, a: 121 });
  assert.deepEqual(deplacer(zoom, 110, 'Home', 2000), { i: 0, de: 0, a: 20 });
  assert.deepEqual(deplacer(zoom, 110, 'End', 2000), { i: 2000, de: 1980, a: 2000 });
});

const fronts = { broches: ['P1', 'P2'], echantillons: new Uint8Array(1000) };
fronts.echantillons.fill(1, 100, 400); // P1 up at 100
fronts.echantillons.fill(2, 400, 900); // P1 down and P2 up at 400, P2 down at 900

test('allerAuFront: the next edge on any channel, exactly', () => {
  const vue = { de: 0, a: 1000 };
  assert.deepEqual(allerAuFront(fronts, vue, 0, 1), { i: 100, ...vue });
  assert.deepEqual(allerAuFront(fronts, vue, 100, 1), { i: 400, ...vue });
  assert.deepEqual(allerAuFront(fronts, vue, 400, -1), { i: 100, ...vue });
  assert.deepEqual(allerAuFront(fronts, vue, 1000, -1), { i: 900, ...vue });
  assert.equal(allerAuFront(fronts, vue, 900, 1), null);
  assert.equal(allerAuFront(fronts, vue, 100, -1), null);
  assert.equal(allerAuFront({ echantillons: new Uint8Array(50) }, { de: 0, a: 50 }, null, 1), null);
});

test('allerAuFront: a cursor not placed yet starts from the edges of the window', () => {
  const vue = { de: 200, a: 950 };
  assert.deepEqual(allerAuFront(fronts, vue, null, 1), { i: 400, ...vue });
  assert.deepEqual(allerAuFront(fronts, vue, null, -1), { i: 900, ...vue });
});

test('allerAuFront: the window centres on an edge outside it, within the capture', () => {
  assert.deepEqual(allerAuFront(fronts, { de: 100, a: 200 }, 150, 1), { i: 400, de: 350, a: 450 });
  assert.deepEqual(allerAuFront(fronts, { de: 600, a: 900 }, 400, -1), { i: 100, de: 0, a: 300 });
  assert.deepEqual(allerAuFront(fronts, { de: 400, a: 700 }, 500, 1), { i: 900, de: 700, a: 1000 });
});

test('etatA: what changes at a sample, or every level', () => {
  assert.deepEqual(etatA(fronts, 100), [{ broche: 'P1', niveau: 1, change: true }]);
  assert.deepEqual(etatA(fronts, 400), [
    { broche: 'P1', niveau: 0, change: true },
    { broche: 'P2', niveau: 1, change: true },
  ]);
  assert.deepEqual(etatA(fronts, 0), [
    { broche: 'P1', niveau: 0, change: false },
    { broche: 'P2', niveau: 0, change: false },
  ]);
  assert.deepEqual(etatA(fronts, 1000), []);
});
