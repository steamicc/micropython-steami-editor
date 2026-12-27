// Tests des bibliothèques MicroPython servies par le wiki : index publié aux
// composants et package.json des programmes du sample.
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const pluginBibliotheques = require('./bibliotheques.cjs');
const { dependancesDeclarees, indexValide, PILOTES_V1AB } = pluginBibliotheques;

const SHA = 'a'.repeat(64);
const index = (fichier = {}, reste = {}) => ({
  version: 'v1.2.3',
  bibliotheques: [
    { nom: 'jacdac', fichiers: [{ nom: 'jacdac.mpy', taille: 3, sha256: SHA, ...fichier }] },
  ],
  ...reste,
});

async function donnees(contenu) {
  const siteDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bibliotheques-'));
  if (contenu !== undefined) {
    const dossier = path.join(siteDir, 'static/micropython/lib');
    fs.mkdirSync(dossier, { recursive: true });
    fs.writeFileSync(path.join(dossier, 'index.json'), contenu);
  }
  const plugin = pluginBibliotheques({ siteDir });
  const content = await plugin.loadContent();
  let globales;
  await plugin.contentLoaded({ content, actions: { setGlobalData: (d) => (globales = d) } });
  return globales;
}

test('index publié par bibliothèque, avec nom et empreinte', async () => {
  assert.deepEqual(await donnees(JSON.stringify(index())), {
    bibliotheques: { jacdac: [{ nom: 'jacdac.mpy', sha256: SHA }] },
    pilotes: {},
  });
});

const PILOTE = {
  nom: 'wsen_pads',
  condition: 'v1ab',
  fichiers: [{ nom: 'wsen_pads/device.mpy', taille: 3, sha256: SHA }],
};
const avecPilotes = (...pilotes) => {
  const i = index();
  i.bibliotheques.push(...pilotes);
  return i;
};

test('les pilotes V1a/V1b, nommés une fois', () => {
  assert.deepEqual(PILOTES_V1AB, [
    { dossier: 'apds9960', nom: 'apds9960' },
    { dossier: 'wsen-hids', nom: 'wsen_hids' },
    { dossier: 'wsen-pads', nom: 'wsen_pads' },
  ]);
});

test('un pilote hors du firmware : publié à part, fichiers dans leur dossier', async () => {
  assert.deepEqual(await donnees(JSON.stringify(avecPilotes(PILOTE))), {
    bibliotheques: { jacdac: [{ nom: 'jacdac.mpy', sha256: SHA }] },
    pilotes: { wsen_pads: [{ nom: 'wsen_pads/device.mpy', sha256: SHA }] },
  });
});

test('indexValide : pilotes connus, dans l’ordre, avec la condition, un dossier au plus', () => {
  const apds = { ...PILOTE, nom: 'apds9960' };
  assert.equal(indexValide(avecPilotes(apds, PILOTE)), true);
  for (const refuse of [
    avecPilotes(PILOTE, apds),
    avecPilotes(PILOTE, PILOTE),
    avecPilotes({ ...PILOTE, nom: 'autre' }),
    avecPilotes({ ...PILOTE, condition: undefined }),
    avecPilotes({ ...PILOTE, condition: 'v1c' }),
    avecPilotes({ ...PILOTE, fichiers: [{ ...PILOTE.fichiers[0], nom: 'a/b/c.mpy' }] }),
    avecPilotes({ ...PILOTE, fichiers: [{ ...PILOTE.fichiers[0], nom: '../c.mpy' }] }),
    index({}, { bibliotheques: [{ ...index().bibliotheques[0], condition: 'v1ab' }] }),
  ]) {
    assert.equal(indexValide(refuse), false, JSON.stringify(refuse));
  }
});

test('sans le prebuild : aucune bibliothèque ; index abîmé : erreur', async () => {
  assert.deepEqual(await donnees(), { bibliotheques: {}, pilotes: {} });
  await assert.rejects(donnees('{'), /JSON invalide/);
  await assert.rejects(donnees('{}'), /index inattendu/);
});

test('indexValide : noms, empreintes et liste des bibliothèques', () => {
  assert.equal(indexValide(index()), true);
  for (const refuse of [
    index({ nom: '../x.mpy' }),
    index({ nom: 'jacdac.py' }),
    index({ sha256: 'abc' }),
    index({ taille: '3' }),
    index({}, { version: undefined }),
    index({}, { bibliotheques: [] }),
    index({}, { bibliotheques: [{ nom: 'jacdac', fichiers: [] }] }),
    index({}, { bibliotheques: [{ nom: 'autre', fichiers: index().bibliotheques[0].fichiers }] }),
    null,
  ]) {
    assert.equal(indexValide(refuse), false, JSON.stringify(refuse));
  }
});

const JACDAC = ['github:steamicc/micropython-steami-lib/lib/jacdac', 'latest'];

test('dependancesDeclarees : la forme exacte', () => {
  assert.deepEqual(dependancesDeclarees(JSON.stringify({ deps: [JACDAC] }), 'x'), ['jacdac']);
});

test('dependancesDeclarees : toute autre forme est refusée, avec le fichier', () => {
  for (const json of [
    '{',
    'null',
    '[]',
    '{}',
    { deps: [] },
    { deps: 'jacdac' },
    { deps: [JACDAC], version: '1' },
    { deps: [JACDAC], urls: [] },
    { deps: [JACDAC, JACDAC] },
    { deps: [[JACDAC[0]]] },
    { deps: [[JACDAC[0], 'v1']] },
    { deps: [[...JACDAC, 'x']] },
    { deps: [JACDAC[0]] },
    { deps: [['github:steamicc/micropython-steami-lib/lib/inconnue', 'latest']] },
    { deps: [['github:autre/micropython-steami-lib/lib/jacdac', 'latest']] },
    { deps: [['aioble', 'latest']] },
  ]) {
    const texte = typeof json === 'string' ? json : JSON.stringify(json);
    assert.throws(
      () => dependancesDeclarees(texte, 'ici/package.json'),
      /^Error: ici\/package/,
      texte,
    );
  }
});
