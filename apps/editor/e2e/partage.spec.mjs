import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { permettreCopie, saisir, texteColle, verifierNom } from './navigateurs.mjs';

const code = (page) => page.locator('.cm-content');
const nomProjet = (page) => page.locator('header .projet-nom');
const bouton = (page, nom) =>
  page.getByRole('navigation', { name: 'Projet' }).getByRole('button', { name: nom, exact: true });
const liste = (page) => page.getByRole('dialog', { name: TEXTES.ouvrirTitre });
const avis = (page) => page.locator('.avis');
const lignes = (page) => liste(page).locator('.projet-ligne');

// The app mounts after the load event, and the project after that: a key
// pressed sooner would be lost.
async function attendreEditeur(page) {
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await expect(code(page)).toBeVisible();
}

async function ouvrirPage(page, adresse = '/') {
  await page.goto(adresse);
  await attendreEditeur(page);
}

async function remplacer(page, texte) {
  await code(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(texte);
}

async function ajouterFichier(page, nom) {
  await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
  await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), nom);
  await page.getByRole('textbox', { name: 'Nom du fichier' }).press('Enter');
  await expect(page.getByRole('tab', { name: nom })).toBeVisible();
}

async function renommer(page, nom) {
  await nomProjet(page).click();
  const champ = page.getByRole('textbox', { name: 'Nom du projet' });
  await saisir(champ, nom);
  await expect(champ).toHaveValue(nom);
  await champ.press('Enter');
  await expect(nomProjet(page)).toHaveText(nom);
}

async function telecharger(page) {
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    bouton(page, 'Enregistrer').click(),
  ]);
  return telechargement;
}

test('Save downloads main.py as a .py, then a .zip as soon as there are two files', async ({
  page,
}) => {
  await ouvrirPage(page);
  await remplacer(page, 'print("seul")');
  const py = await telecharger(page);
  verifierNom(py, 'Sans titre.py');
  expect(await readFile(await py.path(), 'utf8')).toBe('print("seul")');

  await renommer(page, 'Météo du lycée');
  await ajouterFichier(page, 'capteurs.py');
  const zip = await telecharger(page);
  verifierNom(zip, 'Météo du lycée.zip');
  const contenu = unzipSync(new Uint8Array(await readFile(await zip.path())));
  expect(Object.keys(contenu).sort()).toEqual(['capteurs.py', 'main.py', 'projet.json']);
});

test('the downloaded zip opens again with Open, as a new project', async ({ page }, testInfo) => {
  await ouvrirPage(page);
  await remplacer(page, 'print("dans le zip")');
  await renommer(page, 'Aller-retour');
  await ajouterFichier(page, 'aide.py');
  const zip = await telecharger(page);

  // The download is stored without its extension: keep it under its name.
  const chemin = testInfo.outputPath(zip.suggestedFilename());
  await zip.saveAs(chemin);
  await bouton(page, 'Ouvrir').click();
  await liste(page).locator('input[type=file]').setInputFiles(chemin);
  await expect(liste(page)).toHaveCount(0);
  await expect(nomProjet(page)).toHaveText('Aller-retour (2)');
  await expect(page.getByRole('tab', { name: 'aide.py' })).toBeVisible();
  await page.getByRole('tab', { name: 'main.py' }).click();
  await expect(code(page)).toContainText('print("dans le zip")');

  // The original is still there: two projects now.
  await bouton(page, 'Ouvrir').click();
  await expect(lignes(page)).toHaveCount(2);
});

test('a keystroke followed at once by New is found in the old project', async ({ page }) => {
  await ouvrirPage(page);
  await remplacer(page, 'print(42)');
  await bouton(page, 'Nouveau').click();
  await expect(code(page)).toContainText('from steami import Screen');
  await expect(code(page)).not.toContainText('print(42)');

  await bouton(page, 'Ouvrir').click();
  await expect(lignes(page)).toHaveCount(2);
  await lignes(page).filter({ hasNotText: TEXTES.projetAffiche }).locator('.projet-ouvrir').click();
  await expect(code(page)).toContainText('print(42)');
});

