// The bottom panel in the place of the code, the row of the tabs of the files, and
// what tells that a program runs.
import { expect, test } from '@playwright/test';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const agrandir = (page) => bouton(page, TEXTES.panneauBasAgrandir);
const reduire = (page) => bouton(page, TEXTES.panneauBasReduire);
const code = (page) => page.locator('.editeur-projet .cm-content');
const gauche = (page) => page.getByRole('complementary', { name: TEXTES.panneauFichiers });
const droite = (page) => page.getByRole('region', { name: TEXTES.carte, exact: true });
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const stockees = (page) => page.evaluate((cle) => localStorage.getItem(cle), CLE_PREFERENCES);
const boites = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-panel]')].map((e) => {
      const { x, y, width, height } = e.getBoundingClientRect();
      return [e.id, x, y, width, height].join(' ');
    }),
  );

async function ouvrir(page, width, { adresse = '/', carte } = {}) {
  await page.setViewportSize({ width, height: 800 });
  await installerFausseCarte(page, carte);
  await page.goto(adresse);
  await expect(page.locator('.editeur-projet .onglet-code').first()).toBeAttached();
}

for (const width of [1280, 1000, 700]) {
  test(`${width} px: the bottom panel enlarged, then all as it was`, async ({ page }) => {
    await ouvrir(page, width);
    await code(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('# essai');
    const avant = await boites(page);
    const prefs = await stockees(page);

    await agrandir(page).click();
    await expect(code(page)).toBeHidden();
    await expect(gauche(page)).toBeHidden();
    await expect(droite(page)).toBeHidden();
    await expect(bouton(page, TEXTES.panneauGauche)).toHaveAttribute('aria-pressed', 'false');
    const bas = await page.locator('.panneau-bas').boundingBox();
    expect(bas.height).toBeGreaterThan(500);
    expect(bas.width).toBeGreaterThan(width - 40);
    for (const nom of ['Essayer', 'Arrêter', TEXTES.envoyer]) {
      await expect(bouton(page, nom)).toBeInViewport({ ratio: 1 });
    }
    await expect(reduire(page)).toBeFocused();

    await reduire(page).click();
    await expect(code(page)).toBeVisible();
    expect(await boites(page)).toEqual(avant);

    await agrandir(page).click();
    await page.keyboard.press('Escape');
    await expect(agrandir(page)).toBeFocused();
    expect(await boites(page)).toEqual(avant);
    expect(await stockees(page)).toBe(prefs);

    // The code kept its history; the enlarged panel does not outlive the page.
    await code(page).click();
    await page.keyboard.press('Control+z');
    await expect(code(page)).not.toContainText('# essai');
    await agrandir(page).click();
    await page.reload();
    await expect(agrandir(page)).toBeVisible();
    await expect(code(page)).toBeVisible();
  });
}

test('a program tried and stopped from the enlarged console', async ({ page }) => {
  await ouvrir(page, 1280);
  await code(page).fill("while True: print('tour')");
  await agrandir(page).click();
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText('tour');
  await bouton(page, 'Arrêter').click();
  await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.connectee);
  await expect(reduire(page)).toBeVisible();
});

test('a panel asked for from the header ends the enlarged one', async ({ page }) => {
  await ouvrir(page, 1280);
  const prefs = await stockees(page);
  await agrandir(page).click();
  await bouton(page, TEXTES.panneauDroite).click();
  await expect(droite(page)).toBeVisible();
  await expect(gauche(page)).toBeVisible();
  await expect(code(page)).toBeVisible();
  const { droite: montree } = JSON.parse((await stockees(page)) ?? prefs);
  expect(montree).toBe(true);

  // In a narrow window, it opens over the code.
  await page.setViewportSize({ width: 700, height: 800 });
  await agrandir(page).click();
  await page.keyboard.press('Control+b');
  await expect(page.locator('.par-dessus')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.par-dessus')).toHaveCount(0);
  await expect(code(page)).toBeVisible();
});

test('an example tried with the bottom panel enlarged', async ({ page }) => {
  await ouvrir(page, 1280, { adresse: '/?exemple=ecran%2Fmontre' });
  await expect(page.locator('.apercu')).toBeVisible();
  await agrandir(page).click();
  await expect(page.locator('.apercu .volet-code')).toBeHidden();
  await expect(bouton(page, TEXTES.exempleEssayer)).toBeInViewport({ ratio: 1 });
  expect((await page.locator('.panneau-bas').boundingBox()).height).toBeGreaterThan(450);
});

for (const width of [1280, 1000, 700]) {
  test(`${width} px: that a program runs is written twice, and told once`, async ({ page }) => {
    await ouvrir(page, width);
    await code(page).fill("while True: print('tour')");
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toContainText('tour');
    const ecrits = await page.evaluate(() =>
      [...document.querySelectorAll('.application *')]
        .filter((e) => !e.children.length || e.matches('.etat-carte'))
        .filter((e) => /programme en cours/i.test(e.textContent))
        .filter((e) => !e.closest('.sr-seul') && e.checkVisibility())
        .map((e) => e.className),
    );
    expect(ecrits).toEqual([expect.stringContaining('etat-carte'), 'console-note']);
    await expect(page.locator('.messages-ligne[aria-live] .sr-seul')).toHaveText(
      'Programme en cours.',
    );
  });
}

test('the tabs of the files: the active one whole, a side with more fades', async ({ page }) => {
  const noms = ['main.py', 'capteurs.py', 'affichage.py', 'mesures.py', 'reglages.json'];
  const fichiers = noms.map((nom) => ({ nom, contenu: '' }));
  await ouvrir(page, 1280, { adresse: `/#${await encoderPartage({ nom: 'N', fichiers })}` });
  const rangee = page.getByRole('tablist', { name: TEXTES.fichiersOuverts });
  // [more before, more after], then whether the active tab is out of the fades.
  const etat = () =>
    rangee.evaluate((e) => {
      const zone = e.getBoundingClientRect();
      const actif = e.querySelector('[aria-selected="true"]').getBoundingClientRect();
      const suites = ['suite-avant', 'suite-apres'].map((c) => e.classList.contains(c));
      return [
        ...suites,
        actif.left >= zone.left + (suites[0] ? 28 : 0) - 1 &&
          actif.right <= zone.right - (suites[1] ? 28 : 0) + 1,
      ];
    });
  await expect.poll(etat).toEqual([false, true, true]);
  await onglet(page, 'main.py').focus();
  for (let i = 1; i < noms.length; i += 1) {
    await page.keyboard.press('ArrowRight');
    await expect(onglet(page, noms[i])).toBeFocused();
    await expect.poll(async () => (await etat())[2]).toBe(true);
  }
  await expect.poll(etat).toEqual([true, false, true]);
});
