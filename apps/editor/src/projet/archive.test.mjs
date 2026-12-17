import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { PROGRAMME_DEPART, TEXTES } from '../textes/fr.mjs';
import {
  depuisFichier,
  ErreurArchive,
  nomDeTelechargement,
  pourTelechargement,
  versZip,
} from './archive.mjs';

const projet = {
  id: 'x',
  nom: 'Météo du lycée',
  fichiers: [
    { nom: 'main.py', contenu: 'import capteurs\nprint("21,5 °C 🌡")\n' },
    { nom: 'capteurs.py', contenu: 'def lire():\n    return 1\n' },
  ],
  modifieLe: 1,
};

function zip(entrees) {
  return zipSync(Object.fromEntries(Object.entries(entrees).map(([n, c]) => [n, strToU8(c)])));
}

const refus = (message) => (e) => e instanceof ErreurArchive && e.message === message;

test('a zip makes the round trip: files and name are kept', () => {
  const octets = versZip(projet);
  const lu = depuisFichier('Meteo.zip', octets);
  assert.equal(lu.nom, 'Météo du lycée');
  assert.deepEqual(lu.fichiers, projet.fichiers);
  assert.deepEqual(lu.ignores, []);
});

test('the zip holds one .py per file at the root, plus projet.json', () => {
  const octets = versZip(projet);
  const noms = Object.keys(depuisBrut(octets)).sort();
  assert.deepEqual(noms, ['capteurs.py', 'main.py', 'projet.json']);
});

function depuisBrut(octets) {
  // Reads back without our filter: every entry.
  const lu = {};
  const entrees = zipEntrees(octets);
  for (const n of entrees) lu[n] = true;
  return lu;
}

function zipEntrees(octets) {
  const noms = [];
  // Central directory records start with PK\x01\x02; the name follows 46 bytes later.
  const vue = new DataView(octets.buffer, octets.byteOffset, octets.byteLength);
  for (let i = 0; i < octets.length - 46; i += 1) {
    if (vue.getUint32(i, true) === 0x02014b50) {
      const longueur = vue.getUint16(i + 28, true);
      noms.push(new TextDecoder().decode(octets.subarray(i + 46, i + 46 + longueur)));
    }
  }
  return noms;
}

test('a lone .py named main.py becomes the main.py of a new project', () => {
  const lu = depuisFichier('main.py', strToU8('print(1)\n'));
  assert.deepEqual(lu.fichiers, [{ nom: 'main.py', contenu: 'print(1)\n' }]);
  assert.equal(lu.nom, TEXTES.projetSansNom);
});

test('a lone .py with another valid name keeps it, main.py is the starter program', () => {
  const lu = depuisFichier('capteurs.py', strToU8('x = 1\n'));
  assert.equal(lu.nom, 'capteurs');
  assert.deepEqual(lu.fichiers, [
    { nom: 'main.py', contenu: PROGRAMME_DEPART },
    { nom: 'capteurs.py', contenu: 'x = 1\n' },
  ]);
});

test('a .py whose name the editor refuses goes to main.py: nothing is lost', () => {
  const lu = depuisFichier('mon programme é.py', strToU8('x = 1\n'));
  assert.equal(lu.nom, 'mon programme é');
  assert.deepEqual(lu.fichiers, [{ nom: 'main.py', contenu: 'x = 1\n' }]);
});

test('an unknown extension is refused', () => {
  assert.throws(() => depuisFichier('x.txt', strToU8('a')), refus(TEXTES.fichierNonReconnu));
  assert.throws(() => depuisFichier('x', strToU8('a')), refus(TEXTES.fichierNonReconnu));
});

test('a zip without main.py gets an empty one, first', () => {
  const lu = depuisFichier('x.zip', zip({ 'b.py': 'b' }));
  assert.deepEqual(lu.fichiers, [
    { nom: 'main.py', contenu: '' },
    { nom: 'b.py', contenu: 'b' },
  ]);
  assert.equal(lu.nom, 'x');
});

