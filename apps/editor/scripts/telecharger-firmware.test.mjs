import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  empreinte,
  lireEpinglage,
  nomFirmware,
  preparerFirmware,
  urlFirmware,
} from './telecharger-firmware.mjs';

const CONTENU = Buffer.from('firmware de test');
const EPINGLAGE = { version: 'v0.74.0', sha256: empreinte(CONTENU) };

function fauxFetch(contenu, { status = 200 } = {}) {
  const appels = [];
  const recuperer = async (url) => {
    appels.push(url);
    return {
      ok: status === 200,
      status,
      arrayBuffer: async () =>
        contenu.buffer.slice(contenu.byteOffset, contenu.byteOffset + contenu.length),
    };
  };
  return { recuperer, appels };
}

async function dossierTemporaire(t) {
  const dossier = await mkdtemp(join(tmpdir(), 'firmware-'));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  return dossier;
}

test('the firmware url is the .bin of the library release', () => {
  assert.equal(nomFirmware('v0.74.0'), 'steami-micropython-firmware-v0.74.0.bin');
  assert.equal(
    urlFirmware('v0.74.0'),
    'https://github.com/steamicc/micropython-steami-lib/releases/download/v0.74.0/steami-micropython-firmware-v0.74.0.bin',
  );
});

test('the pinned file of the repository is valid', async () => {
  const json = JSON.parse(
    await readFile(new URL('../epinglage/firmware.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(lireEpinglage(json), json);
});

test('a malformed pin is refused', () => {
  assert.throws(() => lireEpinglage({ version: '0.74', sha256: EPINGLAGE.sha256 }));
  assert.throws(() => lireEpinglage({ version: 'v0.74.0', sha256: 'abc' }));
  assert.throws(() => lireEpinglage(null));
});

test('a download whose sha256 differs is refused and nothing is written', async (t) => {
  const dossier = await dossierTemporaire(t);
  const { recuperer } = fauxFetch(Buffer.from('autre chose'));
  await assert.rejects(preparerFirmware(EPINGLAGE, { dossier, recuperer }), /sha256/);
  assert.deepEqual(await readdir(dossier), []);
});

test('an HTTP error is refused', async (t) => {
  const dossier = await dossierTemporaire(t);
  const { recuperer } = fauxFetch(CONTENU, { status: 404 });
  await assert.rejects(preparerFirmware(EPINGLAGE, { dossier, recuperer }), /HTTP 404/);
  assert.deepEqual(await readdir(dossier), []);
});

test('a download with the right sha256 is written under its release name', async (t) => {
  const dossier = await dossierTemporaire(t);
  const { recuperer, appels } = fauxFetch(CONTENU);
  const r = await preparerFirmware(EPINGLAGE, { dossier, recuperer });
  assert.equal(r.telecharge, true);
  assert.deepEqual(appels, [urlFirmware('v0.74.0')]);
  assert.deepEqual(await readdir(dossier), [nomFirmware('v0.74.0')]);
  assert.deepEqual(await readFile(join(dossier, nomFirmware('v0.74.0'))), CONTENU);
});

test('a file already there with the right sha256 is not downloaded again', async (t) => {
  const dossier = await dossierTemporaire(t);
  await writeFile(join(dossier, nomFirmware('v0.74.0')), CONTENU);
  const { recuperer, appels } = fauxFetch(CONTENU);
  const r = await preparerFirmware(EPINGLAGE, { dossier, recuperer });
  assert.equal(r.telecharge, false);
  assert.deepEqual(appels, []);
});

test('a damaged file already there is downloaded again', async (t) => {
  const dossier = await dossierTemporaire(t);
  await writeFile(join(dossier, nomFirmware('v0.74.0')), 'abîmé');
  const { recuperer, appels } = fauxFetch(CONTENU);
  await preparerFirmware(EPINGLAGE, { dossier, recuperer });
  assert.equal(appels.length, 1);
  assert.deepEqual(await readFile(join(dossier, nomFirmware('v0.74.0'))), CONTENU);
});

test('an older firmware of the folder is removed', async (t) => {
  const dossier = await dossierTemporaire(t);
  await writeFile(join(dossier, nomFirmware('v0.73.0')), 'ancien');
  const { recuperer } = fauxFetch(CONTENU);
  await preparerFirmware(EPINGLAGE, { dossier, recuperer });
  assert.deepEqual(await readdir(dossier), [nomFirmware('v0.74.0')]);
});
