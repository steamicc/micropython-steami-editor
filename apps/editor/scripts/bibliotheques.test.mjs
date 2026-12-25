import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { indexValide } from '../src/carte/bibliotheques.mjs';
import {
  BIBLIOTHEQUES,
  dependancesDeclarees,
  PILOTES_V1AB,
  preparerBibliotheques,
  urlFichier,
  urlNonGele,
  urlPaquet,
} from './bibliotheques.mjs';
import { empreinte } from './telecharger-firmware.mjs';

const VERSION = 'v0.75.0';
const EPINGLAGE = { version: VERSION, sha256: 'a'.repeat(64) };
const FIRMWARE = `${EPINGLAGE.sha256}  steami-micropython-firmware-${VERSION}.bin`;
const FICHIERS = { 'jacdac.mpy': 'M\x06 jacdac', 'jacdac_slider.mpy': 'M\x06 slider' };
const SOMMES = urlFichier(VERSION, 'SHA256SUMS');

const DERNIERE = 'https://github.com/steamicc/micropython-steami-lib/releases/latest/download';
const paquet = (noms) => JSON.stringify({ urls: noms.map((n) => [n, `${DERNIERE}/${n}`]) });
const sommes = (fichiers, firmware = FIRMWARE) =>
  [firmware, ...Object.entries(fichiers).map(([n, c]) => `${empreinte(c)}  ${n}`), ''].join('\n');

// The release and the repository at its tag; autres replaces or adds an address
// (null: not there).
function serveur(autres = {}) {
  const contenus = {
    [urlPaquet(VERSION, 'jacdac')]: paquet(Object.keys(FICHIERS)),
    [SOMMES]: sommes(FICHIERS),
    ...Object.fromEntries(Object.entries(FICHIERS).map(([n, c]) => [urlFichier(VERSION, n), c])),
    ...autres,
  };
  const appels = [];
  return {
    appels,
    recuperer: async (url) => {
      appels.push(url);
      const contenu = contenus[url] ?? null;
      const octets = Buffer.from(contenu ?? '');
      return {
        ok: contenu !== null,
        status: contenu === null ? 404 : 200,
        arrayBuffer: async () => new Uint8Array(octets).buffer,
      };
    },
  };
}

async function dossierTemporaire(t) {
  const racine = await mkdtemp(join(tmpdir(), 'bibliotheques-'));
  t.after(() => rm(racine, { recursive: true, force: true }));
  return join(racine, 'bibliotheques');
}

const preparer = (dossier, { recuperer }, autres = {}) =>
  preparerBibliotheques({ epinglage: EPINGLAGE, dossier, recuperer, ...autres });

const lire = async (dossier) => ({
  fichiers: (await readdir(dossier, { recursive: true })).sort(),
  index: await readFile(join(dossier, 'index.json'), 'utf8'),
});

test('the files come from the pinned release, whatever address package.json gives', async (t) => {
  const dossier = await dossierTemporaire(t);
  const s = serveur();
  assert.deepEqual(await preparer(dossier, s), { telecharge: true });
  assert.deepEqual(s.appels.sort(), [
    SOMMES,
    urlFichier(VERSION, 'jacdac.mpy'),
    urlFichier(VERSION, 'jacdac_slider.mpy'),
    urlNonGele(VERSION, 'apds9960'),
    urlPaquet(VERSION, 'jacdac'),
    urlNonGele(VERSION, 'wsen-hids'),
    urlNonGele(VERSION, 'wsen-pads'),
  ]);
  assert.ok(s.appels.every((url) => url.includes(`/${VERSION}/`) && !url.includes('latest')));

  const { fichiers, index } = await lire(dossier);
  assert.deepEqual(fichiers, [
    'index.json',
    'jacdac',
    'jacdac/jacdac.mpy',
    'jacdac/jacdac_slider.mpy',
    'marque.json',
  ]);
  assert.equal(
    await readFile(join(dossier, 'jacdac', 'jacdac.mpy'), 'utf8'),
    FICHIERS['jacdac.mpy'],
  );
  const lu = JSON.parse(index);
  assert.deepEqual(lu, {
    format: 2,
    version: VERSION,
    bibliotheques: [
      {
        nom: 'jacdac',
        fichiers: Object.entries(FICHIERS).map(([nom, c]) => ({
          nom,
          taille: c.length,
          sha256: empreinte(c),
        })),
      },
    ],
  });
  assert.ok(indexValide(lu));
});

