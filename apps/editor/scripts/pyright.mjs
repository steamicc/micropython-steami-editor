// Puts in public/pyright/ (not versioned, .gitignore) what checks the programs:
// - pyright.worker.js: Pyright for the browser, copied from pyright/ (see its README.md);
// - types.json: { path: text }, its files: the types of MicroPython (pyright/micropython.json),
//   those of the board (types.mjs), made from the API of the pinned firmware (public/reference/api.json,
//   scripts/reference.mjs comes before), and its settings;
// - LICENSE.txt: the licences of all this.
// Usage: node pyright.mjs
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { empreinte, remplacerDossier } from './telecharger-firmware.mjs';
import { typesDe } from './types.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');

// sha256 of the files that pyright/construire.sh builds.
const PYRIGHT = {
  'pyright.worker.js': '80b0d84cf7c428afd405edfdcc8f81f09d69d5aa0a6ef89ff29588eef55f59e6',
  'micropython.json': 'cab0c6e64c07957aaec7ee69571a4fce3368b18df73d05b47d6206a0bb81a4ad',
};

// They are { name: Buffer }.
export async function lirePyright(dossier = join(RACINE, 'pyright')) {
  const lus = {};
  for (const [nom, sha256] of Object.entries(PYRIGHT)) {
    lus[nom] = await readFile(join(dossier, nom));
    if (empreinte(lus[nom]) !== sha256) {
      throw new Error(`pyright/${nom}: not the file that pyright/construire.sh builds`);
    }
  }
  return lus;
}

// Only the two rules about names: those about types say too much of a correct program. The
// closest version to MicroPython: later ones take match, earlier ones refuse :=.
export const REGLAGES = {
  typeCheckingMode: 'off',
  reportUndefinedVariable: 'error',
  reportAttributeAccessIssue: 'error',
  reportMissingModuleSource: false,
  reportWildcardImportFromLibrary: false,
  typeshedPath: '/typeshed/',
  // Neither linux nor another one: both branches of « if sys.platform » count.
  pythonPlatform: 'All',
  pythonVersion: '3.8',
};

// All the files of the checker: the types of the board, and its settings. micropython:
// micropython.json, read.
export const fichiersDe = (micropython, api) => ({
  ...typesDe(micropython, api),
  '/src/pyrightconfig.json': JSON.stringify(REGLAGES),
});

async function principal() {
  const lus = await lirePyright();
  const api = JSON.parse(await readFile(join(RACINE, 'public', 'reference', 'api.json'), 'utf8'));
  const licences = await Promise.all(
    ['LICENSE', 'LICENSE-micropython-stubs'].map((nom) =>
      readFile(join(RACINE, 'pyright', nom), 'utf8'),
    ),
  );
  await remplacerDossier(join(RACINE, 'public', 'pyright'), {
    'pyright.worker.js': lus['pyright.worker.js'],
    'types.json': JSON.stringify(fichiersDe(JSON.parse(lus['micropython.json']), api)),
    'LICENSE.txt': licences.join('\n---\n\n'),
  });
  console.log('public/pyright/: the checker, and the types of the board');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await principal();
