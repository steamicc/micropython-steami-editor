import assert from 'node:assert/strict';
import { test } from 'node:test';
import { csvDesCourbes } from './courbes-csv.mjs';

const v = (graphique, serie, valeur) => ({ graphique, serie, valeur });

test('the csv holds one column per value and one row per line', () => {
  const etat = {
    debut: 1000,
    lignes: [
      { t: 1000, valeurs: [v('temp', 'temp', 24.31)] },
      {
        t: 1004,
        valeurs: [v('accel', 'x', 0.018), v('accel', 'y', -0.004), v('accel', 'z', 1.002)],
      },
      { t: 1203, valeurs: [v('temp', 'temp', 24.33)] },
      {
        t: 1207,
        valeurs: [v('accel', 'x', 0.021), v('accel', 'y', -0.007), v('accel', 'z', 0.998)],
      },
    ],
  };
  assert.equal(
    csvDesCourbes(etat),
    '\uFEFFtemps (s);temp;accel.x;accel.y;accel.z\r\n0,000;24,31;;;\r\n0,004;;0,018;-0,004;1,002\r\n0,203;24,33;;;\r\n0,207;;0,021;-0,007;0,998\r\n',
  );
});

test('NaN is an empty cell and exponents are kept', () => {
  const etat = {
    debut: 5,
    lignes: [{ t: 5, valeurs: [v('a', 'a', NaN), v('b', 'b', 1e-7)] }],
  };
  assert.equal(csvDesCourbes(etat), '\uFEFFtemps (s);a;b\r\n0,000;;1e-7\r\n');
});

test('an empty state gives only the header', () => {
  assert.equal(csvDesCourbes({ debut: null, lignes: [] }), '\uFEFFtemps (s)\r\n');
});

test('a name with a separator, a quote or a line end is quoted', () => {
  const etat = {
    debut: 0,
    lignes: [
      {
        t: 0,
        valeurs: [v('a;b', 'a;b', 1), v('dit "x"', 'dit "x"', 2), v('l\r\n2', 'l\r\n2', 3)],
      },
    ],
  };
  assert.equal(
    csvDesCourbes(etat),
    '\uFEFFtemps (s);"a;b";"dit ""x""";"l\r\n2"\r\n0,000;1;2;3\r\n',
  );
});

test('the texts of a table have their column, quoted when they must be', () => {
  const texte = (nom, valeur) => ({ ...v(nom, nom, valeur), horsCourbe: true });
  const etat = {
    debut: 0,
    lignes: [{ t: 0, valeurs: [texte('lieu', 'cour 2.b'), texte('n', 'a"b'), v('db', 'db', 1.5)] }],
  };
  assert.equal(csvDesCourbes(etat), '\uFEFFtemps (s);lieu;n;db\r\n0,000;cour 2.b;"a""b";1,5\r\n');
});

test('the column of a value without a name', () => {
  const seul = { debut: 0, lignes: [{ t: 0, valeurs: [v('', '1', 5)] }] };
  assert.equal(csvDesCourbes(seul), '\uFEFFtemps (s);valeur\r\n0,000;5\r\n');
  // One line with one value, another with two: the first is the same curve.
  const deux = {
    debut: 0,
    lignes: [...seul.lignes, { t: 10, valeurs: [v('', '1', 6), v('', '2', 7)] }],
  };
  assert.equal(
    csvDesCourbes(deux),
    '\uFEFFtemps (s);valeur 1;valeur 2\r\n0,000;5;\r\n0,010;6;7\r\n',
  );
});

test('a curve named like the values without a name keeps its own column', () => {
  const etat = { debut: 0, lignes: [{ t: 0, valeurs: [v('', '1', 5), v('valeur', 'valeur', 6)] }] };
  assert.equal(csvDesCourbes(etat), '\uFEFFtemps (s);valeur;valeur\r\n0,000;5;6\r\n');
});
