// The presentation mode: the editor enlarged for a classroom projector.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { remplir } from './navigateurs.mjs';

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

// The output of the board shows 4 lines at least, at the scale of the text (18 px
// times the scale: 36 px at 2).
async function quatreLignes(page, echelle = 2) {
  const sortie = page.getByRole('region', { name: TEXTES.consoleSortie });
  const { height, ligne } = await sortie.evaluate((e) => ({
    height: e.clientHeight,
    ligne: parseFloat(getComputedStyle(e).lineHeight),
  }));
  expect(ligne).toBe(18 * echelle);
  expect(height).toBeGreaterThanOrEqual(4 * ligne);
}

// How many whole lines of code the editor shows.
const lignesDeCode = (page) =>
  page.locator('.editeur-projet .cm-scroller').evaluate((e) => {
    const ligne = parseFloat(getComputedStyle(e).lineHeight);
    return Math.floor(e.clientHeight / ligne);
  });

// The A+ button, pressed until the scale is 3.
async function echelleTrois(page) {
  await bouton(page, TEXTES.textePlus).click();
  await bouton(page, TEXTES.textePlus).click();
  await expect.poll(() => police(page)).toBe('40.5px');
}

// The whole box of an element is in the window, and nothing goes past its right edge.
async function entier(page, element, largeur, hauteur = 720) {
  const boite = await element.boundingBox();
  expect(boite.x).toBeGreaterThanOrEqual(0);
  expect(boite.y).toBeGreaterThanOrEqual(0);
  expect(boite.x + boite.width).toBeLessThanOrEqual(largeur);
  expect(boite.y + boite.height).toBeLessThanOrEqual(hauteur);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(largeur);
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

  const plus = bouton(page, TEXTES.textePlus);
  const moins = bouton(page, TEXTES.texteMoins);
  await plus.click();
  await expect.poll(() => police(page)).toBe('33.75px');
  await plus.click();
  await expect.poll(() => police(page)).toBe('40.5px');
  // At the bound the button is inert but keeps the focus.
  await expect(plus).toHaveAttribute('aria-disabled', 'true');
  await expect(plus).toBeFocused();
  await plus.click({ force: true });
  expect(await police(page)).toBe('40.5px');
  await moins.click();
  await moins.click();
  await moins.click();
  await expect.poll(() => police(page)).toBe('20.25px');
  await expect(moins).toHaveAttribute('aria-disabled', 'true');
  await expect(moins).toBeFocused();
  await expect(plus).toHaveAttribute('aria-disabled', 'false');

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
  await entier(page, bouton(page, TEXTES.presentation), 1000);
});

// The fonts of the page (Inter, font-display: swap) come after the first layout: until
// then a fallback font draws the header, taller here (a wide font wraps the notice). The
// console at its default height must still be its default in pixels once they are there,
// or leaving the mode after a reload would not give it back (in CI: 252 px, then 250).
test('1280 px: the console has its default height once the fonts are there', async ({ page }) => {
  await page.route('**/assets/inter-*', async (route) => {
    await new Promise((fin) => setTimeout(fin, 1500));
    await route.continue();
  });
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = ":root { --police: 'Inter', monospace; }";
      document.head.append(style);
    });
  });
  await ouvrir(page, 1280);
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(async () => (await boites(page)).bas[3]).toBe(250);
  const avant = await boites(page);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  await page.reload();
  await expect.poll(() => police(page)).toBe('27px');
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('13.5px');
  await expect.poll(() => boites(page)).toEqual(avant);
});

// The console at its default height is a share of the page, set once the page is drawn:
// when the height above it changes afterwards (here the notice closed; in CI, the page
// settling), it is no longer its default in pixels. Leaving the mode gives it back as it
// was, not at its default.
test('1280 px: the console comes back with the height it had before', async ({ page }) => {
  await ouvrir(page, 1280);
  await page.getByRole('button', { name: TEXTES.conseilFermer, exact: true }).click();
  await expect(page.getByRole('button', { name: TEXTES.conseilFermer, exact: true })).toHaveCount(
    0,
  );
  const avant = await boites(page);
  expect(avant.bas[3]).not.toBe(250);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('13.5px');
  await expect.poll(() => boites(page)).toEqual(avant);
  // And the same for the mode itself, entered again.
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  const enPresentation = await boites(page);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => boites(page)).toEqual(avant);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => boites(page)).toEqual(enPresentation);
});

// The sizes of one mode never leak into the other: the panels are laid out again from
// the sizes of the mode entered. The group keeps one layout per set of panels, so each
// case starts from a reload, where the set is seen first in the other mode.
const droite = async (page) => (await boites(page)).droite[2];

test('1280 px: the left panel shown while presenting leaves the layout of before', async ({
  page,
}) => {
  await ouvrir(page, 1280);
  const avant = await boites(page);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  const enPresentation = await droite(page);
  await page.reload();
  await expect.poll(() => police(page)).toBe('27px');
  await bouton(page, TEXTES.panneauGauche).click();
  await expect(gauche(page)).toBeVisible();
  // 40 % of the width, as without it (a separator more).
  expect(Math.abs((await droite(page)) - enPresentation)).toBeLessThanOrEqual(2);
  // The simulator made narrower by hand, in this mode only.
  const b = await page.locator('.poignee-verticale').last().boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 60, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => droite(page)).toBeLessThan(enPresentation - 40);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('13.5px');
  await expect.poll(() => boites(page)).toEqual(avant);
});

