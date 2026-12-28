import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { fichiersUtiles, sansEffet } from './tri-e2e.mjs';

const RACINE = fileURLToPath(new URL('../../../', import.meta.url));
const SCRIPT = fileURLToPath(new URL('./tri-e2e.mjs', import.meta.url));

test('what cannot change the editor does not ask for the tests', () => {
  for (const chemin of [
    'README.md',
    'packages/partage/README.md',
    '.github/workflows/release.yml',
    '.github/scripts/garde-fusion-auto.sh',
    'apps/partage/Dockerfile',
    'apps/partage/scripts/surveiller.mjs',
    'packages/docusaurus-steami/src/simuler/index.jsx',
  ])
    assert.equal(sansEffet(chemin), true, chemin);
});

test('everything else asks for them', () => {
  for (const chemin of [
    '.github/workflows/ci.yml',
    'package-lock.json',
    'apps/editor/src/App.jsx',
    'apps/editor/epinglage/firmware.json',
    'apps/partage/src/principal.mjs',
    'packages/board-connection/src/index.mjs',
    'packages/partage/src/lien.mjs',
    'packages/docusaurus-steami/package.json',
    'packages/docusaurus-steami/src/courbes/Figure.jsx',
    'packages/new/src/index.mjs',
    'something-new',
  ])
    assert.equal(sansEffet(chemin), false, chemin);
});

test('one file with an effect is enough, and an empty list proves nothing', () => {
  assert.deepEqual(fichiersUtiles(['README.md', 'package.json']), ['package.json']);
  assert.deepEqual(fichiersUtiles(['README.md']), []);
  assert.equal(fichiersUtiles([]), null);
});

test('the command writes the output that ci.yml reads', () => {
  const lancer = (chemins) =>
    execFileSync(process.execPath, [SCRIPT], {
      input: chemins.map((chemin) => `${chemin}\0`).join(''),
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
    });
  assert.equal(lancer(['.github/workflows/release.yml', 'README.md']), 'e2e=false\n');
  assert.equal(lancer(['README.md', 'apps/editor/e2e/é.spec.mjs']), 'e2e=true\n');
  assert.equal(lancer([]), 'e2e=true\n');
});

// The files of this repository that a module names: imports, and new URL('…', import.meta.url).
const NOMS =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)['"]((?:\.{1,2}\/|@steamicc\/)[^'"?]+)/g;
function fichiersNommes(fichier) {
  const requerir = createRequire(fichier);
  return [...readFileSync(fichier, 'utf8').matchAll(NOMS)].flatMap(([, nom]) => {
    // A package that does not resolve fails here: its files would go unseen.
    const chemin = nom.startsWith('.') ? resolve(dirname(fichier), nom) : requerir.resolve(nom);
    return existsSync(chemin) && statSync(chemin).isFile() ? [realpathSync(chemin)] : [];
  });
}

test('no file that the editor, its tests or the service use is listed as without effect', () => {
  const suivis = execFileSync('git', ['ls-files', '-z', 'apps/editor', 'apps/partage/src'], {
    cwd: RACINE,
    encoding: 'utf8',
  });
  const aLire = suivis
    .split('\0')
    // The unit tests (*.test.mjs) always run.
    .filter((chemin) => /\.(mjs|js|jsx)$/.test(chemin) && !chemin.endsWith('.test.mjs'))
    .map((chemin) => join(RACINE, chemin))
    .filter(existsSync);
  const vus = new Set(aLire);
  for (const fichier of vus) {
    if (!/\.(mjs|cjs|js|jsx)$/.test(fichier)) continue;
    for (const nomme of fichiersNommes(fichier)) vus.add(nomme);
  }
  const chemins = [...vus].map((fichier) => relative(RACINE, fichier));
  // The walk does go through the packages.
  assert.ok(chemins.includes('packages/docusaurus-steami/src/courbes/Figure.jsx'));
  assert.ok(chemins.includes('packages/partage/src/operations.mjs'));
  assert.deepEqual(chemins.filter(sansEffet), []);
});
