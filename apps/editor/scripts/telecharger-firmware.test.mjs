import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  empreinte,
  epinglesCarte,
  firmwareDaplink,
  indexPile,
  lireEpinglage,
  lireEpinglageDaplink,
  lireEpinglagePile,
  lireOctets,
  nomFirmware,
  preparerDaplink,
  preparerFirmware,
  preparerPileRadio,
  telecharger,
  urlDaplink,
  urlFirmware,
  urlPile,
} from './telecharger-firmware.mjs';

const CONTENU = Buffer.from('firmware de test');
const EPINGLAGE = { version: 'v0.74.0', sha256: empreinte(CONTENU) };

const reponse = (contenu, status = 200) => ({
  ok: status === 200,
  status,
  arrayBuffer: async () =>
    contenu.buffer.slice(contenu.byteOffset, contenu.byteOffset + contenu.length),
});

function fauxFetch(contenu, { status = 200 } = {}) {
  const appels = [];
  const recuperer = async (url) => {
    appels.push(url);
    return reponse(contenu, status);
  };
  return { recuperer, appels };
}

// contenus: { url: Buffer }; any other url is a 404.
function fauxFetchUrls(contenus) {
  const appels = [];
  const recuperer = async (url) => {
    appels.push(url);
    return url in contenus ? reponse(contenus[url]) : reponse(Buffer.alloc(0), 404);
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

// --- DAPLink -----------------------------------------------------------------

const BIN_DAPLINK = Buffer.from('daplink de test');
const DAPLINK = { release: '2026-11-29.5', sha256: empreinte(BIN_DAPLINK) };

test('the DAPLink url is the .bin of the release of steamicc/DAPLink', () => {
  assert.equal(
    urlDaplink('2026-11-29.5'),
    'https://github.com/steamicc/DAPLink/releases/download/2026-11-29.5/stm32f103xb_steami32_if_crc.bin',
  );
});

test('the DAPLink pin of the repository (copy of the wiki) is valid', async () => {
  const json = JSON.parse(
    await readFile(new URL('../epinglage/daplink.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(lireEpinglageDaplink(json), json);
});

test('a malformed DAPLink pin is refused', () => {
  assert.throws(() => lireEpinglageDaplink({ release: 'v1', sha256: DAPLINK.sha256 }));
  assert.throws(() => lireEpinglageDaplink({ release: '2026-11-29.5', sha256: 'abc' }));
  assert.throws(() => lireEpinglageDaplink(null));
});

test('firmware.json of the DAPLink has the format of the wiki and the Codespace', () => {
  assert.deepEqual(firmwareDaplink(DAPLINK, 1234), {
    release: '2026-11-29.5',
    numero: 5,
    date: 20261129,
    taille: 1234,
    sha256: DAPLINK.sha256,
  });
});

test('the DAPLink is written with its firmware.json, sha256 checked', async (t) => {
  const dossier = join(await dossierTemporaire(t), 'daplink');
  const { recuperer, appels } = fauxFetch(BIN_DAPLINK);
  const r = await preparerDaplink(DAPLINK, { dossier, recuperer });
  assert.equal(r.telecharge, true);
  assert.deepEqual(appels, [urlDaplink('2026-11-29.5')]);
  assert.deepEqual((await readdir(dossier)).sort(), ['firmware.bin', 'firmware.json']);
  assert.deepEqual(await readFile(join(dossier, 'firmware.bin')), BIN_DAPLINK);
  assert.deepEqual(
    JSON.parse(await readFile(join(dossier, 'firmware.json'), 'utf8')),
    firmwareDaplink(DAPLINK, BIN_DAPLINK.length),
  );
});

test('a DAPLink whose sha256 differs is refused and nothing is written', async (t) => {
  const racine = await dossierTemporaire(t);
  const dossier = join(racine, 'daplink');
  const { recuperer } = fauxFetch(Buffer.from('autre chose'));
  await assert.rejects(preparerDaplink(DAPLINK, { dossier, recuperer }), /sha256/);
  assert.deepEqual(await readdir(racine), []);
});

test('a DAPLink already there and right is not downloaded again', async (t) => {
  const dossier = join(await dossierTemporaire(t), 'daplink');
  await preparerDaplink(DAPLINK, { dossier, recuperer: fauxFetch(BIN_DAPLINK).recuperer });
  const { recuperer, appels } = fauxFetch(BIN_DAPLINK);
  const r = await preparerDaplink(DAPLINK, { dossier, recuperer });
  assert.equal(r.telecharge, false);
  assert.deepEqual(appels, []);
});

test('a DAPLink of another release is replaced, files and all', async (t) => {
  const dossier = join(await dossierTemporaire(t), 'daplink');
  const ancien = Buffer.from('ancien daplink');
  await preparerDaplink(
    { release: '2026-11-25.3', sha256: empreinte(ancien) },
    { dossier, recuperer: fauxFetch(ancien).recuperer },
  );
  await writeFile(join(dossier, 'autre.txt'), 'reste');
  const { recuperer, appels } = fauxFetch(BIN_DAPLINK);
  await preparerDaplink(DAPLINK, { dossier, recuperer });
  assert.equal(appels.length, 1);
  assert.deepEqual((await readdir(dossier)).sort(), ['firmware.bin', 'firmware.json']);
  assert.deepEqual(await readFile(join(dossier, 'firmware.bin')), BIN_DAPLINK);
});

// --- Pile radio --------------------------------------------------------------

const OPERATEUR = Buffer.from(':operateur\n');
const SANS_FIN = Buffer.from(':operateur sans fin\n');
const PILE = Buffer.from(':pile\n');
const PIN_PILE = {
  release: 'v1.3',
  version: '1.20.0',
  secteurs: 20,
  fichiers: {
    'wb55_operator.hex': empreinte(OPERATEUR),
    'wb55_operator_no_end.hex': empreinte(SANS_FIN),
    'stm32wb5xxG_BLE_HCILayer_fw.hex': empreinte(PILE),
  },
};
const FICHIERS_PILE = {
  [urlPile('v1.3', 'wb55_operator.hex')]: OPERATEUR,
  [urlPile('v1.3', 'wb55_operator_no_end.hex')]: SANS_FIN,
  [urlPile('v1.3', 'stm32wb5xxG_BLE_HCILayer_fw.hex')]: PILE,
};

test('the radio stack files come from the release tag of DapLink-EasyFlash', () => {
  assert.equal(
    urlPile('v1.3', 'wb55_operator.hex'),
    'https://raw.githubusercontent.com/steamicc/DapLink-EasyFlash/v1.3/wireless_stack/wb55_operator.hex',
  );
});

test('the radio stack pin of the repository (copy of the wiki) is valid', async () => {
  const json = JSON.parse(
    await readFile(new URL('../epinglage/pile-radio.json', import.meta.url), 'utf8'),
  );
  assert.deepEqual(lireEpinglagePile(json), json);
});

test('a malformed radio stack pin is refused', () => {
  assert.throws(() => lireEpinglagePile({ ...PIN_PILE, version: '1.20' }));
  assert.throws(() => lireEpinglagePile({ ...PIN_PILE, secteurs: 0 }));
  assert.throws(() =>
    lireEpinglagePile({
      ...PIN_PILE,
      fichiers: { ...PIN_PILE.fichiers, 'wb55_operator.hex': 'abc' },
    }),
  );
  const incomplet = { ...PIN_PILE.fichiers };
  delete incomplet['wb55_operator_no_end.hex'];
  assert.throws(() => lireEpinglagePile({ ...PIN_PILE, fichiers: incomplet }));
  assert.throws(() => lireEpinglagePile(null));
});

test('index.json of the radio stack has the keys of the wiki', () => {
  assert.deepEqual(indexPile(PIN_PILE, 'f'.repeat(64)), {
    release: 'v1.3',
    pile: 'BLE HCI Layer',
    version: '1.20.0',
    secteurs: 20,
    sha256Installation: 'f'.repeat(64),
  });
});

test('the radio stack is written: operator, installation and index.json', async (t) => {
  const dossier = join(await dossierTemporaire(t), 'pile-radio');
  const { recuperer, appels } = fauxFetchUrls(FICHIERS_PILE);
  const r = await preparerPileRadio(PIN_PILE, { dossier, recuperer });
  assert.equal(r.telecharge, true);
  assert.equal(appels.length, 3);
  assert.deepEqual((await readdir(dossier)).sort(), [
    'index.json',
    'installation.hex',
    'operateur.hex',
  ]);
  assert.deepEqual(await readFile(join(dossier, 'operateur.hex')), OPERATEUR);
  const installation = await readFile(join(dossier, 'installation.hex'));
  assert.deepEqual(installation, Buffer.concat([SANS_FIN, PILE]));
  assert.deepEqual(
    JSON.parse(await readFile(join(dossier, 'index.json'), 'utf8')),
    indexPile(PIN_PILE, empreinte(installation)),
  );
});

test('a radio stack file whose sha256 differs is refused and nothing is written', async (t) => {
  const racine = await dossierTemporaire(t);
  const dossier = join(racine, 'pile-radio');
  const { recuperer } = fauxFetchUrls({
    ...FICHIERS_PILE,
    [urlPile('v1.3', 'stm32wb5xxG_BLE_HCILayer_fw.hex')]: Buffer.from(':autre\n'),
  });
  await assert.rejects(preparerPileRadio(PIN_PILE, { dossier, recuperer }), /sha256/);
  assert.deepEqual(await readdir(racine), []);
});

test('a radio stack file missing is refused and nothing is written', async (t) => {
  const racine = await dossierTemporaire(t);
  const dossier = join(racine, 'pile-radio');
  const autres = { ...FICHIERS_PILE };
  delete autres[urlPile('v1.3', 'wb55_operator.hex')];
  const { recuperer } = fauxFetchUrls(autres);
  await assert.rejects(preparerPileRadio(PIN_PILE, { dossier, recuperer }), /HTTP 404/);
  assert.deepEqual(await readdir(racine), []);
});

test('a radio stack already there and right is not downloaded again', async (t) => {
  const dossier = join(await dossierTemporaire(t), 'pile-radio');
  await preparerPileRadio(PIN_PILE, { dossier, recuperer: fauxFetchUrls(FICHIERS_PILE).recuperer });
  const { recuperer, appels } = fauxFetchUrls(FICHIERS_PILE);
  const r = await preparerPileRadio(PIN_PILE, { dossier, recuperer });
  assert.equal(r.telecharge, false);
  assert.deepEqual(appels, []);
});

test('a damaged installation.hex is downloaded again', async (t) => {
  const dossier = join(await dossierTemporaire(t), 'pile-radio');
  await preparerPileRadio(PIN_PILE, { dossier, recuperer: fauxFetchUrls(FICHIERS_PILE).recuperer });
  await writeFile(join(dossier, 'installation.hex'), 'abîmé');
  const { recuperer, appels } = fauxFetchUrls(FICHIERS_PILE);
  const r = await preparerPileRadio(PIN_PILE, { dossier, recuperer });
  assert.equal(r.telecharge, true);
  assert.equal(appels.length, 3);
  assert.deepEqual(
    await readFile(join(dossier, 'installation.hex')),
    Buffer.concat([SANS_FIN, PILE]),
  );
});

// --- Pins given to the page --------------------------------------------------

test('the page gets the DAPLink and radio stack pins in the format of the package', () => {
  assert.deepEqual(epinglesCarte({ daplink: DAPLINK, pile: PIN_PILE }), {
    daplink: { release: '2026-11-29.5', numero: 5, date: 20261129 },
    pile: { version: '1.20.0', secteurs: 20 },
  });
});

test('an installation.hex that is not made of the pinned files is rebuilt', async (t) => {
  const dossier = join(await dossierTemporaire(t), 'pile-radio');
  await preparerPileRadio(PIN_PILE, { dossier, recuperer: fauxFetchUrls(FICHIERS_PILE).recuperer });
  // Another installation.hex, with an index.json that matches it: still refused.
  const autre = Buffer.concat([SANS_FIN, Buffer.from(':autre pile\n')]);
  await writeFile(join(dossier, 'installation.hex'), autre);
  await writeFile(
    join(dossier, 'index.json'),
    `${JSON.stringify(indexPile(PIN_PILE, empreinte(autre)), null, 2)}\n`,
  );
  const { recuperer, appels } = fauxFetchUrls(FICHIERS_PILE);
  const r = await preparerPileRadio(PIN_PILE, { dossier, recuperer });
  assert.equal(r.telecharge, true);
  assert.equal(appels.length, 3);
  assert.deepEqual(
    await readFile(join(dossier, 'installation.hex')),
    Buffer.concat([SANS_FIN, PILE]),
  );
});

test('a write that fails leaves no temporary folder, and the old files', async (t) => {
  const racine = await dossierTemporaire(t);
  const dossier = join(racine, 'daplink');
  const ancien = Buffer.from('ancien daplink');
  const pin = { release: '2026-11-25.3', sha256: empreinte(ancien) };
  await preparerDaplink(pin, { dossier, recuperer: fauxFetch(ancien).recuperer });
  const ecrire = async () => {
    throw new Error('disque plein');
  };
  await assert.rejects(
    preparerDaplink(DAPLINK, { dossier, recuperer: fauxFetch(BIN_DAPLINK).recuperer, ecrire }),
    /disque plein/,
  );
  assert.deepEqual(await readdir(racine), ['daplink']);
  assert.deepEqual(await readFile(join(dossier, 'firmware.bin')), ancien);
});

test('a radio stack write that fails leaves no temporary folder', async (t) => {
  const racine = await dossierTemporaire(t);
  const dossier = join(racine, 'pile-radio');
  const ecrire = async () => {
    throw new Error('disque plein');
  };
  await assert.rejects(
    preparerPileRadio(PIN_PILE, {
      dossier,
      recuperer: fauxFetchUrls(FICHIERS_PILE).recuperer,
      ecrire,
    }),
    /disque plein/,
  );
  assert.deepEqual(await readdir(racine), []);
});

test('the pins of the page and the files the radio stack parcours reads agree (same epinglage/ files)', async () => {
  const { lireFirmwareEpingle } = await import('@steamicc/board-connection/micropython-logique');
  const { lirePileEpinglee } = await import('@steamicc/board-connection/pile-radio');
  const lire = async (nom) =>
    JSON.parse(await readFile(new URL(`../epinglage/${nom}`, import.meta.url), 'utf8'));
  const daplink = await lire('daplink.json');
  const pile = await lire('pile-radio.json');
  const page = epinglesCarte({ daplink, pile });
  // daplink/firmware.json (preparerDaplink) and pile-radio/index.json (preparerPileRadio).
  const servi = lireFirmwareEpingle(firmwareDaplink(lireEpinglageDaplink(daplink), 1));
  assert.deepEqual(page.daplink, servi);
  const index = lirePileEpinglee(indexPile(lireEpinglagePile(pile), 'a'.repeat(64)));
  assert.equal(index.version, page.pile.version);
  assert.equal(index.secteurs, page.pile.secteurs);
});

test('a network that fails for a moment: asked again for a minute at most', async () => {
  const essayer = async (reponses) => {
    const attentes = [];
    let appels = 0;
    const recuperer = async () => {
      const r = reponses[appels++];
      if (r instanceof Error) throw r;
      return new Response('ok', { status: r });
    };
    const attendre = async (ms) => attentes.push(ms);
    const options = { recuperer, attendre, journal() {} };
    const lu = await lireOctets('https://x.fr/a', 'a', options).then(String, (e) => e.message);
    return [lu, appels, attentes];
  };
  const panne = new TypeError('fetch failed');
  assert.deepEqual(await essayer([panne, 503, 200]), ['ok', 3, [2000, 4000]]);
  const minute = [2000, 4000, 8000, 16000, 32000];
  const six = (r) => [...Array(6).fill(r), 200];
  assert.deepEqual(await essayer(six(panne)), ['fetch failed', 6, minute]);
  assert.deepEqual(await essayer(six(502)), ['https://x.fr/a: HTTP 502', 6, minute]);
  // Asking again changes nothing.
  assert.deepEqual(await essayer([404, 200]), ['https://x.fr/a: HTTP 404', 1, []]);
});

test('the kept downloads: asked once, checked, dated by their last use', async (t) => {
  const reserve = await mkdtemp(join(tmpdir(), 'telechargements-'));
  t.after(() => rm(reserve, { recursive: true }));
  const url = 'https://x.fr/v1/a.py';
  const { recuperer, appels } = fauxFetch(CONTENU);
  const options = { recuperer, journal() {}, reserve };
  const lire = () => telecharger(url, EPINGLAGE.sha256, 'a.py', options);
  assert.deepEqual(await lire(), CONTENU);
  const [nom, ...autres] = await readdir(reserve);
  assert.deepEqual(autres, []);
  const garde = join(reserve, nom);
  await utimes(garde, new Date(0), new Date(0));
  assert.deepEqual(await lire(), CONTENU);
  assert.equal(appels.length, 1);
  assert.ok((await stat(garde)).mtimeMs > Date.now() - 60000);
  // A damaged file is downloaded again, and replaced.
  await writeFile(garde, 'autre');
  assert.deepEqual(await lire(), CONTENU);
  assert.equal(appels.length, 2);
  assert.deepEqual(await readFile(garde), CONTENU);
  // Another address is another file, even with the same name.
  await telecharger('https://x.fr/v2/a.py', EPINGLAGE.sha256, 'a.py', options);
  assert.equal(appels.length, 3);
});

test('the kept downloads: neither an error nor other bytes than the pinned ones', async (t) => {
  const reserve = await mkdtemp(join(tmpdir(), 'telechargements-'));
  t.after(() => rm(reserve, { recursive: true }));
  const lire = (options) =>
    telecharger('https://x.fr/a', EPINGLAGE.sha256, 'a', { journal() {}, reserve, ...options });
  await assert.rejects(lire(fauxFetch(Buffer.from('autre'))), /differs from the pinned/);
  await assert.rejects(lire(fauxFetch(CONTENU, { status: 404 })), /HTTP 404/);
  assert.deepEqual(await readdir(reserve), []);
});

test('the kept downloads: TELECHARGEMENTS is for the real network, never for a fake one', async (t) => {
  const { TELECHARGEMENTS } = process.env;
  const reserve = await mkdtemp(join(tmpdir(), 'telechargements-'));
  t.after(async () => {
    if (TELECHARGEMENTS === undefined) delete process.env.TELECHARGEMENTS;
    else process.env.TELECHARGEMENTS = TELECHARGEMENTS;
    await rm(reserve, { recursive: true });
  });
  process.env.TELECHARGEMENTS = reserve;
  // A data: address: the real fetch, without the network.
  const url = 'data:,vrai';
  const lire = (recuperer) => lireOctets(url, 'a', { recuperer, journal() {} }).then(String);
  const faux = async () => new Response('faux');
  assert.equal(await lire(faux), 'faux');
  assert.deepEqual(await readdir(reserve), []);
  assert.equal(await lire(fetch), 'vrai');
  assert.equal((await readdir(reserve)).length, 1);
  assert.equal(await lire(faux), 'faux');
  // Also when the global fetch is the fake one.
  t.mock.method(globalThis, 'fetch', faux);
  assert.equal(await lire(fetch), 'faux');
});
