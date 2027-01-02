// The step by step in the simulator, from the Analyseur logique tab.
import { expect, test } from '@playwright/test';
import { TEXTES_BUS as T } from '../src/textes/bus.fr.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { TEXTES_SIMULATEUR as SIMULATEUR } from '../src/textes/simulateur.fr.mjs';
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
const titre = (page, ...lignes) =>
  panneau(page).getByRole('heading', { name: T.echangesLignes(lignes), exact: true });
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
  await expect(panneau(page)).toContainText(T.aucunEchangeEtape);
  await avancer(page, 5);
  await expect(variable(page, 'n')).not.toContainText(T.changee);

  await avancer(page, 6);
  await expect(surlignee(page)).toHaveText('    n += 1');
  await expect(panneau(page)).toContainText('n += 1');
  await expect(variable(page, 'v')).toContainText(T.changee);
  await expect(panneau(page).getByRole('heading', { name: T.echangesLignes([5]) })).toBeVisible();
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
  await expect(panneau(page)).toContainText(T.aucunEchangeEtape);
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

// The program goes to its end: no order any more.
async function finDuPas(page, texte = T.finProgramme) {
  await expect(commandes(page)).toHaveCount(0, { timeout: 30_000 });
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(annonce(page)).toHaveText(texte);
}
const noms = (page) => panneau(page).getByRole('rowheader');
const FINIT = `from steami import Temperature
t = Temperature()
v = t.read()
`;

test('the end of the program: the result and the exchanges of its last line', async ({ page }) => {
  await lancer(page, { programme: FINIT });
  await avancer(page, 2, 3);
  await etape(page).click();
  await finDuPas(page);
  await expect(noms(page)).toHaveText(['t', 'v']);
  await expect(variable(page, 'v')).toContainText(T.changee);
  await expect(titre(page, 3)).toBeVisible();
  await liste(page).getByRole('option').first().click();
  await expect(panneau(page)).toContainText('Échange ');
  await expect(surlignee(page)).toHaveCount(0);
  // Until the next run.
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(panneau(page)).toHaveCount(0);
  await expect(vue(page).getByRole('option').first()).toBeVisible();
});

test('the end after « Continuer »: the final variables', async ({ page }) => {
  await lancer(page, { programme: 'n = 0\nfor i in range(5):\n    n += i\nfini = n\n' });
  await commande(page, T.continuer).click();
  await finDuPas(page);
  await expect(noms(page)).toHaveText(['n', 'i', 'fini']);
  await expect(variable(page, 'fini')).toContainText('10');
  await expect(panneau(page)).toContainText(T.aucunEchangeEtape);
});

test('the end after « Continuer »: the exchanges of the function that the last line called', async ({
  page,
}) => {
  const programme = APPELLE.replace(/v = [^]*/, 'v = lire()\n');
  await lancer(page, { programme });
  await commande(page, T.continuer).click();
  await finDuPas(page);
  await expect(variable(page, 'v')).toContainText(T.changee);
  await expect(titre(page, 4, 5)).toBeVisible();
  await expect(liste(page).getByRole('option')).toHaveCount(2);
});

test('the end after « Continuer »: no exchange of an older turn', async ({ page }) => {
  const lecture = 'i2c.readfrom_mem(0x76, 0xD0, 1)';
  const programme = `from machine import I2C\ni2c = I2C(1)\nfor n in range(5):\n    x = ${lecture} if n == 1 else n\n`;
  await lancer(page, { programme });
  await commande(page, T.continuer).click();
  await finDuPas(page);
  await expect(panneau(page)).toContainText(T.aucunEchangeEtape);
});

test('an error of the program: the console shows it, the view keeps what explains it', async ({
  page,
}) => {
  await lancer(page, { programme: 'a = 0\nb = 1 / a\n' });
  await commande(page, T.continuer).click();
  // The message comes first, as for any program.
  await expect(onglet(page, 'Console')).toHaveAttribute('aria-selected', 'true', {
    timeout: 30_000,
  });
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(annonce(page)).toHaveText(T.finErreur);
  await expect(variable(page, 'a')).toBeVisible();
});

