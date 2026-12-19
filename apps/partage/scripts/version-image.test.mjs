import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prochaineVersion } from './version-image.mjs';

const SCRIPT = fileURLToPath(new URL('version-image.mjs', import.meta.url));

test('first version of a month is 1', () => {
  assert.equal(prochaineVersion('2026.12', []), '2026.12.1');
  assert.equal(prochaineVersion('2026.12', ['2026.11.9', '2025.12.4']), '2026.12.1');
});

test('one more than the highest number, whatever the order and the holes', () => {
  assert.equal(prochaineVersion('2026.12', ['2026.12.2', '2026.12.10', '2026.12.9']), '2026.12.11');
  assert.equal(prochaineVersion('2026.12', ['2026.12.3']), '2026.12.4');
});

test('tags of another form do not count', () => {
  const autres = ['latest', '2026.12', '2026.12.7-essai', 'v2026.12.8', '2026x12.9', '2026.12.'];
  assert.equal(prochaineVersion('2026.12', autres), '2026.12.1');
});

test('a month of another form is refused', () => {
  for (const mois of ['', '2026.1', '2026-12', '2026.12.1', undefined]) {
    assert.throws(() => prochaineVersion(mois, []), /AAAA\.MM/);
  }
});

test('command: tags on the input, one per line', () => {
  const lancer = (input, ...args) =>
    spawnSync(process.execPath, [SCRIPT, ...args], { input, encoding: 'utf8' });
  assert.equal(lancer('2026.12.1\n2026.12.2\n', '2026.12').stdout, '2026.12.3\n');
  assert.equal(lancer('', '2026.12').stdout, '2026.12.1\n');
  const refus = lancer('', 'decembre');
  assert.equal(refus.status, 1);
  assert.equal(refus.stdout, '');
});
