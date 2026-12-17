import assert from 'node:assert/strict';
import { test } from 'node:test';
// Installs the IDB* classes idb tests with instanceof; each test still gets a fresh factory.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { nouveauProjet } from './projet.mjs';
import { ouvrirStockage } from './stockage.mjs';

test('a saved project is read back identical, with emoji and accents', async () => {
  const stockage = await ouvrirStockage(new IDBFactory());
  const p = nouveauProjet('Météo');
  p.fichiers[0].contenu = 'print("21,5 °C 🌡")';
  await stockage.enregistrer(p);
  assert.deepEqual(await stockage.lire(p.id), p);
});

test('lire returns undefined for an unknown id', async () => {
  const stockage = await ouvrirStockage(new IDBFactory());
  assert.equal(await stockage.lire('absent'), undefined);
});

test('lister returns the most recently modified project first', async () => {
  const stockage = await ouvrirStockage(new IDBFactory());
  const a = { ...nouveauProjet('A'), modifieLe: 100 };
  const b = { ...nouveauProjet('B'), modifieLe: 300 };
  const c = { ...nouveauProjet('C'), modifieLe: 200 };
  for (const p of [a, b, c]) await stockage.enregistrer(p);
  assert.deepEqual(await stockage.lister(), [
    { id: b.id, nom: 'B', modifieLe: 300 },
    { id: c.id, nom: 'C', modifieLe: 200 },
    { id: a.id, nom: 'A', modifieLe: 100 },
  ]);
  await stockage.enregistrer({ ...a, modifieLe: 400 });
  assert.equal((await stockage.lister())[0].id, a.id);
});

test('supprimer removes a project', async () => {
  const stockage = await ouvrirStockage(new IDBFactory());
  const p = nouveauProjet();
  await stockage.enregistrer(p);
  await stockage.supprimer(p.id);
  assert.deepEqual(await stockage.lister(), []);
});

test('the data survives closing and reopening the base', async () => {
  const fabrique = new IDBFactory();
  const un = await ouvrirStockage(fabrique);
  const p = nouveauProjet();
  await un.enregistrer(p);
  un.fermer();
  const deux = await ouvrirStockage(fabrique);
  assert.deepEqual(await deux.lire(p.id), p);
});

test('enregistrerSiAJour writes, then refuses to overwrite a newer project', async () => {
  const stockage = await ouvrirStockage(new IDBFactory());
  const p = { ...nouveauProjet('A'), modifieLe: 100 };
  assert.deepEqual(await stockage.enregistrerSiAJour(p, 0), { ok: true });
  const ailleurs = { ...p, nom: 'Ailleurs', modifieLe: 200 };
  assert.deepEqual(await stockage.enregistrerSiAJour(ailleurs, 100), { ok: true });
  const perime = { ...p, nom: 'Perime', modifieLe: 150 };
  const r = await stockage.enregistrerSiAJour(perime, 100);
  assert.equal(r.ok, false);
  assert.equal(r.enBase.nom, 'Ailleurs');
  assert.equal((await stockage.lire(p.id)).nom, 'Ailleurs');
});

test('the base closes on versionchange, so a newer version can open', async () => {
  const fabrique = new IDBFactory();
  await ouvrirStockage(fabrique);
  const ouverture = fabrique.open('steami-editeur', 2);
  const db = await new Promise((resolve, reject) => {
    ouverture.onsuccess = () => resolve(ouverture.result);
    ouverture.onerror = () => reject(ouverture.error);
    ouverture.onblocked = () => reject(new Error('blocked'));
  });
  assert.equal(db.version, 2);
  db.close();
});

test('the opening fails after the delay when the base never answers', async () => {
  const bloquee = {
    open() {
      return new IDBRequest();
    },
  };
  await assert.rejects(ouvrirStockage(bloquee, 20), /timed out/);
});