test('a folder already right downloads nothing; another pin or script does', async (t) => {
  const dossier = await dossierTemporaire(t);
  await preparer(dossier, serveur());
  const encore = serveur();
  assert.deepEqual(await preparer(dossier, encore), { telecharge: false });
  assert.deepEqual(encore.appels, []);

  const script = serveur();
  await preparer(dossier, script, { script: 'autre version' });
  assert.ok(script.appels.length > 0);

  const autre = { version: VERSION, sha256: 'b'.repeat(64) };
  await assert.rejects(preparer(dossier, serveur(), { epinglage: autre }), /SHA256SUMS/);
});

test('a file changed, missing or an unreadable index: the folder is built again', async (t) => {
  const dossier = await dossierTemporaire(t);
  await preparer(dossier, serveur());
  const avant = await lire(dossier);
  const fichier = join(dossier, 'jacdac', 'jacdac.mpy');
  for (const abimer of [
    () => writeFile(fichier, 'autre'),
    () => rm(fichier),
    () => writeFile(join(dossier, 'index.json'), '{'),
    () => rm(join(dossier, 'index.json')),
  ]) {
    await abimer();
    assert.deepEqual(await preparer(dossier, serveur()), { telecharge: true });
    assert.deepEqual(await lire(dossier), avant);
    assert.equal(await readFile(fichier, 'utf8'), FICHIERS['jacdac.mpy']);
  }
});

const refus = {
  'a file that is not the one of SHA256SUMS': [
    { [urlFichier(VERSION, 'jacdac.mpy')]: 'autre' },
    /jacdac\.mpy: sha256/,
  ],
  'a missing file': [{ [urlFichier(VERSION, 'jacdac_slider.mpy')]: null }, /404/],
  'no SHA256SUMS': [{ [SOMMES]: null }, /404/],
  'a SHA256SUMS without the firmware': [{ [SOMMES]: sommes(FICHIERS, '') }, /pinned firmware/],
  'a SHA256SUMS of another firmware': [
    { [SOMMES]: sommes(FICHIERS, FIRMWARE.replaceAll('a'.repeat(64), 'b'.repeat(64))) },
    /pinned firmware/,
  ],
  'the sha256 of the firmware on another file': [
    { [SOMMES]: sommes(FICHIERS, `${EPINGLAGE.sha256}  autre.bin`) },
    /pinned firmware/,
  ],
  'a malformed SHA256SUMS': [{ [SOMMES]: `${sommes(FICHIERS)}<html>\n` }, /SHA256SUMS/],
  'a file twice in SHA256SUMS': [
    { [SOMMES]: `${sommes(FICHIERS)}${'c'.repeat(64)}  jacdac.mpy\n` },
    /twice.*jacdac\.mpy/,
  ],
  'a file that SHA256SUMS does not hold': [
    { [SOMMES]: sommes({ 'jacdac.mpy': FICHIERS['jacdac.mpy'] }) },
    /jacdac_slider\.mpy/,
  ],
  'no package.json': [{ [urlPaquet(VERSION, 'jacdac')]: null }, /404/],
  'a package.json that is not JSON': [
    { [urlPaquet(VERSION, 'jacdac')]: '<html>' },
    /package\.json/,
  ],
  'a package.json without files': [{ [urlPaquet(VERSION, 'jacdac')]: '{"urls":[]}' }, /no files/],
  // Its own dependencies would be missing on the board.
  'a package.json with dependencies': [
    { [urlPaquet(VERSION, 'jacdac')]: '{"urls":[["jacdac.mpy","x"]],"deps":[["y","latest"]]}' },
    /deps/,
  ],
};
for (const nom of [
  '../jacdac.mpy',
  '/jacdac.mpy',
  'a/b/jacdac.mpy',
  'jacdac.py',
  '.mpy',
  'a b.mpy',
  'JACDAC.mpy\n',
  'index.json',
  7,
  null,
]) {
  refus[`the file name ${JSON.stringify(nom)}`] = [
    { [urlPaquet(VERSION, 'jacdac')]: paquet([nom]) },
    /invalid file name/,
  ];
}
// FAT: the case does not count.
refus['the same file twice in package.json'] = [
  { [urlPaquet(VERSION, 'jacdac')]: paquet(['jacdac.mpy', 'Jacdac.mpy']) },
  /twice/,
];

