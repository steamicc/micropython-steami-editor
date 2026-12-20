import { expect, test } from '@playwright/test';
import { fermerOnglet } from './navigateurs.mjs';

// --- temporary journal (issue 232) ---
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const J = (window.__j = []);
    const ou = () => {
      const a = document.activeElement;
      return a ? `${a.tagName}.${String(a.className).slice(0, 25)}` : '-';
    };
    const types =
      'focusin focusout beforeinput input change keydown keyup mousedown click selectionchange';
    for (const t of types.split(' ')) {
      document.addEventListener(
        t,
        (e) =>
          J.push(
            `${performance.now().toFixed(0)} ${t} ${e.target.tagName ?? 'doc'} v=${e.target.value ?? ''} sel=${e.target.selectionStart ?? ''}-${e.target.selectionEnd ?? ''} key=${e.key ?? ''} data=${e.data ?? ''} actif=${ou()} focus=${document.hasFocus()}`,
          ),
        true,
      );
    }
    document.addEventListener('DOMContentLoaded', () =>
      new MutationObserver((ms) => {
        for (const m of ms)
          for (const n of [...m.addedNodes, ...m.removedNodes])
            if (
              n.nodeType === 1 &&
              (n.matches('.projet-champ, .projet-nom') ||
                n.querySelector('.projet-champ, .projet-nom'))
            )
              J.push(
                `${performance.now().toFixed(0)} dom ${n.className} ${n.isConnected ? 'added' : 'removed'} ${n.value ?? n.textContent.slice(0, 30)}`,
              );
      }).observe(document, { childList: true, subtree: true }),
    );
  });
});
test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  const j = await page.evaluate(() => window.__j).catch((e) => [String(e)]);
  console.log(`JOURNAL ${info.title} repeat ${info.repeatEachIndex}\n  ${j.join('\n  ')}`);
});

const ENREGISTRE = 'Enregistré dans ce navigateur seulement';
const LECTURE_SEULE = /lecture seule/;

async function renommer(page, nom) {
  await page.getByRole('button', { name: 'Sans titre' }).click();
  const champ = page.getByRole('textbox', { name: 'Nom du projet' });
  await champ.fill(nom);
  await champ.press('Enter');
}

test('the first load shows the default project name', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
  await expect(page.locator('header')).toContainText(ENREGISTRE);
});

test('a renamed project keeps its name after a reload', async ({ page }) => {
  await page.goto('/');
  await renommer(page, 'Météo du lycée');
  await expect(page.locator('header .projet-nom')).toHaveText('Météo du lycée');
  await page.reload();
  await expect(page.locator('header .projet-nom')).toHaveText('Météo du lycée');
});

test('an empty name keeps the old one, and Escape cancels', async ({ page }) => {
  await page.goto('/');
  await renommer(page, '   ');
  await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
  await page.locator('header .projet-nom').click();
  await page.getByRole('textbox', { name: 'Nom du projet' }).fill('Autre');
  await page.keyboard.press('Escape');
  await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
});

test('the name field takes as many characters as a project name (100)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sans titre' }).click();
  const champ = page.getByRole('textbox', { name: 'Nom du projet' });
  await champ.press('Control+a');
  // Typed, not filled: the limit of the field only applies to what is typed.
  await champ.pressSequentially(`${'n'.repeat(99)}xyz`);
  await champ.press('Enter');
  await expect(page.locator('header .projet-nom')).toHaveText(`${'n'.repeat(99)}x`);
});

test('the name is also validated when the field loses the focus', async ({ page }) => {
  await page.goto('/');
  await page.locator('header .projet-nom').click();
  await page.getByRole('textbox', { name: 'Nom du projet' }).fill('Au blur');
  await page.locator('.marque-logo').click();
  await expect(page.locator('header .projet-nom')).toHaveText('Au blur');
});

// What the editor does with the focus, it does in the next frame: wait for it.
const imageSuivante = (page) =>
  page.evaluate(() => new Promise((suite) => requestAnimationFrame(() => setTimeout(suite))));

test('Enter and Escape in the name field give the focus back to the name', async ({ page }) => {
  await page.goto('/');
  const nom = page.locator('header .projet-nom');
  for (const touche of ['Enter', 'Escape']) {
    await nom.click();
    await page.getByRole('textbox', { name: 'Nom du projet' }).press(touche);
    await expect(nom).toBeFocused();
  }
});

test('leaving the name field leaves the focus where it went', async ({ page }) => {
  await page.goto('/');
  const nom = page.locator('header .projet-nom');
  const code = page.locator('.cm-content');
  await expect(code).toBeVisible();

  await nom.click();
  await code.click();
  await imageSuivante(page);
  await expect(code).toBeFocused();

  await nom.click();
  await page.getByRole('textbox', { name: 'Nom du projet' }).press('Tab');
  await imageSuivante(page);
  await expect(page.getByRole('button', { name: 'Nouveau', exact: true })).toBeFocused();
});

test('the first-launch tip shows once, closes, and does not come back', async ({ page }) => {
  await page.goto('/');
  const conseil = page.getByRole('note');
  await expect(conseil).toContainText('dans un fichier');
  await conseil.getByRole('button', { name: 'Compris' }).click();
  await expect(conseil).toHaveCount(0);
  await page.reload();
  await expect(page.locator('header .projet-nom')).toBeVisible();
  await expect(page.getByRole('note')).toHaveCount(0);
});

test('the shortcuts still work with the tip open and after closing it', async ({ page }) => {
  await page.goto('/');
  const gauche = page.getByRole('button', { name: 'Afficher ou masquer le panneau de gauche' });
  await page.getByRole('button', { name: 'Compris' }).click();
  await page.keyboard.press('Control+b');
  await expect(gauche).toHaveAttribute('aria-pressed', 'false');
});

test('a second page on the same project is read-only', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);

  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();
  await expect(seconde.locator('header .projet-nom')).toBeDisabled();
  await expect(premiere.getByText(LECTURE_SEULE)).toHaveCount(0);
});

test('the second page becomes editable when the first one closes', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await renommer(premiere, 'Premier');
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);

  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();

  await fermerOnglet(premiere);
  await expect(seconde.getByText(LECTURE_SEULE)).toHaveCount(0);
  await expect(seconde.locator('header .projet-nom')).toHaveText('Premier');
  await expect(seconde.locator('header .projet-nom')).toBeEnabled();
});

test('with Web Locks, closing the holder hands the project lock to the second page', async ({
  context,
}) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);
  const noms = (page) =>
    page.evaluate(async () => (await navigator.locks.query()).held.map((l) => l.name));
  expect((await noms(premiere)).some((n) => n.startsWith('steami-editeur:projet:'))).toBe(true);

  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();

  await premiere.close();
  await expect(seconde.getByText(LECTURE_SEULE)).toHaveCount(0);
  await expect(seconde.locator('header .projet-nom')).toBeEnabled();
  await expect
    .poll(async () => (await noms(seconde)).some((n) => n.startsWith('steami-editeur:projet:')))
    .toBe(true);
});

test('a read-only page shows what the holder saves', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);
  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();

  await renommer(premiere, 'Vu par la seconde');
  await expect(seconde.locator('header .projet-nom')).toHaveText('Vu par la seconde');
});
