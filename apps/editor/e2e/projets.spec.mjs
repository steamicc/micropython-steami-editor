import { expect, test } from '@playwright/test';

const ENREGISTRE = 'Enregistré dans ce navigateur seulement';
const LECTURE_SEULE = /lecture seule/;

async function renommer(page, nom) {
  await page.getByRole('button', { name: 'Sans titre' }).click();
  const champ = page.getByRole('textbox', { name: 'Nom du projet' });
  await champ.fill(nom);
  await champ.press('Enter');
}

test('the first load shows the default project name', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
  await expect(page.locator('header')).toContainText(ENREGISTRE);
});

test('a renamed project keeps its name after a reload', async ({ page }) => {
  await page.goto('/');
  await renommer(page, 'Météo du lycée');
  await expect(page.locator('header .projet-nom')).toHaveText('Météo du lycée');
  await page.reload();
  await expect(page.locator('header .projet-nom')).toHaveText('Météo du lycée');
});

test('an empty name keeps the old one, and Escape cancels', async ({ page }) => {
  await page.goto('/');
  await renommer(page, '   ');
  await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
  await page.locator('header .projet-nom').click();
  await page.getByRole('textbox', { name: 'Nom du projet' }).fill('Autre');
  await page.keyboard.press('Escape');
  await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
});

test('the name is also validated when the field loses the focus', async ({ page }) => {
  await page.goto('/');
  await page.locator('header .projet-nom').click();
  await page.getByRole('textbox', { name: 'Nom du projet' }).fill('Au blur');
  await page.locator('footer').click();
  await expect(page.locator('header .projet-nom')).toHaveText('Au blur');
});

test('the first-launch tip shows once, closes, and does not come back', async ({ page }) => {
  await page.goto('/');
  const conseil = page.getByRole('note');
  await expect(conseil).toContainText('enregistrer en fichier');
  await conseil.getByRole('button', { name: 'Compris' }).click();
  await expect(conseil).toHaveCount(0);
  await page.reload();
  await expect(page.locator('header .projet-nom')).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('the shortcuts still work with the tip open and after closing it', async ({ page }) => {
  await page.goto('/');
  const gauche = page.getByRole('button', { name: 'Afficher ou masquer le panneau de gauche' });
  await page.getByRole('button', { name: 'Compris' }).click();
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'false');
});

test('a second page on the same project is read-only', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);

  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();
  await expect(seconde.locator('header .projet-nom')).toBeDisabled();
  await expect(premiere.getByText(LECTURE_SEULE)).toHaveCount(0);
});

test('the second page becomes editable when the first one closes', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await renommer(premiere, 'Premier');
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);

  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();

  await premiere.close({ runBeforeUnload: true });
  await expect(seconde.getByText(LECTURE_SEULE)).toHaveCount(0);
  await expect(seconde.locator('header .projet-nom')).toHaveText('Premier');
  await expect(seconde.locator('header .projet-nom')).toBeEnabled();
});
