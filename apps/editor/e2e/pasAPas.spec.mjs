// The step by step in the simulator, from the Analyseur logique tab.
import { expect, test } from '@playwright/test';
import { TEXTES_BUS as T } from '../src/textes/bus.fr.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { remplir, verifierEnVue } from './navigateurs.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);

const PROGRAMME = `from steami import Temperature
t = Temperature()
n = 0
while True:
    v = t.read()
    n += 1
    print(v)
`;
const ENDORMI = `from time import sleep
n = 0
while True:
    n += 1
    sleep(0.1)
`;

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const vue = (page) => page.locator('.observation-vue');
const panneau = (page) => page.locator('.pas');
const commandes = (page) => page.locator('.pas-commandes');
const commande = (page, name) => commandes(page).getByRole('button', { name, exact: true });
const etape = (page) => commande(page, T.etapeSuivante);
const surlignee = (page) => page.locator('.cm-ligne-pas');
const variable = (page, nom) =>
  panneau(page)
    .getByRole('row')
    .filter({
      has: page.getByRole('rowheader', { name: nom, exact: true }),
    });
const liste = (page) => panneau(page).getByRole('listbox', { name: T.liste });
const annonce = (page) => panneau(page).getByRole('status').first();

async function ouvrir(page, { programme = PROGRAMME, largeur = 1366, hauteur = 800 } = {}) {
  await installerFausseCarte(page);
  await page.setViewportSize({ width: largeur, height: hauteur });
  await page.goto('/');
  await expect(onglet(page, 'main.py')).toBeVisible();
  await remplir(page, programme);
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
}

// The stop before the line: the next order may be given.
async function arretAvant(page, ligne) {
  await expect(annonce(page)).toHaveText(T.prochaineLigne(ligne), { timeout: 30_000 });
  await expect(etape(page)).not.toHaveAttribute('aria-disabled', 'true');
}

async function lancer(page, options) {
  await ouvrir(page, options);
  await bouton(page, T.pasAPas).click();
  await arretAvant(page, 1);
}

async function avancer(page, ...lignes) {
  for (const ligne of lignes) {
    await etape(page).click();
    await arretAvant(page, ligne);
  }
}

async function nouveauFichier(page, nom) {
  await bouton(page, TEXTES.ajouterFichier).click();
  const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
  await champ.fill(nom);
  await expect(champ).toHaveValue(nom);
  await champ.press('Enter');
  await expect(onglet(page, nom)).toHaveAttribute('aria-selected', 'true');
}

test('the button is there for the simulator only', async ({ page }) => {
  await ouvrir(page);
  await expect(bouton(page, T.pasAPas)).toBeEnabled();
  await expect(commandes(page)).toHaveCount(0);
  await expect(surlignee(page)).toHaveCount(0);
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(bouton(page, T.pasAPas)).toHaveCount(0);
});

test('line by line: the next line, the variables, the exchanges of the line', async ({ page }) => {
  await lancer(page);
  await expect(surlignee(page)).toHaveText('from steami import Temperature');
  // Nothing has run: nothing is said of the exchanges.
  await expect(panneau(page)).not.toContainText('I²C');
  await expect(panneau(page)).toContainText(T.aucuneVariable);

  await avancer(page, 2, 3);
  await avancer(page, 4);
  await expect(variable(page, 'n')).toContainText('0');
  await expect(variable(page, 'n')).toContainText(T.changee);
  await expect(panneau(page)).toContainText(T.aucunEchangeLigne(3));
  await avancer(page, 5);
  await expect(variable(page, 'n')).not.toContainText(T.changee);

  await avancer(page, 6);
  await expect(surlignee(page)).toHaveText('    n += 1');
  await expect(panneau(page)).toContainText('n += 1');
  await expect(variable(page, 'v')).toContainText(T.changee);
  await expect(panneau(page).getByRole('heading', { name: T.echangesLigne(5) })).toBeVisible();
  // An exchange of the line opens as in the list of a run.
  await liste(page)
    .getByRole('option')
    .filter({ hasText: 'BME280 → carte' })
    .filter({ hasText: '8 octets' })
    .click();
  await expect(panneau(page)).toContainText('La carte lit');

  await avancer(page, 7);
  await expect(variable(page, 'n')).toContainText('1');
  await expect(variable(page, 'n')).toContainText(T.changee);
  await expect(panneau(page)).toContainText(T.aucunEchangeLigne(6));
  await expect(liste(page)).toHaveCount(0);
});