for (const [cas, [autres, message]] of Object.entries(refus)) {
  test(`refused, the folder left as it was: ${cas}`, async (t) => {
    const dossier = await dossierTemporaire(t);
    await assert.rejects(preparer(dossier, serveur(autres)), message);
    assert.deepEqual(await readdir(join(dossier, '..')), []);

    await preparer(dossier, serveur());
    const avant = await lire(dossier);
    await assert.rejects(preparer(dossier, serveur(autres), { script: 'autre' }), message);
    assert.deepEqual(await lire(dossier), avant);
    assert.deepEqual(await readdir(join(dossier, '..')), ['bibliotheques']);
  });
}

test('the pinned file of the repository gives valid addresses', async () => {
  const { version } = JSON.parse(
    await readFile(new URL('../epinglage/firmware.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(BIBLIOTHEQUES, ['jacdac']);
  assert.equal(
    urlPaquet(version, 'jacdac'),
    `https://raw.githubusercontent.com/steamicc/micropython-steami-lib/${version}/lib/jacdac/package.json`,
  );
  assert.equal(
    urlFichier(version, 'jacdac.mpy'),
    `https://github.com/steamicc/micropython-steami-lib/releases/download/${version}/jacdac.mpy`,
  );
});

// --- package.json of an example ------------------------------------------------

const JACDAC = ['github:steamicc/micropython-steami-lib/lib/jacdac', 'latest'];

test('the libraries an example declares', () => {
  assert.deepEqual(dependancesDeclarees(JSON.stringify({ deps: [JACDAC] }), 'a/b'), ['jacdac']);
});

test('another form, or a library that the site does not serve, is an error that names the example', () => {
  const [source] = JACDAC;
  const formes = [
    null,
    [],
    'jacdac',
    {},
    { deps: [] },
    { deps: {} },
    { deps: source },
    { deps: [source] },
    { deps: [[source]] },
    { deps: [[source, 'v0.75.0']] },
    { deps: [[source, 'latest', 'x']] },
    { deps: [[[source], 'latest']] },
    { deps: [JACDAC, JACDAC] },
    { deps: [JACDAC], version: '1' },
    { deps: [JACDAC], urls: [] },
    { deps: [['github:steamicc/micropython-steami-lib/lib/autre', 'latest']] },
    { deps: [['github:steamicc/micropython-steami-lib/lib/jacdac/', 'latest']] },
    { deps: [['github:autre/micropython-steami-lib/lib/jacdac', 'latest']] },
    { deps: [['https://example.org/jacdac', 'latest']] },
    { deps: [['jacdac', 'latest']] },
  ];
  for (const forme of formes) {
    assert.throws(
      () => dependancesDeclarees(JSON.stringify(forme), 'a/b'),
      /^Error: a\/b: /,
      JSON.stringify(forme),
    );
  }
  assert.throws(() => dependancesDeclarees('{', 'a/b'), /^Error: a\/b: /);
});

// --- The drivers of the V1a and V1b boards ----------------------------------------

const PADS = {
  'wsen_pads/__init__.mpy': 'M\x06 init',
  'wsen_pads/device.mpy': 'M\x06 device',
};
// Flat in the release: wsen_pads.device.mpy.
const aplati = (nom) => nom.replace('/', '.');
const PADS_RELEASE = Object.fromEntries(Object.entries(PADS).map(([n, c]) => [aplati(n), c]));
const nonGeles = (dossiers) =>
  Object.fromEntries(dossiers.map((d) => [urlNonGele(VERSION, d), '']));

test('the drivers of the V1a and V1b boards are named once', () => {
  assert.deepEqual(PILOTES_V1AB, [
    { dossier: 'apds9960', nom: 'apds9960' },
    { dossier: 'wsen-hids', nom: 'wsen_hids' },
    { dossier: 'wsen-pads', nom: 'wsen_pads' },
  ]);
});

test('a driver still in the firmware is not served', async (t) => {
  const dossier = await dossierTemporaire(t);
  const s = serveur();
  await preparer(dossier, s);
  for (const { dossier: d } of PILOTES_V1AB) assert.ok(s.appels.includes(urlNonGele(VERSION, d)));
  const index = JSON.parse(await readFile(join(dossier, 'index.json'), 'utf8'));
  assert.deepEqual(
    index.bibliotheques.map((b) => b.nom),
    ['jacdac'],
  );
});

test('a driver out of the firmware is served for the V1a and V1b, in its folder', async (t) => {
  const dossier = await dossierTemporaire(t);
  const s = serveur({
    ...nonGeles(['wsen-pads']),
    [urlPaquet(VERSION, 'wsen-pads')]: paquet(Object.keys(PADS)),
    [SOMMES]: sommes({ ...FICHIERS, ...PADS_RELEASE }),
    ...Object.fromEntries(
      Object.entries(PADS_RELEASE).map(([n, c]) => [urlFichier(VERSION, n), c]),
    ),
  });
  assert.deepEqual(await preparer(dossier, s), { telecharge: true });
  const { fichiers, index } = await lire(dossier);
  assert.ok(fichiers.includes(join('wsen_pads', 'wsen_pads', 'device.mpy')));
  assert.equal(
    await readFile(join(dossier, 'wsen_pads', 'wsen_pads', 'device.mpy'), 'utf8'),
    PADS['wsen_pads/device.mpy'],
  );
  const lu = JSON.parse(index);
  assert.deepEqual(lu.bibliotheques[1], {
    nom: 'wsen_pads',
    condition: 'v1ab',
    fichiers: Object.entries(PADS).map(([nom, c]) => ({
      nom,
      taille: c.length,
      sha256: empreinte(c),
    })),
  });
  assert.ok(indexValide(lu));
  // Built again from the same pin: nothing downloaded.
  assert.deepEqual(await preparer(dossier, serveur()), { telecharge: false });
});

test('a driver: a doubtful answer or a file missing from SHA256SUMS stops the build', async (t) => {
  const dossier = await dossierTemporaire(t);
  const panne = serveur();
  const recuperer = async (url) =>
    url === urlNonGele(VERSION, 'apds9960')
      ? { ok: false, status: 500, arrayBuffer: async () => new ArrayBuffer(0) }
      : panne.recuperer(url);
  await assert.rejects(preparer(dossier, { recuperer }, { attendre: async () => {} }), /apds9960/);

  const absent = serveur({
    ...nonGeles(['wsen-pads']),
    [urlPaquet(VERSION, 'wsen-pads')]: paquet(Object.keys(PADS)),
  });
  await assert.rejects(
    preparer(dossier, absent),
    /wsen_pads\.__init__\.mpy: not in the SHA256SUMS/,
  );
  await assert.rejects(readFile(join(dossier, 'index.json')));
});

test('a driver: the server that fails for a moment is asked again', async (t) => {
  const dossier = await dossierTemporaire(t);
  const s = serveur();
  const adresse = urlNonGele(VERSION, 'apds9960');
  let pannes = 2;
  const recuperer = async (url) =>
    url === adresse && pannes-- > 0 ? { ok: false, status: 503 } : s.recuperer(url);
  const attentes = [];
  const attendre = async (ms) => attentes.push(ms);
  assert.deepEqual(await preparer(dossier, { recuperer }, { attendre }), { telecharge: true });
  assert.equal(attentes.length, 2);
});
