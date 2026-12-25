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

// The row lies inside all the boxes that cut it, without any scrolling by the test.
const enVue = (cible) => expect(cible).toBeInViewport({ ratio: 0.95 });

for (const [largeur, hauteur] of [
  [1366, 768],
  [390, 844],
]) {
  test(`at ${largeur} px: the variable that has just changed is in view`, async ({ page }) => {
    const debut = 'a = 1\nb = 2\nc = 3\nd = 4\ne = 5\nf = 6\ng = 7\nh = 8\nscore = 0\n';
    await lancer(page, {
      programme: `${debut}while True:\n    score += 5\n    a = 2\n`,
      largeur,
      hauteur,
    });
    await avancer(page, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12);
    await expect(variable(page, 'score')).toContainText(T.changee);
    await enVue(variable(page, 'score'));
    await enVue(etape(page));
    // Back to the first one.
    await avancer(page, 10, 11);
    await avancer(page, 12);
    await enVue(variable(page, 'score'));
  });
}

test('another project on screen: said, and nothing is highlighted', async ({ page }) => {
  await lancer(page);
  await avancer(page, 2);
  await bouton(page, TEXTES.nouveau).click();
  await expect(panneau(page)).toContainText(T.programmeChange);
  await expect(surlignee(page)).toHaveCount(0);
});

test('after the last line, the variables from before it stay', async ({ page }) => {
  await lancer(page, { programme: 'a = 2\nb = 3\nc = a * b\n' });
  await avancer(page, 2, 3);
  await etape(page).click();
  await expect(commandes(page)).toHaveCount(0, { timeout: 30_000 });
  const reste = page.locator('.pas-reste');
  await expect(reste).toContainText(T.variablesAvant(3));
  await expect(reste.getByRole('rowheader')).toHaveText(['a', 'b']);
  // Until the next run.
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(reste).toHaveCount(0);
});

test('after an error, the variables that explain it stay, until a change', async ({ page }) => {
  await lancer(page, { programme: 'a = 0\nb = 1 / a\n' });
  await avancer(page, 2);
  await etape(page).click();
  await expect(commandes(page)).toHaveCount(0, { timeout: 30_000 });
  await onglet(page, TEXTES.ongletAnalyseur).click();
  const reste = page.locator('.pas-reste');
  await expect(reste).toContainText(T.variablesAvant(2));
  await expect(reste.getByRole('rowheader')).toHaveText(['a']);
  await page.locator('.cm-content .cm-line').first().click();
  await page.keyboard.type(' ');
  await expect(reste).toHaveCount(0);
});

test('nothing stays after « Arrêter », nor after the end of « Continuer »', async ({ page }) => {
  await lancer(page, { programme: 'a = 1\nb = 2\n' });
  await avancer(page, 2);
  await commande(page, TEXTES.arreter).click();
  await expect(page.locator('.pas-reste')).toHaveCount(0);
  await bouton(page, T.pasAPas).click();
  await arretAvant(page, 1);
  await avancer(page, 2);
  await commande(page, T.continuer).click();
  await expect(commandes(page)).toHaveCount(0, { timeout: 30_000 });
  await expect(page.locator('.pas-reste')).toHaveCount(0);
});

test('inside a function, the view says which variables it does not show', async ({ page }) => {
  const programme = `def aire(cote):
    carre = cote * cote
    return carre
r = aire(4)
`;
  await ouvrir(page, { programme });
  await bouton(page, T.pasAPas).click();
  // The def has no stop of its own.
  await arretAvant(page, 4);
  await expect(panneau(page)).not.toContainText(T.dansFonction);
  await avancer(page, 2);
  await expect(panneau(page)).toContainText(T.dansFonction);
  await expect(panneau(page)).not.toContainText(T.aucuneVariable);
});

test('exchanges made in a function are not said to be missing', async ({ page }) => {
  const programme = `from steami import Temperature
t = Temperature()
def lire():
    return t.read()
v = lire()
a = 1
`;
  await lancer(page, { programme });
  await avancer(page, 2, 5, 4, 6);
  await expect(panneau(page)).toContainText(T.echangesAilleurs);
  await expect(panneau(page)).not.toContainText(T.aucunEchangeLigne(5));
});

