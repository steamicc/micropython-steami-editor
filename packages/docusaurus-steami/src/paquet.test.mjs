// Vérifie package.json : ce dont dépend la publication npm de confiance, et ce que les sites importent.
import assert from 'node:assert/strict';
import { access, constants, readFile } from 'node:fs/promises';
import { test } from 'node:test';

const racine = new URL('../', import.meta.url);
const paquet = JSON.parse(await readFile(new URL('package.json', racine), 'utf8'));

test('le paquet est public, publié avec provenance, depuis ce dépôt', () => {
  // Docusaurus ne compile le JSX d'un paquet que si son nom contient « docusaurus ».
  assert.equal(paquet.name, '@steamicc/docusaurus-steami');
  assert.deepEqual(paquet.publishConfig, { access: 'public', provenance: true });
  assert.equal(
    paquet.repository.url,
    'git+https://github.com/steamicc/micropython-steami-editor.git',
  );
  assert.equal(paquet.repository.directory, 'packages/docusaurus-steami');
});

test('ce que les sites importent existe, et les tests ne sont pas publiés', async () => {
  for (const chemin of Object.values(paquet.exports)) {
    await access(new URL(chemin.split('*')[0], racine));
  }
  // Ce que le composant EcouteurRadio de chaque site prend aux autres, et ses contrôles.
  for (const nom of [
    'essayer-exemple/Encart.jsx',
    'essayer-exemple/logique.mjs',
    'essayer-exemple/styles.module.css',
    'pile-radio/affichage.mjs',
    'pile-radio/deroulement.mjs',
    'pile-radio/etat.mjs',
    'blocs/logique.mjs',
    'service-worker/isolation',
  ]) {
    await access(new URL(import.meta.resolve(`${paquet.name}/${nom}`)));
  }
  await access(new URL(paquet.bin['steami-recuperer-demo'], racine), constants.X_OK);
  assert.ok(paquet.files.includes('!**/*.test.mjs'));
});
