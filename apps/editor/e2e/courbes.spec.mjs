// The Courbes tab of the bottom panel: the numbers a program prints, plotted.
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { choisirCarte } from './menuFichiers.mjs';
import { remplir, verifierNom } from './navigateurs.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const figure = (page, name) => page.getByRole('figure', { name, exact: true });
const noms = (fig) => fig.locator('.courbes-serie-nom');
const valeurs = (fig) => fig.locator('.courbes-serie-valeur');
const imprimer = (page, texte) => page.evaluate((t) => window.__carte.imprimer(t), texte);

// A program that runs and prints only what the test injects.
async function lancer(page) {
  await remplir(page, 'while True:\n    pass');
  await bouton(page, 'Essayer').click();
  await expect(page.locator('.etat-carte')).toHaveText('Programme en cours');
}

test.beforeEach(async ({ page }) => {
  await installerFausseCarte(page);
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await choisirCarte(page);
});

test('the console is the tab shown first; the arrow keys go from one tab to the other', async ({
  page,
}) => {
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
  await expect(sortie(page)).toBeVisible();
  await onglet(page, TEXTES.ongletConsole).focus();
  await page.keyboard.press('ArrowRight');
  await expect(onglet(page, TEXTES.ongletCourbes)).toBeFocused();
  await expect(onglet(page, TEXTES.ongletCourbes)).toHaveAttribute('aria-selected', 'true');
  await expect(sortie(page)).toHaveCount(0);
  await expect(page.getByRole('tabpanel', { name: TEXTES.ongletCourbes })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(onglet(page, TEXTES.ongletConsole)).toBeFocused();
  await expect(sortie(page)).toBeVisible();
});

test('without values: what to print, Pause and Télécharger disabled', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await expect(page.getByRole('heading', { name: TEXTES.courbesVideTitre })).toBeVisible();
  for (const { code, texte } of TEXTES.courbesExemples) {
    await expect(page.getByText(code, { exact: true })).toBeVisible();
    await expect(page.getByText(texte, { exact: true })).toBeVisible();
  }
  await expect(page.getByText(TEXTES.courbesVideAutres)).toBeVisible();
  await expect(bouton(page, TEXTES.courbesPause)).toBeDisabled();
  await expect(bouton(page, TEXTES.courbesTelecharger)).toBeDisabled();
});

test('one figure per graph, its curves and their last values; text adds nothing', async ({
  page,
}) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  await imprimer(page, 'temp: 22');
  await imprimer(page, 'accel.x: 0.1 accel.y: 0.2 accel.z: 1');
  await expect(page.getByRole('figure')).toHaveCount(2);
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['22']);
  // A single series named like its figure: the caption says the name once.
  await expect(noms(figure(page, 'temp'))).toHaveCount(0);
  const accel = figure(page, 'accel');
  await expect(noms(accel)).toHaveText(['x', 'y', 'z']);
  await expect(valeurs(accel)).toHaveText(['0,1', '0,2', '1']);
  await expect(accel.getByRole('img')).toHaveAttribute(
    'aria-label',
    /accel\.x.*accel\.y.*accel\.z/,
  );
  await expect(page.getByText(TEXTES.courbesNote)).toBeVisible();

  await imprimer(page, 'Bonjour');
  await imprimer(page, 'temp: 23');
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['23']);
  await expect(page.getByRole('figure')).toHaveCount(2);
});

test('a table: its head names the graphs, its time places the values', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'essai;temps_ms;distance_mm');
  await imprimer(page, '1;0;120');
  await imprimer(page, '1;4000;180');
  await expect(page.getByRole('figure')).toHaveCount(1);
  await expect(valeurs(figure(page, 'distance_mm'))).toHaveText(['180']);
  await bouton(page, TEXTES.courbesDurees.tout).click();
  await expect(figure(page, 'distance_mm')).toContainText('il y a 4 s');
});

test('Pause freezes the figures, Reprendre shows what came meanwhile', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['21,5']);

  await bouton(page, TEXTES.courbesPause).click();
  await expect(bouton(page, TEXTES.courbesReprendre)).toBeVisible();
  await expect(page.getByText(TEXTES.courbesNotePause)).toBeVisible();
  await imprimer(page, 'temp: 25');
  await imprimer(page, 'hum: 40');
  await page.waitForTimeout(200);
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['21,5']);
  await expect(page.getByRole('figure')).toHaveCount(1);

  await bouton(page, TEXTES.courbesReprendre).click();
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['25']);
  await expect(valeurs(figure(page, 'hum'))).toHaveText(['40']);
  await expect(page.getByText(TEXTES.courbesNote)).toBeVisible();
});

test('30 s is the duration shown first, Tout can be chosen', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  const durees = page.getByRole('group', { name: TEXTES.courbesDuree });
  await expect(bouton(durees, TEXTES.courbesDurees['30s'])).toHaveAttribute('aria-pressed', 'true');
  await expect(bouton(durees, TEXTES.courbesDurees.tout)).toHaveAttribute('aria-pressed', 'false');
  await bouton(durees, TEXTES.courbesDurees.tout).click();
  await expect(bouton(durees, TEXTES.courbesDurees.tout)).toHaveAttribute('aria-pressed', 'true');
  await expect(bouton(durees, TEXTES.courbesDurees['30s'])).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('Télécharger gives a CSV named after the project', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  await imprimer(page, 'accel.x: 0.1 accel.y: 0.2 accel.z: 1');
  await expect(page.getByRole('figure')).toHaveCount(2);
  const telechargement = page.waitForEvent('download');
  await bouton(page, TEXTES.courbesTelecharger).click();
  const fichier = await telechargement;
  verifierNom(fichier, 'Sans titre-courbes.csv');
  const texte = await readFile(await fichier.path(), 'utf8');
  expect(texte.startsWith('\uFEFF')).toBe(true);
  expect(texte.slice(1).split('\r\n')[0]).toBe('temps (s);temp;accel.x;accel.y;accel.z');
});

