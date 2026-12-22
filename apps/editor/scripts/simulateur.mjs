// Puts in public/simulateur/ (not versioned, .gitignore) what the simulator runs:
// - micropython.mjs, micropython.wasm: MicroPython for the browser, copied from moteur/
//   (see its README.md);
// - lib.json: { version, fichiers: { "/lib/…": text } }, the Python files of /lib;
// - marque.json: what the folder was built from.
// The files of /lib are:
// - the sources of the release of steamicc/micropython-steami-lib pinned in
//   epinglage/firmware.json (steami-lib-sources-<version>.zip, whose root is the /lib
//   of the board), checked against its SHA256SUMS;
// - the asyncio of MicroPython, that the engine does not have (ASYNCIO);
// - aioble, that the firmware freezes (AIOBLE);
// - those of src/simulateur/python/, which take the place of nothing.
// The sources are changed by transformer() only, a closed list: the build fails when
// the library no longer looks as it expects.
// SIMULATEUR_LIB=<zip>: local sources instead of those of the release, for a trial.
// Refused in the workflows (CI): the site only serves a release.
import { readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';
import {
  CONNEXIONS,
  MODULES_NON_SIMULES,
  NON_SIMULES,
  PHRASE_SON,
  messageNonSimule,
  moduleNonSimule,
} from '../src/simulateur/nonSimules.mjs';
import { sommesDeLaRelease, urlFichier } from './bibliotheques.mjs';
import {
  dejaLa,
  empreinte,
  empreinteScript,
  lireEpinglage,
  lireSiPresent,
  remplacerDossier,
  telecharger,
  texteJson,
} from './telecharger-firmware.mjs';

const RACINE = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = empreinteScript(fileURLToPath(import.meta.url));

// --- Changes to the sources ----------------------------------------------------

// Replaces ancre, which must be there exactly once.
function remplacer(source, ancre, remplacement, chemin) {
  const morceaux = source.split(ancre);
  if (morceaux.length !== 2) {
    throw new Error(
      `${chemin}: ${JSON.stringify(ancre)} found ${morceaux.length - 1} times instead of once (the simulator must follow the change)`,
    );
  }
  return morceaux.join(remplacement);
}

// The ARM machine code of these functions does not exist here: the same Python
// source is compiled as any other.
const sansViper = (source, chemin) => remplacer(source, '@micropython.viper\n', '', chemin);

// The image goes to the page instead of the SPI bus: the JavaScript module
// steami_sim reads lignes * ((largeur + 1) >> 1) bytes (GS4_HMSB, even x in the high
// nibble) in the memory of the engine, from adresse, for the rows from y.
const SHOW_ROWS = `

# --- Simulator: the rows go to the page instead of the SPI bus ---
def _show_rows(self, y, h):
    import steami_sim
    import uctypes

    y0 = max(0, y)
    y1 = min(self.height, y + h)
    if y1 > y0:
        debut = uctypes.addressof(self.buffer) + y0 * ((self.width + 1) // 2)
        steami_sim.afficher(debut, y0, y1 - y0, self.width)


GC9A01.show_rows = _show_rows
`;

function ecranVersPage(source, chemin) {
  for (const ancre of ['\nclass GC9A01(object):\n', '\n    def show_rows(self, y: int, h: int)']) {
    remplacer(source, ancre, ancre, chemin);
  }
  return sansViper(source, chemin) + SHOW_ROWS;
}

const MODULE = '_simulateur';
const CHEMIN_MODULE = `/lib/steami/${MODULE}.py`;

const INIT = '/lib/steami/__init__.py';
const ligneDe = (source, nom) => new RegExp(`^    "${nom}": "(\\w+)",$`, 'm').exec(source);

// The other names of steami, that the simulator runs as they are, or whose module is
// changed below. A name of the library that is in neither list stops the build.
const NOMS_SIMULES = [
  ...['Steami', 'Release', 'Chip', 'Function', 'Status', 'Origin', 'Vector'],
  ...['Pad', 'PAD_P24', 'PAD_P25', 'PAD_P28', 'PAD_P29', 'UsbFile'],
  ...['Temperature', 'Humidity', 'Pressure', 'Buttons', 'Led', 'Screen', 'key_from_text'],
  ...[
    'Accelerometer',
    'Gyroscope',
    'Magnetometer',
    'Compass',
    'Distance',
    'Proximity',
    'Battery',
    'Microphone',
    'Radio',
  ],
  // Silent.
  ...['tone', 'no_tone'],
  // Not on the V1c: they answer as on the board.
  ...['Light', 'Color', 'Gesture'],
];

function refuserInconnus(noms, connus, chemin, aFaire) {
  const inconnus = noms.filter((nom) => !connus.includes(nom));
  if (inconnus.length > 0) {
    throw new Error(`${chemin}: unknown to the simulator: ${inconnus.join(', ')}. ${aFaire}`);
  }
}

// The names that a module gives, but for its own (_timer).
const nomsPublics = (source) =>
  [
    ...source
      .replace(/"""[^]*?"""/g, '')
      .matchAll(/^(?:(?:(?:async )?def|class) ([A-Za-z]\w*)|([A-Za-z]\w*)(?:: .+?)? = )/gm),
  ].map(([, defini, affecte]) => defini ?? affecte);

// The lines of _SUBMODULES; one that is written otherwise is given whole.
function nomsDeSteami(source, chemin) {
  const table = /^_SUBMODULES = \{\n(.*?)^\}$/ms.exec(source)?.[1];
  if (table === undefined) throw new Error(`${chemin}: _SUBMODULES not found`);
  const lignes = table.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));
  return lignes.map((l) => /^ {4}"(\w+)": "\w+",$/.exec(l)?.[1] ?? l.trim());
}

