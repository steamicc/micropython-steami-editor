// Proves the set-up of the second site (built with a filled setting, see
// playwright.config.mjs) and of the real service in memory. The suites of the
// first site never run here: this file belongs to the project "partage".
import { expect, test } from '@playwright/test';

const PORT_PRINCIPAL = process.env.PORT_EDITEUR || '4173';
const PORT_SERVICE = process.env.PORT_SERVICE_PARTAGE || '8091';

test('the information page is served on the second site', async ({ page }) => {
  await page.goto('/partage-et-donnees.html');
  await expect(page.getByRole('heading', { level: 1, name: 'Partage et données' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByText('Association d’essai')).toBeVisible();
});

test('the information page is absent from the first site', async ({ request }) => {
  // vite preview answers index.html for an unknown path: look at the content.
  const reponse = await request.get(`http://localhost:${PORT_PRINCIPAL}/partage-et-donnees.html`);
  expect(await reponse.text()).not.toContain('Partage et données');
});

test('the service answers /sante to the origin of the second site', async ({ page, baseURL }) => {
  await page.goto('/');
  const reponse = await page.evaluate(async (adresse) => {
    const r = await fetch(`${adresse}/sante`);
    return { ok: r.ok, partage: r.headers.get('X-Partage'), corps: await r.json() };
  }, `http://localhost:${PORT_SERVICE}`);
  expect(reponse).toEqual({ ok: true, partage: '1', corps: { pret: true } });

  const origine = await page.request.get(`http://localhost:${PORT_SERVICE}/sante`, {
    headers: { Origin: baseURL },
  });
  expect(origine.headers()['access-control-allow-origin']).toBe(baseURL);
});
