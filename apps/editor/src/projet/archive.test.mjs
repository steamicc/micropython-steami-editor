import assert from 'node:assert/strict';
import { test } from 'node:test';
import { strToU8, zipSync } from 'fflate';
import { TEXTES } from '../textes/fr.mjs';
import {
  depuisDonnees,
  depuisFichier,
  estDonnees,
  ErreurArchive,
  nomDeTelechargement,
  pourTelechargement,
  verifierTaille,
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

test('a lone .py becomes the main.py of a new project named after the file', () => {
  const lu = depuisFichier('capteurs.py', strToU8('x = 1\n'));
  assert.equal(lu.nom, 'capteurs');
  assert.deepEqual(lu.fichiers, [{ nom: 'main.py', contenu: 'x = 1\n' }]);
  const main = depuisFichier('main.py', strToU8('print(1)\n'));
  assert.equal(main.nom, 'main');
  assert.deepEqual(main.fichiers, [{ nom: 'main.py', contenu: 'print(1)\n' }]);
  const accents = depuisFichier('mon programme é.py', strToU8('x = 1\n'));
  assert.equal(accents.nom, 'mon programme é');
  assert.deepEqual(accents.fichiers, [{ nom: 'main.py', contenu: 'x = 1\n' }]);
});

test('an unknown extension is refused', () => {
  assert.throws(() => depuisFichier('x.md', strToU8('a')), refus(TEXTES.fichierNonReconnu));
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
      'note.md': 'd',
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
    'note.md',
  ]);
});