test('opening a lone .py makes a new project named after the file, with the file as main.py', async ({
  page,
}) => {
  await ouvrirPage(page);
  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'capteurs.py',
      mimeType: 'text/x-python',
      buffer: Buffer.from('x = 1\n'),
    });
  await expect(nomProjet(page)).toHaveText('capteurs');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await expect(page.getByRole('tab', { name: /\.py$/ })).toHaveCount(1);
  await expect(code(page)).toContainText('x = 1');
});

async function choisirFichier(page, fichier) {
  await bouton(page, 'Ouvrir').click();
  await liste(page).locator('input[type=file]').setInputFiles(fichier);
}

test('the same file opened again: its project has a number, and the list tells them apart', async ({
  page,
}) => {
  await ouvrirPage(page);
  const fichier = {
    name: 'capteurs.py',
    mimeType: 'text/x-python',
    buffer: Buffer.from('x = 1\n'),
  };
  await choisirFichier(page, fichier);
  await expect(nomProjet(page)).toHaveText('capteurs');
  await choisirFichier(page, fichier);
  await expect(nomProjet(page)).toHaveText('capteurs (2)');
  await bouton(page, 'Ouvrir').click();
  await expect(lignes(page).filter({ hasText: 'capteurs (2)' })).toHaveCount(1);
  await expect(lignes(page).filter({ hasText: 'capteurs' })).toHaveCount(2);
});

test('opening a .csv adds it to the current project, no new project', async ({ page }) => {
  await ouvrirPage(page);
  await remplacer(page, 'print("reste")');
  await choisirFichier(page, {
    name: 'mesures.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('t;température\n1;21,5\n'),
  });
  await expect(liste(page)).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'mesures.csv' })).toBeVisible();
  await expect(code(page)).toContainText('température');
  await page.getByRole('tab', { name: 'main.py' }).click();
  await expect(code(page)).toContainText('print("reste")');
  await bouton(page, 'Ouvrir').click();
  await expect(lignes(page)).toHaveCount(1);
});

test('a data file with a taken or invalid name, or not UTF-8, is refused with its reason', async ({
  page,
}) => {
  await ouvrirPage(page);
  await choisirFichier(page, { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('1') });
  await expect(page.getByRole('tab', { name: 'a.txt' })).toBeVisible();
  // The list stays open after a refusal, like for a .py: the next file goes in it.
  await choisirFichier(page, { name: 'A.txt', mimeType: 'text/plain', buffer: Buffer.from('2') });
  await expect(avis(page)).toContainText(TEXTES.erreurNomDoublon);
  const champ = liste(page).locator('input[type=file]');
  await champ.setInputFiles({
    name: 'mes mesures.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('1'),
  });
  await expect(avis(page)).toContainText(TEXTES.erreurNomFichier);
  await champ.setInputFiles({
    name: 'binaire.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  });
  await expect(avis(page)).toContainText(TEXTES.fichierPasUtf8);
  await expect(page.getByRole('tab', { name: 'binaire.csv' })).toHaveCount(0);
});

test('a refused data file is named in the message: uppercase extension, project too large', async ({
  page,
}) => {
  await ouvrirPage(page);
  await choisirFichier(page, {
    name: 'MESURES.CSV',
    mimeType: 'text/csv',
    buffer: Buffer.from('1'),
  });
  await expect(avis(page)).toContainText('MESURES.CSV');
  await expect(avis(page)).toContainText('minuscules');
  await expect(page.getByRole('tab', { name: 'MESURES.CSV' })).toHaveCount(0);
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'gros.csv',
      mimeType: 'text/csv',
      buffer: Buffer.alloc(1024 * 1024, 'a'),
    });
  await expect(avis(page)).toContainText('gros.csv');
  await expect(avis(page)).toContainText(TEXTES.erreurProjetTropGros);
  await expect(page.getByRole('tab', { name: 'gros.csv' })).toHaveCount(0);
});

