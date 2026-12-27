import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import {
  localesDe,
  lireVersionsInterface,
  preparerExtensions,
  urlExtensions,
} from './extensions.mjs';
import { empreinte } from './telecharger-firmware.mjs';

const CATALOGUE = [{ id: 'carte-radio', nom: 'Carte radio', utile: { classes: ['Radio'] } }];
const FICHIERS = {
  'catalogue.json': JSON.stringify(CATALOGUE),
  'interface.json': JSON.stringify({ version: 1, radio: [] }),
  'extensions/carte-radio/extension.mjs': 'export default {};\n',
  'extensions/carte-radio/extension.test.mjs': 'not served',
};
const zip = (fichiers = {}) =>
  Buffer.from(
    zipSync(
      Object.fromEntries(
        Object.entries({ ...FICHIERS, ...fichiers }).map(([nom, texte]) => [nom, strToU8(texte)]),
      ),
    ),
  );

async function banc(t, archive = zip()) {
  const racine = await mkdtemp(join(tmpdir(), 'extensions-'));
  t.after(() => rm(racine, { recursive: true, force: true }));
  const dossier = join(racine, 'extensions');
  const demandes = [];
  return {
    ...{ racine, dossier, demandes },
    lire: (nom) => readFile(join(dossier, nom), 'utf8'),
    preparer: (options = {}) =>
      preparerExtensions({
        epinglage: { version: 'v0.1.0', sha256: empreinte(archive) },
        versions: [1],
        dossier,
        recuperer: async (url) => {
          demandes.push(url);
          return new Response(archive);
        },
        ...options,
      }),
  };
}

test('the pinned archive: its catalogue and its codes, downloaded once', async (t) => {
  const b = await banc(t);
  assert.deepEqual(await b.preparer(), { telecharge: true });
  assert.deepEqual(b.demandes, [urlExtensions('v0.1.0')]);
  assert.deepEqual((await readdir(b.dossier)).sort(), [
    ...['carte-radio.mjs', 'index.json', 'interface.json', 'marque.json'],
  ]);
  assert.deepEqual(JSON.parse(await b.lire('index.json')), {
    version: 'v0.1.0',
    catalogue: [
      {
        ...{ ...CATALOGUE[0], utile: { classes: ['Radio'], fonctions: [], modules: [] } },
        branchements: ['radio'],
      },
    ],
  });
  assert.equal(await b.lire('carte-radio.mjs'), 'export default {};\n');
  assert.deepEqual(await b.preparer(), { telecharge: false });
  assert.equal(b.demandes.length, 1);
});

test('one module for each object: said in the catalogue, only when it is so', async (t) => {
  const avec = (utile) => zip({ 'catalogue.json': JSON.stringify([{ ...CATALOGUE[0], utile }]) });
  const b = await banc(t, avec({ classes: ['Haptic'], parObjet: true }));
  await b.preparer();
  assert.deepEqual(JSON.parse(await b.lire('index.json')).catalogue[0].utile, {
    ...{ classes: ['Haptic'], fonctions: [], modules: [], parObjet: true },
  });
  for (const parObjet of ['oui', false, null]) {
    const c = await banc(t, avec({ classes: ['Haptic'], parObjet }));
    await assert.rejects(c.preparer(), /carte-radio: "utile.parObjet" is true, or is not there/);
  }
});

test('the modules that it goes with: said in the catalogue, a list of names', async (t) => {
  const archive = (avec) =>
    zip({
      'catalogue.json': JSON.stringify([
        { ...CATALOGUE[0], utile: { classes: ['PowerModule'], avec } },
      ]),
    });
  const b = await banc(t, archive(['Relay']));
  await b.preparer();
  assert.deepEqual(JSON.parse(await b.lire('index.json')).catalogue[0].utile, {
    ...{ classes: ['PowerModule'], fonctions: [], modules: [], avec: ['Relay'] },
  });
  for (const avec of ['Relay', [1.5]]) {
    const c = await banc(t, archive(avec));
    await assert.rejects(c.preparer(), /"utile" holds lists of names/);
  }
});

