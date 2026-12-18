import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DUREES, DUREE_DEFAUT, fenetre, echelle, polylignes } from './trace.mjs';

const serie = (t, v) => ({ nom: 'x', t, v });
const nbPoints = (l) => l.reduce((n, s) => n + s.split(' ').length, 0);

test('durees et defaut', () => {
  assert.equal(DUREE_DEFAUT, '30s');
  assert.deepEqual(
    DUREES.map((d) => d.id),
    ['10s', '30s', '1min', 'tout'],
  );
});

test('fenetre', () => {
  assert.deepEqual(fenetre({ debut: 100, fin: 50000, duree: '30s' }), { de: 20000, a: 50000 });
  assert.deepEqual(fenetre({ debut: 100, fin: 50000, duree: 'tout' }), { de: 100, a: 50000 });
});

test('echelle: marge, constante, un point, NaN, hors fenetre', () => {
  const f = { de: 0, a: 100 };
  const e = echelle([serie([0, 100], [0, 10])], f);
  assert.ok(Math.abs(e.min - -0.5) < 1e-9 && Math.abs(e.max - 10.5) < 1e-9);
  assert.deepEqual(echelle([serie([0, 50, 100], [5, 5, 5])], f), { min: 4, max: 6 });
  assert.deepEqual(echelle([serie([10], [5])], f), { min: 4, max: 6 });
  assert.equal(echelle([serie([0, 1], [NaN, NaN])], f), null);
  assert.equal(echelle([], f), null);
  assert.deepEqual(echelle([serie([-10, 50, 200], [999, 5, -999])], f), { min: 4, max: 6 });
});

test('polylignes: NaN coupe, aucun NaN', () => {
  const l = polylignes(serie([0, 10, 20, 30], [1, NaN, 3, 4]), {
    de: 0,
    a: 30,
    min: 0,
    max: 5,
  });
  assert.equal(l.length, 2);
  assert.ok(l.every((s) => !s.includes('NaN')));
  assert.equal(l[0], '0,80');
});

test('polylignes: extremites et y vers le bas', () => {
  const l = polylignes(serie([0, 100], [0, 10]), { de: 0, a: 100, min: 0, max: 10 });
  assert.deepEqual(l, ['0,100 1000,0']);
});

test('polylignes: decimation', () => {
  const n = 100000;
  const t = Array.from({ length: n }, (_, i) => i);
  const v = t.map((i) => (i % 2 ? 1 : -1));
  const l = polylignes(serie(t, v), { de: 0, a: n - 1, min: -2, max: 2 });
  assert.ok(nbPoints(l) <= 2000);
  assert.ok(nbPoints(l) > 1000);
});

test('polylignes: valeur isolee et fenetre', () => {
  const l = polylignes(serie([-5, 10, 20, 30, 500], [1, NaN, 2, NaN, 3]), {
    de: 0,
    a: 100,
    min: 0,
    max: 4,
    largeur: 100,
    hauteur: 40,
  });
  assert.deepEqual(l, ['20,20']);
});