test('a zip keeps its .json and .csv files', async ({ page }) => {
  await ouvrirPage(page);
  await choisirFichier(page, {
    name: 'donnees.zip',
    mimeType: 'application/zip',
    buffer: Buffer.from(
      zipSync({
        'main.py': strToU8('a = 1\n'),
        'reglages.json': strToU8('{"seuil": 3}'),
        'mesures.csv': strToU8('1,2\n'),
      }),
    ),
  });
  await expect(nomProjet(page)).toHaveText('donnees');
  await expect(page.getByRole('tab', { name: 'reglages.json' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'mesures.csv' })).toBeVisible();
  await expect(avis(page)).toHaveCount(0);
});

test('a zip with ignored entries says which ones; a refused file says why', async ({ page }) => {
  await ouvrirPage(page);
  const zip = Buffer.from(
    zipSync({
      'main.py': strToU8('a = 1\n'),
      'notes.md': strToU8('x'),
      'dossier/b.py': strToU8('b'),
    }),
  );
  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'projet.zip', mimeType: 'application/zip', buffer: zip });
  await expect(avis(page)).toContainText('notes.md');
  await expect(avis(page)).toContainText('dossier/b.py');

  // boot.py is never taken: listed with the others, the project opens.
  await page.getByRole('button', { name: TEXTES.fermerMessage }).click();
  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'demarrage.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync({ 'main.py': strToU8('a = 2\n'), 'boot.py': strToU8('x') })),
    });
  await expect(avis(page)).toContainText('boot.py');
  await expect(nomProjet(page)).toHaveText('demarrage');
  await expect(page.getByRole('tab', { name: 'boot.py' })).toHaveCount(0);

  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.getByRole('alert')).toContainText(TEXTES.fichierNonReconnu);
  // The list stays open and usable.
  await expect(liste(page)).toBeVisible();
});

test('a zip of more than 50 files is refused with a clear text', async ({ page }) => {
  await ouvrirPage(page);
  const entrees = {};
  for (let i = 0; i < 51; i += 1) entrees[`f${i}.py`] = strToU8('x');
  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'trop.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync(entrees)),
    });
  await expect(page.getByRole('alert')).toContainText(TEXTES.archiveTropDeFichiers);
});

test('50 modules without main.py are refused, recoverable via « Ouvrir pour alléger », then round-trip cleanly', async ({
  page,
}) => {
  await ouvrirPage(page);
  const entrees = {};
  for (let i = 0; i < 50; i += 1) entrees[`m${i}.py`] = strToU8('x = 1\n');
  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'cinquante_modules.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync(entrees)),
    });
  const alerte = page.getByRole('alert');
  await expect(alerte).toContainText(TEXTES.archiveTropDeFichiers);
  await alerte.getByRole('button', { name: TEXTES.ouvrirPourAlleger }).click();
  await expect(avis(page)).toContainText('51 fichiers');

  // Saving while still over limits downloads the backup and warns clearly.
  const [horsLimites] = await Promise.all([
    page.waitForEvent('download'),
    bouton(page, 'Enregistrer').click(),
  ]);
  expect(await horsLimites.path()).toBeTruthy();
  await expect(page.getByRole('alert')).toContainText('51 fichiers');

  // Removing one module brings the project back to 50 files: Save -> Open succeeds.
  await page.getByRole('button', { name: 'Actions sur m0.py' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer m0.py' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByRole('tab', { name: 'm0.py' })).toHaveCount(0);

  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    bouton(page, 'Enregistrer').click(),
  ]);
  const octets = await readFile(await telechargement.path());
  await bouton(page, 'Ouvrir').click();
  await liste(page).locator('input[type=file]').setInputFiles({
    name: telechargement.suggestedFilename(),
    mimeType: 'application/zip',
    buffer: octets,
  });
  await expect(
    page.getByRole('tablist', { name: 'Fichiers du projet' }).getByRole('tab'),
  ).toHaveCount(50);
});

