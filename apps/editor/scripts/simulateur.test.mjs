import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { loadMicroPython } from '../moteur/micropython.mjs';
import { urlFichier } from './bibliotheques.mjs';
import { CONNEXIONS } from '../src/simulateur/nonSimules.mjs';
import {
  lireMoteur,
  nomSources,
  preparerSimulateur,
  transformer,
  urlAioble,
  urlAsyncio,
  zipLocalDe,
} from './simulateur.mjs';
import { empreinte } from './telecharger-firmware.mjs';

// The anchors of the library and of asyncio, around as little as possible.
const VIPER = '@micropython.viper\ndef _rapide(p: ptr8, n: int):\n    pass\n';
const SOURCES = {
  '/lib/steami/__init__.py': `_SUBMODULES = {\n${['Radio', 'Led', 'tone', 'no_tone']
    .map((nom) => `    "${nom}": "${nom.toLowerCase()}",\n`)
    .join('')}}\n`,
  '/lib/steami/buzzer.py':
    '"""Buzzer, with a\ntimer: one = it stops by itself.\n"""\nfrom pyb import Timer\n\n\ndef no_tone() -> None:\n    pass\n\n\n' +
    'def tone(frequency: float, duration_ms: int = 0) -> None:\n    pass\n',
  '/lib/steami/led.py': 'class Led:\n    pass\n',
  '/lib/steami_screen/gc9a01.py': `import micropython\n\n\n${VIPER}`,
  '/lib/gc9a01/device.py': `import micropython\n\n\n${VIPER}\n\nclass GC9A01(object):\n    def show_rows(self, y: int, h: int) -> None:\n        pass\n`,
  '/lib/asyncio/core.py':
    'from time import ticks_ms as ticks, ticks_diff, ticks_add\n' +
    'try:\n    from _asyncio import TaskQueue, Task\nexcept:\n    from .task import TaskQueue, Task\n\n\nclass IOQueue:\n' +
    '    def wait_io_event(self, dt):\n        for s, ev in self.poller.ipoll(dt):\n            pass\n',
};

test('every function in machine code of the text module loses it; without one, an error', () => {
  const chemin = '/lib/steami_screen/gc9a01.py';
  const trois = `import micropython\n${VIPER}\n${VIPER}\n${VIPER}`;
  assert.equal(
    transformer({ ...SOURCES, [chemin]: trois })[chemin],
    trois.replaceAll('@micropython.viper\n', ''),
  );
  assert.throws(
    () => transformer({ ...SOURCES, [chemin]: 'import micropython\n' }),
    /gc9a01\.py.*viper.*found 0 times/,
  );
});

test('the two screen modules lose viper, and the rest of them stays', () => {
  const sortie = transformer(SOURCES);
  assert.equal(
    sortie['/lib/steami_screen/gc9a01.py'],
    'import micropython\n\n\ndef _rapide(p: ptr8, n: int):\n    pass\n',
  );
  assert.ok(!sortie['/lib/gc9a01/device.py'].includes('viper'));
  assert.ok(sortie['/lib/gc9a01/device.py'].includes('def _rapide('));
  assert.equal(sortie['/lib/steami/led.py'], SOURCES['/lib/steami/led.py']);
});

for (const decorateur of [
  '@micropython.viper',
  '@micropython.native',
  '    @micropython.native',
  '@viper',
  '@micropython.asm_thumb',
]) {
  test(`machine code left is an error that names the file: ${decorateur.trim()}`, () => {
    const led = `import micropython\n\n\n${decorateur}\ndef f():\n    pass\n`;
    assert.throws(() => transformer({ ...SOURCES, '/lib/steami/led.py': led }), /steami\/led\.py/);
  });
}

test('the native Jacdac module is left out', () => {
  const sortie = transformer({ ...SOURCES, '/lib/jacdac_native.py': VIPER, '/lib/jacdac.py': '' });
  assert.ok(!('/lib/jacdac_native.py' in sortie));
  assert.ok('/lib/jacdac.py' in sortie);
});

