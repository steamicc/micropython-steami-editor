// Puts in public/pyright/ (not versioned, .gitignore) what checks the programs:
// - pyright.worker.js: Pyright for the browser, copied from pyright/ (see its README.md);
// - types.json: { path: text }, its files: the types of MicroPython (pyright/micropython.json),
//   those of the board, made from the API of the pinned firmware (public/reference/api.json,
//   scripts/reference.mjs comes before), and its settings;
// - LICENSE.txt: the licences of all this.
// Usage: node pyright.mjs
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { aLaPlaceDe } from '../src/reference/nomsDeLaCarte.mjs';
import { empreinte, remplacerDossier } from './telecharger-firmware.mjs';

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

// The API describes this module whole. Any name is taken in the others, and in Vector, whose
// names depend on the sensor.
const COMPLET = 'steami';
const CLASSES_OUVERTES = ['Vector'];
// Given by the firmware, not described.
const NON_DECRITS = ['aioble', 'bluetooth'];

const SIMPLES = ['int', 'float', 'str', 'bool', 'bytes', 'None'];
const TOUT = 'def __getattr__(nom: str) -> Any: ...';
const cheminDe = (module) => `/typeshed/stdlib/${module}.pyi`;

function classe(nom, { methodes = {}, proprietes = [], constantes = [], types = {} }, ouverte) {
  const mere = /(Error|Exception)$/.test(nom) ? '(Exception)' : '';
  const retourDe = (methode) => {
    const retours = types[methode]?.retour ?? [];
    return retours.length === 1 && SIMPLES.includes(retours[0]) ? retours[0] : 'Any';
  };
  return [
    `class ${nom}${mere}:`,
    '    def __init__(self, *a: Any, **k: Any) -> None: ...',
    ...Object.keys(methodes).map(
      (m) => `    def ${m}(self, *a: Any, **k: Any) -> ${retourDe(m)}: ...`,
    ),
    ...[...proprietes, ...constantes].map((n) => `    ${n}: Any`),
    ...(ouverte ? ['    def __getattr__(self, nom: str) -> Any: ...'] : []),
  ];
}

function moduleDe(nom, { classes = {}, instances = {}, fonctions = {}, constantes = [] }) {
  const ouvert = nom !== COMPLET;
  const lignes = [
    'from typing import Any',
    ...Object.entries(classes).flatMap(([n, c]) =>
      classe(n, c, ouvert || CLASSES_OUVERTES.includes(n)),
    ),
    ...Object.entries(instances ?? {}).flatMap(([n, c]) => [
      ...classe(`_${n}`, c, ouvert),
      `${n}: _${n}`,
    ]),
    ...Object.keys(fonctions).map((n) => `def ${n}(*a: Any, **k: Any) -> Any: ...`),
    ...constantes.map((n) => `${n}: Any`),
    ...(ouvert ? [TOUT] : []),
  ];
  return `${lignes.join('\n')}\n`;
}

// api: api.json -> { path: text }, the types of the modules of our library.
export function typesDeLaCarte(api) {
  const types = {};
  for (const nom of NON_DECRITS) types[cheminDe(nom)] = `from typing import Any\n${TOUT}\n`;
  for (const [nom, module] of Object.entries(api.modules)) {
    if (module.source === 'lib') types[cheminDe(nom)] = moduleDe(nom, module);
  }
  return types;
}

// The types of MicroPython declare names that only Python on a computer has: they would never be
// reported. Each one goes with its decorators and its body.
const PYTHON = '/typeshed/stdlib/builtins.pyi';
const DEFINITION = /^(?:@.*\n)*(?:class|def) (\w+)\b.*\n(?:(?:[ \t].*)?\n)*|^(\w+):.*\n/gm;
const sansAbsents = (texte) =>
  texte.replace(DEFINITION, (bloc, defini, donne) =>
    aLaPlaceDe(defini ?? donne) === undefined ? bloc : '',
  );

// All the files of the checker. micropython: micropython.json, read.
export const fichiersDe = (micropython, api) => ({
  ...micropython,
  [PYTHON]: sansAbsents(micropython[PYTHON]),
  ...typesDeLaCarte(api),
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
