import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

// The tests run against the built site (vite preview), as served in production.
//
// Two sites are built and served, from two output folders:
// - the first one with an empty setting (service closed), whatever the pinned one
//   (epinglage/partage.json): every suite runs there, on port 4173 by default;
// - the second one with a filled setting that points to the real service
//   (apps/partage, in memory): only the files *.service.spec.mjs run there.
// The ports can be changed by environment variables (PORT_EDITEUR,
// PORT_EDITEUR_PARTAGE, PORT_SERVICE_PARTAGE), so that several sessions can run
// the suites at the same time.
// E2E_NAVIGATEUR chooses the browser: chromium (default), firefox or webkit (the
// engine of Safari). CI runs the three of them.
// E2E_PREMIER_SITE_SEUL=1 runs the first site only (no second build, no service,
// no "partage" project): a quick local run. CI always runs both. The second
// site and the service never reuse a server already running: they must carry
// this run's setting.
const PREMIER_SEUL = !!process.env.E2E_PREMIER_SITE_SEUL && !process.env.CI;
const NAVIGATEURS = ['chromium', 'firefox', 'webkit'];
const NAVIGATEUR = process.env.E2E_NAVIGATEUR || 'chromium';
if (!NAVIGATEURS.includes(NAVIGATEUR)) {
  throw new Error(`E2E_NAVIGATEUR: ${NAVIGATEUR} is not one of ${NAVIGATEURS.join(', ')}`);
}
// Playwright's WebKit does not show page.route the requests of a page that has a
// service worker (public/isolation.js), and many suites answer in place of the network.
// So WebKit runs without it: its pages are not isolated, unlike those of Safari. A
// suite that needs the isolation asks for it, and cannot use page.route in WebKit:
// test.use({ serviceWorkers: 'allow' }).
const serviceWorkers = NAVIGATEUR === 'webkit' ? 'block' : 'allow';
// No sound from the tests, in a window either: those of the buzzer (e2e/son.spec.mjs) would play
// on the loudspeakers of the machine. Firefox: no audio device, and a volume of 0. WebKit has no
// setting for it: under Linux, its sound goes to a sink that throws it away.
const launchOptions = {
  chromium: { args: ['--mute-audio'] },
  firefox: {
    firefoxUserPrefs: { 'media.cubeb.force_null_context': true, 'media.volume_scale': '0.0' },
  },
  webkit: {
    env: {
      ...process.env,
      GST_PLUGIN_FEATURE_RANK: 'fakeaudiosink:MAX,pulsesink:NONE,alsasink:NONE,pipewiresink:NONE',
    },
  },
}[NAVIGATEUR];
const PORT_EDITEUR = process.env.PORT_EDITEUR || '4173';
const PORT_EDITEUR_PARTAGE = process.env.PORT_EDITEUR_PARTAGE || '4174';
const PORT_SERVICE = process.env.PORT_SERVICE_PARTAGE || '8091';

const URL_EDITEUR = `http://localhost:${PORT_EDITEUR}`;
const URL_EDITEUR_PARTAGE = `http://localhost:${PORT_EDITEUR_PARTAGE}`;
const URL_SERVICE = `http://localhost:${PORT_SERVICE}`;

// The settings of the two sites, written where git does not look (PARTAGE_REGLAGE).
const dossierEssai = fileURLToPath(
  new URL('../../node_modules/.cache/steami-partage/', import.meta.url),
);
mkdirSync(dossierEssai, { recursive: true });
function ecrireReglage(nom, reglage) {
  const chemin = `${dossierEssai}${nom}`;
  writeFileSync(chemin, JSON.stringify(reglage));
  return chemin;
}
const reglageFerme = ecrireReglage('ferme.json', {
  adresse: null,
  responsable: null,
  contact: null,
  joursJournaux: null,
});
const reglageEssai = ecrireReglage('reglage.json', {
  adresse: URL_SERVICE,
  responsable: 'Association d’essai',
  contact: 'essai@example.org',
  joursJournaux: 1,
});

// A build takes a few seconds, and minutes when GitHub is slow to give what a new pin asks for.
const CONSTRUCTION_MS = 300_000;

// In CI, a run that no longer moves is cut while its log can still be kept: a machine that the job
// limit stops may leave none. A part takes 5 to 10 minutes, builds included.
const LIMITE_CI_MS = 15 * 60_000;

export default defineConfig({
  forbidOnly: !!process.env.CI,
  globalTimeout: process.env.CI ? LIMITE_CI_MS : 0,
  reporter: process.env.CI ? [['dot'], ['./scripts/suivi-e2e.mjs']] : 'list',
  testDir: './e2e',
  // Each test stands alone: the parts of CI (--shard) can then cut inside a file.
  fullyParallel: true,
  // WebKit, on a loaded machine, may need more than the usual 5 s to show the page.
  expect: { timeout: NAVIGATEUR === 'webkit' ? 15_000 : 5_000 },
  projects: [
    {
      name: 'principal',
      testIgnore: '**/*.service.spec.mjs',
      use: { baseURL: URL_EDITEUR, browserName: NAVIGATEUR, serviceWorkers, launchOptions },
    },
    ...(PREMIER_SEUL
      ? []
      : [
          {
            name: 'partage',
            testMatch: '**/*.service.spec.mjs',
            use: {
              baseURL: URL_EDITEUR_PARTAGE,
              browserName: NAVIGATEUR,
              serviceWorkers,
              launchOptions,
            },
          },
        ]),
  ],
  webServer: [
    {
      command: `npm run build && npm run preview -- --port ${PORT_EDITEUR} --strictPort`,
      env: { PARTAGE_REGLAGE: reglageFerme },
      url: URL_EDITEUR,
      reuseExistingServer: !process.env.CI,
      timeout: CONSTRUCTION_MS,
    },
    ...(PREMIER_SEUL
      ? []
      : [
          {
            // Started after the first one (the downloads of the build are shared); vite
            // locks one preview per project, hence --bypass-lock.
            command: `npm run build && npm run preview -- --port ${PORT_EDITEUR_PARTAGE} --strictPort --bypass-lock --outDir dist-partage`,
            env: { PARTAGE_REGLAGE: reglageEssai, EDITEUR_SORTIE: 'dist-partage' },
            url: URL_EDITEUR_PARTAGE,
            reuseExistingServer: false,
            timeout: CONSTRUCTION_MS,
          },
          {
            command: 'node ../partage/src/principal.mjs',
            env: { STOCKAGE: 'memoire', PORT: PORT_SERVICE, ORIGINES: URL_EDITEUR_PARTAGE },
            url: `${URL_SERVICE}/sante`,
            reuseExistingServer: false,
            timeout: 30_000,
          },
        ]),
  ],
});