test('two accented data files exceeding 1 MB UTF-8 together are refused before Enregistrer', async ({
  page,
}) => {
  await ouvrirPage(page);
  const accentue = Buffer.from('é'.repeat(300_000), 'utf8'); // 600 KB UTF-8
  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: accentue });
  await expect(page.getByRole('tab', { name: 'a.txt' })).toBeVisible();

  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'b.txt', mimeType: 'text/plain', buffer: accentue });
  await expect(page.getByRole('alert')).toContainText(TEXTES.erreurProjetTropGros);
  await expect(page.getByRole('tab', { name: 'b.txt' })).toHaveCount(0);
});

test('a lone .py over 1 MB offers « Ouvrir pour alléger » and opens for recovery', async ({
  page,
}) => {
  await ouvrirPage(page);
  const grosPy = Buffer.from(`# ${'a'.repeat(1_080_000)}\n`, 'utf8');
  await bouton(page, 'Ouvrir').click();
  await liste(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'gros_programme.py', mimeType: 'text/x-python', buffer: grosPy });
  const alerte = page.getByRole('alert');
  await expect(alerte).toContainText(TEXTES.fichierTropGros);
  await alerte.getByRole('button', { name: TEXTES.ouvrirPourAlleger }).click();
  await expect(nomProjet(page)).toHaveText('gros_programme');
  await expect(avis(page)).toContainText('plus de 1 Mo');
});

