// Garde-fou : le paquet ne dépend de rien d'extérieur à src/ et ses modules
// se chargent sous Node, sans window, navigator ni document.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const dossier = new URL('./', import.meta.url);
const modules = (await readdir(dossier)).filter(
  (nom) => nom.endsWith('.mjs') && !nom.endsWith('.test.mjs'),
);

test('le paquet contient des modules à vérifier', () => {
  assert.ok(modules.includes('index.mjs'));
  assert.ok(modules.length > 1);
});

test('chaque import vise un fichier .mjs de src/', async () => {
  for (const nom of modules) {
    const source = await readFile(new URL(nom, dossier), 'utf8');
    const cibles = [...source.matchAll(/^\s*(?:import|export)\b[^;]*?\bfrom\s+['"]([^'"]+)['"]/gm)];
    const dynamiques = [...source.matchAll(/\bimport\(\s*['"]([^'"]+)['"]/g)];
    for (const [, cible] of [...cibles, ...dynamiques]) {
      assert.match(cible, /^\.\/[a-z0-9-]+\.mjs$/, `${nom} importe ${cible}`);
      assert.ok(existsSync(new URL(cible, dossier)), `${nom} importe ${cible}, absent de src/`);
    }
  }
});

test('chaque module se charge sous Node sans window, navigator ni document', async () => {
  assert.equal(typeof window, 'undefined');
  assert.equal(typeof document, 'undefined');
  assert.equal(typeof globalThis.navigator?.usb, 'undefined');
  for (const nom of modules) {
    await assert.doesNotReject(import(new URL(nom, dossier).href), nom);
  }
});
