// The service is closed in the repository: no information page on the first site.
import { expect, test } from '@playwright/test';

test('the information page is absent while the service is closed', async ({ request }) => {
  // vite preview answers index.html for an unknown path: look at the content.
  const reponse = await request.get('/partage-et-donnees.html');
  expect(await reponse.text()).not.toContain('Partage et données');
});