test('the list shows the name and a relative date, and deletes after a confirmation', async ({
  page,
}) => {
  await ouvrirPage(page);
  await renommer(page, 'Premier');
  await bouton(page, 'Nouveau').click();
  await expect(nomProjet(page)).toHaveText('Sans titre');
  await bouton(page, 'Ouvrir').click();
  await expect(lignes(page)).toHaveCount(2);
  await expect(lignes(page).filter({ hasText: 'Premier' })).toContainText('Modifié à l’instant');

  await page.getByRole('button', { name: 'Supprimer Premier' }).click();
  await expect(liste(page)).toContainText(TEXTES.supprimerProjetConfirmer('Premier'));
  await liste(page).getByRole('button', { name: 'Annuler' }).click();
  await expect(lignes(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Supprimer Premier' }).click();
  await liste(page).getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(lignes(page)).toHaveCount(1);
  await expect(lignes(page).first()).not.toContainText('Premier');
});

test('deleting the displayed project opens the one that remains', async ({ page }) => {
  await ouvrirPage(page);
  await renommer(page, 'Ancien');
  await bouton(page, 'Nouveau').click();
  await renommer(page, 'Courant');
  await bouton(page, 'Ouvrir').click();
  await page.getByRole('button', { name: 'Supprimer Courant' }).click();
  await liste(page).getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(nomProjet(page)).toHaveText('Ancien');
  await expect(lignes(page)).toHaveCount(1);
  await expect(lignes(page).first()).toContainText('Ancien');
});

test('a project open in another tab cannot be deleted', async ({ context }) => {
  const premiere = await context.newPage();
  await ouvrirPage(premiere);
  await renommer(premiere, 'Tenu ici');
  await expect(premiere.locator('header')).toContainText('Enregistré');
  await bouton(premiere, 'Nouveau').click();
  await renommer(premiere, 'Autre');
  // The first page holds "Autre"; the second page opens it read-only (most recent).
  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(TEXTES.projetOuvertAilleurs)).toBeVisible();
  await bouton(seconde, 'Ouvrir').click();
  await seconde.getByRole('button', { name: 'Supprimer Autre' }).click();
  await liste(seconde).getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(liste(seconde).getByRole('alert')).toContainText(TEXTES.suppressionVerrouillee);
  await expect(lignes(seconde)).toHaveCount(2);
  await expect(nomProjet(premiere)).toHaveText('Autre');
});

test.describe('share link', () => {
  const projet = {
    nom: 'Partagé',
    fichiers: [
      { nom: 'main.py', contenu: 'print("reçu 🌡")\n' },
      { nom: 'outils.py', contenu: 'x = 1\n' },
    ],
  };

  test('a shared address opens a second project and leaves the first untouched', async ({
    context,
  }) => {
    const premiere = await context.newPage();
    await ouvrirPage(premiere);
    await remplacer(premiere, 'print("a moi")');
    await expect(premiere.locator('header')).toContainText('Enregistré');
    await expect(premiere.locator('header')).not.toContainText('Enregistrement…');

    const lien = await encoderPartage(projet);
    const seconde = await context.newPage();
    await seconde.goto(`/#${lien}`);
    await expect(nomProjet(seconde)).toHaveText('Partagé (partagé)');
    expect(new URL(seconde.url()).hash).toBe('');
    await expect(seconde.getByRole('tab', { name: 'outils.py' })).toBeVisible();
    await expect(code(seconde)).toContainText('print("reçu 🌡")');

    await bouton(premiere, 'Ouvrir').click();
    await expect(lignes(premiere)).toHaveCount(2);
    await expect(lignes(premiere).filter({ hasText: 'Partagé (partagé)' })).toHaveCount(1);
    await expect(code(premiere)).toContainText('print("a moi")');
    await expect(nomProjet(premiere)).toHaveText('Sans titre');
  });

  test('a link with boot.py opens without it, and says so', async ({ page }) => {
    const lien = await encoderPartage({
      nom: 'Démarrage',
      fichiers: [
        { nom: 'main.py', contenu: 'print("ok")\n' },
        { nom: 'boot.py', contenu: 'import os\n' },
      ],
    });
    await ouvrirPage(page, `/#${lien}`);
    await expect(nomProjet(page)).toHaveText('Démarrage (partagé)');
    await expect(avis(page)).toContainText(TEXTES.lienIgnores(['boot.py']));
    await expect(page.getByRole('tab', { name: 'boot.py' })).toHaveCount(0);
    await expect(code(page)).toContainText('print("ok")');

    // Pasted in the open tab: the same.
    await page.getByRole('button', { name: TEXTES.fermerMessage }).click();
    await page.evaluate((fragment) => {
      window.location.hash = fragment;
    }, lien);
    await expect(avis(page)).toContainText(TEXTES.lienIgnores(['boot.py']));
    await expect(page.getByRole('tab', { name: 'boot.py' })).toHaveCount(0);
  });

  test('an unreadable link shows a message, opens the last project and clears the address', async ({
    page,
  }) => {
    await ouvrirPage(page);
    await renommer(page, 'Dernier projet');
    await expect(page.locator('header')).toContainText('Enregistré');
    await page.goto('about:blank');
    await page.goto('/#projet=@@@');
    await attendreEditeur(page);
    await expect(page.getByRole('alert')).toContainText(TEXTES.lienIllisible);
    await expect(page.getByRole('alert')).toContainText(TEXTES.lienSuite);
    await expect(nomProjet(page)).toHaveText('Dernier projet');
    expect(new URL(page.url()).hash).toBe('');
    // Nothing is broken: the editor works.
    await remplacer(page, 'print(1)');
    await expect(code(page)).toContainText('print(1)');
    await page.getByRole('button', { name: TEXTES.fermerMessage }).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('Share copies the full address to the clipboard', async ({ context, page }) => {
    await permettreCopie(context);
    await ouvrirPage(page);
    await remplacer(page, 'print("à partager")');
    await bouton(page, 'Partager le lien').click();
    await expect(avis(page)).toContainText(TEXTES.lienCopie);
    const adresse = await texteColle(context);
    const debut = `${new URL(page.url()).origin}/#projet=`;
    expect(adresse.slice(0, debut.length)).toBe(debut);
    expect(adresse.slice(debut.length)).toMatch(/^[A-Za-z0-9_=-]+$/);

    // The copied link opens the same project in a new page.
    const autre = await context.newPage();
    await autre.goto(adresse);
    await attendreEditeur(autre);
    await expect(code(autre)).toContainText('print("à partager")');
  });

  test('a confirmation that closes by itself leaves the focus in the code', async ({
    context,
    page,
  }) => {
    await permettreCopie(context);
    await page.clock.install();
    await ouvrirPage(page);
    await remplacer(page, 'a = 1');
    await bouton(page, 'Partager le lien').click();
    await expect(avis(page)).toContainText(TEXTES.lienCopie);
    await code(page).click();
    await page.keyboard.press('End');
    await page.clock.runFor(7000);
    await expect(avis(page)).toHaveCount(0);
    await page.keyboard.type('2');
    await expect(code(page)).toHaveText('a = 12');
  });

  test('when the clipboard refuses, the link shows in a selectable field', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) },
      });
    });
    await ouvrirPage(page);
    await bouton(page, 'Partager le lien').click();
    const champ = page.getByRole('textbox', { name: TEXTES.lienChamp });
    await expect(champ).toHaveValue(/#projet=/);
    await expect(avis(page)).toContainText(TEXTES.lienACopier);
  });

  test('a project too long for a link offers Save instead', async ({ page }) => {
    await ouvrirPage(page);
    // Not compressible: random text of 20 kB. At once, typing it would be slow.
    const long = Array.from({ length: 20_000 }, () =>
      String.fromCharCode(33 + Math.floor(Math.random() * 90)),
    ).join('');
    await code(page).click();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText(long);
    // The starter program is gone: the text took its place.
    await expect(code(page)).not.toContainText('from steami');
    await bouton(page, 'Partager le lien').click();
    const alerte = page.getByRole('alert');
    await expect(alerte).toContainText(TEXTES.lienTropLong);
    const [telechargement] = await Promise.all([
      page.waitForEvent('download'),
      alerte.getByRole('button', { name: 'Enregistrer' }).click(),
    ]);
    verifierNom(telechargement, 'Sans titre.py');
  });
});

