import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROGRAMME_DEPART, TEXTES } from '../textes/fr.mjs';
import {
  ajouterFichier,
  avecMain,
  avecSuffixe,
  depassementProjet,
  modifierFichier,
  nomDeCarteValide,
  nomFichierValide,
  nouveauProjet,
  renommerFichier,
  renommerProjet,
  supprimerFichier,
  nomLibre,
  TAILLE_MAX_PROJET,
  tailleProjet,
} from './projet.mjs';

test('a new project holds only main.py with the starter program', () => {
  const p = nouveauProjet();
  assert.equal(p.nom, TEXTES.projetSansNom);
  assert.deepEqual(p.fichiers, [{ nom: 'main.py', contenu: PROGRAMME_DEPART }]);
  assert.equal(typeof p.id, 'string');
  assert.ok(p.id.length > 0);
  assert.equal(typeof p.modifieLe, 'number');
});

test('the starter program is the one of the specification', () => {
  assert.equal(
    PROGRAMME_DEPART,
    "from steami import Screen\n\necran = Screen()\necran.begin()\necran.clear()\necran.title('Bonjour')\necran.show()\n",
  );
});

test('two new projects have different ids', () => {
  assert.notEqual(nouveauProjet().id, nouveauProjet().id);
});

test('ajouterFichier adds an empty file and refuses a duplicate', () => {
  const p = nouveauProjet();
  const q = ajouterFichier(p, 'capteurs.py');
  assert.deepEqual(
    q.fichiers.map((f) => f.nom),
    ['main.py', 'capteurs.py'],
  );
  assert.equal(q.fichiers[1].contenu, '');
  assert.equal(p.fichiers.length, 1, 'the input is not modified');
  assert.throws(() => ajouterFichier(q, 'capteurs.py'), /déjà/);
});

test('nomFichierValide', () => {
  const p = nouveauProjet();
  assert.equal(nomFichierValide('capteurs.py', p), null);
  assert.equal(nomFichierValide('_a1.py', p), null);
  for (const mauvais of ['1a.py', 'a b.py', 'a.mpy', 'é.csv', 'a', 'été.py', '.py', 'a.PY', '']) {
    assert.equal(typeof nomFichierValide(mauvais, p), 'string', mauvais);
  }
  assert.equal(nomFichierValide('main.py', p), TEXTES.erreurNomDoublon);
  assert.equal(nomFichierValide('', p), TEXTES.erreurNomVide);
});

test('supprimerFichier refuses main.py and removes another file', () => {
  const p = ajouterFichier(nouveauProjet(), 'capteurs.py');
  assert.throws(() => supprimerFichier(p, 'main.py'), /main\.py/);
  const q = supprimerFichier(p, 'capteurs.py');
  assert.deepEqual(
    q.fichiers.map((f) => f.nom),
    ['main.py'],
  );
  assert.throws(() => supprimerFichier(q, 'absent.py'));
});

test('renommerFichier renames, refuses main.py, duplicates and bad names', () => {
  const p = ajouterFichier(ajouterFichier(nouveauProjet(), 'a.py'), 'b.py');
  const q = renommerFichier(p, 'a.py', 'c.py');
  assert.deepEqual(
    q.fichiers.map((f) => f.nom),
    ['main.py', 'c.py', 'b.py'],
  );
  assert.throws(() => renommerFichier(p, 'main.py', 'x.py'), /main\.py/);
  assert.throws(() => renommerFichier(p, 'a.py', 'b.py'), /déjà/);
  assert.throws(() => renommerFichier(p, 'a.py', 'b c.py'));
  assert.throws(() => renommerFichier(p, 'absent.py', 'x.py'));
  assert.equal(renommerFichier(p, 'a.py', 'a.py').fichiers[1].nom, 'a.py');
});

test('modifierFichier changes the content and the date', () => {
  const p = { ...nouveauProjet(), modifieLe: 1 };
  const q = modifierFichier(p, 'main.py', 'print(1)');
  assert.equal(q.fichiers[0].contenu, 'print(1)');
  assert.equal(p.fichiers[0].contenu, PROGRAMME_DEPART);
  assert.ok(q.modifieLe > 1);
  assert.throws(() => modifierFichier(p, 'absent.py', ''));
});