test('« Étape suivante » at the keyboard keeps the focus, and a held key is one step', async ({
  page,
}) => {
  await lancer(page);
  await etape(page).focus();
  for (const ligne of [2, 3, 4]) {
    await page.keyboard.press('Enter');
    await arretAvant(page, ligne);
    await expect(etape(page)).toBeFocused();
  }
  await page.keyboard.press('Space');
  await arretAvant(page, 5);
  await expect(etape(page)).toBeFocused();

  // Held: the key repeats.
  await page.keyboard.down('Enter');
  await arretAvant(page, 6);
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await page.waitForTimeout(500);
  await arretAvant(page, 6);
  await page.keyboard.press('Enter');
  await arretAvant(page, 7);
});

test('« Continuer » then « Mettre en pause »: the buttons do not move', async ({ page }) => {
  await lancer(page, { programme: ENDORMI });
  await avancer(page, 2, 3, 4);
  const places = () =>
    commandes(page)
      .getByRole('button')
      .evaluateAll((boutons) =>
        boutons.map((b) => JSON.stringify(b.getBoundingClientRect().toJSON())),
      );
  const avant = await places();
  await commande(page, T.continuer).click();
  await expect(annonce(page)).toHaveText(T.programmeAvance);
  await expect(etape(page)).toHaveAttribute('aria-disabled', 'true');
  await expect(commande(page, T.mettreEnPause)).toBeVisible();
  expect(await places()).toEqual(avant);
  await commande(page, T.mettreEnPause).click();
  await expect(annonce(page)).toHaveText(/Prochaine ligne/);
  await expect(commande(page, T.continuer)).toBeVisible();
  await expect(etape(page)).not.toHaveAttribute('aria-disabled', 'true');
  expect(await places()).toEqual(avant);
});

test('a change of main.py takes the highlight away, for the whole run', async ({ page }) => {
  await lancer(page);
  await avancer(page, 2);
  await expect(panneau(page)).not.toContainText(T.programmeChange);
  await page.locator('.cm-content .cm-line').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(' ');
  await expect(surlignee(page)).toHaveCount(0);
  await expect(panneau(page)).toContainText(T.programmeChange);
  // Undone: the run does not take it back.
  await page.keyboard.press('Backspace');
  await expect(panneau(page)).toContainText(T.programmeChange);
  await avancer(page, 3);
  await expect(surlignee(page)).toHaveCount(0);
  await expect(panneau(page)).toContainText(T.programmeChange);
  // The next run starts again.
  await bouton(page, T.pasAPas).click();
  await arretAvant(page, 1);
  await expect(surlignee(page)).toHaveCount(1);
  await expect(panneau(page)).not.toContainText(T.programmeChange);
});

test('another file on screen: nothing is highlighted there, and it stays', async ({ page }) => {
  await lancer(page);
  await avancer(page, 2);
  await nouveauFichier(page, 'outils.py');
  await expect(surlignee(page)).toHaveCount(0);
  await avancer(page, 3);
  await expect(onglet(page, 'outils.py')).toHaveAttribute('aria-selected', 'true');
  await expect(surlignee(page)).toHaveCount(0);
  await onglet(page, 'main.py').click();
  await expect(surlignee(page)).toHaveText('n = 0');
});

// Choosing the board stops the program of the simulator (miroir.mjs).
test('the board as target during a stop: nothing of the step by step', async ({ page }) => {
  await lancer(page);
  await avancer(page, 2);
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(commandes(page)).toHaveCount(0);
  await expect(surlignee(page)).toHaveCount(0);
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await expect(commandes(page)).toHaveCount(0);
  await expect(surlignee(page)).toHaveCount(0);
});

