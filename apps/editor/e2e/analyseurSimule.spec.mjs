// The Analyseur logique tab while the target is the simulator: it captures the buttons of
// the simulated board.
import { expect, test } from '@playwright/test';
import { TEXTES_BUS } from '../src/textes/bus.fr.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { remplir } from './navigateurs.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const boutonA = (page) => bouton(page, TEXTES.simulateurBoutons.A);
const broche = (page, nom) => page.getByRole('checkbox', { name: new RegExp(`^${nom}\\b`) });
const chronogramme = (page, nom) =>
  page.getByRole('img', { name: TEXTES.analyseurChronogramme(nom) });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const enAttente = (page) => page.getByText(TEXTES.analyseurAttenteFront('P5', 0), { exact: true });

async function ouvrir(page, { largeur = 1440, programme } = {}) {
  await page.setViewportSize({ width: largeur, height: 900 });
  await page.goto('/');
  await expect(onglet(page, 'main.py')).toBeVisible();
  if (programme) await remplir(page, programme);
  await onglet(page, TEXTES.ongletAnalyseur).click();
  // The tab opens on the exchanges (echanges.spec.mjs).
  await bouton(page, TEXTES_BUS.vueLibre).click();
}

test('only the pins of the buttons can be observed', async ({ page }) => {
  await ouvrir(page);
  await expect(page.getByText(TEXTES.analyseurSimuleVideTexte)).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurSimuleConsigne('A', false))).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurTension)).toHaveCount(0);
  await expect(page.getByText(TEXTES.analyseurSimuleBroches)).toBeVisible();
  await expect(page.getByRole('checkbox', { disabled: true })).toHaveCount(6);
  await expect(broche(page, 'P1')).toBeDisabled();
  await expect(broche(page, 'P5')).toBeChecked();
  await expect(broche(page, 'P11')).toBeEnabled();
});

test('a press of A starts the capture, which shows how long it lasted', async ({ page }) => {
  await ouvrir(page);
  await broche(page, 'P11').check();
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption('P11:0');
  await expect(page.getByText(TEXTES.analyseurSimuleConsigne('B', false))).toBeVisible();
  await page.getByLabel(TEXTES.analyseurDeclenchement).selectOption('P5:0');
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(enAttente(page)).toBeVisible();
  await boutonA(page).hover();
  await page.mouse.down();
  await page.waitForTimeout(400);
  await page.mouse.up();
  await expect(chronogramme(page, 'P5')).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurDepart('P5', 0))).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurSimuleNiveauxBref)).toBeVisible();
  // Low for the press, then high: the timing diagram of a button never pressed is flat.
  const points = (nom) => chronogramme(page, nom).locator('polyline').getAttribute('points');
  expect((await points('P5')).trim().split(/\s+/).length).toBeGreaterThan(
    (await points('P11')).trim().split(/\s+/).length,
  );
});

test('Capturer stops the program; a run takes the place of the capture', async ({ page }) => {
  await ouvrir(page, { programme: 'while True:\n    pass\n' });
  await bouton(page, TEXTES.essayer).click();
  await expect(bouton(page, TEXTES.arreter)).toBeEnabled();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(page.getByText(TEXTES.analyseurSimuleProgramme)).toBeVisible();
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(enAttente(page)).toBeVisible();
  await expect(bouton(page, TEXTES.arreter)).toBeDisabled();
  await expect(page.getByText(TEXTES.simulateurFins.arret)).toBeVisible();
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(enAttente(page)).toHaveCount(0);
  await expect(bouton(page, TEXTES.analyseurCapturer)).toBeEnabled();
});

test('no press: the reason is told, and the capture can be cancelled', async ({ page }) => {
  await page.clock.install();
  await ouvrir(page);
  await bouton(page, TEXTES.analyseurCapturer).click();
  await bouton(page, TEXTES.analyseurAnnuler).click();
  await expect(enAttente(page)).toHaveCount(0);
  await bouton(page, TEXTES.analyseurCapturer).click();
  await expect(enAttente(page)).toBeVisible();
  await page.clock.runFor(11_000);
  await expect(page.getByRole('alert')).toHaveText(TEXTES.analyseurSimuleAucunFront('P5', 10));
});

test('a narrow window: the capture goes on in the tab of the simulator', async ({ page }) => {
  await ouvrir(page, { largeur: 800 });
  await expect(page.getByText(TEXTES.analyseurSimuleConsigne('A', true))).toBeVisible();
  await bouton(page, TEXTES.analyseurCapturer).click();
  await onglet(page, TEXTES.ongletSimulateur).click();
  await boutonA(page).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(chronogramme(page, 'P5')).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurSimuleCachee)).toBeVisible();
  await bouton(page, TEXTES.afficherSimulateur).click();
  await expect(onglet(page, TEXTES.ongletSimulateur)).toHaveAttribute('aria-selected', 'true');
});

test('400 px: the tools of the analyser do not cover the tabs', async ({ page }) => {
  await ouvrir(page, { largeur: 400 });
  await bouton(page, TEXTES.analyseurCapturer).click();
  await onglet(page, TEXTES.ongletSimulateur).click();
  await boutonA(page).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(chronogramme(page, 'P5')).toBeVisible();
  const onglets = await onglet(page, TEXTES.ongletAnalyseur).boundingBox();
  for (const nom of [
    TEXTES.analyseurCapturer,
    TEXTES.analyseurTelecharger,
    TEXTES.panneauBasAgrandir,
  ]) {
    await expect(bouton(page, nom)).toBeInViewport({ ratio: 1 });
    const b = await bouton(page, nom).boundingBox();
    expect(b.y >= onglets.y + onglets.height || b.x >= onglets.x + onglets.width).toBe(true);
  }
});

test('the simulator and the board each keep their settings', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await expect(broche(page, 'P5')).toBeChecked();
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(broche(page, 'P1')).toBeChecked();
  await expect(page.getByText(TEXTES.analyseurTension)).toBeVisible();
  await expect(page.getByText(TEXTES.analyseurSimuleBroches)).toHaveCount(0);
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await expect(broche(page, 'P5')).toBeChecked();
  await expect(broche(page, 'P1')).not.toBeChecked();
});

for (const largeur of [1440, 1000, 700]) {
  test(`${largeur} px: the settings and Capturer in view without scrolling`, async ({ page }) => {
    await ouvrir(page, { largeur });
    for (const vue of [
      page.getByText(TEXTES.analyseurSimuleConsigne('A', largeur < 1200)),
      broche(page, 'P11'),
      page.getByLabel(TEXTES.analyseurDeclenchement),
      bouton(page, TEXTES.analyseurCapturer),
    ]) {
      await expect(vue).toBeInViewport({ ratio: 1 });
    }
  });
}
