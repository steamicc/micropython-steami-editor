// Tests du chargement des programmes en blocs (greffon/blocs.cjs).
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { lireBlocs, lireBlocsIsoles, lireMakeCode, fichierBlocs, fichierBloc, TYPE_VALIDE } =
  createRequire(import.meta.url)('./blocs.cjs');

function dossier(fichiers) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'blocs-'));
  for (const [nom, contenu] of Object.entries(fichiers))
    fs.writeFileSync(path.join(d, nom), contenu);
  return d;
}

test('fichierBlocs : page/exemple → page__exemple', () => {
  assert.equal(fichierBlocs('carte/version'), 'carte__version');
  assert.equal(fichierBlocs('io/compteur-de-tapes'), 'io__compteur-de-tapes');
});

test('lireBlocs : sans manifeste, données vides', () => {
  assert.deepEqual(lireBlocs(dossier({})), { manifeste: {}, codes: {}, blocsIsoles: {} });
});

test('lireBlocs : lit le manifeste et le code, clés = chemins des samples', () => {
  const d = dossier({
    'blocs.json': '{"a/b":{"page":"p"}}',
    'a__b.py': 'print(1)\n',
    'a__b.svg': '<svg/>',
  });
  assert.deepEqual(lireBlocs(d), {
    manifeste: { 'a/b': { page: 'p' } },
    codes: { 'a/b': 'print(1)\n' },
    blocsIsoles: {},
  });
});

test('lireBlocs : un JSON invalide fait échouer, avec le chemin', () => {
  const d = dossier({ 'blocs.json': '{oups' });
  assert.throws(() => lireBlocs(d), /blocs\.json : JSON invalide/);
});

test('lireBlocs : un .py ou un .svg manquant fait échouer', () => {
  const sansPy = dossier({ 'blocs.json': '{"a/x":{}}', 'a__x.svg': '<svg/>' });
  assert.throws(() => lireBlocs(sansPy), /a__x\.py manquant/);
  const sansSvg = dossier({ 'blocs.json': '{"a/x":{}}', 'a__x.py': '' });
  assert.throws(() => lireBlocs(sansSvg), /a__x\.svg manquant/);
});

test('lireBlocs : une clé qui n’est pas un chemin de sample fait échouer', () => {
  const d = dossier({ 'blocs.json': '{"carte-version":{}}' });
  assert.throws(() => lireBlocs(d), /carte-version/);
});

test('fichierBloc : type → bloc__type ; TYPE_VALIDE refuse ce qui n’est pas un type Blockly', () => {
  assert.equal(fichierBloc('display_steami_show'), 'bloc__display_steami_show');
  assert.ok(TYPE_VALIDE.test('sensors_steami_humidity'));
  for (const type of ['', 'a/b', '1abc', 'a-b', 'a b', '../x']) assert.ok(!TYPE_VALIDE.test(type));
});

test('lireBlocsIsoles : sans manifeste, aucun bloc', () => {
  assert.deepEqual(lireBlocsIsoles(dossier({})), {});
});

test('lireBlocs : publie aussi les blocs isolés, avec ou sans manifeste des samples', () => {
  const entree = { interfaces: 'c', texte: 'actualiser l’écran', page: 'p.md' };
  const fichiers = {
    'blocs-isoles.json': JSON.stringify({ display_steami_show: entree }),
    'bloc__display_steami_show.svg':
      '<svg viewBox="13 13 146 56" width="146" height="56"><g/></svg>',
  };
  const publie = { display_steami_show: { ...entree, largeur: 146, hauteur: 56 } };
  assert.deepEqual(lireBlocs(dossier(fichiers)).blocsIsoles, publie);
  const avecSamples = dossier({
    ...fichiers,
    'blocs.json': '{"a/b":{}}',
    'a__b.py': '',
    'a__b.svg': '<svg/>',
  });
  assert.deepEqual(lireBlocs(avecSamples).blocsIsoles, publie);
});

test('lireBlocsIsoles : JSON invalide, clé invalide, image manquante ou sans taille → échec', () => {
  assert.throws(
    () => lireBlocsIsoles(dossier({ 'blocs-isoles.json': '{oups' })),
    /blocs-isoles\.json : JSON invalide/,
  );
  assert.throws(
    () => lireBlocsIsoles(dossier({ 'blocs-isoles.json': '{"a/b":{}}' })),
    /clé « a\/b » invalide/,
  );
  assert.throws(
    () => lireBlocsIsoles(dossier({ 'blocs-isoles.json': '{"x_y":{}}' })),
    /bloc__x_y\.svg manquant/,
  );
  assert.throws(
    () =>
      lireBlocsIsoles(dossier({ 'blocs-isoles.json': '{"x_y":{}}', 'bloc__x_y.svg': '<svg/>' })),
    /bloc__x_y\.svg : attributs width et height/,
  );
});

function dossierMakeCode(fichiers) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'blocs-'));
  fs.renameSync(dossier(fichiers), path.join(d, 'makecode'));
  return d;
}

test('lireMakeCode : sans manifeste, aucun programme', () => {
  assert.deepEqual(lireMakeCode(dossier({})), {});
});

test('lireMakeCode : la taille de chaque image, sans le code', () => {
  const d = dossierMakeCode({
    'manifeste.json': '{"programmes":{"a/b":{"sample":"v1.0.0"}}}',
    'a__b.ts': 'let a = 1\n',
    'a__b.svg': '<svg width="120" height="48.5"/>',
  });
  assert.deepEqual(lireMakeCode(d), { 'a/b': { largeur: 120, hauteur: 48.5 } });
});

test('lireMakeCode : code absent, image sans taille ou nom invalide font échouer', () => {
  const manifeste = '{"programmes":{"a/b":{}}}';
  const svg = '<svg width="1" height="1"/>';
  assert.throws(
    () => lireMakeCode(dossierMakeCode({ 'manifeste.json': manifeste, 'a__b.svg': svg })),
    /a__b\.ts manquant/,
  );
  assert.throws(
    () =>
      lireMakeCode(
        dossierMakeCode({ 'manifeste.json': manifeste, 'a__b.ts': '', 'a__b.svg': '<svg/>' }),
      ),
    /width et height/,
  );
  assert.throws(
    () => lireMakeCode(dossierMakeCode({ 'manifeste.json': '{"programmes":{"../a":{}}}' })),
    /invalide/,
  );
});