test('« Arrêter » and the end of the program take the step by step away', async ({ page }) => {
  await lancer(page, { programme: 'a = 1\nb = 2\n' });
  await commande(page, TEXTES.arreter).click();
  await expect(commandes(page)).toHaveCount(0);
  await expect(surlignee(page)).toHaveCount(0);
  await expect(bouton(page, T.pasAPas)).toBeFocused();

  await page.keyboard.press('Enter');
  await arretAvant(page, 1);
  await etape(page).focus();
  await page.keyboard.press('Enter');
  await arretAvant(page, 2);
  await page.keyboard.press('Enter');
  await expect(commandes(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(surlignee(page)).toHaveCount(0);
  // The focus does not fall out of the application.
  await expect(bouton(page, T.pasAPas)).toBeFocused();
});

test('without a step by step, the view is as before', async ({ page }) => {
  await ouvrir(page);
  const absent = page.locator('.pas-absent');
  expect((await absent.boundingBox()).height).toBe(0);
  await bouton(page, T.pasAPas).click();
  await arretAvant(page, 1);
  await commande(page, T.continuer).click();
  await expect(commande(page, T.mettreEnPause)).toBeVisible();
  await commande(page, TEXTES.arreter).click();
  expect((await absent.boundingBox()).height).toBe(0);
  // Its exchanges are listed, none as those of an observed line.
  const lignes = vue(page).getByRole('option');
  await expect(lignes.first()).toBeVisible();
  await expect(vue(page).locator('[data-observee]')).toHaveCount(0);
});

test('more variables than shown are counted', async ({ page }) => {
  const noms = Array.from({ length: 42 }, (_, i) => `v${i} = ${i}`).join('\n');
  await lancer(page, { programme: `${noms}\nwhile True:\n    pass\n` });
  await commande(page, T.continuer).click();
  await expect(commande(page, T.mettreEnPause)).toBeVisible();
  await page.waitForTimeout(1000);
  await commande(page, T.mettreEnPause).click();
  await expect(panneau(page)).toContainText(T.autresVariables(12), { timeout: 10_000 });
  await expect(panneau(page).getByRole('row')).toHaveCount(30);
});

for (const [quoi, programme, texte] of [
  ['a syntax error', 'x = 1\nif x\n    pass\n', T.pasRefus.marques],
  ['nothing to run', '# rien\n', T.pasRefus.marques],
]) {
  test(`refused: ${quoi}`, async ({ page }) => {
    await ouvrir(page, { programme });
    await bouton(page, T.pasAPas).click();
    await expect(annonce(page)).toHaveText(texte);
    await expect(commandes(page)).toHaveCount(0);
    await expect(surlignee(page)).toHaveCount(0);
  });
}

test('a project that uses the name of the mark cannot be run step by step', async ({ page }) => {
  await ouvrir(page, { programme: '_steami_pt = 1\n' });
  await expect(bouton(page, T.pasAPas)).toBeDisabled();
  await expect(bouton(page, T.pasAPas)).toHaveAccessibleDescription(T.problemes.nom());
});

test('the editor scrolls to the next line', async ({ page }) => {
  const programme = `${'a = 1\n'.repeat(2)}def f():\n${'    pass\n'.repeat(60)}f()\n`;
  await lancer(page, { programme });
  await page.locator('.cm-scroller').evaluate((e) => (e.scrollTop = e.scrollHeight));
  await avancer(page, 2);
  await verifierEnVue(surlignee(page));
});

for (const [largeur, hauteur] of [
  [390, 844],
  [1366, 768],
]) {
  test(`at ${largeur} px: the buttons are in view, without horizontal scrolling`, async ({
    page,
  }) => {
    await lancer(page, { largeur, hauteur });
    await avancer(page, 2, 3, 4, 5, 6);
    await verifierEnVue(etape(page));
    await verifierEnVue(commande(page, TEXTES.arreter));
    const deborde = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(deborde).toBeLessThanOrEqual(0);
    for (const bloc of [vue(page), page.locator('.pas-corps')]) {
      expect(await bloc.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    }
  });
}