// The names stay loaded on first use: only the module they come from changes.
function sansNonSimules(source, chemin) {
  refuserInconnus(
    [...nomsDeSteami(source, chemin), ...nomsPublics(source)],
    [...NOMS_SIMULES, ...NON_SIMULES],
    chemin,
    'Try it in the simulator, then add it to NOMS_SIMULES (scripts/simulateur.mjs) if it works, or to NON_SIMULES (src/simulateur/nonSimules.mjs) and to simulateurNonSimule.noms (src/textes/fr.mjs) if it does not',
  );
  return NON_SIMULES.reduce((s, nom) => {
    const ancre = ligneDe(s, nom)?.[0] ?? `    "${nom}": `;
    return remplacer(s, ancre, `    "${nom}": "${MODULE}",`, chemin);
  }, source);
}

// The modules of the program that raise: those of the list, those of the library that go
// with them (jacdac_slider), and the modules of steami that hold a function of NON_SIMULES.
function modulesNonSimules(fichiers) {
  const racines = Object.keys(fichiers).map((c) => /^\/lib\/(\w+)/.exec(c)[1]);
  const noms = new Set([...Object.keys(MODULES_NON_SIMULES), ...racines]);
  const modules = {};
  for (const module of noms) {
    const nom = moduleNonSimule(module);
    if (nom) modules[module] = nom;
  }
  for (const nom of NON_SIMULES) {
    const module = ligneDe(fichiers[INIT] ?? '', nom)?.[1];
    if (module) modules[`steami.${module}`] ??= nom;
  }
  return modules;
}

// A string of JSON is one of Python too.
const texte = JSON.stringify;

// non_simule() also serves the files of src/simulateur/python/ (PWM of machine), and MODULES
// the imports (_carte.py).
const sourceModule = (modules) => `# The functions that the simulator does not simulate yet.


def non_simule(nom):
    return OSError(${texte(messageNonSimule('{}'))}.format(nom))


MODULES = ${texte(modules)}

# The functions of bluetooth.BLE for the connections (python/bluetooth.py).
CONNEXIONS = ${texte(CONNEXIONS)}

${NON_SIMULES.map(
  (nom) => `

class ${nom}:
    def __init__(self, *args, **kwargs):
        raise non_simule("${nom}")
`,
).join('')}`;

// Silent, and as in the library: tone() never waits for the end of the sound. The board
// knows when it sounds, for what it draws from the battery (puces/consommation.mjs).
const SOURCE_BUZZER = `# The buzzer of the simulator: silent, said once.

import steami_sim

_dit = False


def _dire():
    global _dit
    if not _dit:
        _dit = True
        print(${texte(PHRASE_SON)})


def no_tone() -> None:
    _dire()
    steami_sim.son(0, 0)


def tone(frequency: float, duration_ms: int = 0) -> None:
    # The comparisons of the library: a wrong type raises the same error.
    frequency <= 0 or duration_ms > 0
    _dire()
    steami_sim.son(max(0, min(int(frequency), 100000)), max(0, min(int(duration_ms), 3600000)))
`;