test('an error of the program: said, with the variables that explain it', async ({ page }) => {
  await lancer(page, { programme: 'a = 0\nb = 1 / a\n' });
  await avancer(page, 2);
  await etape(page).click();
  await finDuPas(page, T.finErreur);
  await expect(noms(page)).toHaveText(['a']);
  await expect(titre(page, 2)).toBeVisible();
});

for (const [quoi, faire, retour] of [
  [
    'a change of main.py',
    async (page) => {
      await page.locator('.cm-content .cm-line').first().click();
      await page.keyboard.type(' ');
    },
    (page) => page.keyboard.press('Backspace'),
  ],
  [
    'the board as target',
    (page) => bouton(page, TEXTES.cibles.carte.nom).click(),
    (page) => bouton(page, TEXTES.cibles.simulateur.nom).click(),
  ],
  [
    'another project',
    (page) => bouton(page, TEXTES.nouveau).click(),
    async (page) => {
      await page
        .getByRole('group', { name: TEXTES.projetActions })
        .getByRole('button', { name: TEXTES.ouvrir })
        .click();
      const projets = page.getByRole('dialog', { name: TEXTES.ouvrirTitre });
      await projets.getByRole('listitem').last().getByRole('button').first().click();
      await expect(page.locator('.cm-content')).toContainText('a = 1');
    },
  ],
]) {
  test(`the end of the step by step stays until ${quoi}`, async ({ page }) => {
    await lancer(page, { programme: 'a = 1\nb = 2\n' });
    await commande(page, T.continuer).click();
    await finDuPas(page);
    await faire(page);
    await expect(panneau(page)).toHaveCount(0);
    // For good.
    await retour(page);
    await expect(onglet(page, TEXTES.ongletAnalyseur)).toBeVisible();
    await expect(panneau(page)).toHaveCount(0);
  });
}

