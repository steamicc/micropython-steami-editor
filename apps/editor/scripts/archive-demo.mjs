// The archive of the demo for the wiki, dist-demo/steami-demo.zip: `npm run archive:demo -w
// apps/editor`. What the wiki needs, of one commit, in one file:
// - demo/: the page (demo/vite.config.mjs) with its engine, to serve at any address;
// - outils/lecture.mjs: lireProgramme(fichiers) for Node, in one file (demo/lecture.mjs);
// - LICENSE, licences/: those of what is above;
// - SHA256SUMS: of all the other files, their paths sorted.
// Neither version nor date in it: the version is not known before semantic-release, which names the
// file (.releaserc.json). The same sources give the same bytes: the wiki compares the SHA256SUMS of
// two releases to know whether something has changed.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { build } from 'vite';
import { empreinte } from './telecharger-firmware.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = join(RACINE, '../../node_modules');
const SORTIE = join(RACINE, 'dist-demo/steami-demo.zip');
const SOMMES = 'SHA256SUMS';

// --- The file --------------------------------------------------------------------

const CHEMIN = /^(?!\.{1,2}(?:\/|$))[\w@.-]+(?:\/(?!\.{1,2}(?:\/|$))[\w@.-]+)*$/;

const sommesDe = (fichiers) =>
  Object.keys(fichiers)
    .sort()
    .map((nom) => `${empreinte(fichiers[nom])}  ${nom}\n`)
    .join('');

// fichiers: { path: text or bytes }. Gives the bytes of the zip, with SHA256SUMS.
export function zipDe(fichiers) {
  if (SOMMES in fichiers) throw new Error(`${SOMMES}: written here, not given`);
  const contenu = {};
  for (const [nom, octets] of Object.entries(fichiers)) {
    if (!CHEMIN.test(nom)) throw new Error(`unexpected path ${JSON.stringify(nom)}`);
    contenu[nom] = typeof octets === 'string' ? strToU8(octets) : octets;
  }
  contenu[SOMMES] = strToU8(sommesDe(contenu));
  const tries = Object.keys(contenu).sort();
  // The first date of the format, in the local time that fflate writes.
  return zipSync(Object.fromEntries(tries.map((nom) => [nom, contenu[nom]])), {
    ...{ level: 9, mtime: new Date(1980, 0, 1) },
  });
}

// { path: bytes } of an archive. Throws when its files are not those of its SHA256SUMS.
export function lireArchive(octets) {
  const { [SOMMES]: sommes, ...fichiers } = unzipSync(octets);
  if (!sommes || strFromU8(sommes) !== sommesDe(fichiers)) {
    throw new Error(`${SOMMES} does not match the files of the archive`);
  }
  return fichiers;
}

// --- The licences ------------------------------------------------------------------

// The npm packages that these modules and files come from, sorted.
export function paquetsDe(chemins) {
  const noms = chemins.map((c) => /.*\/node_modules\/((?:@[^/]+\/)?[^/.][^/]*)\//.exec(c)?.[1]);
  return [...new Set(noms.filter(Boolean))].sort();
}

// { path in the archive: licence } of the packages, from the folder node_modules.
export async function licencesNpm(paquets, modules = MODULES) {
  const licences = {};
  for (const paquet of paquets) {
    const noms = await readdir(join(modules, paquet));
    const nom = noms.find((n) => /^licen[cs]e(?:\.\w+)?$/i.test(n));
    if (!nom) throw new Error(`${paquet}: no licence file, and the archive redistributes it`);
    licences[`licences/npm/${paquet}.txt`] = await readFile(join(modules, paquet, nom));
  }
  return licences;
}

// { path in the archive: text }: MicroPython, then what it was built with.
export async function licencesDuMoteur(moteur = join(RACINE, 'moteur')) {
  return {
    'licences/micropython.txt': await readFile(join(moteur, 'LICENSE')),
    'licences/micropython-tiers.txt': await readFile(join(moteur, 'NOTICES.txt')),
  };
}

export const LISEZ_MOI = `The simulated STeaMi board for the wiki, https://wiki.steami.cc

Source: https://github.com/steamicc/micropython-steami-editor (apps/editor/demo).
Under GPL-3.0-or-later (LICENSE), with these parts of others:

- demo/simulateur/lib.json: the library https://github.com/steamicc/micropython-steami-lib, under
  GPL-3.0-or-later. The fonts Spleen, in /lib/steami_screen/spleen.py, are under BSD-2-Clause: their
  notice is in that file. asyncio and uasyncio, of MicroPython, and aioble, of micropython-lib, are
  under the MIT license: licences/micropython.txt, and the authors in each file.
- demo/simulateur/micropython.mjs, micropython.wasm: MicroPython, https://micropython.org, under the
  MIT license: licences/micropython.txt. Built into them, with their notices in
  licences/micropython-tiers.txt: re1.5 (BSD-3-Clause), uzlib (Zlib, MIT), SHA-256 of Brad Conte
  (public domain), modules of micropython-lib (MIT, Python License), Emscripten and musl (MIT),
  dlmalloc (public domain), compiler-rt of LLVM (Apache-2.0 WITH LLVM-exception).
- npm packages in demo/assets/ and in outils/lecture.mjs: licences/npm/.
`;

// --- What is built -------------------------------------------------------------------

// A Vite plugin that adds to vus what each bundle is made of, those of the workers too.
const temoin = (vus) => ({
  name: 'temoin',
  generateBundle(_, bundle) {
    for (const { moduleIds = [], originalFileNames = [] } of Object.values(bundle)) {
      vus.push(...moduleIds, ...originalFileNames);
    }
  },
});

// { path in the folder: content } of a build, written nowhere.
async function construire(dossier, reglage) {
  const { output } = await build({
    ...{ logLevel: 'error', ...reglage },
    build: { ...reglage.build, write: false },
  });
  return Object.fromEntries(output.map((f) => [`${dossier}/${f.fileName}`, f.code ?? f.source]));
}

async function construireContenu() {
  const vus = [];
  const page = await construire('demo', {
    configFile: join(RACINE, 'demo/vite.config.mjs'),
    plugins: [temoin(vus)],
    worker: { plugins: () => [temoin(vus)] },
  });
  const outil = await construire('outils', {
    configFile: false,
    root: RACINE,
    publicDir: false,
    plugins: [temoin(vus)],
    ssr: { noExternal: true },
    build: {
      ...{ ssr: join(RACINE, 'demo/lecture.mjs'), target: 'node20', minify: true },
      rolldownOptions: { output: { entryFileNames: '[name].mjs', codeSplitting: false } },
    },
  });
  return {
    ...page,
    ...outil,
    LICENSE: await readFile(join(RACINE, '../../LICENSE')),
    'licences/README.txt': LISEZ_MOI,
    ...(await licencesDuMoteur()),
    ...(await licencesNpm(paquetsDe(vus))),
  };
}

async function principal() {
  const zip = zipDe(await construireContenu());
  const nombre = Object.keys(lireArchive(zip)).length;
  await mkdir(dirname(SORTIE), { recursive: true });
  await writeFile(SORTIE, zip);
  console.log(`archive-demo: ${SORTIE}, ${nombre} files, ${zip.length} bytes, ${empreinte(zip)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`archive-demo: ${err.message}`);
    process.exit(1);
  });
}
