import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LONGUEUR_MAX_LIGNE, lireLigne } from './lignes.mjs';

const nu = (...valeurs) =>
  valeurs.map((valeur, i) => ({ graphique: '', serie: String(i + 1), valeur }));

test('the length limit is 200', () => {
  assert.equal(LONGUEUR_MAX_LIGNE, 200);
});

test('a single number', () => {
  assert.deepEqual(lireLigne('21.5'), nu(21.5));
  assert.deepEqual(lireLigne('-3'), nu(-3));
  assert.deepEqual(lireLigne('1e-05'), nu(1e-5));
  assert.deepEqual(lireLigne('.5'), nu(0.5));
  assert.deepEqual(lireLigne('-0.004'), nu(-0.004));
});

test('unnamed lists get ranks from 1', () => {
  assert.deepEqual(lireLigne('11,3,45'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('11, 3, 45'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('(11, 3, 45)'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('[11, 3, 45]'), nu(11, 3, 45));
  assert.deepEqual(lireLigne('(0.02, -0.01, 1.0)'), nu(0.02, -0.01, 1));
  assert.deepEqual(lireLigne('(7,)'), nu(7));
  assert.deepEqual(lireLigne('(1, 2,)'), nu(1, 2));
});

test('named values', () => {
  const attendu = [{ graphique: 'temp', serie: 'temp', valeur: 21.5 }];
  assert.deepEqual(lireLigne('temp:21.5'), attendu);
  assert.deepEqual(lireLigne('temp: 21.5'), attendu);
  assert.deepEqual(lireLigne('temp : 21.5'), attendu);
});

test('a dotted name splits at the first dot only', () => {
  assert.deepEqual(lireLigne('accel.x:0.12'), [{ graphique: 'accel', serie: 'x', valeur: 0.12 }]);
  assert.deepEqual(lireLigne('a.b.c:1'), [{ graphique: 'a', serie: 'b.c', valeur: 1 }]);
  assert.equal(lireLigne('a.:1'), null);
});

test('several named pairs, in order', () => {
  assert.deepEqual(lireLigne('accel.x: 0.02 accel.y: -0.01'), [
    { graphique: 'accel', serie: 'x', valeur: 0.02 },
    { graphique: 'accel', serie: 'y', valeur: -0.01 },
  ]);
  assert.deepEqual(lireLigne('a:1   b:2'), [
    { graphique: 'a', serie: 'a', valeur: 1 },
    { graphique: 'b', serie: 'b', valeur: 2 },
  ]);
});

test('nan and inf give NaN', () => {
  const [v] = lireLigne('temp: nan');
  assert.equal(v.serie, 'temp');
  assert.ok(Number.isNaN(v.valeur));
  for (const ligne of ['inf', '-inf', 'nan', '(nan, 1)']) {
    assert.ok(Number.isNaN(lireLigne(ligne)[0].valeur), ligne);
  }
  assert.equal(lireLigne('(nan, 1)')[1].valeur, 1);
});

test('surrounding spaces and CR are ignored', () => {
  assert.deepEqual(lireLigne('  21.5\r'), nu(21.5));
});

test('text is null', () => {
  for (const ligne of [
    'Bonjour',
    'Température : 21,5 °C',
    'temp:',
    'x=3',
    '1,',
    '(1, a)',
    'True',
    '',
    '   ',
    '()',
    '[1,]',
    '(1, 2',
    '1 2',
    'temp: 1,2',
    'a: 1 2',
    'a:1, b:2',
    '1, b:2',
    '3d: 1',
    '-x: 1',
    '.x: 1',
    '1.2.3',
    '1e',
    '0x10',
    '+',
  ]) {
    assert.equal(lireLigne(ligne), null, JSON.stringify(ligne));
  }
  assert.equal(lireLigne('1'.repeat(201)), null);
});

test('a line of exactly 200 characters is read', () => {
  assert.equal(lireLigne('1'.repeat(200)).length, 1);
});
