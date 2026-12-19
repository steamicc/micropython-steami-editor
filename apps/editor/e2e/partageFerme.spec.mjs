// The service is closed on the first site (playwright.config.mjs), whatever the
// setting of the repository: no information page, and short links do not open.
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';

test('the information page is absent while the service is closed', async ({ request }) => {
  // vite preview answers index.html for an unknown path: look at the content.
  const reponse = await request.get('/partage-et-donnees.html');
  expect(await reponse.text()).not.toContain('Partage et données');
});

test('a short link while the service is closed: a clear message, the editor works', async ({
  page,
}) => {
  const hash = '#p=k7Qm2xVb9TzR4nWc8LdY3f';
  await page.goto(`/${hash}`);
  const alerte = page.getByRole('alert');
  await expect(alerte.locator('p')).toHaveText(TEXTES.partage.ouverture.erreurs.desactive);
  await expect(alerte.getByRole('button')).toHaveText(['Fermer']);
  expect(new URL(page.url()).hash).toBe(hash);
  await alerte.getByRole('button').click();
  await expect(alerte).toHaveCount(0);
  await expect(page.locator('.cm-content')).toContainText('from steami import Screen');
});
