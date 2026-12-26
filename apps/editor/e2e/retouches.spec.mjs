// Small things that get in the way of reading, each once seen on the screen.
import { expect, test } from '@playwright/test';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { agirCarte, choisirCarte } from './menuFichiers.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { remplir } from './navigateurs.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const boite = (locator) => locator.boundingBox();

// The lines its text takes.
const lignes = (locator) =>
  locator.evaluate((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return new Set([...r.getClientRects()].map((b) => Math.round(b.top))).size;
  });

test('the name of the project shows whole next to its mark, and renames', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installerFausseCarte(page);
  const nom = 'Station météo du lycée';
  await page.goto(
    `/#${await encoderPartage({ nom, fichiers: [{ nom: 'main.py', contenu: '' }] })}`,
  );
  const projet = page.locator('.projet-nom');
  await expect(projet).toContainText(nom);
  expect(await projet.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  const note = page.locator('.projet-note');
  await expect(note).toHaveAttribute('data-bulle', TEXTES.enregistreNavigateur);
  await note.hover();
  await expect(page.locator('.info-bulle')).toHaveText(TEXTES.enregistreNavigateur);
  await projet.click();
  await expect(page.getByRole('textbox', { name: TEXTES.nomDuProjet })).toBeFocused();
});

for (const width of [1280, 1000, 700]) {
  test(`${width} px: the title of the files of the board and its button on one line each`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await installerFausseCarte(page);
    await page.goto('/');
    await expect(onglet(page, 'main.py')).toBeVisible();
    if (width === 700) await bouton(page, TEXTES.panneauGauche).click();
    const titre = page.getByRole('heading', { name: TEXTES.sectionCarte });
    const lire = bouton(page, TEXTES.carteLire);
    expect(await lignes(titre)).toBe(1);
    expect(await lignes(lire)).toBe(1);
    // Under the title, or next to it: never over it.
    const [t, l] = [await boite(titre), await boite(lire)];
    expect(l.x >= t.x + t.width || l.y >= t.y + t.height).toBe(true);
    // Not against the edge of the panel, nor the note below.
    const panneau = await boite(page.locator('.colonne-gauche'));
    const note = await boite(page.locator('.section-carte .fichier-carte-note').first());
    expect(panneau.x + panneau.width - l.x - l.width).toBeGreaterThanOrEqual(8);
    expect(note.y - l.y - l.height).toBeGreaterThanOrEqual(6);
  });
}

test('a folder of the board is aligned with its files, even with a short name', async ({
  page,
}) => {
  await installerFausseCarte(page, {
    fichiers: { 'notes.txt': 'a' },
    dossiers: ['lib', 'mesures_du_lycee'],
  });
  await page.goto('/');
  await bouton(page, TEXTES.carteLire).click();
  await expect(page.locator('.fichier-carte')).toHaveCount(3);
  // Where the text of each name starts.
  const departs = await page.locator('.fichier-carte-nom > :first-child').evaluateAll((noms) =>
    noms.map((e) => {
      return e.getBoundingClientRect().x + Number.parseFloat(getComputedStyle(e).paddingLeft);
    }),
  );
  expect(new Set(departs.map(Math.round)).size).toBe(1);
});

test('the legend of a figure leaves its plot free', async ({ page }) => {
  await installerFausseCarte(page);
  await page.goto('/');
  await remplir(page, 'while True:\n    pass');
  await choisirCarte(page);
  await bouton(page, TEXTES.essayer).click();
  await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
  await page.evaluate(() => window.__carte.imprimer('temp: 21\r\ntemp: 22\r\n'));
  await onglet(page, TEXTES.ongletCourbes).click();
  const entete = await boite(page.locator('.courbes-entete'));
  const trace = await boite(page.locator('.courbes-svg'));
  expect(entete.x + entete.width).toBeLessThanOrEqual(trace.x);
  expect(trace.height).toBeGreaterThan(40);
});

test('the empty console names the button, with an example too', async ({ page }) => {
  await installerFausseCarte(page);
  await page.goto('/');
  const vide = page.locator('.console-vide');
  await expect(vide).toHaveText(TEXTES.consoleVide(TEXTES.essayer));
  await onglet(page, TEXTES.ongletExemples).click();
  await page.locator('.exemple').first().click();
  await expect(bouton(page, TEXTES.essayer)).toBeVisible();
  await expect(vide).toHaveText(TEXTES.consoleVide(TEXTES.essayer));
});

test('deleting boot.py from the board says what it does; another file does not', async ({
  page,
}) => {
  await installerFausseCarte(page, { fichiers: { 'boot.py': 'import pyb', 'main.py': 'x' } });
  await page.goto('/');
  await bouton(page, TEXTES.carteLire).click();
  const question = page.locator('.dialogue-message');
  await agirCarte(page, 'supprimer', 'main.py');
  await expect(question).toHaveText(TEXTES.carteConfirmer('main.py'));
  await page.keyboard.press('Escape');
  await agirCarte(page, 'supprimer', 'boot.py');
  await expect(question).toContainText(TEXTES.carteConfirmer('boot.py'));
  await expect(question).toContainText(TEXTES.carteConfirmerDemarrage);
  await page.getByRole('dialog').getByRole('button', { name: TEXTES.supprimer }).click();
  await expect(bouton(page, TEXTES.carteNom.actions('boot.py'))).toHaveCount(0);
});