function sansSon(source, chemin) {
  refuserInconnus(
    nomsPublics(source),
    nomsPublics(SOURCE_BUZZER),
    chemin,
    'SOURCE_BUZZER (scripts/simulateur.mjs) takes the place of this file: write it there too',
  );
  for (const ancre of [
    '\ndef no_tone() -> None:\n',
    '\ndef tone(frequency: float, duration_ms: int = 0) -> None:\n',
  ]) {
    remplacer(source, ancre, ancre, chemin);
  }
  return SOURCE_BUZZER;
}

// poll() waits in a busy loop, where no callback runs: the flag that a button sets would
// never be seen. "_": the package exports every name of core.py without one.
// The tasks: in Python, because those in C read the clock of the engine, not that of the
// board, and would start late by the time since the engine was loaded.
const TACHES_C = `try:
    from _asyncio import TaskQueue, Task
except:
    from .task import TaskQueue, Task
`;

function attenteAuRepos(source, chemin) {
  const imports = 'from time import ticks_ms as ticks, ticks_diff, ticks_add\n';
  const avecImport = remplacer(
    source,
    imports,
    `${imports}from _carte import attendre_flux as _attendre_flux\n`,
    chemin,
  );
  const enPython = remplacer(avecImport, TACHES_C, 'from .task import TaskQueue, Task\n', chemin);
  return remplacer(
    enPython,
    'in self.poller.ipoll(dt):\n',
    'in _attendre_flux(self.poller, dt):\n',
    chemin,
  );
}

const TRANSFORMATIONS = {
  '/lib/steami_screen/gc9a01.py': sansViper,
  '/lib/gc9a01/device.py': ecranVersPage,
  [INIT]: sansNonSimules,
  '/lib/steami/buzzer.py': sansSon,
  '/lib/asyncio/core.py': attenteAuRepos,
};

// Machine code for the board, with a plain Python version in jacdac.py.
const NON_LIVRES = ['/lib/jacdac_native.py'];

const CODE_MACHINE = /^[ \t]*@(?:micropython\.)?(?:viper|native|asm_\w+)\b/m;

// Adds files, none of which may take the place of another.
function ajouter(fichiers, ajouts) {
  for (const chemin of Object.keys(ajouts)) {
    if (chemin in fichiers) throw new Error(`${chemin}: already in the library`);
  }
  return { ...fichiers, ...ajouts };
}

// { "/lib/…": text } of the library and of asyncio -> the files of the simulator.
export function transformer(fichiers) {
  const sortie = ajouter(fichiers, { [CHEMIN_MODULE]: sourceModule(modulesNonSimules(fichiers)) });
  for (const chemin of NON_LIVRES) delete sortie[chemin];
  for (const [chemin, transformation] of Object.entries(TRANSFORMATIONS)) {
    if (!(chemin in sortie)) throw new Error(`${chemin}: missing, the simulator changes it`);
    sortie[chemin] = transformation(sortie[chemin], chemin);
  }
  for (const [chemin, source] of Object.entries(sortie)) {
    const reste = CODE_MACHINE.exec(source);
    if (reste) throw new Error(`${chemin}: ${reste[0].trim()} cannot run in the simulator`);
  }
  return sortie;
}

// --- The folder ------------------------------------------------------------------

export const nomSources = (version) => `steami-lib-sources-${version}.zip`;

// The asyncio of the MicroPython of the firmware, that the engine does not have (only its
// C part, not used): sha256 of its files at the tag.
const VERSION_MICROPYTHON = 'v1.29.0';
const UASYNCIO = 'uasyncio.py';
const ASYNCIO = {
  '__init__.py': '9e4bf4461fa754d77a16a2b3dd04e62d814a4db7a1f079d4e0edd835d9bc35ef',
  'core.py': '7e20b32417b47c16b149467cbd047dc77184380ca7f5efad75e65e50ed7121a2',
  'event.py': '5a5f1737ebfd2bd5f8342c21adcc8565cc8316bbcc95d8dbe45bdbb4c90550bc',
  'funcs.py': 'd6cb8867c71875f44356fd1faf628fc9bf3621bebe1c349cf3fa9595fabdfb5f',
  'lock.py': '9afba3021a5c586b9b1605b8d4c51a31ba31148da870a2b9431e1c7acc39a3cd',
  'stream.py': '8d506b5ca027e1196b47b4bfd209e16644241f553ab04b4ea7119dac400d4ee4',
  'task.py': '46999c6993ea84ab0e813bd9fb417b0bafc8fd00b52daf4062d79fff1576fdde',
  // The former name of asyncio, a module of its own beside it.
  [UASYNCIO]: '01f002e26c3f570725f572451425472cced79bc3b36b4165de36430bcfa7ddfd',
};