test('nothing stays after « Arrêter »', async ({ page }) => {
  await lancer(page, { programme: 'a = 1\nb = 2\n' });
  await avancer(page, 2);
  await commande(page, TEXTES.arreter).click();
  await expect(panneau(page)).toHaveCount(0);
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
  const note = panneau(page).getByText(T.dansFonction);
  await expect(panneau(page)).not.toContainText(T.aucuneVariable);
  // Under the title, above the rows, and short.
  const n = await note.boundingBox();
  const nom = await panneau(page).getByRole('heading', { name: T.variables }).boundingBox();
  const table = await panneau(page).getByRole('table', { name: T.variables }).boundingBox();
  expect(nom.y + nom.height).toBeLessThanOrEqual(n.y);
  expect(n.y + n.height).toBeLessThanOrEqual(table.y);
  const interligne = await note.evaluate((e) => {
    const plage = document.createRange();
    plage.selectNodeContents(e);
    return new Set([...plage.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(interligne).toBeLessThanOrEqual(2);
});

for (const [largeur, hauteur] of [
  [1366, 768],
  [390, 844],
]) {
  test(`at ${largeur} px, in a function: its note stays over the rows that scroll`, async ({
    page,
  }) => {
    const debut = Array.from({ length: 8 }, (_, i) => `v${i} = ${i}`).join('\n');
    const programme = `def aire(cote):\n    carre = cote * cote\n    z = 1\n    return carre\n${debut}\nr = aire(4)\n`;
    await ouvrir(page, { programme, largeur, hauteur });
    await bouton(page, T.pasAPas).click();
    await arretAvant(page, 5);
    await avancer(page, 6, 7, 8, 9, 10, 11, 12, 13, 2, 3, 4);
    const note = panneau(page).getByText(T.dansFonction);
    // On a phone the row takes the place of the title.
    if (largeur > 600) await enVue(panneau(page).getByRole('heading', { name: T.variables }));
    await enVue(note);
    await enVue(variable(page, 'z'));
    // Not under the note.
    const [n, z] = [await note.boundingBox(), await variable(page, 'z').boundingBox()];
    expect(z.y).toBeGreaterThanOrEqual(n.y + n.height - 1);
    // What the line before has set is not there any more: what the note says.
    await expect(variable(page, 'carre')).toHaveCount(0);
    await page.locator('.pas-variables').evaluate((e) => (e.scrollTop = e.scrollHeight));
    await enVue(note);
  });
}

test('sys.exit() in a function: the end says what its variables are', async ({ page }) => {
  const programme = 'import sys\ndef f():\n    a = 2; sys.exit()\nn = 1\nf()\n';
  await lancer(page, { programme });
  await avancer(page, 4, 5, 3);
  await etape(page).click();
  await finDuPas(page);
  await expect(panneau(page).getByText(T.dansFonction)).toBeVisible();
});

test('on a phone, the exchanges of a step are told under many variables', async ({ page }) => {
  const debut = Array.from({ length: 8 }, (_, i) => `v${i} = ${i}`).join('\n');
  const programme = `from machine import I2C\ni2c = I2C(1)\n${debut}\nx = i2c.readfrom_mem(0x76, 0xD0, 1)\ny = 1\n`;
  await lancer(page, { programme, largeur: 390, hauteur: 844 });
  await expect(bouton(page, 'Compris')).toBeVisible();
  await avancer(page, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12);
  await verifierEnVue(titre(page, 11));
  await verifierEnVue(liste(page).getByRole('option').first());
  await enVue(variable(page, 'x'));
});

const APPELLE = `from machine import I2C
i2c = I2C(1)
def lire():
    i2c.readfrom_mem(0x76, 0xD0, 1)
    return i2c.readfrom_mem(0x76, 0xD0, 1)[0]
v = lire() + i2c.readfrom_mem(0x76, 0xD0, 1)[0]
a = 1
`;

test('the exchanges since the stop before, with their lines when there are several', async ({
  page,
}) => {
  await lancer(page, { programme: APPELLE });
  await avancer(page, 2, 6, 4, 5);
  await expect(titre(page, 4)).toBeVisible();
  await expect(liste(page)).not.toContainText('ligne');
  await avancer(page, 7);
  await expect(titre(page, 5, 6)).toHaveText('Échanges des lignes 5 et 6');
  const lignes = liste(page).getByRole('option');
  await expect(lignes).toHaveCount(2);
  await expect(lignes.nth(0)).toContainText(T.ligneEchange(5));
  await expect(lignes.nth(1)).toContainText(T.ligneEchange(6));
});

test('« Continuer » then « Mettre en pause »: one passage of the last line', async ({ page }) => {
  const programme = `from machine import I2C
from time import sleep_ms
i2c = I2C(1)
while True:
    i2c.readfrom_mem(0x76, 0xD0, 1); sleep_ms(400)
`;
  await lancer(page, { programme });
  await commande(page, T.continuer).click();
  await expect(commande(page, T.mettreEnPause)).toBeVisible();
  await page.waitForTimeout(1500);
  await commande(page, T.mettreEnPause).click();
  await expect(annonce(page)).toHaveText(/Prochaine ligne/);
  await expect(titre(page, 5)).toBeVisible();
  await expect(liste(page).getByRole('option')).toHaveCount(1);
  await expect(panneau(page).getByText(T.nombreEchanges(1))).toBeVisible();
});

for (const [largeur, hauteur, vues] of [
  [1366, 768, 3],
  [1280, 600, 2],
]) {
  test(`at ${largeur}x${hauteur}, an exchange chosen leaves lines of the list in view`, async ({
    page,
  }) => {
    await lancer(page, { largeur, hauteur });
    await expect(bouton(page, 'Compris')).toBeVisible();
    await avancer(page, 2, 3, 4, 5, 6);
    const lignes = liste(page).getByRole('option');
    await lignes.nth(1).click();
    await expect(panneau(page).locator('.echanges-titre')).toBeVisible();
    for (let i = 0; i < vues; i++) await enVue(lignes.nth(i));
    await enVue(panneau(page).locator('.echanges-titre'));
  });
}

const LONGUES = `from machine import I2C
i2c = I2C(1)
une_liste_des_mesures_de_la_matinee = ['${'a'.repeat(40)}', '${'b'.repeat(40)}']
x1 = x2 = x3 = x4 = x5 = '${'c'.repeat(60)}'
i2c.readfrom_mem(0x76, 0xD0, 1)
`;

test('on a phone, long variables do not push the exchanges of the end out', async ({ page }) => {
  await lancer(page, { programme: LONGUES, largeur: 390, hauteur: 844 });
  await expect(bouton(page, 'Compris')).toBeVisible();
  await commande(page, T.continuer).click();
  await finDuPas(page);
  await enVue(titre(page, 5));
  await enVue(liste(page).getByRole('option').first());
  // What it says comes in view too.
  await liste(page).getByRole('option').first().click();
  await enVue(titre(page, 5));
  await enVue(panneau(page).locator('.echanges-titre'));
});

test('on a phone, the variables take the room of the exchanges that are not there', async ({
  page,
}) => {
  const programme = 'c = 1\ns = 2\ni = 3\nmoy = 4\nv = 5\n';
  await lancer(page, { programme, largeur: 390, hauteur: 844 });
  await expect(bouton(page, 'Compris')).toBeVisible();
  await commande(page, T.continuer).click();
  await finDuPas(page);
  for (const nom of ['c', 's']) await enVue(variable(page, nom));
  // Part of the next one: the others are a scroll away.
  await expect(variable(page, 'i')).toBeInViewport();
  await enVue(panneau(page).getByText(T.aucunEchangeEtape));
});

test('on a small laptop screen, the lines say who talks to whom beside the detail', async ({
  page,
}) => {
  const programme = APPELLE.replace('i2c = I2C(1)', 'i2c = I2C(1); capteur_salle = 21.5');
  await lancer(page, { programme, largeur: 1280, hauteur: 600 });
  await avancer(page, 2, 6, 4, 5, 7);
  await expect(titre(page, 5, 6)).toBeVisible();
  const lignes = liste(page).getByRole('option');
  await lignes.first().click();
  await expect(panneau(page).locator('.echanges-titre')).toBeVisible();
  for (const acteurs of await lignes.locator('.echanges-acteurs').all()) {
    expect(await acteurs.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  }
  // A name of that length holds on one line.
  const nom = panneau(page).getByRole('rowheader', { name: 'capteur_salle' }).locator('code');
  expect((await nom.boundingBox()).height).toBeLessThan(24);
});

test('two variables that have just changed are both in view when they can be', async ({ page }) => {
  const noms = Array.from({ length: 24 }, (_, i) => `v${i}`).join(' = ');
  await lancer(page, { programme: `${noms} = 0\nv19 = 1; v21 = 2\npass\n` });
  await avancer(page, 2, 3);
  await enVue(variable(page, 'v19'));
  await enVue(variable(page, 'v21'));
});

test('a variable that has just changed is shown among many', async ({ page }) => {
  const nom = Array.from({ length: 40 }, (_, i) => `v${i}`).join(' = ');
  await lancer(page, { programme: `${nom} = 0\nv35 = 7\nx = 1\n` });
  await avancer(page, 2);
  await expect(variable(page, 'v35')).toHaveCount(0);
  await avancer(page, 3);
  await expect(variable(page, 'v35')).toContainText(T.changee);
  await enVue(variable(page, 'v35'));
  await expect(panneau(page)).toContainText(T.autresVariables(10));
});

// The buttons of the drawn board while the program is stopped.
const BOUTONS = `from steami import Buttons
b = Buttons()
n = 0
while True:
    if b.is_pressed("A"):
        n += 1
`;
const carte = (page) => page.getByRole('group', { name: SIMULATEUR.simulateurCarte });
const deCarte = (page, nom) =>
  carte(page).getByRole('button', { name: SIMULATEUR.simulateurBoutons[nom], exact: true });
const consigne = (page) => page.getByText(SIMULATEUR.simulateurArretBouton);
const relachee = async (page, nom) => {
  await expect(deCarte(page, nom)).not.toHaveAttribute('data-tenu');
};

test('at a stop, a click holds a button until the program has counted it', async ({ page }) => {
  await ouvrir(page, { programme: BOUTONS });
  await expect(consigne(page)).toBeHidden();
  await expect(deCarte(page, 'A')).not.toHaveAttribute('aria-pressed');
  await bouton(page, T.pasAPas).click();
  await arretAvant(page, 1);
  await expect(consigne(page)).toBeVisible();
  await avancer(page, 2, 3, 4, 5);
  await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'false');
  await deCarte(page, 'A').click();
  await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'true');
  await expect(deCarte(page, 'B')).toHaveAttribute('aria-pressed', 'false');
  // Held through the steps, whatever the mouse does.
  await avancer(page, 6, 4);
  await expect(variable(page, 'n')).toContainText('1');
  await expect(variable(page, 'n')).toContainText(T.changee);
  await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'true');
  await deCarte(page, 'A').click();
  await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'false');
  await relachee(page, 'A');
  // The next turn does not count it.
  await avancer(page, 5, 4);
  await expect(variable(page, 'n')).toContainText('1');
});

test('at the keyboard: a key of the board holds a button, and again releases it', async ({
  page,
}) => {
  await lancer(page, { programme: BOUTONS });
  await avancer(page, 2, 3, 4, 5);
  await carte(page).focus();
  await expect(carte(page)).toHaveAccessibleDescription(
    new RegExp(SIMULATEUR.simulateurArretBouton),
  );
  await page.keyboard.press('a');
  await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'true');
  await avancer(page, 6);
  await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'true');
  await carte(page).focus();
  await page.keyboard.press('a');
  await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'false');
  // On the button itself.
  await deCarte(page, 'B').focus();
  await page.keyboard.press('Enter');
  await expect(deCarte(page, 'B')).toHaveAttribute('aria-pressed', 'true');
});