test('renommerProjet trims, and keeps the old name when the new one is empty', () => {
  const p = nouveauProjet();
  assert.equal(renommerProjet(p, '  Météo  ').nom, 'Météo');
  assert.equal(renommerProjet(p, '   ').nom, p.nom);
});

test('names that differ only by case are duplicates', () => {
  const p = ajouterFichier(nouveauProjet(), 'capteurs.py');
  assert.equal(nomFichierValide('Capteurs.py', p), TEXTES.erreurNomDoublon);
  assert.equal(nomFichierValide('MAIN.py', p), TEXTES.erreurNomDoublon);
  assert.throws(() => ajouterFichier(p, 'CAPTEURS.py'), /déjà/);
  const q = ajouterFichier(p, 'autre.py');
  assert.throws(() => renommerFichier(q, 'autre.py', 'Capteurs.py'), /déjà/);
  // A file may change its own case.
  assert.equal(renommerFichier(p, 'capteurs.py', 'Capteurs.py').fichiers[1].nom, 'Capteurs.py');
});

test('a 51st file is refused, and a project name over 100 characters too', () => {
  let p = nouveauProjet();
  for (let i = 1; i < 50; i += 1) p = ajouterFichier(p, `f${i}.py`);
  assert.equal(p.fichiers.length, 50);
  assert.throws(() => ajouterFichier(p, 'trop.py'), { message: TEXTES.erreurTropDeFichiers });
  assert.equal(renommerProjet(p, 'n'.repeat(100)).nom.length, 100);
  assert.throws(() => renommerProjet(p, 'n'.repeat(101)), { message: TEXTES.erreurNomProjetLong });
});

test('a suffix is added after shortening the name, so the total stays within 100 characters', () => {
  assert.equal(avecSuffixe('Météo', '(copie)'), 'Météo (copie)');
  const long = avecSuffixe('n'.repeat(100), '(récupéré)');
  assert.equal(long.length, 100);
  assert.ok(long.endsWith(' (récupéré)'));
  // Copy of a copy of a copy: it never grows.
  let nom = 'n'.repeat(95);
  for (let i = 0; i < 5; i += 1) nom = avecSuffixe(nom, '(copie)');
  assert.ok(nom.length <= 100);
  assert.ok(nom.endsWith('(copie)'));
});

test('avecMain takes main.py whatever its case, and gives it its name', () => {
  const autre = { nom: 'a.py', contenu: 'a' };
  assert.deepEqual(avecMain([autre, { nom: 'Main.PY', contenu: 'm' }]), [
    { nom: 'main.py', contenu: 'm' },
    autre,
  ]);
  // Two of them (an old project): the exact one, and the other is kept.
  const deux = [
    { nom: 'Main.py', contenu: 'M' },
    { nom: 'main.py', contenu: 'm' },
  ];
  assert.deepEqual(avecMain(deux), [deux[1], deux[0]]);
});

test('a file name has at most 100 characters', () => {
  const nom = (n) => `${'a'.repeat(n - 3)}.py`;
  assert.equal(nomDeCarteValide(nom(100)), true);
  assert.equal(nomDeCarteValide(nom(101)), false);
  // The same for a name typed: a link would refuse it.
  assert.equal(nomFichierValide(nom(100), null), null);
  assert.equal(nomFichierValide(nom(101), null), TEXTES.erreurNomFichierLong);
});

test('data files: .txt, .json and .csv, but never projet.json', () => {
  const p = nouveauProjet();
  for (const nom of ['notes.txt', 'reglages.json', 'mesures_1.csv']) {
    assert.equal(nomFichierValide(nom, p), null, nom);
    assert.ok(ajouterFichier(p, nom).fichiers.some((f) => f.nom === nom));
  }
  for (const nom of ['projet.json', 'Projet.json']) {
    assert.equal(nomFichierValide(nom, p), TEXTES.erreurNomReserve);
  }
  assert.throws(() => renommerFichier(p, 'main.py', 'main.txt'), {
    message: TEXTES.erreurMainProtege,
  });
});

