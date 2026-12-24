// The tests of the demo alone (e2e/demo.spec.mjs), against its archive: the one that has just been
// built (`npm run archive:demo`), or DEMO_ARCHIVE=<zip>. They serve it themselves: neither the
// editor nor the sharing service is started. E2E_NAVIGATEUR chooses the browser, as in
// playwright.config.mjs.
import { fileURLToPath } from 'node:url';
import principal from './playwright.config.mjs';

process.env.DEMO_ARCHIVE ||= fileURLToPath(new URL('dist-demo/steami-demo.zip', import.meta.url));

export default {
  ...principal,
  projects: principal.projects.filter(({ name }) => name === 'principal'),
  testMatch: 'demo.spec.mjs',
  webServer: undefined,
  // An archive is only kept back for a failure that comes again.
  retries: process.env.CI ? 1 : 0,
};
