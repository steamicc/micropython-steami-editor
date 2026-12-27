import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerCourbes } from './courbes.mjs';

function faire(options = {}) {
  let t = 0;
  return creerCourbes({ planifier: (fn) => fn(), maintenant: () => (t += 10), ...options });
}

test('one line gives one point and the start time', () => {
  const c = faire();
  c.ajouter('temp: 21.5\r\n');
  const { etat } = c;
  assert.equal(etat.lignes.length, 1);
  assert.equal(etat.debut, etat.lignes[0].t);
  assert.deepEqual(etat.lignes[0].valeurs, [{ graphique: 'temp', serie: 'temp', valeur: 21.5 }]);
  assert.equal(etat.graphiques[0].nom, 'temp');
  assert.deepEqual(etat.graphiques[0].series[0].v, [21.5]);
  assert.equal(etat.graphiques[0].series[0].t.length, 1);
});

test('a line cut between chunks is one point; one chunk can hold several lines', () => {
  const c = faire();
  c.ajouter('tem');
  c.ajouter('p: 21.5\r\n');
  assert.equal(c.etat.lignes.length, 1);
  const d = faire();
  d.ajouter('1\n2\r\n3\n');
  assert.equal(d.etat.lignes.length, 3);
  assert.equal(new Set(d.etat.lignes.map((l) => l.t)).size, 1);
});

test('an unfinished line waits; retirerFin acts on it', () => {
  const c = faire();
  c.ajouter('21.5');
  assert.equal(c.etat.lignes.length, 0);
  c.ajouter('>>> ');
  c.retirerFin('>>> ');
  c.ajouter('\n');
  assert.equal(c.etat.lignes.length, 1);
  assert.equal(c.etat.lignes[0].valeurs[0].valeur, 21.5);
});

test('text, empty lines and raw REPL control characters', () => {
  const c = faire();
  c.ajouter('hello\n\n\x04\x0421.5\r\n');
  assert.equal(c.etat.lignes.length, 1);
  assert.equal(c.etat.lignes[0].valeurs[0].valeur, 21.5);
});

test('duplicates on one line keep the last value', () => {
  const c = faire();
  c.ajouter('a: 1 a: 2\n');
  assert.deepEqual(c.etat.lignes[0].valeurs, [{ graphique: 'a', serie: 'a', valeur: 2 }]);
  assert.deepEqual(c.etat.graphiques[0].series[0].v, [2]);
});

test('the oldest lines and points go beyond maxLignes', () => {
  const c = faire({ maxLignes: 20000 });
  c.ajouter('1\n'.repeat(25000));
  const { etat } = c;
  assert.ok(etat.lignes.length <= 20000);
  assert.ok(etat.lignes.length > 17000);
  assert.equal(etat.graphiques[0].series[0].v.length, etat.lignes.length);
  assert.equal(etat.graphiques[0].series[0].t.length, etat.lignes.length);
});

test('the most recent lines are kept', () => {
  const c = faire({ maxLignes: 10 });
  for (let i = 0; i < 25; i++) c.ajouter(`${i}\n`);
  const v = c.etat.graphiques[0].series[0].v;
  assert.equal(v.at(-1), 24);
  assert.ok(v.length <= 10);
  assert.equal(v.length, c.etat.lignes.length);
});

test('graphs and series are limited', () => {
  const c = faire();
  c.ajouter(Array.from({ length: 9 }, (_, i) => `g${i}: 1`).join(' ') + '\n');
  assert.equal(c.etat.graphiques.length, 8);
  assert.equal(c.etat.ignores, true);
  const d = faire();
  d.ajouter(Array.from({ length: 7 }, (_, i) => `g.s${i}: 1`).join(' ') + '\n');
  assert.equal(d.etat.graphiques[0].series.length, 6);
  assert.equal(d.etat.ignores, true);
});

test('vider empties and notifies; one notification per publication', () => {
  const c = faire();
  let n = 0;
  c.abonner(() => n++);
  c.ajouter('1\n');
  assert.equal(n, 1);
  const v = c.version;
  c.vider();
  assert.notEqual(c.version, v);
  assert.equal(c.etat.debut, null);
  assert.deepEqual(c.etat.lignes, []);
  assert.deepEqual(c.etat.graphiques, []);
  assert.equal(c.etat.ignores, false);
  assert.equal(n, 2);
});

test('publications are grouped by the scheduler', () => {
  const file = [];
  const c = faire({ planifier: (fn) => file.push(fn) });
  let n = 0;
  c.abonner(() => n++);
  c.ajouter('1\n');
  c.ajouter('2\n');
  assert.equal(file.length, 1);
  file.shift()();
  assert.equal(n, 1);
});

const TRACE = 'Traceback (most recent call last):\r\n  File "<stdin>", line 3\r\nOSError: 110\r\n';

test('a traceback taken back leaves only what the program printed', () => {
  const c = faire();
  c.ajouter('temp: 21\r\n');
  c.ajouter(TRACE);
  assert.equal(c.etat.graphiques.length, 2);
  c.retirerFin(TRACE);
  assert.deepEqual(
    c.etat.graphiques.map((g) => g.nom),
    ['temp'],
  );
  assert.equal(c.etat.lignes.length, 1);
});

