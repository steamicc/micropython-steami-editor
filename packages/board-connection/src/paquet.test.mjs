// Vérifie les champs de package.json dont dépend la publication npm de confiance.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const paquet = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('le paquet est public, publié avec provenance, depuis ce dépôt', () => {
  assert.equal(paquet.name, '@steamicc/board-connection');
  assert.deepEqual(paquet.publishConfig, { access: 'public', provenance: true });
  assert.equal(
    paquet.repository.url,
    'git+https://github.com/steamicc/micropython-steami-editor.git',
  );
  assert.equal(paquet.repository.directory, 'packages/board-connection');
});

test('les tests ne sont pas publiés', () => {
  assert.ok(paquet.files.includes('!src/**/*.test.mjs'));
});