test('a line written for a reader, with its units, is plotted', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'Température : 21.5 °C, humidité : 40 %');
  await imprimer(page, 'Temps restant : 5 essais');
  await imprimer(page, 'Température : 21.7 °C, humidité : 41 %');
  await expect(page.getByRole('figure')).toHaveCount(2);
  await expect(valeurs(figure(page, 'Température (°C)'))).toHaveText('21,7');
  await expect(valeurs(figure(page, 'humidité (%)'))).toHaveText('41');
  const telechargement = page.waitForEvent('download');
  await bouton(page, TEXTES.courbesTelecharger).click();
  const texte = await readFile(await (await telechargement).path(), 'utf8');
  expect(texte.slice(1).split('\r\n')[0]).toBe('temps (s);Température (°C);humidité (%)');
});

test('values printed while the console is shown, or the panel hidden, are plotted', async ({
  page,
}) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['21,5']);

  await onglet(page, TEXTES.ongletConsole).click();
  await imprimer(page, 'temp: 22.5');
  await expect(sortie(page)).toContainText('temp: 22.5');
  await onglet(page, TEXTES.ongletCourbes).click();
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['22,5']);
  // The console kept its output too.
  await onglet(page, TEXTES.ongletConsole).click();
  await expect(sortie(page)).toContainText('temp: 21.5');
  await onglet(page, TEXTES.ongletCourbes).click();

  await page.keyboard.press('Control+j');
  await expect(page.getByRole('figure')).toHaveCount(0);
  await imprimer(page, 'temp: 23.5');
  await page.waitForTimeout(100);
  await page.keyboard.press('Control+j');
  await expect(onglet(page, TEXTES.ongletCourbes)).toHaveAttribute('aria-selected', 'true');
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['23,5']);
});

test('Effacer empties the curves, not the console; Essayer empties both', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  await expect(page.getByRole('figure')).toHaveCount(1);

  await bouton(page, TEXTES.courbesEffacer).click();
  await expect(page.getByRole('figure')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: TEXTES.courbesVideTitre })).toBeVisible();
  await onglet(page, TEXTES.ongletConsole).click();
  await expect(sortie(page)).toContainText('temp: 21.5');

  await onglet(page, TEXTES.ongletCourbes).click();
  await imprimer(page, 'temp: 22');
  await expect(page.getByRole('figure')).toHaveCount(1);
  await bouton(page, 'Arrêter').click();
  await expect(page.getByText('Programme arrêté.')).toBeVisible();
  await bouton(page, 'Essayer').click();
  await expect(page.locator('.etat-carte')).toHaveText('Programme en cours');
  await expect(page.getByRole('heading', { name: TEXTES.courbesVideTitre })).toBeVisible();
  await onglet(page, TEXTES.ongletConsole).click();
  await expect(sortie(page)).not.toContainText('temp');
});

test('the tab chosen stays after the page is reloaded', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await page.reload();
  await expect(onglet(page, TEXTES.ongletCourbes)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: TEXTES.courbesVideTitre })).toBeVisible();
  await onglet(page, TEXTES.ongletConsole).click();
  await page.reload();
  await expect(sortie(page)).toBeVisible();
});

test('a Python error while the curves are shown brings the console back', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  await expect(page.getByRole('figure')).toHaveCount(1);
  await page.evaluate(() => window.__carte.echouer());
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
  await expect(sortie(page).getByText(/ZeroDivisionError: divide by zero/)).toBeVisible();
  // The curves kept their values.
  await onglet(page, TEXTES.ongletCourbes).click();
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['21,5']);
});

test('the console brought back by an error is kept like a click', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await page.evaluate(() => window.__carte.echouer());
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
});

test('the duration and the pause stay across a tab switch and Ctrl+J', async ({ page }) => {
  await onglet(page, TEXTES.ongletCourbes).click();
  await lancer(page);
  await imprimer(page, 'temp: 21.5');
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['21,5']);
  const durees = page.getByRole('group', { name: TEXTES.courbesDuree });
  await bouton(durees, TEXTES.courbesDurees.tout).click();
  await bouton(page, TEXTES.courbesPause).click();
  await expect(bouton(page, TEXTES.courbesReprendre)).toBeVisible();

  await onglet(page, TEXTES.ongletConsole).click();
  await imprimer(page, 'temp: 25');
  await expect(sortie(page)).toContainText('temp: 25');
  await onglet(page, TEXTES.ongletCourbes).click();
  await expect(bouton(page, TEXTES.courbesReprendre)).toBeVisible();
  await expect(bouton(durees, TEXTES.courbesDurees.tout)).toHaveAttribute('aria-pressed', 'true');
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['21,5']);

  await page.keyboard.press('Control+j');
  await expect(page.getByRole('figure')).toHaveCount(0);
  await imprimer(page, 'temp: 26');
  await page.waitForTimeout(100);
  await page.keyboard.press('Control+j');
  await expect(bouton(page, TEXTES.courbesReprendre)).toBeVisible();
  await expect(bouton(durees, TEXTES.courbesDurees.tout)).toHaveAttribute('aria-pressed', 'true');
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['21,5']);

  // The store went on receiving.
  await bouton(page, TEXTES.courbesReprendre).click();
  await expect(valeurs(figure(page, 'temp'))).toHaveText(['26']);
});
