// Only nomsInconnus.mjs is used from elsewhere: who asks for a name takes all that decides it.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';

const EDITEUR = new URL('../../', import.meta.url);
const ENTREE = 'nomsInconnus.mjs';

test('the files of this folder are only used through its module', async () => {
  const dedans = (await readdir(new URL('.', import.meta.url))).filter((f) => f !== ENTREE);
  const fautifs = [];
  let vus = 0;
  for (const dossier of ['src/', 'scripts/']) {
    for (const f of await readdir(new URL(dossier, EDITEUR), { recursive: true })) {
      if (!/\.(mjs|js|jsx)$/.test(f) || f.startsWith('nomsInconnus/')) continue;
      const texte = await readFile(new URL(dossier + f, EDITEUR), 'utf8');
      for (const [, nom] of texte.matchAll(/['"][^'"\n]*\bnomsInconnus\/([^'"\n]+)['"]/g)) {
        vus += 1;
        if (dedans.includes(nom)) fautifs.push(`${f}: ${nom}`);
      }
    }
  }
  assert.ok(vus > 1);
  assert.deepEqual(fautifs, []);
});