test('steami stays as in the library, and the modules that raise are named beside it', () => {
  const sortie = transformer(SOURCES);
  const init = '/lib/steami/__init__.py';
  assert.equal(sortie[init], SOURCES[init]);
  assert.match(sortie['/lib/steami/_simulateur.py'], /^MODULES = \{"stm":"stm","dht":"dht"/m);
});

test('a file to change that is missing, or that has changed, is an error that names it', () => {
  for (const chemin of Object.keys(SOURCES).filter((c) => c !== '/lib/steami/led.py')) {
    const nom = new RegExp(chemin.slice(5).replaceAll('.', '\\.'));
    const sans = { ...SOURCES };
    delete sans[chemin];
    assert.throws(() => transformer(sans), nom, `${chemin} missing`);
    assert.throws(() => transformer({ ...SOURCES, [chemin]: '' }), nom, `${chemin} empty`);
  }
  // One name only.
  const init = SOURCES['/lib/steami/__init__.py'].replace('"Radio"', '"Radios"');
  assert.throws(() => transformer({ ...SOURCES, '/lib/steami/__init__.py': init }), /Radio/);
});

test('a new name in the library asks what the simulator does with it', () => {
  const avec = (chemin, ajout) => ({
    ...SOURCES,
    [chemin]: SOURCES[chemin].replace('"Led": "led",\n', `"Led": "led",\n${ajout}`),
  });
  const init = '/lib/steami/__init__.py';
  assert.throws(
    () => transformer(avec(init, '    "Camera": "camera",\n')),
    /steami\/__init__\.py.*Camera.*NOMS_SIMULES/s,
  );
  // Written in a way that the build does not read.
  assert.throws(() => transformer(avec(init, "    'Camera': 'camera',\n")), /__init__\.py.*Camera/);
  for (const ajout of ['def melodie(notes):\n', 'class Melodie:\n', 'VOLUME = 3\n']) {
    const buzzer = '/lib/steami/buzzer.py';
    const nom = /melodie|Melodie|VOLUME/.exec(ajout)[0];
    assert.throws(
      () => transformer({ ...SOURCES, [buzzer]: `${SOURCES[buzzer]}${ajout}` }),
      new RegExp(`buzzer\\.py.*${nom}.*SOURCE_BUZZER`, 's'),
    );
  }
  // What the library keeps for itself may change.
  const prive = { ...SOURCES };
  prive['/lib/steami/buzzer.py'] += '_volume = 3\ndef _couper():\n    volume = 2\n';
  assert.doesNotThrow(() => transformer(prive));
});

test('the modules that are not simulated follow the files of the library', () => {
  const module = transformer({ ...SOURCES, '/lib/jacdac_moteur.py': '' })[
    '/lib/steami/_simulateur.py'
  ];
  const modules = JSON.parse(/^MODULES = (.*)$/m.exec(module)[1]);
  // The Jacdac modules are simulated, behind the real library.
  assert.ok(!('jacdac_moteur' in modules) && !('jacdac' in modules));
  // The radio and Bluetooth are simulated, behind the real steami.Radio and aioble.
  assert.ok(!('steami.radio' in modules) && !('bluetooth' in modules) && !('aioble' in modules));
  assert.equal(modules.stm, 'stm');
  // The connections, for python/bluetooth.py.
  assert.deepEqual(JSON.parse(/^CONNEXIONS = (.*)$/m.exec(module)[1]), CONNEXIONS);
  assert.ok(!('steami' in modules) && !('steami.led' in modules) && !('gc9a01' in modules));
});

test('a library that already has the module of the simulator is an error', () => {
  assert.throws(
    () => transformer({ ...SOURCES, '/lib/steami/_simulateur.py': '' }),
    /steami\/_simulateur\.py/,
  );
});

// --- The folder ------------------------------------------------------------------

const VERSION = 'v0.75.11';
const EPINGLAGE = { version: VERSION, sha256: 'a'.repeat(64) };
const NOM_ZIP = `steami-lib-sources-${VERSION}.zip`;
const SOMMES = urlFichier(VERSION, 'SHA256SUMS');
const ADRESSE_ZIP = urlFichier(VERSION, NOM_ZIP);

const CORE = SOURCES['/lib/asyncio/core.py'];
const ASYNCIO = { '__init__.py': 'from .core import *\n', 'core.py': CORE };
const SOMMES_ASYNCIO = Object.fromEntries(
  Object.entries(ASYNCIO).map(([nom, texte]) => [nom, empreinte(texte)]),
);
const AIOBLE = { '__init__.py': 'from .core import ble\n', 'core.py': 'ble = None\n' };
const SOMMES_AIOBLE = Object.fromEntries(
  Object.entries(AIOBLE).map(([nom, texte]) => [nom, empreinte(texte)]),
);
const MOTEUR = {
  'micropython.mjs': Buffer.from('moteur'),
  'micropython.wasm': Buffer.from('wasm'),
};

// The zip of the library: { name without /lib/: text }.
const BIBLIOTHEQUE = Object.fromEntries(
  Object.entries(SOURCES)
    .filter(([chemin]) => !chemin.startsWith('/lib/asyncio/'))
    .map(([chemin, texte]) => [chemin.slice('/lib/'.length), texte]),
);
const zip = (fichiers) =>
  Buffer.from(
    zipSync(Object.fromEntries(Object.entries(fichiers).map(([n, t]) => [n, strToU8(t)]))),
  );
const sommes = (octets, firmware = EPINGLAGE.sha256) =>
  `${firmware}  steami-micropython-firmware-${VERSION}.bin\n` +
  (octets ? `${empreinte(octets)}  ${NOM_ZIP}\n` : '');

// The release and MicroPython; autres replaces an address (null: not there).
function serveur(autres = {}, octets = zip(BIBLIOTHEQUE)) {
  const contenus = {
    [SOMMES]: sommes(octets),
    [ADRESSE_ZIP]: octets,
    ...Object.fromEntries(Object.entries(ASYNCIO).map(([n, t]) => [urlAsyncio(n), t])),
    ...Object.fromEntries(Object.entries(AIOBLE).map(([n, t]) => [urlAioble(n), t])),
    ...autres,
  };
  const appels = [];
  return {
    appels,
    recuperer: async (url) => {
      appels.push(url);
      const contenu = contenus[url] ?? null;
      return {
        ok: contenu !== null,
        status: contenu === null ? 404 : 200,
        arrayBuffer: async () => new Uint8Array(Buffer.from(contenu ?? '')).buffer,
      };
    },
  };
}

async function temporaire(t) {
  const racine = await mkdtemp(join(tmpdir(), 'simulateur-'));
  t.after(() => rm(racine, { recursive: true, force: true }));
  return { racine, dossier: join(racine, 'simulateur'), python: join(racine, 'python') };
}

const preparer = ({ dossier, python }, { recuperer }, autres = {}) =>
  preparerSimulateur({
    epinglage: EPINGLAGE,
    dossier,
    python,
    moteur: MOTEUR,
    asyncio: SOMMES_ASYNCIO,
    aioble: SOMMES_AIOBLE,
    recuperer,
    ...autres,
  });

const lireLib = async ({ dossier }) =>
  JSON.parse(await readFile(join(dossier, 'lib.json'), 'utf8'));

async function ecrirePython({ python }, fichiers) {
  await rm(python, { recursive: true, force: true });
  for (const [nom, texte] of Object.entries(fichiers)) {
    await mkdir(join(python, nom, '..'), { recursive: true });
    await writeFile(join(python, nom), texte);
  }
}

test('the engine and the library of the pinned release are put together', async (t) => {
  const lieu = await temporaire(t);
  assert.deepEqual(await preparer(lieu, serveur()), { construit: true });
  assert.deepEqual((await readdir(lieu.dossier)).sort(), [
    'lib.json',
    'marque.json',
    'micropython.mjs',
    'micropython.wasm',
  ]);
  assert.equal(await readFile(join(lieu.dossier, 'micropython.wasm'), 'utf8'), 'wasm');
  const { version, fichiers } = await lireLib(lieu);
  assert.equal(version, VERSION);
  assert.deepEqual(
    Object.keys(fichiers).sort(),
    [
      ...Object.keys(SOURCES),
      '/lib/asyncio/__init__.py',
      '/lib/aioble/__init__.py',
      '/lib/aioble/core.py',
      '/lib/steami/_simulateur.py',
    ].sort(),
  );
  // aioble, as the firmware freezes it.
  assert.equal(fichiers['/lib/aioble/core.py'], AIOBLE['core.py']);
  assert.equal(fichiers['/lib/steami/led.py'], SOURCES['/lib/steami/led.py']);
  assert.ok(!fichiers['/lib/gc9a01/device.py'].includes('viper'));
});

test('a folder already right downloads nothing; anything it is built from builds it again', async (t) => {
  const lieu = await temporaire(t);
  await preparer(lieu, serveur());
  const encore = serveur();
  assert.deepEqual(await preparer(lieu, encore), { construit: false });
  assert.deepEqual(encore.appels, []);

  const abimer = (nom) => writeFile(join(lieu.dossier, nom), 'autre');
  const cas = {
    'another script': [() => {}, { script: 'autre' }],
    'another engine': [() => {}, { moteur: { ...MOTEUR, 'micropython.wasm': Buffer.from('2') } }],
    'a file of the simulator': [() => ecrirePython(lieu, { 'time.py': 'a = 1\n' }), {}],
    'lib.json changed': [() => abimer('lib.json'), {}],
    'the engine changed': [() => abimer('micropython.mjs'), {}],
    'no mark': [() => rm(join(lieu.dossier, 'marque.json')), {}],
  };
  for (const [nom, [avant, autres]] of Object.entries(cas)) {
    await preparer(lieu, serveur());
    await avant();
    assert.deepEqual(await preparer(lieu, serveur(), autres), { construit: true }, nom);
  }
});

test('uasyncio goes beside asyncio, not in it', async (t) => {
  const lieu = await temporaire(t);
  const texte = 'def __getattr__(a):\n    pass\n';
  const asyncio = { ...SOMMES_ASYNCIO, 'uasyncio.py': empreinte(texte) };
  await preparer(lieu, serveur({ [urlAsyncio('uasyncio.py')]: texte }), { asyncio });
  const { fichiers } = await lireLib(lieu);
  assert.equal(fichiers['/lib/uasyncio.py'], texte);
  assert.ok(!('/lib/asyncio/uasyncio.py' in fichiers));
});

test('the files of the simulator go to /lib, and take the place of nothing', async (t) => {
  const lieu = await temporaire(t);
  await ecrirePython(lieu, { 'time.py': 'a = 1\n', 'paquet/__init__.py': '' });
  await preparer(lieu, serveur());
  const { fichiers } = await lireLib(lieu);
  assert.equal(fichiers['/lib/time.py'], 'a = 1\n');
  assert.equal(fichiers['/lib/paquet/__init__.py'], '');

  for (const nom of ['steami/led.py', 'asyncio/core.py', 'steami/_simulateur.py']) {
    await ecrirePython(lieu, { [nom]: '' });
    await assert.rejects(preparer(lieu, serveur()), new RegExp(nom), nom);
  }
});

const refus = {
  'a zip that is not the one of SHA256SUMS': [{ [ADRESSE_ZIP]: 'autre' }, /sources.*sha256/],
  'a missing zip': [{ [ADRESSE_ZIP]: null }, /404/],
  'a SHA256SUMS of another firmware': [
    { [SOMMES]: sommes(zip(BIBLIOTHEQUE), 'b'.repeat(64)) },
    /pinned firmware/,
  ],
  'a release without the sources, with what to do': [
    { [SOMMES]: sommes(null) },
    /v0\.75\.11.*steami-lib-sources.*epinglage\/firmware\.json.*SIMULATEUR_LIB/s,
  ],
  'another asyncio': [{ [urlAsyncio('core.py')]: `${CORE}\n` }, /core\.py: sha256/],
  'no asyncio': [{ [urlAsyncio('__init__.py')]: null }, /404/],
  'another aioble': [{ [urlAioble('core.py')]: 'ble = 1\n' }, /aioble\/core\.py: sha256/],
};
for (const [cas, [autres, message]] of Object.entries(refus)) {
  test(`refused, the folder left as it was: ${cas}`, async (t) => {
    const lieu = await temporaire(t);
    await assert.rejects(preparer(lieu, serveur(autres)), message);
    assert.deepEqual(await readdir(lieu.racine), []);

    await preparer(lieu, serveur());
    const avant = await lireLib(lieu);
    await assert.rejects(preparer(lieu, serveur(autres), { script: 'autre' }), message);
    assert.deepEqual(await lireLib(lieu), avant);
    assert.deepEqual(await readdir(lieu.racine), ['simulateur']);
  });
}

for (const nom of ['../led.py', '/led.py', 'steami/led.mpy', 'README.md', 'a b.py', 'lib/é.py']) {
  test(`a zip with the file ${nom} is refused`, async (t) => {
    const s = serveur({}, zip({ ...BIBLIOTHEQUE, [nom]: 'x' }));
    await assert.rejects(preparer(await temporaire(t), s), /unexpected file/);
  });
}

test('the folders of a zip are not files', async (t) => {
  const lieu = await temporaire(t);
  await preparer(lieu, serveur({}, zip({ 'steami/': '', ...BIBLIOTHEQUE })));
  assert.ok(!('/lib/steami/' in (await lireLib(lieu)).fichiers));
});

test('a local zip takes the place of the release, and says so', async (t) => {
  const lieu = await temporaire(t);
  const zipLocal = zip({ ...BIBLIOTHEQUE, 'essai.py': 'a = 1\n' });
  const s = serveur({ [SOMMES]: null, [ADRESSE_ZIP]: null });
  await preparer(lieu, s, { zipLocal });
  const lib = await lireLib(lieu);
  assert.equal(lib.version, 'local');
  assert.equal(lib.fichiers['/lib/essai.py'], 'a = 1\n');

  assert.deepEqual(await preparer(lieu, s, { zipLocal }), { construit: false });
  assert.deepEqual(await preparer(lieu, s, { zipLocal: zip(BIBLIOTHEQUE) }), { construit: true });
  // Never left there by a trial: without it, the release again.
  assert.deepEqual(await preparer(lieu, serveur()), { construit: true });
  assert.equal((await lireLib(lieu)).version, VERSION);
});

test('SIMULATEUR_LIB is refused in the workflows', async (t) => {
  const { racine } = await temporaire(t);
  const chemin = join(racine, 'sources.zip');
  await writeFile(chemin, 'zip');
  assert.equal(await zipLocalDe({}), null);
  assert.equal(await zipLocalDe({ CI: 'true' }), null);
  assert.equal(await zipLocalDe({ SIMULATEUR_LIB: '' }), null);
  assert.equal((await zipLocalDe({ SIMULATEUR_LIB: chemin })).toString(), 'zip');
  await assert.rejects(zipLocalDe({ SIMULATEUR_LIB: chemin, CI: 'true' }), /SIMULATEUR_LIB.*CI/);
  await assert.rejects(zipLocalDe({ SIMULATEUR_LIB: join(racine, 'x.zip') }), /SIMULATEUR_LIB/);
});

test('the addresses, and the engine', async () => {
  assert.equal(nomSources(VERSION), NOM_ZIP);
  assert.equal(
    urlAsyncio('core.py'),
    'https://raw.githubusercontent.com/micropython/micropython/v1.29.0/extmod/asyncio/core.py',
  );
  // The micropython-lib of the firmware: the submodule of micropython-steami.
  assert.equal(
    urlAioble('central.py'),
    'https://raw.githubusercontent.com/micropython/micropython-lib/ee4bb8ff139e24c42b739935fbd8ec7c4d061e02/micropython/bluetooth/aioble/aioble/central.py',
  );
  const moteur = await lireMoteur();
  assert.deepEqual(Object.keys(moteur), ['micropython.mjs', 'micropython.wasm']);
  assert.ok(moteur['micropython.wasm'].subarray(0, 4).equals(Buffer.from('\0asm')));
});

test('an engine that the recipe did not build is refused', async (t) => {
  const racine = await mkdtemp(join(tmpdir(), 'moteur-'));
  t.after(() => rm(racine, { recursive: true, force: true }));
  await cp(join(dirname(fileURLToPath(import.meta.url)), '..', 'moteur'), join(racine, 'moteur'), {
    recursive: true,
  });
  await lireMoteur(join(racine, 'moteur'));
  await writeFile(join(racine, 'moteur', 'micropython.wasm'), 'other');
  await assert.rejects(lireMoteur(join(racine, 'moteur')), /micropython\.wasm.*construire\.sh/);
});

test('the engine computes as the board, in single precision', async () => {
  const lignes = [];
  const mp = await loadMicroPython({ stdout: (ligne) => lignes.push(ligne) });
  // Printed by a V1c.
  const calculs = { '0.1 + 0.2': '0.3', '1 / 3': '0.33333334', '2**40': '1099511627776' };
  for (const calcul of Object.keys(calculs)) mp.runPython(`print(${calcul})`);
  assert.deepEqual(lignes, Object.values(calculs));
  // What Python gives to JavaScript keeps its value.
  mp.runPython('x = 21.5');
  assert.equal(mp.globals.get('x'), 21.5);
});