export const urlAsyncio = (nom) =>
  `https://raw.githubusercontent.com/micropython/micropython/${VERSION_MICROPYTHON}/extmod/asyncio/${nom}`;

// aioble 0.6.2, frozen in the firmware by require("aioble") of the manifest of the board:
// micropython-lib at the commit of the submodule lib/micropython-lib of micropython-steami
// (stm32-steami-rev1d-final). sha256 of its files.
const MICROPYTHON_LIB = 'ee4bb8ff139e24c42b739935fbd8ec7c4d061e02';
const AIOBLE = {
  '__init__.py': '735eb2f71c857b5f13db3b7f7179e49bfe8438bed42b8e6c89ac796121fe193c',
  'central.py': '3ffca35829b2ba978b5f72ab785514d2da2d11c7ada2395a021cf76d5dbe8502',
  'client.py': 'b117e9070d19eed1ffb4728b3c50515b4a7377b9b4d5b116cf9989849b81852c',
  'core.py': '966d147542de50b8d4cbe06671a2a6d0633c0e426083b0ad2d6a888a03569414',
  'device.py': '056708daee94d94d1fbba22566b9cd3591ed002e1325a2baa8d8c922282108a7',
  'l2cap.py': 'ca504df10240621f44854321a05e2b0354c36740cf83a8102669bd97c52edd88',
  'peripheral.py': '4aea6302bc0cc703a9f0b1fa44db0c0089daac736460ccd64dc33b9725e73b6c',
  'security.py': 'bf550386331b9c35459ab626acce3e8d84f8799e2911ef420507a73f42d5fe9f',
  'server.py': '6253b57dd3d4fcdad4cc0226c3501fbcc63f7780e48b610f83b0de80f1d5bec4',
};

export const urlAioble = (nom) =>
  `https://raw.githubusercontent.com/micropython/micropython-lib/${MICROPYTHON_LIB}/micropython/bluetooth/aioble/aioble/${nom}`;

// sha256 of the files that moteur/construire.sh builds.
const MOTEUR = {
  'micropython.mjs': '21d2e8c068fcbb73ef9fbfeff6b3992fe0a133444bcbcde87f8945843cd8994b',
  'micropython.wasm': '8e17cf2fab13e5c59b0dab9aabc958563bb2daa53bcd114d38602888522dd96d',
};

// The files of the engine: { name: Buffer }.
export async function lireMoteur(dossier = join(RACINE, 'moteur')) {
  const moteur = {};
  for (const [nom, sha256] of Object.entries(MOTEUR)) {
    moteur[nom] = await readFile(join(dossier, nom));
    if (empreinte(moteur[nom]) !== sha256) {
      throw new Error(`moteur/${nom}: not the file that moteur/construire.sh builds`);
    }
  }
  return moteur;
}

// The zip named by SIMULATEUR_LIB, null without it. env: process.env.
export async function zipLocalDe(env) {
  const chemin = env.SIMULATEUR_LIB;
  if (!chemin) return null;
  if (env.CI) throw new Error('SIMULATEUR_LIB is for local trials only, refused when CI is set');
  const octets = await lireSiPresent(chemin);
  if (!octets) throw new Error(`SIMULATEUR_LIB: no file ${chemin}`);
  return octets;
}

const CHEMIN_PYTHON = /^(?:\w+\/)*\w+\.py$/;

// { name: Buffer | Uint8Array }, from the root of /lib -> { "/lib/…": text }.
function versLib(fichiers, origine) {
  const decodeur = new TextDecoder('utf-8', { fatal: true });
  return Object.fromEntries(
    Object.entries(fichiers).map(([nom, octets]) => {
      if (!CHEMIN_PYTHON.test(nom)) {
        throw new Error(`${origine}: unexpected file ${JSON.stringify(nom)}`);
      }
      return [`/lib/${nom}`, decodeur.decode(octets)];
    }),
  );
}

function lireZip(octets, origine) {
  const entrees = Object.entries(unzipSync(octets)).filter(([nom]) => !nom.endsWith('/'));
  return versLib(Object.fromEntries(entrees), origine);
}

