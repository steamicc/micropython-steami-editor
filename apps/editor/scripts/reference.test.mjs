import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fausseApi } from '../src/reference/fausseApi.mjs';
import { urlFichier } from './bibliotheques.mjs';
import {
  lireArguments,
  nomApi,
  pagesConnues,
  preparerLocale,
  preparerReference,
} from './reference.mjs';
import { URL_WIKI } from './pages-exemples.mjs';
import { empreinte } from './telecharger-firmware.mjs';

const VERSION = 'v0.76.0';
const EPINGLAGE = { version: VERSION, sha256: 'a'.repeat(64) };
const SOMMES = urlFichier(VERSION, 'SHA256SUMS');
const API = urlFichier(VERSION, nomApi(VERSION));
const TEXTE = JSON.stringify(fausseApi(VERSION));
const FICHES = [
  {
    id: 'distance',
    nom: 'Distance',
    module: 'steami',
    classe: 'Distance',
    variable: 'distance',
    page: null,
    fonctions: [{ nom: 'read', extrait: 'mesure = distance.read()' }],
  },
];

const sommes = (texte = TEXTE, firmware = EPINGLAGE.sha256) =>
  [
    `${firmware}  steami-micropython-firmware-${VERSION}.bin`,
    `${empreinte(texte)}  ${nomApi(VERSION)}`,
    '',
  ].join('\n');

