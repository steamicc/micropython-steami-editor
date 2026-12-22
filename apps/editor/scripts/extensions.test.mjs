import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { strToU8, zipSync } from 'fflate';
import {
  localesDe,
  lireVersionInterface,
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
        versionInterface: 1,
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
    catalogue: [{ ...CATALOGUE[0], utile: { classes: ['Radio'], fonctions: [], modules: [] } }],
  });
  assert.equal(await b.lire('carte-radio.mjs'), 'export default {};\n');
  assert.deepEqual(await b.preparer(), { telecharge: false });
  assert.equal(b.demandes.length, 1);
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
  await assert.rejects(b.preparer({ versionInterface: 2 }), /interface 1, the editor has/);
  for (const [fichiers, motif] of [
    [{ 'catalogue.json': '[{"id":"../x","nom":"X"}]' }, /unexpected id/],
    [{ 'catalogue.json': '[{"id":"index","nom":"X"}]' }, /unexpected id/],
    [{ 'catalogue.json': '[{"id":"absent","nom":"X"}]' }, /has no extensions\/absent/],
    [{ 'catalogue.json': '[{"id":"carte-radio"}]' }, /has no name/],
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

test('the version of the interface is read in the harness', async () => {
  assert.equal(await lireVersionInterface(), 1);
});