// The board runs boot.py before main.py at every start: a project never holds
// one (FAT: the case does not count).
test('boot.py is refused as a file of the project, whatever its case', () => {
  const p = ajouterFichier(nouveauProjet(), 'capteurs.py');
  for (const nom of ['boot.py', 'Boot.py', 'BOOT.py']) {
    assert.equal(nomFichierValide(nom, p), TEXTES.erreurNomDemarrage, nom);
    assert.throws(() => ajouterFichier(p, nom), { message: TEXTES.erreurNomDemarrage });
    assert.throws(() => renommerFichier(p, 'capteurs.py', nom), {
      message: TEXTES.erreurNomDemarrage,
    });
  }
  for (const nom of ['boot.py', 'BOOT.PY']) assert.equal(nomDeCarteValide(nom), false, nom);
  assert.equal(nomFichierValide('boot2.py', p), null);
  assert.equal(nomDeCarteValide('boot.txt'), true);
});

test('ajouterFichier refuses a file that would take the project over 1 MB in all', () => {
  const p = ajouterFichier(
    nouveauProjet(),
    'a.csv',
    'x'.repeat(1024 * 1024 - PROGRAMME_DEPART.length),
  );
  assert.throws(
    () => ajouterFichier(p, 'b.csv', 'y'),
    (e) => e.message === TEXTES.erreurProjetTropGros,
  );
  // Exactly at the limit is still accepted.
  assert.equal(p.fichiers.length, 2);
});

test('ajouterFichier counts UTF-8 bytes: two accented files over 1 MB together are refused', () => {
  const vide = modifierFichier(nouveauProjet(), 'main.py', '');
  // 300 000 'é' = 600 000 UTF-8 bytes (under 1 MB alone, over 1 MB twice).
  const accentue = 'é'.repeat(300_000);
  const avecUn = ajouterFichier(vide, 'a.txt', accentue);
  assert.equal(tailleProjet(avecUn), 600_000);
  assert.throws(
    () => ajouterFichier(avecUn, 'b.txt', accentue),
    (e) => e.message === TEXTES.erreurProjetTropGros,
  );
  // Filling up to the exact UTF-8 byte limit succeeds; one extra byte is refused.
  const reste = TAILLE_MAX_PROJET - tailleProjet(avecUn);
  const plein = ajouterFichier(avecUn, 'b.txt', 'a'.repeat(reste));
  assert.equal(tailleProjet(plein), TAILLE_MAX_PROJET);
  assert.equal(depassementProjet(plein), null);
  assert.throws(
    () => ajouterFichier(plein, 'c.txt', 'x'),
    (e) => e.message === TEXTES.erreurProjetTropGros,
  );
});

test('depassementProjet detects out-of-bounds file count and UTF-8 size', () => {
  const base = modifierFichier(nouveauProjet(), 'main.py', '');
  assert.equal(depassementProjet(base), null);
  const tropDeFichiers = {
    ...base,
    fichiers: Array.from({ length: 51 }, (_, i) => ({
      nom: i === 0 ? 'main.py' : `f${i}.py`,
      contenu: '',
    })),
  };
  assert.deepEqual(depassementProjet(tropDeFichiers), { fichiers: 51, octets: 0 });
  const tropGros = modifierFichier(base, 'main.py', 'é'.repeat(600_000));
  assert.deepEqual(depassementProjet(tropGros), { fichiers: 0, octets: 1_200_000 });
});

test('nomLibre: the name itself, or the next number, within the length of a name', () => {
  assert.equal(nomLibre('Montre', ['Autre']), 'Montre');
  assert.equal(nomLibre('Montre', ['Montre', 'Montre (3)']), 'Montre (2)');
  assert.equal(nomLibre('Montre (2)', ['Montre (2)']), 'Montre (3)');
  assert.equal(nomLibre('Relevés (2026)', ['Relevés (2026)']), 'Relevés (2026) (2)');
  const long = 'x'.repeat(100);
  const second = nomLibre(long, [long]);
  assert.equal(second.length, 100);
  assert.equal(nomLibre(long, [long, second]).slice(-4), ' (3)');
});