test('leaving a project that could not be saved asks first, and offers a file', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.__stockagePlein) throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await ouvrirPage(page);
  await expect(page.locator('header')).toContainText('Enregistré');
  await page.evaluate(() => {
    window.__stockagePlein = true;
  });
  await remplacer(page, 'print("a ne pas perdre")');
  await expect(page.getByRole('alert')).toContainText('Enregistrement impossible');

  await bouton(page, 'Nouveau').click();
  const dialogue = page.getByRole('dialog', { name: TEXTES.quitterTitre });
  await expect(dialogue).toBeVisible();
  await dialogue.getByRole('button', { name: 'Annuler' }).click();
  await expect(dialogue).toHaveCount(0);
  await expect(code(page)).toContainText('print("a ne pas perdre")');

  // A link asks the same question, and says that it was not opened.
  const lien = await encoderPartage({
    nom: 'Du professeur',
    fichiers: [{ nom: 'main.py', contenu: '' }],
  });
  await page.evaluate((fragment) => {
    window.location.hash = fragment;
  }, lien);
  await dialogue.getByRole('button', { name: 'Annuler' }).click();
  // The message about the saving comes first.
  await page.getByRole('button', { name: TEXTES.fermerMessage }).click();
  await expect(avis(page)).toContainText(TEXTES.lienAnnule);
  await expect(code(page)).toContainText('print("a ne pas perdre")');

  await bouton(page, 'Nouveau').click();
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    page
      .getByRole('dialog', { name: TEXTES.quitterTitre })
      .getByRole('button', { name: TEXTES.quitterEnregistrer })
      .click(),
  ]);
  expect(await readFile(await telechargement.path(), 'utf8')).toBe('print("a ne pas perdre")');
  // The browser cannot say the file was saved: the project is not left yet.
  await expect(dialogue).toBeVisible();
  await expect(dialogue).toContainText(TEXTES.quitterApresTelechargement);
  await dialogue.getByRole('button', { name: 'Annuler' }).click();
  await expect(code(page)).toContainText('print("a ne pas perdre")');

  await bouton(page, 'Nouveau').click();
  await page
    .getByRole('dialog', { name: TEXTES.quitterTitre })
    .getByRole('button', { name: TEXTES.quitterEnregistrer })
    .click();
  await page.getByRole('button', { name: TEXTES.quitterContinuer }).click();
  await expect(code(page)).toContainText('from steami import Screen');
  await expect(dialogue).toHaveCount(0);
});