test('on a laptop screen, the exchanges of the line are counted and read from the first', async ({
  page,
}) => {
  await lancer(page, { hauteur: 768 });
  await avancer(page, 2, 3, 4, 5, 6);
  await expect(panneau(page).getByText(/^\d+ échanges$/)).toBeVisible();
  const lignes = liste(page).getByRole('option');
  await enVue(lignes.nth(0));
  await enVue(lignes.nth(1));
  await enVue(lignes.nth(2));
});

test('long names leave room to the values', async ({ page }) => {
  const programme = `temperature_maximale_de_la_journee = 21.5
une_liste_des_mesures_de_la_matinee_entiere_du_lundi = [1, 2, 3, 4]
x = 0
`;
  await lancer(page, { programme });
  await avancer(page, 2, 3);
  const valeur = variable(page, 'temperature_maximale_de_la_journee').getByRole('cell');
  const boite = await valeur.locator('code').boundingBox();
  expect(boite.height).toBeLessThan(24);
});

test('the orders look like the other buttons of the page', async ({ page }) => {
  await lancer(page);
  for (const b of [
    bouton(page, T.pasAPas),
    commande(page, T.continuer),
    commande(page, TEXTES.arreter),
  ]) {
    await expect(b).toHaveClass(/bouton-bordure/);
  }
});

test('« Mettre en pause » during a sleep says that it was heard', async ({ page }) => {
  const programme = 'from time import sleep\nwhile True:\n    sleep(4)\n';
  await lancer(page, { programme });
  await commande(page, T.continuer).click();
  await expect(annonce(page)).toHaveText(T.programmeAvance);
  await commande(page, T.mettreEnPause).click();
  await expect(annonce(page)).toHaveText(T.pauseDemandee);
  await expect(commande(page, T.mettreEnPause)).toHaveAttribute('aria-disabled', 'true');
  await expect(annonce(page)).toHaveText(/Prochaine ligne/, { timeout: 15_000 });
  await expect(commande(page, T.continuer)).not.toHaveAttribute('aria-disabled', 'true');
});

test('« Continuer » clicked just after a step is not lost', async ({ page }) => {
  const programme = 'from time import sleep\nwhile True:\n    sleep(0.25)\n';
  await lancer(page, { programme });
  await avancer(page, 2, 3);
  await etape(page).click();
  await commande(page, T.continuer).click();
  await expect(commande(page, T.mettreEnPause)).toBeVisible();
  await page.waitForTimeout(1000);
  await expect(commande(page, T.mettreEnPause)).toBeVisible();
});

test('the variables are not read out at each step', async ({ page }) => {
  await lancer(page, { programme: 'a = 1\nb = 2\n' });
  await avancer(page, 2);
  const boite = page.locator('.pas-variables');
  await expect(boite).toBeVisible();
  expect(await boite.evaluate((e) => e.closest('[role="status"], [aria-live]'))).toBeNull();
  await expect(boite.locator('[role="status"], [aria-live]')).toHaveCount(0);
});

test('a refusal goes away with a change of main.py', async ({ page }) => {
  await ouvrir(page, { programme: 'if x\n' });
  await bouton(page, T.pasAPas).click();
  await expect(annonce(page)).toHaveText(T.pasRefus.marques);
  await page.locator('.cm-content .cm-line').first().click();
  await page.keyboard.press('End');
  await page.keyboard.type(':');
  await expect(page.locator('.pas-tete p')).toHaveText('');
});

test('« Réessayer » runs step by step again', async ({ page, browserName }) => {
  // WebKit does not show page.route the requests of a page with a service worker.
  test.skip(browserName === 'webkit');
  let coupe = true;
  await page.route('**/simulateur/micropython.wasm', (route) =>
    coupe ? route.abort() : route.continue(),
  );
  await ouvrir(page, { programme: 'a = 1\n' });
  await bouton(page, T.pasAPas).click();
  const reessayer = bouton(page, TEXTES.reessayer);
  await expect(reessayer).toBeVisible({ timeout: 30_000 });
  coupe = false;
  await reessayer.click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await arretAvant(page, 1);
});

test('a « Continuer » kept for a stop that never comes is not given to the next run', async ({
  page,
}) => {
  const programme = 'from time import sleep\nsleep(0.25)\n';
  await lancer(page, { programme });
  await avancer(page, 2);
  await etape(page).click();
  await commande(page, T.continuer).click();
  await expect(commandes(page)).toHaveCount(0, { timeout: 30_000 });
  await bouton(page, T.pasAPas).click();
  await arretAvant(page, 1);
  await page.waitForTimeout(1000);
  await arretAvant(page, 1);
});