test('1280 px: the left panel hidden before presenting leaves the layout of the mode', async ({
  page,
}) => {
  await ouvrir(page, 1280);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  const enPresentation = await boites(page);
  await page.reload();
  await expect.poll(() => police(page)).toBe('27px');
  await bouton(page, TEXTES.presentation).click();
  await expect(gauche(page)).toBeVisible();
  await bouton(page, TEXTES.panneauGauche).click();
  await expect(gauche(page)).toBeHidden();
  const sansGauche = await boites(page);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  await expect.poll(() => boites(page)).toEqual(enPresentation);
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('13.5px');
  await expect.poll(() => boites(page)).toEqual(sansGauche);
});

// The gutter of CodeMirror and its lines, measured again when the scale changes, even
// when no panel changes size (a console height chosen by hand).
test('1280 px: the line numbers stay beside their lines when the scale changes', async ({
  page,
}) => {
  await ouvrir(page, 1280);
  await remplir(page, Array.from({ length: 12 }, (_, i) => `print(${i + 1})`).join('\n'));
  await bouton(page, TEXTES.presentation).click();
  await expect.poll(() => police(page)).toBe('27px');
  const b = await page.locator('.poignee-horizontale').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 40, { steps: 8 });
  await page.mouse.up();
  const ecarts = () =>
    page.evaluate(() => {
      const editeur = document.querySelector('.editeur-projet');
      const lignes = [...editeur.querySelectorAll('.cm-content .cm-line')];
      const numeros = [...editeur.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].filter(
        (e) => /^\d+$/.test(e.textContent) && e.offsetHeight > 0,
      );
      return numeros.map((e) => {
        const ligne = lignes[Number(e.textContent) - 1];
        return Math.round(
          Math.abs(e.getBoundingClientRect().top - ligne.getBoundingClientRect().top),
        );
      });
    });
  for (const [bouton_, taille] of [
    [TEXTES.textePlus, '33.75px'],
    [TEXTES.texteMoins, '27px'],
    [TEXTES.texteMoins, '20.25px'],
  ]) {
    await bouton(page, bouton_).click();
    await expect.poll(() => police(page)).toBe(taille);
    await expect
      .poll(async () => {
        const e = await ecarts();
        return e.length > 2 && e.every((x) => x <= 1);
      })
      .toBe(true);
  }
});

test('1280 x 720 at 3: the console shows 4 lines, the code still has room', async ({ page }) => {
  await ouvrir(page, 1280);
  await bouton(page, TEXTES.presentation).click();
  await echelleTrois(page);
  await quatreLignes(page, 3);
  // 54 px a line: what is left of 720 px under the bar, the notice of the browser
  // storage and the tabs, above the console.
  expect(await lignesDeCode(page)).toBeGreaterThanOrEqual(3);
});

// The way out stays on screen, whatever the width of the bar.
test('1024 x 720 at 3: the Présentation button is whole on screen', async ({ page }) => {
  await ouvrir(page, 1024);
  await bouton(page, TEXTES.presentation).click();
  await echelleTrois(page);
  await entier(page, bouton(page, TEXTES.presentation), 1024);
  await entier(page, bouton(page, TEXTES.panneauSimulateur), 1024);
  // A wider font (DejaVu Sans on many classroom Linux PCs): the bar takes a second row
  // rather than push a button off screen. Spacing the letters stands for it, whatever
  // fonts the machine has.
  await page.addStyleTag({ content: '.bandeau-editeur * { letter-spacing: 2px; }' });
  await entier(page, bouton(page, TEXTES.presentation), 1024);
  await entier(page, bouton(page, TEXTES.panneauSimulateur), 1024);
});

// Screenshots for a look by eye, written only when CAPTURES_PRESENTATION names a folder
// (never in CI): 1280 x 720 and 1024 x 720, at the scales 2 and 3, a program with
// sensors in the simulator.
const CAPTURES = process.env.CAPTURES_PRESENTATION;
for (const largeur of [1280, 1024]) {
  test(`${largeur} x 720: screenshots at the scales 2 and 3`, async ({ page }) => {
    test.skip(!CAPTURES, 'CAPTURES_PRESENTATION is not set');
    mkdirSync(CAPTURES, { recursive: true });
    await ouvrir(page, largeur);
    await remplir(
      page,
      [
        'from time import sleep_ms',
        'from steami import Screen, Temperature',
        '',
        'ecran = Screen()',
        'while True:',
        '    t = Temperature().read()',
        "    ecran.title('Serre')",
        "    ecran.value(t, 'C')",
        '    ecran.show()',
        '    print(t)',
        '    sleep_ms(500)',
      ].join('\n'),
    );
    await bouton(page, TEXTES.presentation).click();
    await expect.poll(() => police(page)).toBe('27px');
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(CAPTURES, `presentation-${largeur}x720-2.png`) });
    await echelleTrois(page);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(CAPTURES, `presentation-${largeur}x720-3.png`) });
  });
}