test('a link pasted in an open tab opens a new project, and the fragment goes away', async ({
  page,
}) => {
  await ouvrirPage(page);
  await renommer(page, 'Le mien');
  await expect(page.locator('header')).toContainText('Enregistré');
  const lien = await encoderPartage({
    nom: 'Du professeur',
    fichiers: [{ nom: 'main.py', contenu: 'print("prof")\n' }],
  });
  await page.evaluate((fragment) => {
    window.location.hash = fragment;
  }, lien);
  await expect(nomProjet(page)).toHaveText('Du professeur (partagé)');
  await expect(code(page)).toContainText('print("prof")');
  expect(new URL(page.url()).hash).toBe('');
  await bouton(page, 'Ouvrir').click();
  await expect(lignes(page)).toHaveCount(2);
  await expect(lignes(page).filter({ hasText: 'Le mien' })).toHaveCount(1);
});

for (const vu of [true, false]) {
  test(`a link pasted on « Préparer les cartes » opens, the editor ${vu ? 'already' : 'never'} shown`, async ({
    page,
  }) => {
    if (vu) {
      await ouvrirPage(page);
      await renommer(page, 'Le mien');
      await expect(page.locator('header')).toContainText('Enregistré');
    }
    await page.goto('/#preparer');
    await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
    const lien = await encoderPartage({
      nom: 'Du professeur',
      fichiers: [{ nom: 'main.py', contenu: 'print("prof")\n' }],
    });
    await page.evaluate((fragment) => {
      window.location.hash = fragment;
    }, lien);
    await expect(nomProjet(page)).toHaveText('Du professeur (partagé)');
    await expect(code(page)).toContainText('print("prof")');
    expect(new URL(page.url()).hash).toBe('');
    await bouton(page, 'Ouvrir').click();
    await expect(lignes(page)).toHaveCount(vu ? 2 : 1);
  });
}

test('a link pasted while the last project loads waits for it, then opens', async ({ page }) => {
  // The project shows only once its lock is answered.
  await page.addInitScript(() => {
    const demander = LockManager.prototype.request;
    const permis = new Promise((resolve) => {
      window.__permettre = resolve;
    });
    LockManager.prototype.request = async function (...args) {
      await permis;
      return demander.apply(this, args);
    };
  });
  await page.goto('/');
  await expect(bouton(page, 'Nouveau')).toBeDisabled();
  const lien = await encoderPartage({
    nom: 'Du professeur',
    fichiers: [{ nom: 'main.py', contenu: 'print("prof")\n' }],
  });
  await page.evaluate((fragment) => {
    window.location.hash = fragment;
  }, lien);
  // Past the event of the address, which comes a little later.
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  await page.evaluate(() => window.__permettre());
  await expect(nomProjet(page)).toHaveText('Du professeur (partagé)');
  expect(new URL(page.url()).hash).toBe('');
  await expect(avis(page)).toHaveCount(0);
});

test('an unreadable link pasted in an open tab says so and changes nothing', async ({ page }) => {
  await ouvrirPage(page);
  await renommer(page, 'Le mien');
  await page.evaluate(() => {
    window.location.hash = 'projet=@@@';
  });
  await expect(page.getByRole('alert')).toContainText(TEXTES.lienIllisible);
  await expect(nomProjet(page)).toHaveText('Le mien');
  expect(new URL(page.url()).hash).toBe('');
});

test('the shortcuts still work after a change of project started with the keyboard', async ({
  page,
}) => {
  await ouvrirPage(page);
  await renommer(page, 'Premier');
  const gauche = page.getByRole('button', { name: 'Afficher ou masquer le panneau de gauche' });

  await bouton(page, 'Nouveau').focus();
  await page.keyboard.press('Enter');
  await expect(nomProjet(page)).toHaveText('Sans titre');
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'true');

  // Through the list, with the keyboard too.
  await bouton(page, 'Ouvrir').focus();
  await page.keyboard.press('Enter');
  await liste(page).locator('.projet-ouvrir', { hasText: 'Premier' }).focus();
  await page.keyboard.press('Enter');
  await expect(nomProjet(page)).toHaveText('Premier');
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'false');
});

