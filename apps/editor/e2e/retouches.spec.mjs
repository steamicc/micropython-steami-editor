// Small things that get in the way of reading, each once seen on the screen.
import { expect, test } from '@playwright/test';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { agirCarte } from './menuFichiers.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';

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

test('the name of the project shows whole above its note, and the note renames too', async ({
  page,
}) => {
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
  await expect(note).toHaveText(TEXTES.enregistreNavigateur);
  expect(await lignes(note)).toBe(1);
  const b = await boite(note);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect(page.getByRole('textbox', { name: TEXTES.nomDuProjet })).toBeFocused();
  await expect(note).toBeHidden();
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
    // Narrower, the button goes under the title.
    if (width === 1000) return;
    const [t, l] = [await boite(titre), await boite(lire)];
    expect(t.x + t.width).toBeLessThan(l.x);
    expect(Math.abs(t.y + t.height / 2 - l.y - l.height / 2)).toBeLessThan(2);
  });
}

test('the legend of a figure leaves its plot free', async ({ page }) => {
  await installerFausseCarte(page);
  await page.goto('/');
  await page.locator('.cm-content').fill('while True:\n    pass');
  await bouton(page, TEXTES.essayer).click();
  await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
  await page.evaluate(() => window.__carte.imprimer('temp: 21\r\ntemp: 22\r\n'));
  await onglet(page, TEXTES.ongletCourbes).click();
  const entete = await boite(page.locator('.courbes-entete'));
  const trace = await boite(page.locator('.courbes-svg'));
  expect(entete.y + entete.height).toBeLessThanOrEqual(trace.y);
  expect(trace.height).toBeGreaterThan(40);
});

test('the empty console names the button on the screen', async ({ page }) => {
  await installerFausseCarte(page);
  await page.goto('/');
  const vide = page.locator('.console-vide');
  await expect(vide).toHaveText(TEXTES.consoleVide(TEXTES.essayer));
  await onglet(page, TEXTES.ongletExemples).click();
  await page.locator('.exemple').first().click();
  await expect(bouton(page, TEXTES.exempleEssayer)).toBeVisible();
  await expect(vide).toHaveText(TEXTES.consoleVide(TEXTES.exempleEssayer));
});

test('the help on Essayer folds, and stays as it was left', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await installerFausseCarte(page);
  await page.goto('/');
  const titre = bouton(page, TEXTES.aideEssayerTitre);
  const aide = page.getByText(TEXTES.aideEssayer);
  await expect(titre).toHaveAttribute('aria-expanded', 'true');
  await expect(aide).toBeVisible();
  await titre.click();
  await expect(titre).toHaveAttribute('aria-expanded', 'false');
  await expect(aide).toBeHidden();
  await page.reload();
  await expect(titre).toHaveAttribute('aria-expanded', 'false');
  await expect(aide).toBeHidden();
  await titre.press('Enter');
  await expect(aide).toBeVisible();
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