// The files that the simulator adds; the folder may be absent.
async function lirePython(dossier) {
  let entrees;
  try {
    entrees = await readdir(dossier, { recursive: true, withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return {};
    throw err;
  }
  const fichiers = {};
  for (const entree of entrees.filter((e) => e.isFile())) {
    const chemin = join(entree.parentPath, entree.name);
    fichiers[relative(dossier, chemin).replaceAll(sep, '/')] = await readFile(chemin);
  }
  return versLib(fichiers, 'src/simulateur/python');
}

async function telechargerSources({ version, sha256 }, options) {
  const sommes = await sommesDeLaRelease({ version, sha256 }, options);
  const nom = nomSources(version);
  const attendue = sommes.get(nom);
  if (!attendue) {
    throw new Error(
      `the release ${version} of micropython-steami-lib has no ${nom}: pin a release that has it in epinglage/firmware.json, or give a local zip with SIMULATEUR_LIB=<zip> for a trial`,
    );
  }
  return telecharger(urlFichier(version, nom), attendue, nom, options);
}

// epinglage: the pinned firmware (firmware.json); python: the folder of the files
// that the simulator adds; moteur: lireMoteur(); zipLocal: zipLocalDe(); asyncio, aioble:
// { name: sha256 }. Returns { construit }. Throws when a download fails or when a
// file is refused (the folder is left as it was).
export async function preparerSimulateur({
  epinglage,
  dossier,
  python,
  moteur,
  zipLocal = null,
  asyncio = ASYNCIO,
  aioble = AIOBLE,
  recuperer = fetch,
  journal = () => {},
  script = SCRIPT,
  ecrire,
}) {
  const pin = lireEpinglage(epinglage);
  const version = zipLocal ? 'local' : pin.version;
  const nom = `simulator, library ${version}`;
  const ajouts = await lirePython(python);
  // They hold texts and lists of the interface, which the script only imports.
  const origine = [pin, zipLocal && empreinte(zipLocal), asyncio, aioble, ajouts, script];
  const marque = empreinte(
    JSON.stringify([...origine, sourceModule(MODULES_NON_SIMULES), SOURCE_BUZZER, CONNEXIONS]),
  );
  const marqueDe = (lib) => texteJson({ marque, lib: empreinte(lib) });

  const present = await lireSiPresent(join(dossier, 'lib.json'));
  if (present && (await dejaLa(dossier, { ...moteur, 'marque.json': marqueDe(present) }))) {
    journal(`${nom}: already there, built from the same files`);
    return { construit: false };
  }

  const options = { recuperer, journal };
  const sources = zipLocal ?? (await telechargerSources(pin, options));
  const deMicroPython = {};
  for (const [fichier, sha256] of Object.entries(asyncio)) {
    const ou = fichier === UASYNCIO ? fichier : `asyncio/${fichier}`;
    deMicroPython[ou] = await telecharger(urlAsyncio(fichier), sha256, ou, options);
  }
  for (const [fichier, sha256] of Object.entries(aioble)) {
    const ou = `aioble/${fichier}`;
    deMicroPython[ou] = await telecharger(urlAioble(fichier), sha256, ou, options);
  }
  const bibliotheque = ajouter(
    lireZip(sources, zipLocal ? 'SIMULATEUR_LIB' : nomSources(version)),
    versLib(deMicroPython, 'MicroPython'),
  );
  // With the files of the simulator, so that they too hold no machine code.
  const fichiers = transformer(ajouter(bibliotheque, ajouts));
  const lib = texteJson({ version, fichiers });
  await remplacerDossier(
    dossier,
    { ...moteur, 'lib.json': lib, 'marque.json': marqueDe(lib) },
    ecrire,
  );
  journal(`${nom}: ${Object.keys(fichiers).length} Python files, ${lib.length} characters`);
  return { construit: true };
}

async function principal() {
  await preparerSimulateur({
    epinglage: JSON.parse(await readFile(join(RACINE, 'epinglage', 'firmware.json'), 'utf8')),
    dossier: join(RACINE, 'public', 'simulateur'),
    python: join(RACINE, 'src', 'simulateur', 'python'),
    moteur: await lireMoteur(),
    zipLocal: await zipLocalDe(process.env),
    journal: (ligne) => console.log(`simulateur: ${ligne}`),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  principal().catch((err) => {
    console.error(`simulateur: ${err.message}`);
    process.exit(1);
  });
}