test('a zip only keeps the .py at the root with a valid name; the others are listed', () => {
  const lu = depuisFichier(
    'x.zip',
    zip({
      'main.py': 'a',
      'bon.py': 'b',
      'dossier/autre.py': 'c',
      'note.txt': 'd',
      'mauvais nom.py': 'e',
      '1abc.py': 'f',
      'Bon.py': 'doublon de casse',
    }),
  );
  assert.deepEqual(
    lu.fichiers.map((f) => f.nom),
    ['main.py', 'bon.py'],
  );
  assert.deepEqual(lu.ignores.sort(), [
    '1abc.py',
    'Bon.py',
    'dossier/autre.py',
    'mauvais nom.py',
    'note.txt',
  ]);
});

test('a zip with more than 50 files is refused', () => {
  const entrees = {};
  for (let i = 0; i < 51; i += 1) entrees[`f${i}.py`] = 'x';
  assert.throws(() => depuisFichier('x.zip', zip(entrees)), refus(TEXTES.archiveTropDeFichiers));
  const cinquante = { 'main.py': 'x' };
  for (let i = 1; i < 50; i += 1) cinquante[`f${i}.py`] = 'x';
  assert.equal(depuisFichier('x.zip', zip(cinquante)).fichiers.length, 50);
});

test('a zip of more than 1 MB once unpacked is refused, even when it is tiny', () => {
  const gros = zip({ 'main.py': 'a'.repeat(2 * 1024 * 1024) });
  assert.ok(gros.length < 10_000);
  assert.throws(() => depuisFichier('x.zip', gros), refus(TEXTES.archiveTropGrosse));
  // Files that ignored entries make up count too: they are counted as declared.
  const cache = zip({ 'main.py': 'a', 'image.bin': 'b'.repeat(2 * 1024 * 1024) });
  assert.throws(() => depuisFichier('x.zip', cache), refus(TEXTES.archiveTropGrosse));
});

test('a big lone .py is refused', () => {
  assert.throws(
    () => depuisFichier('main.py', new Uint8Array(1024 * 1024 + 1)),
    refus(TEXTES.fichierTropGros),
  );
});

test('a file that is not a zip is unreadable', () => {
  assert.throws(
    () => depuisFichier('x.zip', strToU8('pas un zip')),
    refus(TEXTES.fichierIllisible),
  );
});

test('the name of the archive is used when projet.json is missing or broken', () => {
  assert.equal(depuisFichier('Mon Zip.zip', zip({ 'main.py': 'a' })).nom, 'Mon Zip');
  assert.equal(
    depuisFichier('A.zip', zip({ 'main.py': 'a', 'projet.json': 'pas du json' })).nom,
    'A',
  );
});

test('Enregistrer: a lone main.py is a .py, anything else a named .zip', () => {
  const seul = pourTelechargement({ ...projet, fichiers: [projet.fichiers[0]] });
  assert.equal(seul.nom, 'main.py');
  assert.equal(new TextDecoder().decode(seul.octets), projet.fichiers[0].contenu);
  const plusieurs = pourTelechargement(projet);
  assert.equal(plusieurs.nom, 'Meteo_du_lycee.zip');
  assert.deepEqual(depuisFichier(plusieurs.nom, plusieurs.octets).fichiers, projet.fichiers);
  // A lone file that is not main.py is also a zip (main.py is always needed).
  assert.equal(
    pourTelechargement({ ...projet, fichiers: [{ nom: 'a.py', contenu: '' }] }).nom,
    'Meteo_du_lycee.zip',
  );
});

test('nomDeTelechargement keeps a safe, readable name', () => {
  assert.equal(nomDeTelechargement('Météo du lycée', 'zip'), 'Meteo_du_lycee.zip');
  assert.equal(nomDeTelechargement('../../etc/passwd', 'zip'), 'etc_passwd.zip');
  assert.equal(nomDeTelechargement('🌡', 'zip'), 'projet.zip');
});
