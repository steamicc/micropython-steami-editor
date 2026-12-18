// The line under the code when the DAPLink or the radio stack of a STeaMi is
// behind the ones the site pins (src/carte/radio.mjs).
import { expect, test } from '@playwright/test';
import { installerFausseCarte } from './fausseCarte.mjs';

const STEAMI = '0839000012345678';
// DAPLink 2026-11-25.3, older than the pinned one.
const DAPLINK_ANCIEN = { numero: 3, date: 20261125 };
const PILE_ANCIENNE = { fus: [1, 2, 0], pile: [1, 13, 0] };
const LIGNE_DAPLINK = 'Le DAPLink de cette carte est à mettre à jour.';
const LIGNE_PILE = 'La pile radio de cette carte est à installer.';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const journal = (page) => page.evaluate(() => window.__carte.journal);
const ligne = (page, nom) => page.locator(`[data-avertissement="${nom}"]`);

async function ouvrir(page) {
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await page.locator('.cm-content').fill("print('bonjour')");
}

test('an older DAPLink, then an older radio stack: the lines, and Essayer goes on', async ({
  page,
}) => {
  await installerFausseCarte(page, {
    numeroSerie: STEAMI,
    daplink: DAPLINK_ANCIEN,
    radio: PILE_ANCIENNE,
  });
  await ouvrir(page);
  await bouton(page, 'Connecter la carte').click();
  await expect(ligne(page, 'daplink')).toContainText(LIGNE_DAPLINK);
  // The radio is only read by the first Essayer or Envoyer.
  await expect(ligne(page, 'pile-radio')).toHaveCount(0);
  expect((await journal(page)).radios).toBe(0);

  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sortie du programme' })).toContainText('bonjour');
  await expect(ligne(page, 'pile-radio')).toContainText(LIGNE_PILE);
  await expect(ligne(page, 'daplink')).toBeVisible();
  // No question was asked: nothing modal.
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Read once per connection.
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  expect((await journal(page)).radios).toBe(1);
  expect((await journal(page)).codes).toHaveLength(2);

  await ligne(page, 'pile-radio').getByRole('link', { name: 'Préparer la carte' }).click();
  await expect(page).toHaveURL(/#preparer$/);
});

test('a line closed stays closed for the connection, and comes back with the next one', async ({
  page,
}) => {
  await installerFausseCarte(page, { numeroSerie: STEAMI, daplink: DAPLINK_ANCIEN });
  await ouvrir(page);
  await bouton(page, 'Connecter la carte').click();
  await expect(ligne(page, 'daplink')).toBeVisible();
  await ligne(page, 'daplink').getByRole('button', { name: 'Fermer le message' }).click();
  await expect(ligne(page, 'daplink')).toHaveCount(0);
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  await expect(ligne(page, 'daplink')).toHaveCount(0);

  await bouton(page, 'Déconnecter').click();
  await bouton(page, 'Connecter la carte').click();
  await expect(ligne(page, 'daplink')).toBeVisible();
});

test('a MicroPython without the radio reading: no radio stack line', async ({ page }) => {
  await installerFausseCarte(page, { numeroSerie: STEAMI, radio: null });
  await ouvrir(page);
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  expect((await journal(page)).radios).toBe(1);
  await expect(page.locator('[data-avertissement]')).toHaveCount(0);
});

test('a board that is not a STeaMi gets no line, and its radio is not read', async ({ page }) => {
  await installerFausseCarte(page, {
    numeroSerie: '9900000012345678',
    daplink: DAPLINK_ANCIEN,
    radio: PILE_ANCIENNE,
  });
  await ouvrir(page);
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  expect((await journal(page)).radios).toBe(0);
  await expect(page.locator('[data-avertissement]')).toHaveCount(0);
});

test('the first Envoyer reads the radio too', async ({ page }) => {
  await installerFausseCarte(page, { numeroSerie: STEAMI, radio: PILE_ANCIENNE });
  await ouvrir(page);
  await bouton(page, 'Envoyer sur la carte').click();
  await expect(ligne(page, 'pile-radio')).toContainText(LIGNE_PILE);
  expect((await journal(page)).radios).toBe(1);
});