test('a zip never brings boot.py in: it is listed as ignored', () => {
  const lu = depuisFichier('x.zip', zip({ 'main.py': 'a', 'boot.py': 'b', 'Boot.py': 'c' }));
  assert.deepEqual(
    lu.fichiers.map((f) => f.nom),
    ['main.py'],
  );
  assert.deepEqual(lu.ignores.sort(), ['Boot.py', 'boot.py']);
  // Not even from an archive of the editor, which takes back the files of the board.
  const editeur = depuisFichier(
    'y.zip',
    zip({ 'main.py': 'a', 'BOOT.PY': 'b', 'mes-donnees.csv': '1', 'projet.json': '{}' }),
  );
  assert.deepEqual(
    editeur.fichiers.map((f) => f.nom),
    ['main.py', 'mes-donnees.csv'],
  );
  assert.deepEqual(editeur.ignores, ['BOOT.PY']);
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

test('Enregistrer: a lone main.py is a .py named after the project, anything else a .zip', () => {
  const seul = pourTelechargement({ ...projet, fichiers: [projet.fichiers[0]] });
  assert.equal(seul.nom, 'Météo du lycée.py');
  assert.equal(new TextDecoder().decode(seul.octets), projet.fichiers[0].contenu);
  // Opened again, the file is the program of a project of the same name.
  const relu = depuisFichier(seul.nom, seul.octets);
  assert.deepEqual(relu.fichiers, [projet.fichiers[0]]);
  assert.equal(relu.nom, 'Météo du lycée');
  const plusieurs = pourTelechargement(projet);
  assert.equal(plusieurs.nom, 'Météo du lycée.zip');
  assert.deepEqual(depuisFichier(plusieurs.nom, plusieurs.octets).fichiers, projet.fichiers);
  assert.equal(
    pourTelechargement({ ...projet, nom: '', fichiers: [projet.fichiers[0]] }).nom,
    'projet.py',
  );
});

test('a zip of a folder (made by the system) is read from that folder', () => {
  const lu = depuisFichier(
    'Mon dossier.zip',
    zip({
      'dossier/main.py': 'a',
      'dossier/b.py': 'b',
      'dossier/sous/c.py': 'c',
      'dossier/notes.md': 'n',
      '__MACOSX/dossier/._main.py': 'parasite',
    }),
  );
  assert.deepEqual(
    lu.fichiers.map((f) => f.nom),
    ['main.py', 'b.py'],
  );
  assert.deepEqual(lu.ignores.sort(), ['dossier/notes.md', 'dossier/sous/c.py']);
});

test('a zip with no .py at the root and not in a single folder is refused, never opened empty', () => {
  assert.throws(
    () => depuisFichier('x.zip', zip({ 'notes.txt': 'a' })),
    refus(TEXTES.archiveSansPython),
  );
  assert.throws(
    () => depuisFichier('x.zip', zip({ 'a/main.py': 'a', 'b/main.py': 'b' })),
    refus(TEXTES.archiveSansPython),
  );
  assert.throws(
    () => depuisFichier('x.zip', zip({ 'projet.json': '{}' })),
    refus(TEXTES.archiveSansPython),
  );
});

test('a file that is not UTF-8 is refused instead of showing broken accents', () => {
  assert.throws(
    () => depuisFichier('x.py', Uint8Array.from([0x63, 0xe9, 0x74, 0xe9])),
    refus(TEXTES.fichierPasUtf8),
  );
});

test('the size of a chosen file is checked before it is read', () => {
  assert.throws(() => verifierTaille('x.py', 1024 * 1024 + 1), refus(TEXTES.fichierTropGros));
  assert.throws(() => verifierTaille('x.zip', 3 * 1024 * 1024), refus(TEXTES.archiveTropGrosse));
  verifierTaille('x.zip', 1024 * 1024);
});

test('the name of a project from an archive is trimmed and bounded', () => {
  assert.equal(depuisFichier(`${'n'.repeat(150)}.py`, strToU8('')).nom.length, 100);
  assert.equal(
    depuisFichier('a.zip', zip({ 'main.py': '', 'projet.json': '{"nom":"  Mon nom "}' })).nom,
    'Mon nom',
  );
});

test('nomDeTelechargement keeps accents and spaces, and removes only what is forbidden', () => {
  assert.equal(nomDeTelechargement('Météo du lycée', 'zip'), 'Météo du lycée.zip');
  assert.equal(nomDeTelechargement('a/b\\c:d*e?f"g<h>i|j', 'py'), 'abcdefghij.py');
  assert.equal(nomDeTelechargement('../../etc/passwd', 'zip'), 'etcpasswd.zip');
  assert.equal(nomDeTelechargement('fin. . ', 'py'), 'fin.py');
  assert.equal(nomDeTelechargement('a\u0000b\tc', 'py'), 'abc.py');
  assert.equal(nomDeTelechargement('🌡 température', 'zip'), '🌡 température.zip');
  assert.equal(nomDeTelechargement('日本語', 'py'), '日本語.py');
  assert.equal(nomDeTelechargement('  ..  ', 'zip'), 'projet.zip');
});

test('a zip where nothing is kept is refused, never opened as an empty project', () => {
  for (const entrees of [
    { 'dossier/src/main.py': 'a' },
    { 'mon programme.py': 'a', 'AUTRE.PY': 'b' },
    { 'dossier/mon programme.py': 'a' },
  ]) {
    assert.throws(() => depuisFichier('x.zip', zip(entrees)), refus(TEXTES.archiveSansPython));
  }
});

test('a project of 50 files comes back from its archive', () => {
  const fichiers = [{ nom: 'main.py', contenu: 'x' }];
  for (let i = 1; i < 50; i += 1) fichiers.push({ nom: `f${i}.py`, contenu: 'x' });
  assert.equal(depuisFichier('x.zip', versZip({ nom: 'Gros', fichiers })).fichiers.length, 50);
  fichiers.push({ nom: 'f50.py', contenu: 'x' });
  assert.throws(() => depuisFichier('x.zip', versZip({ nom: 'Gros', fichiers })), {
    message: TEXTES.archiveTropDeFichiers,
  });
});

test('Main.py is the program of the archive, not a second file', () => {
  for (const nom of ['Main.py', 'MAIN.PY']) {
    const { fichiers, ignores } = depuisFichier(
      'x.zip',
      zipSync({ [nom]: strToU8('le vrai'), 'a.py': strToU8('a') }),
    );
    assert.deepEqual(fichiers, [
      { nom: 'main.py', contenu: 'le vrai' },
      { nom: 'a.py', contenu: 'a' },
    ]);
    assert.deepEqual(ignores, []);
  }
});

test('only the projet.json of the project is out of the count', () => {
  const fichiers = { 'projet.json': '{}', 'a/projet.json': '{}' };
  for (let i = 0; i < 49; i += 1) fichiers[`f${i}.py`] = 'x';
  assert.equal(depuisFichier('x.zip', zip(fichiers)).fichiers.length, 50);
  fichiers['b/projet.json'] = '{}';
  assert.throws(() => depuisFichier('x.zip', zip(fichiers)), refus(TEXTES.archiveTropDeFichiers));
  // In the folder of an archive made by the system, it is the one that counts.
  const dossier = { 'p/projet.json': '{}', 'p/main.py': 'x' };
  for (let i = 1; i < 50; i += 1) dossier[`p/f${i}.py`] = 'x';
  assert.equal(depuisFichier('x.zip', zip(dossier)).fichiers.length, 50);
});

test('50 modules without main.py are refused after avecMain (never becomes 51 files)', () => {
  const racine = {};
  for (let i = 0; i < 50; i += 1) racine[`m${i}.py`] = 'x';
  assert.throws(
    () => depuisFichier('x.zip', zip(racine)),
    (e) =>
      e instanceof ErreurArchive && e.message === TEXTES.archiveTropDeFichiers && e.recuperable,
  );
  const dossier = { 'p/projet.json': '{}' };
  for (let i = 0; i < 50; i += 1) dossier[`p/m${i}.py`] = 'x';
  assert.throws(
    () => depuisFichier('x.zip', zip(dossier)),
    (e) =>
      e instanceof ErreurArchive && e.message === TEXTES.archiveTropDeFichiers && e.recuperable,
  );
});

test('round-trip at exact limits (50 files, 1 MB UTF-8 ASCII or accented, 100-char name)', () => {
  const longNom = 'é'.repeat(98) + '🌡';
  const cinquante = Array.from({ length: 50 }, (_, i) => ({
    nom: i === 0 ? 'main.py' : `f${i}.py`,
    contenu: 'x',
  }));
  const lu50 = depuisFichier('cinquante.zip', versZip({ nom: longNom, fichiers: cinquante }));
  assert.equal(lu50.fichiers.length, 50);
  assert.equal(lu50.nom, longNom);

  // Exact 1 MiB of accented UTF-8 text (524 288 'é' = 1 048 576 bytes) + projet.json.
  const accentue = {
    nom: longNom,
    fichiers: [
      { nom: 'main.py', contenu: 'é'.repeat(262_144) },
      { nom: 'notes.txt', contenu: 'é'.repeat(262_144) },
    ],
  };
  const archive = versZip(accentue);
  const lu = depuisFichier('accentue.zip', archive);
  assert.deepEqual(lu.fichiers, accentue.fichiers);
  assert.equal(lu.nom, longNom);

  // One extra byte over 1 MiB is refused, and marked recoverable.
  const trop = {
    nom: longNom,
    fichiers: [
      { nom: 'main.py', contenu: 'é'.repeat(262_144) },
      { nom: 'notes.txt', contenu: `${'é'.repeat(262_144)}a` },
    ],
  };
  assert.throws(
    () => depuisFichier('trop.zip', versZip(trop)),
    (e) => e instanceof ErreurArchive && e.message === TEXTES.archiveTropGrosse && e.recuperable,
  );
});

test('recovery mode opens existing out-of-bounds zips up to 5 MB / 1000 files, still blocking bombs', () => {
  const tropDeFichiers = Array.from({ length: 51 }, (_, i) => ({
    nom: i === 0 ? 'main.py' : `f${i}.py`,
    contenu: 'x',
  }));
  const archive51 = versZip({ nom: 'Ancien', fichiers: tropDeFichiers });
  assert.throws(
    () => depuisFichier('ancien.zip', archive51),
    (e) => e instanceof ErreurArchive && e.recuperable,
  );
  const recup51 = depuisFichier('ancien.zip', archive51, { recuperer: true });
  assert.equal(recup51.fichiers.length, 51);
  assert.equal(recup51.nom, 'Ancien');

  const tropGros = versZip({
    nom: 'Accents',
    fichiers: [
      { nom: 'main.py', contenu: 'é'.repeat(300_000) },
      { nom: 'b.txt', contenu: 'é'.repeat(300_000) },
    ],
  });
  const recupGros = depuisFichier('accents.zip', tropGros, { recuperer: true });
  assert.equal(recupGros.fichiers.length, 2);

  // Over 5 MB unpacked is refused even in recovery mode, and not marked recoverable.
  const bombe = zip({ 'main.py': 'a'.repeat(6 * 1024 * 1024) });
  assert.throws(
    () => depuisFichier('bombe.zip', bombe),
    (e) => e instanceof ErreurArchive && e.message === TEXTES.archiveTropGrosse && !e.recuperable,
  );
  assert.throws(
    () => depuisFichier('bombe.zip', bombe, { recuperer: true }),
    (e) => e instanceof ErreurArchive && e.message === TEXTES.archiveTropGrosse && !e.recuperable,
  );

  // Oversized projet.json metadata is always refused.
  const grosseMeta = zip({
    'main.py': 'a',
    'projet.json': JSON.stringify({ nom: 'x'.repeat(5000) }),
  });
  assert.throws(
    () => depuisFichier('meta.zip', grosseMeta),
    (e) => e instanceof ErreurArchive && e.message === TEXTES.archiveTropGrosse && !e.recuperable,
  );

  // Oversized lone .py up to 5 MB is marked recoverable and opens with { recuperer: true }.
  const grosPy = strToU8('a'.repeat(1_080_001));
  assert.throws(
    () => depuisFichier('gros.py', grosPy),
    (e) => e instanceof ErreurArchive && e.message === TEXTES.fichierTropGros && e.recuperable,
  );
  const recupPy = depuisFichier('gros.py', grosPy, { recuperer: true });
  assert.equal(recupPy.nom, 'gros');
  assert.equal(recupPy.fichiers[0].contenu.length, 1_080_001);
  // Over 5 MB .py is refused even in recovery mode.
  const enormePy = new Uint8Array(6 * 1024 * 1024);
  assert.throws(
    () => depuisFichier('enorme.py', enormePy),
    (e) => e instanceof ErreurArchive && e.message === TEXTES.fichierTropGros && !e.recuperable,
  );
  assert.throws(
    () => depuisFichier('enorme.py', enormePy, { recuperer: true }),
    (e) => e instanceof ErreurArchive && e.message === TEXTES.fichierTropGros && !e.recuperable,
  );
});

test('a zip keeps its .txt, .json and .csv files at the root, with the .py', () => {
  const lu = depuisFichier(
    'x.zip',
    zip({
      'main.py': 'a = 1\n',
      'mesures.csv': 'a;b\n1;é\n',
      'reglages.json': '{"x": 1}',
      'notes.txt': 'bonjour',
      'projet.json': '{"nom":"Données"}',
    }),
  );
  assert.equal(lu.nom, 'Données');
  assert.deepEqual(lu.fichiers.map((f) => f.nom).sort(), [
    'main.py',
    'mesures.csv',
    'notes.txt',
    'reglages.json',
  ]);
  assert.equal(lu.fichiers.find((f) => f.nom === 'mesures.csv').contenu, 'a;b\n1;é\n');
  assert.deepEqual(lu.ignores, []);
});

test('a zip never takes projet.json or boot.py as a file, and lists the bad data names', () => {
  const lu = depuisFichier(
    'x.zip',
    zip({
      'main.py': 'a',
      'projet.json': '{}',
      'boot.py': 'x',
      'mes mesures.csv': 'x',
      'sous/dossier.csv': 'x',
      'image.png': 'x',
    }),
  );
  assert.deepEqual(
    lu.fichiers.map((f) => f.nom),
    ['main.py'],
  );
  assert.deepEqual(lu.ignores.sort(), [
    'boot.py',
    'image.png',
    'mes mesures.csv',
    'sous/dossier.csv',
  ]);
});

test('a zip of a folder keeps the data files of that folder', () => {
  const lu = depuisFichier('x.zip', zip({ 'p/main.py': 'a', 'p/data.csv': '1,2' }));
  assert.deepEqual(lu.fichiers.map((f) => f.nom).sort(), ['data.csv', 'main.py']);
});

test('a zip with only data files is still refused: a project needs a .py', () => {
  assert.throws(
    () => depuisFichier('x.zip', zip({ 'data.csv': '1' })),
    refus(TEXTES.archiveSansPython),
  );
});

test('estDonnees recognises .txt, .json and .csv, whatever the case', () => {
  for (const n of ['a.txt', 'a.JSON', 'mesures.Csv']) assert.equal(estDonnees(n), true);
  for (const n of ['a.py', 'a.zip', 'a.csv.png', 'csv']) assert.equal(estDonnees(n), false);
});

test('a chosen data file is read as UTF-8 text, under its own name', () => {
  assert.deepEqual(depuisDonnees('mesures.csv', strToU8('t;é\n1;2\n')), {
    nom: 'mesures.csv',
    contenu: 't;é\n1;2\n',
  });
});

test('a data file that is not UTF-8 (or binary) is refused like a .py', () => {
  assert.throws(
    () => depuisDonnees('m.csv', Uint8Array.from([0x63, 0xe9, 0x74, 0xe9])),
    refus(TEXTES.fichierPasUtf8),
  );
  assert.throws(
    () => depuisDonnees('m.csv', Uint8Array.from([0xff, 0xd8, 0xff])),
    refus(TEXTES.fichierPasUtf8),
  );
});

test('a data file is limited to 1 MB like a .py', () => {
  for (const n of ['a.txt', 'a.json', 'a.csv']) {
    assert.throws(() => verifierTaille(n, 1024 * 1024 + 1), refus(TEXTES.fichierTropGros));
    verifierTaille(n, 1024 * 1024);
  }
  assert.throws(
    () => depuisDonnees('a.csv', new Uint8Array(1024 * 1024 + 1)),
    refus(TEXTES.fichierTropGros),
  );
});
