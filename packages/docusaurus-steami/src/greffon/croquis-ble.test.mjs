// Tests du plugin qui fournit à EssayerExemple la liste des croquis Bluetooth
// du sample, avec un repli sur une liste vide quand le fichier manque.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pluginCroquisBle = require('./croquis-ble.cjs');

function site(contenu) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'croquis-ble-'));
  if (contenu !== undefined) {
    fs.mkdirSync(path.join(racine, 'src', 'data'), { recursive: true });
    fs.writeFileSync(path.join(racine, 'src', 'data', 'croquis-ble.json'), contenu);
  }
  return racine;
}

async function donnees(siteDir) {
  const plugin = pluginCroquisBle({ siteDir });
  const content = await plugin.loadContent();
  let globales;
  await plugin.contentLoaded({ content, actions: { setGlobalData: (d) => (globales = d) } });
  return { plugin, globales };
}

test('lit src/data/croquis-ble.json', async () => {
  const { globales } = await donnees(site('["ble/reference-xiaomi"]'));
  assert.deepEqual(globales, ['ble/reference-xiaomi']);
});

test('liste vide quand le fichier est absent', async () => {
  const { globales } = await donnees(site());
  assert.deepEqual(globales, []);
});

test('liste vide quand le fichier est invalide ou pas un tableau', async () => {
  assert.deepEqual((await donnees(site('{pas du json'))).globales, []);
  assert.deepEqual((await donnees(site('{"a":1}'))).globales, []);
});

test('surveille le fichier', async () => {
  const racine = site();
  const { plugin } = await donnees(racine);
  assert.deepEqual(plugin.getPathsToWatch(), [
    path.join(racine, 'src', 'data', 'croquis-ble.json'),
  ]);
});