for (const [quoi, finir] of [
  ['« Arrêter »', (page) => commande(page, TEXTES.arreter).click()],
  ['the end of the program', (page) => commande(page, T.continuer).click()],
]) {
  test(`${quoi} releases a held button, and the sentence goes`, async ({ page }) => {
    await lancer(page, { programme: 'a = 1\nb = 2\n' });
    await deCarte(page, 'A').click();
    await expect(deCarte(page, 'A')).toHaveAttribute('aria-pressed', 'true');
    await finir(page);
    await expect(commandes(page)).toHaveCount(0, { timeout: 30_000 });
    await relachee(page, 'A');
    await expect(deCarte(page, 'A')).not.toHaveAttribute('aria-pressed');
    await expect(consigne(page)).toBeHidden();
    await expect(carte(page)).not.toHaveAccessibleDescription(
      new RegExp(SIMULATEUR.simulateurArretBouton),
    );
  });
}

for (const [largeur, hauteur] of [
  [1366, 768],
  [1280, 600],
  [390, 844],
]) {
  test(`at ${largeur}x${hauteur}, the sentences cover no button of the board`, async ({ page }) => {
    await lancer(page, { largeur, hauteur });
    if (largeur < 600) await onglet(page, 'Simulateur').click();
    await expect(consigne(page)).toBeVisible();
    const boutons = carte(page).getByRole('button');
    await expect(boutons.first()).toBeVisible();
    // The keys of the board too, told while it has the focus.
    await carte(page).focus();
    const clavier = page.getByText(SIMULATEUR.simulateurClavier);
    await expect(clavier).toBeVisible();
    const boites = [await consigne(page).boundingBox(), await clavier.boundingBox()];
    for (const boite of boites)
      for (const b of await boutons.all()) {
        const autre = await b.boundingBox();
        const separees =
          autre.y >= boite.y + boite.height ||
          autre.y + autre.height <= boite.y ||
          autre.x >= boite.x + boite.width ||
          autre.x + autre.width <= boite.x;
        expect(separees, await b.getAttribute('aria-label')).toBe(true);
      }
  });
}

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