function serveur(texte = TEXTE, liste = sommes(texte)) {
  const contenus = { [SOMMES]: liste, [API]: texte };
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

async function dossierTemporaire(t) {
  const racine = await mkdtemp(join(tmpdir(), 'reference-'));
  t.after(() => rm(racine, { recursive: true, force: true }));
  return join(racine, 'reference');
}

const preparer = (dossier, { recuperer }, autres = {}) =>
  preparerReference({
    epinglage: EPINGLAGE,
    dossier,
    recuperer,
    fiches: FICHES,
    communes: {},
    phrases: {},
    resultats: {},
    pages: new Set(),
    ...autres,
  });

test('the file comes from the pinned release, byte for byte', async (t) => {
  const dossier = await dossierTemporaire(t);
  const s = serveur();
  assert.deepEqual(await preparer(dossier, s), { telecharge: true });
  assert.deepEqual(s.appels, [SOMMES, API]);
  assert.deepEqual((await readdir(dossier)).sort(), ['api.json', 'marque.json']);
  assert.equal(await readFile(join(dossier, 'api.json'), 'utf8'), TEXTE);
});

test('a folder already right downloads nothing, but the cards are checked again', async (t) => {
  const dossier = await dossierTemporaire(t);
  await preparer(dossier, serveur());
  const encore = serveur();
  assert.deepEqual(await preparer(dossier, encore), { telecharge: false });
  assert.deepEqual(encore.appels, []);
  const fausses = [{ ...FICHES[0], fonctions: [{ nom: 'lire', extrait: 'distance.lire()' }] }];
  await assert.rejects(preparer(dossier, encore, { fiches: fausses }), /distance\.lire/);
});

test('a file changed or missing, or another pin: downloaded again', async (t) => {
  const dossier = await dossierTemporaire(t);
  await preparer(dossier, serveur());
  for (const abimer of [
    () => writeFile(join(dossier, 'api.json'), '{}'),
    () => rm(join(dossier, 'api.json')),
    () => writeFile(join(dossier, 'marque.json'), '{'),
  ]) {
    await abimer();
    assert.deepEqual(await preparer(dossier, serveur()), { telecharge: true });
    assert.equal(await readFile(join(dossier, 'api.json'), 'utf8'), TEXTE);
  }
  const epinglage = { version: VERSION, sha256: 'b'.repeat(64) };
  await assert.rejects(preparer(dossier, serveur(), { epinglage }), /SHA256SUMS/);
});

test('a release without the file, or not the pinned one, is refused', async (t) => {
  const dossier = await dossierTemporaire(t);
  const sans = sommes().split('\n').slice(0, 1).join('\n');
  await assert.rejects(preparer(dossier, serveur(TEXTE, sans)), /steami-api-v0\.76\.0\.json/);
  await assert.rejects(preparer(dossier, serveur(TEXTE, sommes(TEXTE, 'c'.repeat(64)))), /pinned/);
  await assert.rejects(preparer(dossier, serveur(TEXTE, sommes('autre'))), /sha256/);
  await assert.rejects(readdir(dossier), /ENOENT/);
});

test('another format or version, or wrong cards: nothing is written', async (t) => {
  const dossier = await dossierTemporaire(t);
  const avec = (api) => preparer(dossier, serveur(JSON.stringify(api)));
  await assert.rejects(avec({ ...fausseApi(VERSION), format: 2 }), /format 2/);
  await assert.rejects(avec(fausseApi('v0.75.0')), /v0\.75\.0/);
  await assert.rejects(avec({ format: 1, version: VERSION }), /shape/);
  await assert.rejects(avec({ ...fausseApi(VERSION), python: ['nouveau'] }), /NOMS_DE_PYTHON/);
  const change = fausseApi(VERSION);
  change.modules.random.noms = ['randint', 'choice', 'randrange', 'shuffle'];
  await assert.rejects(avec(change), /random\.shuffle/);
  const casse = fausseApi(VERSION);
  casse.modules.steami.fonctions.tone = 'x';
  await assert.rejects(avec(casse), /shape/);
  await assert.rejects(preparer(dossier, serveur('{')), /not JSON/);
  const fiches = [{ ...FICHES[0], page: 'https://wiki.steami.cc/absente' }];
  await assert.rejects(preparer(dossier, serveur(), { fiches }), /absente/);
  await assert.rejects(readdir(dossier), /ENOENT/);
});

test('REFERENCE_API puts a local file, warns, and the next build takes the pinned one', async (t) => {
  const dossier = await dossierTemporaire(t);
  const chemin = `${dossier}-essai.json`;
  await writeFile(chemin, JSON.stringify(fausseApi('v9.9.9')));
  const avis = [];
  const locale = (env = {}) =>
    preparerLocale({
      env: { REFERENCE_API: chemin, ...env },
      dossier,
      fiches: FICHES,
      communes: {},
      phrases: {},
      resultats: {},
      pages: new Set(),
      avertir: (m) => avis.push(m),
    });
  await assert.rejects(locale({ GITHUB_ACTIONS: 'true' }), /REFERENCE_API/);
  await assert.rejects(readdir(dossier), /ENOENT/);
  await locale();
  assert.match(avis[0], /REFERENCE_API.*Never deploy/);
  assert.match(await readFile(join(dossier, 'api.json'), 'utf8'), /v9\.9\.9/);
  assert.deepEqual(await preparer(dossier, serveur()), { telecharge: true });
  assert.equal(await readFile(join(dossier, 'api.json'), 'utf8'), TEXTE);
});

test('the known pages are those of the examples, with and without their anchor', () => {
  const url = 'https://wiki.steami.cc/docs/software/micropython/io/leds';
  const pages = pagesConnues({ 'io/led': { url: `${url}#avec-les-broches` } });
  assert.ok(pages.has(url));
  assert.ok(pages.has(`${url}#avec-les-broches`));
  assert.ok(!pages.has(`${url}#autre`));
});

test('the home page of a group is known from the pages under it', () => {
  const pages = pagesConnues({
    'distance/mesure': { url: `${URL_WIKI}/explorer/distance/mesurer` },
  });
  assert.ok(pages.has(`${URL_WIKI}/explorer/distance`));
  assert.ok(pages.has(`${URL_WIKI}/explorer`));
  assert.ok(!pages.has(`${URL_WIKI}/explorer/dist`));
  assert.ok(!pages.has('https://wiki.steami.cc/docs/software'));
});

test('the options', () => {
  assert.deepEqual(lireArguments([]), { verifier: false, api: null });
  assert.deepEqual(lireArguments(['--api', 'x.json', '--verifier']), {
    verifier: true,
    api: 'x.json',
  });
  assert.throws(() => lireArguments(['--api']), /--api/);
  assert.throws(() => lireArguments(['--autre']), /--autre/);
});
