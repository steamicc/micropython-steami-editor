// Tests des contrôles des bibliothèques téléchargées par fetch-firmwares.sh (le
// script lui-même : scripts/tests/test_fetch_firmwares.py).
// Lancer : npm run test:js
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  aJour,
  aServir,
  creerIndex,
  fichiersAttendus,
  lireSommes,
  nomsDuPaquet,
} from './bibliotheques-micropython.mjs';

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const SOMMES = `${A}  steami-micropython-firmware-v1.0.0.bin\n${B}  jacdac.mpy\n`;
const paquet = (...noms) => JSON.stringify({ urls: noms.map((n) => [n, 'https://x/latest']) });

test('fichiersAttendus : noms du package.json, empreintes de SHA256SUMS', () => {
  assert.deepEqual(fichiersAttendus(paquet('jacdac.mpy'), SOMMES, 'v1.0.0', A), [
    { nom: 'jacdac.mpy', sha256: B },
  ]);
});

test('fichiersAttendus : SHA256SUMS d’un autre firmware ou fichier absent → refus', () => {
  assert.throws(() => fichiersAttendus(paquet('jacdac.mpy'), SOMMES, 'v1.0.0', B), /épinglé/);
  assert.throws(() => fichiersAttendus(paquet('jacdac.mpy'), SOMMES, 'v1.0.1', A), /épinglé/);
  assert.throws(() => fichiersAttendus(paquet('autre.mpy'), SOMMES, 'v1.0.0', A), /absent/);
});

test('lireSommes : ligne inattendue ou nom en double → refus', () => {
  assert.throws(() => lireSommes('<html>'), /inattendue/);
  assert.throws(() => lireSommes(`${A}  ../x.mpy\n`), /inattendue/);
  assert.throws(() => lireSommes(`${A}  x.mpy\n${B}  x.mpy\n`), /double/);
});

test('nomsDuPaquet : seulement des modules .mpy à plat, une fois chacun', () => {
  for (const texte of [
    '{',
    'null',
    '{"urls": []}',
    '{"urls": ["jacdac.mpy"]}',
    '{"urls": [["a.mpy", "x"]], "deps": [["b", "latest"]]}',
    paquet('../a.mpy'),
    paquet('/a.mpy'),
    paquet('a/b/c.mpy'),
    paquet('a/'),
    paquet('main.py'),
    paquet('a.mpy', 'A.mpy'),
  ]) {
    assert.throws(() => nomsDuPaquet(texte), /package\.json/, texte);
  }
});

test('aServir : jacdac toujours, chaque pilote V1a/V1b avec son dossier et sa condition', () => {
  assert.deepEqual(aServir(), [
    'jacdac jacdac -',
    'apds9960 apds9960 v1ab',
    'wsen-hids wsen_hids v1ab',
    'wsen-pads wsen_pads v1ab',
  ]);
});

const S = `${A}  steami-micropython-firmware-v1.0.0.bin\n${B}  wsen_pads.device.mpy\n`;

test('fichiersAttendus : un fichier de dossier, publié sous un nom aplati', () => {
  assert.deepEqual(fichiersAttendus(paquet('wsen_pads/device.mpy'), S, 'v1.0.0', A), [
    { nom: 'wsen_pads/device.mpy', sha256: B },
  ]);
  assert.throws(
    () => fichiersAttendus(paquet('wsen_pads/const.mpy'), S, 'v1.0.0', A),
    /wsen_pads\.const\.mpy : absent/,
  );
});

function dossierLib(t, fichiers) {
  const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-'));
  t.after(() => fs.rmSync(racine, { recursive: true, force: true }));
  for (const [nom, contenu] of Object.entries(fichiers)) {
    fs.mkdirSync(path.dirname(path.join(racine, nom)), { recursive: true });
    fs.writeFileSync(path.join(racine, nom), contenu);
  }
  return racine;
}

test('creerIndex : un pilote présent est indexé avec sa condition et ses dossiers', (t) => {
  const dossier = dossierLib(t, {
    'jacdac/jacdac.mpy': 'j',
    'wsen_pads/wsen_pads/__init__.mpy': 'i',
    'wsen_pads/wsen_pads/device.mpy': 'd',
  });
  const index = creerIndex(dossier, 'v1.0.0');
  assert.deepEqual(
    index.bibliotheques.map((b) => [b.nom, b.condition, b.fichiers.map((f) => f.nom)]),
    [
      ['jacdac', undefined, ['jacdac.mpy']],
      ['wsen_pads', 'v1ab', ['wsen_pads/__init__.mpy', 'wsen_pads/device.mpy']],
    ],
  );
  fs.writeFileSync(path.join(dossier, 'index.json'), JSON.stringify(index));
  assert.equal(aJour(dossier, 'v1.0.0'), true);
  fs.writeFileSync(path.join(dossier, 'wsen_pads/wsen_pads/device.mpy'), 'x');
  assert.equal(aJour(dossier, 'v1.0.0'), false);
});

test('creerIndex : sans pilote, l’index d’aujourd’hui', (t) => {
  const dossier = dossierLib(t, { 'jacdac/jacdac.mpy': 'j' });
  assert.deepEqual(
    creerIndex(dossier, 'v1.0.0').bibliotheques.map((b) => Object.keys(b)),
    [['nom', 'fichiers']],
  );
});