test('refused: another sha256, no pin yet, another interface, a strange catalogue', async (t) => {
  const b = await banc(t);
  await assert.rejects(
    b.preparer({ epinglage: { version: 'v0.1.0', sha256: '0'.repeat(64) } }),
    /differs from the pinned/,
  );
  await assert.rejects(
    b.preparer({ epinglage: { version: null, sha256: null } }),
    /names no release.*EXTENSIONS_LOCALES/,
  );
  await assert.rejects(b.preparer({ versions: [2] }), /interface 1, the editor has/);
  for (const [fichiers, motif] of [
    [{ 'catalogue.json': '[{"id":"../x","nom":"X"}]' }, /unexpected id/],
    [{ 'catalogue.json': '[{"id":"index","nom":"X"}]' }, /unexpected id/],
    [{ 'catalogue.json': '[{"id":"absent","nom":"X"}]' }, /has no extensions\/absent/],
    [{ 'catalogue.json': '[{"id":"carte-radio"}]' }, /has no name/],
    [
      { 'catalogue.json': '[{"id":"carte-radio","nom":"X","branchements":"radio"}]' },
      /"branchements" is a list/,
    ],
    [
      { 'catalogue.json': '[{"id":"carte-radio","nom":"X","branchements":["radio","x"]}]' },
      /carte-radio asks for the connection "x", the editor has radio, jacdac$/,
    ],
    [{ 'extensions/carte-radio/extension.mjs': ' '.repeat(300_000) }, /bytes at most/],
  ]) {
    const c = await banc(t, zip(fichiers));
    await assert.rejects(c.preparer(), motif);
    await assert.rejects(readdir(c.dossier), { code: 'ENOENT' });
  }
});

test('EXTENSIONS_LOCALES: a folder or a zip, refused in the workflows', async (t) => {
  const b = await banc(t);
  assert.equal(await localesDe({}), null);
  const clone = join(b.racine, 'clone');
  for (const [nom, texte] of Object.entries(FICHIERS)) {
    await mkdir(join(clone, nom, '..'), { recursive: true });
    await writeFile(join(clone, nom), texte);
  }
  await writeFile(join(b.racine, 'x.zip'), zip());
  const versions = [];
  for (const chemin of [clone, join(b.racine, 'x.zip')]) {
    await b.preparer({ locales: await localesDe({ EXTENSIONS_LOCALES: chemin }) });
    versions.push(JSON.parse(await b.lire('index.json')).version);
  }
  assert.match(versions[0], /^local-[0-9a-f]{8}$/);
  assert.equal(versions[1], versions[0], 'the same files');
  assert.deepEqual(b.demandes, []);
  await assert.rejects(localesDe({ EXTENSIONS_LOCALES: clone, CI: 'true' }), /CI/);
  await assert.rejects(localesDe({ EXTENSIONS_LOCALES: join(clone, 'absent') }), /no folder/);
  // The release again afterwards.
  assert.deepEqual(await b.preparer(), { telecharge: true });
});

test('the versions of the interface are read in the harness', async () => {
  assert.deepEqual(await lireVersionsInterface(), [1, 2, 3]);
});

test('an archive of the interface 1, 2 or 3 is accepted, one of the interface 4 is not', async (t) => {
  const versions = await lireVersionsInterface();
  const branchements = [];
  const de = (version) =>
    zip({
      'interface.json': JSON.stringify({ version }),
      'catalogue.json': JSON.stringify([{ ...CATALOGUE[0], ...(version > 1 && { branchements }) }]),
    });
  for (const [version, attendus] of [
    [1, ['radio']],
    [2, branchements],
    [3, branchements],
  ]) {
    const b = await banc(t, de(version));
    await b.preparer({ versions });
    const { catalogue } = JSON.parse(await b.lire('index.json'));
    assert.deepEqual(catalogue[0].branchements, attendus);
  }
  const b = await banc(t, de(4));
  await assert.rejects(b.preparer({ versions }), /interface 4, the editor has 1, 2 and 3 \(/);
});