test('in the list, Cancel gives the focus back to the Delete button of the row', async ({
  page,
}) => {
  await ouvrirPage(page);
  await renommer(page, 'Premier');
  await bouton(page, 'Nouveau').click();
  await expect(nomProjet(page)).toHaveText('Sans titre');
  await bouton(page, 'Ouvrir').click();
  const supprimer = page.getByRole('button', { name: 'Supprimer Premier' });
  await supprimer.click();
  // One confirmation at a time.
  await page.getByRole('button', { name: 'Supprimer Sans titre' }).click();
  await expect(liste(page).getByRole('button', { name: 'Annuler' })).toHaveCount(1);
  await liste(page).getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Supprimer Premier' }).click();
  await liste(page).getByRole('button', { name: 'Annuler' }).click();
  await expect(page.getByRole('button', { name: 'Supprimer Premier' })).toBeFocused();
});

test('a 51st file is refused with a clear message', async ({ page }) => {
  await ouvrirPage(page);
  for (let i = 1; i < 50; i += 1) {
    await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
    await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), `f${i}.py`);
    await page.getByRole('textbox', { name: 'Nom du fichier' }).press('Enter');
  }
  await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
  await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), 'trop.py');
  await page.getByRole('textbox', { name: 'Nom du fichier' }).press('Enter');
  await expect(page.getByRole('dialog')).toContainText(TEXTES.erreurTropDeFichiers);
});

test('an unreadable link and a recovered copy at the same load: both messages show, one after the other', async ({
  page,
}) => {
  await ouvrirPage(page);
  await renommer(page, 'Projet de base');
  await expect(page.locator('header')).toContainText('Enregistré');
  // An emergency copy taken from an older base than the one stored now.
  await page.evaluate(async () => {
    const base = await new Promise((resolve, reject) => {
      const r = indexedDB.open('steami-editeur');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const projets = await new Promise((resolve) => {
      const r = base.transaction('projets').objectStore('projets').getAll();
      r.onsuccess = () => resolve(r.result);
    });
    base.close();
    const p = projets[0];
    const copie = { ...p, nom: 'Frappes perdues', modifieLe: p.modifieLe - 50 };
    localStorage.setItem(
      `steami-editeur.secours.v1.${p.id}`,
      JSON.stringify({ id: p.id, modifieLe: copie.modifieLe, base: 0, projet: copie }),
    );
  });
  await page.goto('about:blank');
  await page.goto('/#projet=@@@');
  await attendreEditeur(page);
  const message = page.locator('.avis');
  await expect(message).toContainText('récupérées');
  await message.getByRole('button', { name: TEXTES.fermerMessage }).click();
  await expect(message).toContainText(TEXTES.lienIllisible);
  await message.getByRole('button', { name: TEXTES.fermerMessage }).click();
  await expect(message).toHaveCount(0);
});

test('back from « Préparer les cartes », the project of a share link is the one left, without a new copy (final review I-1)', async ({
  page,
}) => {
  const lien = await encoderPartage({
    nom: 'Exercice',
    fichiers: [{ nom: 'main.py', contenu: 'print("exercice")\n' }],
  });
  await ouvrirPage(page, `/#${lien}`);
  await expect(nomProjet(page)).toHaveText('Exercice (partagé)');
  await remplacer(page, 'print("ma version")');
  await expect(page.locator('header')).toContainText('Enregistré');
  for (let tour = 0; tour < 2; tour += 1) {
    await page.evaluate(() => {
      window.location.hash = '#preparer';
    });
    await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
    await page.getByRole('link', { name: 'Retour à l’éditeur' }).click();
    await attendreEditeur(page);
    await expect(nomProjet(page)).toHaveText('Exercice (partagé)');
    await expect(code(page)).toContainText('print("ma version")');
  }
  await bouton(page, 'Ouvrir').click();
  await expect(lignes(page)).toHaveCount(1);
});