test('retirerFin takes back what it can and restores a partly taken line', () => {
  const c = faire();
  c.ajouter('a: 1\nb: 2\n');
  c.retirerFin('x'.repeat(500) + 'a: 1\nb: 2\n');
  assert.deepEqual(
    c.etat.graphiques.map((g) => g.nom),
    [],
  );
  const d = faire();
  d.ajouter('a: 1\nb: 2\n');
  d.retirerFin(': 2\n');
  assert.equal(d.etat.lignes.length, 1);
  d.ajouter(': 3\n');
  assert.deepEqual(d.etat.graphiques.find((g) => g.nom === 'b').series[0].v, [3]);
});

test('a \\r\\n cut between chunks is one line end', () => {
  const c = faire();
  c.ajouter('1\r');
  c.ajouter('\n2\r\n');
  assert.equal(c.etat.lignes.length, 2);
});

test('an overlong line is dropped and the buffer stays small', () => {
  const c = faire();
  for (let i = 0; i < 1000; i++) c.ajouter('x'.repeat(1000));
  c.ajouter('1 more\n');
  assert.equal(c.etat.lignes.length, 0);
  c.ajouter('temp: 5\n');
  assert.equal(c.etat.lignes.length, 1);
  assert.equal(c.etat.graphiques[0].nom, 'temp');
});

test('a \\r\\n cut between chunks does not hide a take-back', () => {
  const banner =
    'MicroPython v1.2 on 2026-01-01; STeaMi\r\nType "help()" for more information.\r\n';
  const trace =
    'Traceback (most recent call last):\r\n  File "<stdin>", line 3\r\nOSError: 110\r\n';
  const c = faire();
  c.ajouter('temp: 21\r');
  c.ajouter('\nTraceback (most recent call last):\r\n  File "<stdin>", line 3\r');
  c.ajouter('\nOSError: 110\r\n' + banner.slice(0, 20));
  c.ajouter(banner.slice(20) + '>>> ');
  assert.equal(c.etat.graphiques.length, 2);
  c.retirerFin(trace + banner + '>>> ');
  assert.deepEqual(
    c.etat.graphiques.map((g) => g.nom),
    ['temp'],
  );
  assert.equal(c.etat.lignes.length, 1);
});

const points = (c, nom) => {
  const { t, v } = c.etat.graphiques.find((g) => g.nom === nom).series[0];
  return t.map((x, i) => [x - c.etat.debut, v[i]]);
};

test('a table: the head names the curves, the time comes from its column', () => {
  const c = faire();
  c.ajouter('temps_ms;distance_mm\n0;120\n50;140\n');
  c.ajouter('100;180\n');
  assert.deepEqual(
    c.etat.graphiques.map((g) => g.nom),
    ['distance_mm'],
  );
  assert.deepEqual(points(c, 'distance_mm'), [
    [0, 120],
    [50, 140],
    [100, 180],
  ]);
  assert.deepEqual(c.etat.ruptures, []);
});

test('the time that goes back starts another run, after the one before', () => {
  const c = faire();
  c.ajouter('temps_ms;a\n0;1\n500;2\n0;3\n500;4\n');
  const t = points(c, 'a').map(([x]) => x);
  assert.deepEqual(t, [0, 500, 501, 1001]);
  assert.deepEqual(
    c.etat.ruptures.map((x) => x - c.etat.debut),
    [501],
  );
});

test('the time never goes back, for a line that comes after a table', () => {
  const c = faire();
  c.ajouter('temps_s;a\n0;1\n60;2\nb: 5\n');
  assert.deepEqual(points(c, 'b'), [[60000, 5]]);
});

test('a table without a time: the time of arrival', () => {
  const c = faire();
  c.ajouter('essai;periode_s\n');
  c.ajouter('1;2.01\n');
  c.ajouter('2;1.99\n');
  assert.deepEqual(points(c, 'periode_s'), [
    [0, 2.01],
    [10, 1.99],
  ]);
});

test('rows without a head, or of a head that vider() forgot, are text', () => {
  const c = faire();
  c.ajouter('1;2\n');
  assert.equal(c.etat.lignes.length, 0);
  c.ajouter('a;b\n1;2\n');
  assert.equal(c.etat.lignes.length, 1);
  c.vider();
  c.ajouter('1;2\n');
  assert.equal(c.etat.lignes.length, 0);
});

test('the marks of a table count neither as graphs nor when lines go', () => {
  const c = faire({ maxLignes: 10 });
  c.ajouter('essai: 1\nessai;a\n');
  for (let i = 0; i < 25; i++) c.ajouter(`${i};${i}\n`);
  const a = c.etat.graphiques.find((g) => g.nom === 'a').series[0];
  assert.equal(a.v.at(-1), 24);
  assert.equal(a.v.length, c.etat.lignes.length);
});

test('after a table that went ahead of the clock, the time still advances', () => {
  let t = 1000;
  const c = faire({ maintenant: () => t });
  c.ajouter('temps_ms;a\n0;1\n5000;2\n');
  for (const arrivee of [1100, 1600, 2100]) {
    t = arrivee;
    c.ajouter('temp: 21\n');
  }
  assert.deepEqual(
    c.etat.lignes.map((l) => l.t),
    [1000, 6000, 6000, 6500, 7000],
  );
  t = 2600;
  c.ajouter('0;3\n');
  assert.equal(c.etat.lignes.at(-1).t, 7500);
  c.vider();
  t = 3000;
  c.ajouter('temp: 21\n');
  assert.equal(c.etat.debut, 3000);
});
