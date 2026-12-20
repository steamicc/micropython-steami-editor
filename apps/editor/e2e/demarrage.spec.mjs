import { expect, test } from '@playwright/test';

const BOUTON_GAUCHE = 'Afficher ou masquer le panneau de gauche';
const BOUTON_BAS = 'Afficher ou masquer le panneau du bas';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  // A first visit reloads the page by itself, after the load event: wait for the end.
  await expect(page.getByRole('tab', { name: 'Fichiers' })).toBeVisible();
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // The app mounts after the load event: a key pressed sooner would hit <body>.
  await expect(page.getByRole('tab', { name: 'Fichiers' })).toBeVisible();
});

test('the header shows the logo of STeaMi Python', async ({ page }) => {
  await expect(page.locator('header').getByRole('img', { name: 'STeaMi Python' })).toBeVisible();
});

test('the two panels are visible at the start', async ({ page }) => {
  for (const nom of [BOUTON_GAUCHE, BOUTON_BAS]) {
    await expect(page.getByRole('button', { name: nom })).toHaveAttribute('aria-pressed', 'true');
  }
  await expect(page.getByRole('tab', { name: 'Fichiers' })).toBeVisible();
});

test('a click on the left button hides the panel, and it stays hidden after a reload', async ({
  page,
}) => {
  const bouton = page.getByRole('button', { name: BOUTON_GAUCHE });
  await bouton.click();
  await expect(bouton).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('tab', { name: 'Fichiers' })).toHaveCount(0);

  await page.reload();
  await expect(bouton).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('tab', { name: 'Fichiers' })).toHaveCount(0);
});

test('the keyboard shortcuts toggle the panels', async ({ page }) => {
  const gauche = page.getByRole('button', { name: BOUTON_GAUCHE });
  const bas = page.getByRole('button', { name: BOUTON_BAS });

  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+j');
  await expect(bas).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'true');
});

test('the shortcuts still work after hiding the panel that holds the focus', async ({ page }) => {
  const gauche = page.getByRole('button', { name: BOUTON_GAUCHE });
  await page.getByRole('tab', { name: 'Fichiers' }).focus();
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('tab', { name: 'Fichiers' })).toBeVisible();
});

test('the page title comes from the interface strings', async ({ page }) => {
  await expect(page).toHaveTitle('STeaMi Python : éditeur MicroPython');
});

test('each layout button names its shortcut in its tooltip', async ({ page }) => {
  for (const [nom, raccourci] of [
    [BOUTON_GAUCHE, /Ctrl\+B/],
    [BOUTON_BAS, /Ctrl\+J/],
  ]) {
    await expect(page.getByRole('button', { name: nom })).toHaveAttribute('data-bulle', raccourci);
  }
});

test('the page makes no request outside its own origin', async ({ page, baseURL }) => {
  const origine = new URL(baseURL).origin;
  const externes = [];
  page.on('request', (requete) => {
    const url = new URL(requete.url());
    if (!['data:', 'blob:', 'about:'].includes(url.protocol) && url.origin !== origine) {
      externes.push(requete.url());
    }
  });
  await page.goto('/');
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(externes).toEqual([]);
});

test('the fonts are served by the site itself', async ({ browser }) => {
  // Opened for the first time: Firefox does not ask again for a font it has.
  const context = await browser.newContext();
  const page = await context.newPage();
  const polices = [];
  page.on('response', (reponse) => {
    if (/\.woff2?$/.test(reponse.url())) polices.push(reponse.url());
  });
  await page.goto('/');
  await expect.poll(() => polices.length).toBeGreaterThan(0);
  await context.close();
});
