// The presentation mode: the editor enlarged for a classroom projector.
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const code = (page) => page.locator('.editeur-projet .cm-content');
const gauche = (page) => page.getByRole('complementary', { name: TEXTES.panneauFichiers });
const police = (page) => code(page).evaluate((e) => getComputedStyle(e).fontSize);
const boites = (page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-panel]')].map((e) => {
        const { x, y, width, height } = e.getBoundingClientRect();
        return [e.id, [x, y, width, height].map(Math.round)];
      }),
    ),
  );

// The output of the board shows 4 lines at least, at the scale of the text (2: 36 px).
async function quatreLignes(page) {
  const sortie = page.getByRole('region', { name: TEXTES.consoleSortie });
  const { height, ligne } = await sortie.evaluate((e) => ({
    height: e.clientHeight,
    ligne: parseFloat(getComputedStyle(e).lineHeight),
  }));
  expect(ligne).toBe(36);
  expect(height).toBeGreaterThanOrEqual(4 * ligne);
}

async function ouvrir(page, width, height = 720) {
  await page.setViewportSize({ width, height });
  await installerFausseCarte(page);
  await page.goto('/');
  await expect(page.locator('.editeur-projet .onglet-code').first()).toBeAttached();
}

test('1280 px: the mode, its scale, its memory and the way out', async ({ page }, testInfo) => {
  await ouvrir(page, 1280);
  const bascule = bouton(page, TEXTES.presentation);
  await expect(bascule).toHaveAttribute('aria-pressed', 'false');
  await expect(bouton(page, TEXTES.textePlus)).toHaveCount(0);
  expect(await police(page)).toBe('13.5px');
  const avant = await boites(page);

  await bascule.click();
  await expect(bascule).toHaveAttribute('aria-pressed', 'true');
  await expect(gauche(page)).toBeHidden();
  const enPresentation = await boites(page);
  expect(enPresentation.droite[0]).toBeGreaterThan(enPresentation.editeur[0] + 400);
  expect(enPresentation.bas[1]).toBeGreaterThan(enPresentation.editeur[1]);
  // The code keeps 55 % of the width at least.
  expect(enPresentation.centre[2]).toBeGreaterThanOrEqual(1280 * 0.55 - 2);
  await expect.poll(() => police(page)).toBe('27px');
  await expect(page.getByRole('tab', { name: TEXTES.ongletConsole, exact: true })).toBeVisible();
  await quatreLignes(page);
  await testInfo.attach('presentation-1280x720.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });

  await bouton(page, TEXTES.textePlus).click();
  await expect.poll(() => police(page)).toBe('33.75px');
  await bouton(page, TEXTES.textePlus).click();
  await expect(bouton(page, TEXTES.textePlus)).toBeDisabled();
  await bouton(page, TEXTES.texteMoins).click();
  await bouton(page, TEXTES.texteMoins).click();
  await bouton(page, TEXTES.texteMoins).click();
  await expect.poll(() => police(page)).toBe('20.25px');
  await expect(bouton(page, TEXTES.texteMoins)).toBeDisabled();

  await page.reload();
  await expect(bouton(page, TEXTES.presentation)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => police(page)).toBe('20.25px');

  await bouton(page, TEXTES.presentation).click();
  await expect(bouton(page, TEXTES.presentation)).toHaveAttribute('aria-pressed', 'false');
  await expect(bouton(page, TEXTES.textePlus)).toHaveCount(0);
  await expect.poll(() => police(page)).toBe('13.5px');
  await expect(gauche(page)).toBeVisible();
  expect(await boites(page)).toEqual(avant);
});

test('1000 px: the simulator is a tab at the bottom, the console shows 4 lines', async ({
  page,
}) => {
  await ouvrir(page, 1000);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  await expect(page.getByRole('tab', { name: TEXTES.ongletSimulateur, exact: true })).toBeVisible();
  await page.getByRole('tab', { name: TEXTES.ongletConsole, exact: true }).click();
  await quatreLignes(page);
});
