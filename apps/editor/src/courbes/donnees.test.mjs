import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerCourbes, journalAvecCourbes } from './donnees.mjs';
import { creerJournal } from '../carte/journal.mjs';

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

test('an unfinished line waits; retirerFin and effacer act on it only', () => {
  const c = faire();
  c.ajouter('21.5');
  assert.equal(c.etat.lignes.length, 0);
  c.ajouter('>>> ');
  c.retirerFin('>>> ');
  c.ajouter('\n');
  assert.equal(c.etat.lignes.length, 1);
  assert.equal(c.etat.lignes[0].valeurs[0].valeur, 21.5);
  c.ajouter('7');
  c.ajouter('8');
  c.effacer(2);
  c.ajouter('\n');
  assert.equal(c.etat.lignes.length, 1);
  c.effacer(5);
  assert.equal(c.etat.lignes.length, 1);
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

test('journalAvecCourbes feeds both', () => {
  const c = faire();
  const j = journalAvecCourbes(creerJournal({ planifier: (fn) => fn() }), c);
  j.ajouter('x: 1\n');
  assert.equal(j.texte, 'x: 1\n');
  assert.equal(c.etat.lignes.length, 1);
  assert.equal(j.generation, 0);
  assert.equal(j.finDeLigne, true);
  j.ajouter('2');
  j.retirerFin('2');
  j.ajouter('\n');
  assert.equal(c.etat.lignes.length, 1);
  j.vider();
  assert.equal(j.generation, 1);
  assert.equal(c.etat.lignes.length, 0);
  assert.equal(j.texte, '');
});
