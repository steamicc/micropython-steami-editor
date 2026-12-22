// Nothing out of the adapter depends on the checker: another one only needs its own adapter.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

const SRC = new URL('../', import.meta.url);
// It chooses the checker.
const CHOIX = 'verification/nouveauVerificateur.mjs';

test('pyright is only named in its adapter, and where it is chosen', async () => {
  const codes = await readFile(new URL('pyright/codes.mjs', import.meta.url), 'utf8');
  const cles = [...codes.matchAll(/^ {2}(\w+): '/gm)].map(([, cle]) => cle);
  assert.ok(cles.length > 15);
  const interdits = new RegExp(`\\bpyright|\\b(${cles.join('|')})\\b`, 'i');
  const fichiers = (await readdir(SRC, { recursive: true })).filter(
    (f) =>
      /\.(mjs|js|jsx)$/.test(f) &&
      !f.startsWith('verification/pyright/') &&
      !/\.(test|essai)\.mjs$|verification\/banc\.mjs$/.test(f) &&
      f !== CHOIX,
  );
  const fautifs = [];
  for (const f of fichiers) {
    if (interdits.test(await readFile(new URL(f, SRC), 'utf8'))) fautifs.push(f);
  }
  assert.deepEqual(fautifs, []);
});
