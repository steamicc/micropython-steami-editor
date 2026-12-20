import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import test from 'node:test';

const DOSSIER = new URL('./', import.meta.url);

test('every module is imported in a page that is not isolated', async (t) => {
  // No SharedArrayBuffer there: the editor has to open all the same.
  const { SharedArrayBuffer } = globalThis;
  delete globalThis.SharedArrayBuffer;
  t.after(() => (globalThis.SharedArrayBuffer = SharedArrayBuffer));
  const modules = readdirSync(DOSSIER, { recursive: true }).filter(
    (nom) => nom.endsWith('.mjs') && !/\.(?:test|essai|worker)\.mjs$|^banc/.test(nom),
  );
  assert.ok(modules.includes('memoire.mjs'));
  for (const nom of modules) await import(new URL(`${nom}?sans-isolation`, DOSSIER));
});
