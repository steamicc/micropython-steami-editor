import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { lirePyright } from './pyright.mjs';

// What a visitor downloads: the checker and all its types.
const POIDS_MAX = 700_000;

test('the checker and its types: those that the recipe builds, and small', async () => {
  const { 'pyright.worker.js': worker, 'micropython.json': types } = await lirePyright();
  const poids = [worker, types].map((octets) => gzipSync(octets, { level: 9 }).length);
  assert.ok(poids[0] + poids[1] <= POIDS_MAX, `${poids}`);
});

test('its texts are codes, with their values', async () => {
  const worker = await readFile(new URL('../pyright/pyright.worker.js', import.meta.url), 'utf8');
  assert.match(worker, /symbolIsUndefined\|\{name\}/);
  assert.doesNotMatch(worker, /is not defined/);
});
