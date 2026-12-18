import { expect, test } from '@playwright/test';

const BOUTON_GAUCHE = 'Afficher ou masquer le panneau de gauche';
const BOUTON_BAS = 'Afficher ou masquer la console';
const BOUTON_DROITE = 'Afficher ou masquer le panneau de droite';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // The app mounts after the load event: a key pressed sooner would hit <body>.
  await expect(page.getByRole('tab', { name: 'Fichiers' })).toBeVisible();
});

test('the header shows STeaMi and Python', async ({ page }) => {
  const bandeau = page.locator('header');
  await expect(bandeau).toContainText('STeaMi');
  await expect(bandeau).toContainText('Python');
});

test('the preliminary version banner, after the tip, and the footer version are visible', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Compris' }).click();
  await expect(
    page.getByText('Version préliminaire : référence, exemples et simulateur arrivent'),
  ).toBeVisible();
  await expect(page.locator('footer')).toContainText(/version \S+/);
});

test('the three panels are visible at the start', async ({ page }) => {
  for (const nom of [BOUTON_GAUCHE, BOUTON_BAS, BOUTON_DROITE]) {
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
  const droite = page.getByRole('button', { name: BOUTON_DROITE });

  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+j');
  await expect(bas).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Control+Alt+b');
  await expect(droite).toHaveAttribute('aria-pressed', 'false');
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

test('each layout button names its shortcut in its title', async ({ page }) => {
  await expect(page.getByRole('button', { name: BOUTON_GAUCHE })).toHaveAttribute(
    'title',
    /Ctrl\+B/,
  );
  await expect(page.getByRole('button', { name: BOUTON_BAS })).toHaveAttribute('title', /Ctrl\+J/);
  await expect(page.getByRole('button', { name: BOUTON_DROITE })).toHaveAttribute(
    'title',
    /Ctrl\+Alt\+B/,
  );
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

test('the fonts are served by the site itself', async ({ page }) => {
  const polices = [];
  page.on('response', (reponse) => {
    if (/\.woff2?$/.test(reponse.url())) polices.push(reponse.url());
  });
  await page.reload();
  await page.waitForLoadState('networkidle');
  expect(polices.length).toBeGreaterThan(0);
});
