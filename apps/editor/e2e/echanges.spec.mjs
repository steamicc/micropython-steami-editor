// The I²C view of the Analyseur logique tab: the exchanges of the program in the simulator.
import { expect, test } from '@playwright/test';
import { TEXTES_BUS } from '../src/textes/bus.fr.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { remplir, verifierEnVue } from './navigateurs.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);

const MESURES = `from steami import Temperature
from time import sleep
capteur = Temperature()
while True:
    capteur.read()
    sleep(1)
`;

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const liste = (page) => page.getByRole('listbox', { name: TEXTES_BUS.liste });
const lignes = (page) => liste(page).getByRole('option');
const choisie = (page) => liste(page).getByRole('option', { selected: true });
const mesure = (page) =>
  lignes(page).filter({ hasText: 'BME280 → carte' }).filter({ hasText: '8 octets' });
const vue = (page) => page.locator('.echanges');
const phrase = (page) => page.locator('.echanges-phrase');
const S = TEXTES_BUS.signal;
const cases = (page) => page.getByRole('listbox', { name: S.octets }).getByRole('option');
const caseChoisie = (page) =>
  page.getByRole('listbox', { name: S.octets }).getByRole('option', { selected: true });
const marques = (page) => page.locator('.signal-choix');

async function ouvrir(page, { programme, largeur = 1440 } = {}) {
  await page.setViewportSize({ width: largeur, height: 900 });
  await page.goto('/');
  await expect(onglet(page, 'main.py')).toBeVisible();
  if (programme) await remplir(page, programme);
  await onglet(page, TEXTES.ongletAnalyseur).click();
}

async function essayer(page) {
  await bouton(page, TEXTES.essayer).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
}

test('the tab opens on I²C, then shows the exchanges of the program', async ({ page }) => {
  await ouvrir(page, { programme: MESURES });
  await expect(bouton(page, TEXTES_BUS.vueEchanges)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(TEXTES_BUS.vide)).toBeVisible();
  await expect(liste(page)).toHaveCount(0);
  await essayer(page);
  await expect(mesure(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(TEXTES_BUS.vide)).toHaveCount(0);
  await expect(page.getByText(TEXTES_BUS.simule)).toBeVisible();
  await expect(page.getByText(TEXTES_BUS.choisir)).toBeVisible();

  await mesure(page).first().click();
  await expect(choisie(page)).toHaveCount(1);
  await expect(vue(page)).toContainText(
    'La carte lit 8 octets dans le BME280 (0x76) : les mesures : pression, température, humidité (registre 0xF7).',
  );
  await expect(vue(page)).toContainText(TEXTES_BUS.finDeLecture);
  // D, the address to write, the register, D, the address to read, 8 bytes, A.
  await expect(cases(page)).toHaveCount(14);
  await expect(cases(page).nth(1)).toContainText('0x76 É');
  await expect(cases(page).nth(1)).toContainText('0xEC');
  await expect(cases(page).nth(4)).toContainText('0xED');
  await expect(vue(page)).toContainText(S.legendeAdresse);
  await expect(page.getByText(S.schema, { exact: true })).toBeVisible();
  await expect(page.getByRole('img', { name: S.traceSchema })).toBeVisible();

  await cases(page).nth(2).click();
  await expect(caseChoisie(page)).toContainText('0xF7');
  await expect(marques(page)).toHaveCount(2);
  await expect(page.locator('.signal-bits button')).toHaveText([
    '1',
    '1',
    '1',
    '1',
    '0',
    '1',
    '1',
    '1',
    '0',
  ]);
  // Nothing is measured: no time, no frequency.
  for (const unite of ['µs', 'ms', 'Hz']) await expect(vue(page)).not.toContainText(unite);
});

test('narrow: a byte chosen again comes back into view', async ({ page }) => {
  await ouvrir(page, { programme: `from steami import Temperature\nTemperature().read()\n` });
  await essayer(page);
  await expect(mesure(page).first()).toBeVisible({ timeout: 30_000 });
  await mesure(page).first().click();
  await page.setViewportSize({ width: 390, height: 844 });
  const rangee = page.getByRole('listbox', { name: S.octets });
  const recul = () => rangee.evaluate((e) => e.scrollLeft);
  await rangee.focus();
  await page.keyboard.press('End');
  await expect.poll(recul).toBeGreaterThan(50);
  await rangee.evaluate((e) => (e.scrollLeft = 0));
  await page.keyboard.press('End');
  await expect.poll(recul).toBeGreaterThan(50);
});

test('the exchanges before an endless computation are shown', async ({ page }) => {
  const programme = `from steami import Temperature
Temperature().read()
while True:
    pass
`;
  await ouvrir(page, { programme });
  await essayer(page);
  await expect(mesure(page).first()).toBeVisible({ timeout: 30_000 });
});

test('the arrows choose an exchange, which stays chosen while the list grows', async ({ page }) => {
  await ouvrir(page, { programme: MESURES });
  await essayer(page);
  await expect(mesure(page).first()).toBeVisible({ timeout: 30_000 });
  await liste(page).focus();
  await page.keyboard.press('ArrowUp');
  await expect(choisie(page)).toHaveCount(1);
  const dernier = await choisie(page).getAttribute('id');
  await page.keyboard.press('ArrowUp');
  await expect(choisie(page)).not.toHaveAttribute('id', dernier);
  await page.keyboard.press('ArrowDown');
  await expect(choisie(page)).toHaveAttribute('id', dernier);
  await expect(liste(page)).toHaveAttribute('aria-activedescendant', dernier);

  // A line that another one follows: its « × n » cannot grow any more.
  await page.keyboard.press('ArrowUp');
  await expect(choisie(page)).not.toHaveAttribute('id', dernier);
  const gardee = await choisie(page).getAttribute('id');
  const texte = await choisie(page).textContent();
  const combien = await lignes(page).count();
  await expect.poll(() => lignes(page).count(), { timeout: 10_000 }).toBeGreaterThan(combien);
  await expect(choisie(page)).toHaveAttribute('id', gardee);
  await expect(choisie(page)).toHaveText(texte);
  await expect(choisie(page)).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(choisie(page)).toHaveCount(0);
  // Nothing chosen: the list follows its end.
  await expect(lignes(page).last()).toBeInViewport();
});

test('an endless program that reads without a pause: 500 lines at most', async ({ page }) => {
  await ouvrir(page, {
    programme: `from steami import Steami
bus = Steami.i2c()
while True:
    bus.readfrom_mem(0x76, 0xD0, 1)
    bus.readfrom_mem(0x20, 0x09, 1)
`,
  });
  await essayer(page);
  await expect(lignes(page)).toHaveCount(500, { timeout: 30_000 });
  // The older ones are forgotten, and the numbers go on.
  await expect
    .poll(async () => parseInt(await lignes(page).first().textContent(), 10))
    .toBeGreaterThan(2000);
  await expect(lignes(page)).toHaveCount(500);
  await bouton(page, TEXTES.arreter).click();
  await expect(page.getByText(TEXTES.simulateurFins.arret)).toBeVisible();
});

test('« Réglage libre » shows the analyser, and the choice is kept', async ({ page }) => {
  await ouvrir(page);
  await expect(page.getByText(TEXTES.analyseurSimuleVideTexte)).toHaveCount(0);
  await bouton(page, TEXTES_BUS.vueLibre).click();
  await expect(page.getByText(TEXTES.analyseurSimuleVideTexte)).toBeVisible();
  await onglet(page, TEXTES.ongletConsole).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(page.getByText(TEXTES.analyseurSimuleVideTexte)).toBeVisible();
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await expect(page.getByText(TEXTES_BUS.vide)).toBeVisible();
});

test('with the board as target, the same two views', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(page.getByText(TEXTES_BUS.observerAide)).toBeVisible();
  await expect(page.getByText(TEXTES_BUS.simule)).toHaveCount(0);
  await bouton(page, TEXTES_BUS.vueLibre).click();
  await expect(page.getByText(TEXTES.analyseurVideTexte)).toBeVisible();
});

// Two readings in turn, so that the lines are not gathered in one.
const lectures = (attente) => `from steami import Steami
from time import sleep
bus = Steami.i2c()
while True:
    bus.readfrom_mem(0x76, 0xD0, 1)
    bus.readfrom_mem(0x20, 0x09, 1)
${attente}`;

const premierNumero = async (page) => parseInt(await lignes(page).first().textContent(), 10);

// Chooses the first line of a loop without a pause: it has ended. The last one may still be open,
// when the engine was held up; it is given up at once if more than 500 exchanges hide its end.
const choisirUnFini = async (page) => {
  await liste(page).focus();
  await page.keyboard.press('Home');
};

test('the detail of the chosen exchange stays once its line is forgotten', async ({ page }) => {
  await ouvrir(page, { programme: lectures('') });
  await essayer(page);
  await expect(lignes(page)).toHaveCount(500, { timeout: 30_000 });
  await choisirUnFini(page);
  const phrase = page.locator('.echanges-phrase');
  await expect(phrase).toBeVisible();
  const lue = await phrase.textContent();
  // Far more than 500 exchanges later.
  const avant = await premierNumero(page);
  await expect.poll(() => premierNumero(page)).toBeGreaterThan(avant + 2000);
  await expect(phrase).toHaveText(lue);
  await expect(choisie(page)).toHaveCount(0);
  await expect(liste(page)).not.toHaveAttribute('aria-activedescendant');

  await page.keyboard.press('Escape');
  await expect(phrase).toHaveCount(0);
  await expect(page.getByText(TEXTES_BUS.choisir)).toBeVisible();
  await choisirUnFini(page);
  await expect(phrase).toBeVisible();
  // Another run: nothing is chosen any more.
  await bouton(page, TEXTES.arreter).click();
  await essayer(page);
  await expect(lignes(page).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(TEXTES_BUS.choisir)).toBeVisible();
  await expect(phrase).toHaveCount(0);
});

test('the list follows its end only while it is there', async ({ page }) => {
  await ouvrir(page, { programme: lectures('    sleep(0.1)\n') });
  await essayer(page);
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(30);
  await expect(lignes(page).last()).toBeInViewport();
  // Scrolled up, to read.
  await liste(page).evaluate((e) => (e.scrollTop = 0));
  const combien = await lignes(page).count();
  await expect.poll(() => lignes(page).count()).toBeGreaterThan(combien + 6);
  expect(await liste(page).evaluate((e) => e.scrollTop)).toBe(0);
  // Back at the bottom: it follows again.
  await liste(page).evaluate((e) => (e.scrollTop = e.scrollHeight));
  const ensuite = await lignes(page).count();
  await expect.poll(() => lignes(page).count()).toBeGreaterThan(ensuite + 6);
  await expect(lignes(page).last()).toBeInViewport();
});

test('Escape leaves the list where it was scrolled away from the choice', async ({ page }) => {
  await ouvrir(page, { programme: lectures('    sleep(0.1)\n') });
  await essayer(page);
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(30);
  await liste(page).focus();
  await page.keyboard.press('ArrowUp');
  await liste(page).evaluate((e) => (e.scrollTop = 0));
  await page.keyboard.press('Escape');
  await expect(choisie(page)).toHaveCount(0);
  const combien = await lignes(page).count();
  await expect.poll(() => lignes(page).count()).toBeGreaterThan(combien + 6);
  expect(await liste(page).evaluate((e) => e.scrollTop)).toBe(0);
});

test('the chosen exchange is there again after another view and another tab', async ({ page }) => {
  await ouvrir(page, { programme: MESURES });
  await essayer(page);
  await expect(mesure(page).first()).toBeVisible({ timeout: 30_000 });
  await mesure(page).first().click();
  const id = await choisie(page).locator('.echanges-numero').textContent();
  const dite = await page.locator('.echanges-phrase').textContent();
  const encore = async () => {
    await expect(choisie(page).locator('.echanges-numero')).toHaveText(id);
    await expect(page.locator('.echanges-phrase')).toHaveText(dite);
  };
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await expect(page.locator('.echanges-phrase')).toHaveCount(0);
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await encore();
  await onglet(page, 'Console').click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await encore();
  // Another program, run meanwhile: its exchange of that number does something else.
  await bouton(page, TEXTES.arreter).click();
  await remplir(page, 'from machine import I2C\nI2C(1).readfrom_mem(0x76, 0xD0, 1)\n');
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await essayer(page);
  await expect(page.getByText(TEXTES_BUS.serie.videFini)).toBeVisible({ timeout: 30_000 });
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await expect(lignes(page)).toHaveCount(1);
  await expect(choisie(page)).toHaveCount(0);
});

const tours = (n) => `from steami import Steami
bus = Steami.i2c()
for i in range(${n}):
    bus.readfrom_mem(0x76, 0xD0, 1)
    bus.readfrom_mem(0x20, 0x09, 1)
`;
async function sansChoixEtEnBas(page) {
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(100);
  await expect(choisie(page)).toHaveCount(0);
  await expect(page.getByText(TEXTES_BUS.choisir)).toBeVisible();
  await expect.poll(() => reste(page)).toBeLessThanOrEqual(2);
}

test('a choice does not outlive its run, made again while another view shows', async ({ page }) => {
  await ouvrir(page, { programme: tours(4) });
  await essayer(page);
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(6);
  await lignes(page).nth(2).click();
  await expect(choisie(page)).toHaveCount(1);
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await remplir(page, tours(60));
  await essayer(page);
  await expect(page.getByText(TEXTES_BUS.serie.videFini)).toBeVisible({ timeout: 30_000 });
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await sansChoixEtEnBas(page);
});

test('a choice does not outlive its run, made again by Ctrl-D in the console', async ({ page }) => {
  await ouvrir(page, {
    programme: `${tours(60)}from time import ticks_us\nprint('fini', ticks_us())\n`,
  });
  await essayer(page);
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(100);
  await lignes(page).nth(2).click();
  await expect(choisie(page)).toHaveCount(1);
  await onglet(page, TEXTES.ongletConsole).click();
  const sortie = page.getByRole('region', { name: TEXTES.consoleSortie });
  await expect(sortie).toContainText(/fini \d+/);
  const premiere = (await sortie.textContent()).trim();
  await page.getByRole('textbox', { name: TEXTES.saisieEtiquetteSimulateur }).press('Control+d');
  // Written again by the new run, at another time.
  await expect(sortie).not.toContainText(premiere);
  await expect(sortie).toContainText(/fini \d+/, { timeout: 30_000 });
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await sansChoixEtEnBas(page);
});

// An item chosen while it is open, which ends some seconds later, then is forgotten.
const OUVERTS = {
  I2C: {
    vue: TEXTES_BUS.vueEchanges,
    mots: TEXTES_BUS,
    fini: 'La carte lit 1 octet dans le BME280',
    programme: `from steami import Steami
from time import sleep
bus = Steami.i2c()
bus.readfrom_mem(0x20, 0x09, 1)
bus.writeto(0x76, b'\\xD0', False)
sleep(5)
bus.readfrom(0x76, 1)
sleep(3)
while True:
    bus.readfrom_mem(0x20, 0x09, 1)
    bus.readfrom_mem(0x20, 0x08, 1)
    sleep(0.004)
`,
  },
  serial: {
    vue: TEXTES_BUS.vueSerie,
    mots: TEXTES_BUS.serie,
    fini: 'debut suite',
    programme: `from time import sleep
print('un')
print('debut', end='')
sleep(5)
print(' suite')
sleep(3)
n = 0
while True:
    print(n)
    n += 1
    sleep(0.004)
`,
  },
};
for (const [quoi, { vue: nom, mots, fini, programme }] of Object.entries(OUVERTS)) {
  const items = (page) => page.getByRole('listbox', { name: mots.liste }).getByRole('option');
  const choisirOuvert = async (page) => {
    await ouvrir(page, { programme });
    await bouton(page, nom).click();
    await essayer(page);
    await expect(items(page)).toHaveCount(2, { timeout: 30_000 });
    await items(page).nth(1).click();
    await expect(phrase(page)).toBeVisible();
    await expect(phrase(page)).not.toContainText(fini);
  };
  const oubliee = (page) =>
    expect(items(page).and(page.locator('[aria-selected=true]'))).toHaveCount(0, {
      timeout: 40_000,
    });

  test(`${quoi}, chosen while open: its end stays said once its line is forgotten`, async ({
    page,
  }) => {
    await choisirOuvert(page);
    await expect(phrase(page)).toContainText(fini, { timeout: 15_000 });
    await oubliee(page);
    await expect(phrase(page)).toContainText(fini);
  });

  test(`${quoi}, chosen while open: still chosen when it ends behind another view`, async ({
    page,
  }) => {
    await choisirOuvert(page);
    await bouton(page, TEXTES_BUS.vueSpi).click();
    await expect(phrase(page)).toHaveCount(0);
    await page.waitForTimeout(5500);
    await bouton(page, nom).click();
    await expect(phrase(page)).toContainText(fini);
    await oubliee(page);
    await expect(phrase(page)).toContainText(fini);
  });

  test(`${quoi}, chosen while open: not said without end when it is forgotten behind another view`, async ({
    page,
  }) => {
    await choisirOuvert(page);
    await bouton(page, TEXTES_BUS.vueSpi).click();
    await page.waitForTimeout(16_000);
    await bouton(page, nom).click();
    await expect(items(page)).toHaveCount(500);
    await expect(page.getByText(mots.choisir)).toBeVisible();
    await expect(phrase(page)).toHaveCount(0);
  });
}

const POUR_TOUJOURS = `while True:
    bus.readfrom_mem(0x20, 0x09, 1)
    bus.readfrom_mem(0x20, 0x08, 1)
`;

test('the open exchange stays chosen when the other bus ends one before it', async ({ page }) => {
  await ouvrir(page, {
    programme: `from machine import I2C
from time import sleep
bus = I2C(1)
autre = I2C(3)
bus.readfrom_mem(0x20, 0x09, 1)
bus.writeto(0x76, b'\\xD0', False)
sleep(5)
try:
    autre.readfrom(0x50, 1)
except OSError:
    pass
sleep(4)
bus.readfrom(0x76, 1)
sleep(3)
${POUR_TOUJOURS}    sleep(0.004)
`,
  });
  await essayer(page);
  await expect(lignes(page)).toHaveCount(2, { timeout: 30_000 });
  await lignes(page).nth(1).click();
  await expect(phrase(page)).toContainText('BME280');
  await expect(lignes(page)).toHaveCount(3, { timeout: 15_000 });
  await expect(choisie(page)).toContainText('BME280');
  await expect(choisie(page).locator('.echanges-numero')).toHaveText(TEXTES_BUS.numero(3));
  await expect(page.locator('.echanges-titre')).toHaveText(TEXTES_BUS.signal.titre(3));
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await expect(choisie(page)).toContainText('BME280');
  const fini = 'La carte lit 1 octet dans le BME280';
  await expect(phrase(page)).toContainText(fini, { timeout: 15_000 });
  await expect(choisie(page)).toHaveCount(0, { timeout: 40_000 });
  await expect(phrase(page)).toContainText(fini);
});

test('an open exchange whose end is lost among many others is not chosen any more', async ({
  page,
}) => {
  await ouvrir(page, {
    programme: `from steami import Steami
from time import sleep
bus = Steami.i2c()
bus.readfrom_mem(0x20, 0x09, 1)
bus.writeto(0x76, b'\\xD0', False)
sleep(5)
bus.readfrom(0x76, 1)
${POUR_TOUJOURS}`,
  });
  await essayer(page);
  await expect(lignes(page)).toHaveCount(2, { timeout: 30_000 });
  await lignes(page).nth(1).click();
  await expect(phrase(page)).toContainText('pas de fin');
  await expect(lignes(page)).toHaveCount(500, { timeout: 30_000 });
  await expect(choisie(page)).toHaveCount(0);
  // Its end, if the page had the time to see it; else nothing. Never that it has none.
  await expect(phrase(page).filter({ hasText: 'pas de fin' })).toHaveCount(0);
});

test('the open exchange stays chosen among many others of the other bus', async ({ page }) => {
  await ouvrir(page, {
    programme: `from machine import I2C
from time import sleep
bus = I2C(1)
autre = I2C(3)
bus.writeto(0x76, b'\\xD0', False)
sleep(4)
while True:
    for adresse in (0x50, 0x51):
        try:
            autre.readfrom(adresse, 1)
        except OSError:
            pass
`,
  });
  await essayer(page);
  await expect(lignes(page)).toHaveCount(1, { timeout: 30_000 });
  await lignes(page).first().click();
  await expect(phrase(page)).toContainText('BME280');
  await expect(lignes(page)).toHaveCount(500, { timeout: 30_000 });
  const numero = page.locator('.echanges-titre');
  const reste = async () => {
    const avant = await numero.textContent();
    await expect(numero).not.toHaveText(avant);
    await expect(choisie(page)).toContainText('BME280');
    await expect(phrase(page)).toContainText('pas de fin');
  };
  await reste();
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await expect(phrase(page)).toHaveCount(0);
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await reste();
});

// What is over, though it looks as if it could go on.
const FINIS = {
  'the prompt of an input()': {
    ...{ vue: TEXTES_BUS.vueSerie, mots: TEXTES_BUS.serie, dit: 'Nom ?', reponse: 'Ada' },
    programme: `from time import sleep
nom = input('Nom ? ')
sleep(4)
n = 0
while True:
    print(n)
    n += 1
    sleep(0.004)
`,
  },
  'an exchange cut because it is too long': {
    ...{ vue: TEXTES_BUS.vueEchanges, mots: TEXTES_BUS, dit: 'BME280' },
    programme: `from steami import Steami
from time import sleep
bus = Steami.i2c()
for _ in range(16):
    bus.writeto(0x76, b'\\xD0', False)
bus.readfrom(0x76, 1)
sleep(4)
${POUR_TOUJOURS}    sleep(0.004)
`,
  },
};
for (const [quoi, { vue: nom, mots, dit, reponse, programme }] of Object.entries(FINIS)) {
  test(`${quoi}: chosen, then forgotten, it is there again after another view`, async ({
    page,
  }) => {
    await ouvrir(page, { programme });
    await bouton(page, nom).click();
    await essayer(page);
    const items = page.getByRole('listbox', { name: mots.liste }).getByRole('option');
    await expect(items.first()).toBeVisible({ timeout: 30_000 });
    if (reponse) {
      await onglet(page, TEXTES.ongletConsole).click();
      const saisie = page.getByRole('textbox', { name: TEXTES.saisieEtiquetteSimulateur });
      await saisie.fill(reponse);
      await saisie.press('Enter');
      await onglet(page, TEXTES.ongletAnalyseur).click();
    }
    await expect.poll(() => items.count()).toBeGreaterThan(1);
    await items.first().click();
    await expect(phrase(page)).toContainText(dit);
    const lue = await phrase(page).textContent();
    await expect(items.and(page.locator('[aria-selected=true]'))).toHaveCount(0, {
      timeout: 40_000,
    });
    await bouton(page, TEXTES_BUS.vueSpi).click();
    await expect(phrase(page)).toHaveCount(0);
    await bouton(page, nom).click();
    await expect(phrase(page)).toHaveText(lue);
  });
}

// Chooses a line, and waits until it is forgotten.
async function choisirPuisOublier(page) {
  await ouvrir(page, { programme: lectures('') });
  await essayer(page);
  await expect(lignes(page)).toHaveCount(500, { timeout: 30_000 });
  await choisirUnFini(page);
  await expect(page.locator('.echanges-phrase')).toBeVisible();
  await expect(choisie(page)).toHaveCount(0, { timeout: 30_000 });
}

test('a choice whose line is forgotten is there again after another view', async ({ page }) => {
  await choisirPuisOublier(page);
  const titre = await page.locator('.echanges-titre').textContent();
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await expect(page.locator('.echanges-titre')).toHaveCount(0);
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await expect(page.locator('.echanges-titre')).toHaveText(titre);
});

for (const [depart, ou] of [
  [40, 'leaves the list where it was scrolled'],
  [0, 'goes back to the end from the start of the list'],
]) {
  test(`the line of the choice is forgotten: Escape ${ou}`, async ({ page }) => {
    await choisirPuisOublier(page);
    await bouton(page, TEXTES.arreter).click();
    await expect(page.getByText(TEXTES.simulateurFins.arret)).toBeVisible();
    await liste(page).evaluate((e, y) => (e.scrollTop = y), depart);
    await liste(page).focus();
    await page.keyboard.press('Escape');
    await expect(page.locator('.echanges-phrase')).toHaveCount(0);
    if (depart) expect(await liste(page).evaluate((e) => e.scrollTop)).toBe(depart);
    else await expect.poll(() => reste(page)).toBeLessThanOrEqual(2);
  });
}

test('at 390 px, the sentence of a choice stays in view once its line is forgotten', async ({
  page,
}) => {
  await ouvrir(page, { programme: lectures('    sleep(0.008)\n') });
  await essayer(page);
  await expect(lignes(page).nth(20)).toBeAttached({ timeout: 30_000 });
  await page.setViewportSize({ width: 390, height: 844 });
  // Laid out for that size: WebKit moves the view for some time.
  const contenu = () => page.locator('.observation-vue').evaluate((e) => e.scrollHeight);
  await expect.poll(contenu).toBeLessThan(200);
  await liste(page).focus();
  await page.keyboard.press('ArrowUp');
  await verifierEnVue(page.locator('.echanges-phrase'));
  const hauteur = () => vue(page).evaluate((e) => e.clientHeight);
  const avant = await hauteur();
  await expect(choisie(page)).toHaveCount(0, { timeout: 40_000 });
  await verifierEnVue(page.locator('.echanges-phrase'));
  expect(await hauteur()).toBe(avant);
});

// Pixels below what the list shows.
const reste = (page) => liste(page).evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight);
const plusDeLignes = async (page) => {
  const combien = await lignes(page).count();
  await expect.poll(() => lignes(page).count()).toBeGreaterThan(combien + 6);
};
const enBas = async (page) => {
  await plusDeLignes(page);
  await expect.poll(() => reste(page)).toBeLessThanOrEqual(2);
};

test('the list judges where it is without waiting for the scroll event', async ({ page }) => {
  await ouvrir(page, { programme: lectures('    sleep(0.1)\n') });
  await essayer(page);
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(30);
  // Scrolled up, and told at once, in the same task.
  await liste(page).evaluate((e) => {
    e.scrollTop = 0;
    e.dispatchEvent(new Event('scroll'));
  });
  await plusDeLignes(page);
  expect(await liste(page).evaluate((e) => e.scrollTop)).toBe(0);
  // From now on the page hears of no scroll: as when new lines come before the event.
  await page.evaluate(() =>
    document.addEventListener('scroll', (e) => e.stopImmediatePropagation(), true),
  );
  await liste(page).evaluate((e) => (e.scrollTop = e.scrollHeight));
  await enBas(page);
  // A few pixels up: it stays there.
  const haut = await liste(page).evaluate((e) => (e.scrollTop -= 8));
  await plusDeLignes(page);
  expect(await liste(page).evaluate((e) => e.scrollTop)).toBe(haut);
});

test('the list still follows after a resize, another tab or another run', async ({ page }) => {
  await ouvrir(page, { programme: lectures('    sleep(0.1)\n') });
  await essayer(page);
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(30);
  await enBas(page);
  for (const height of [700, 1000]) {
    await page.setViewportSize({ width: 1440, height });
    await enBas(page);
  }
  await onglet(page, TEXTES.ongletConsole).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await enBas(page);
  await liste(page).evaluate((e) => (e.scrollTop = 0));
  await bouton(page, TEXTES.arreter).click();
  await essayer(page);
  await expect.poll(() => lignes(page).count(), { timeout: 30_000 }).toBeGreaterThan(30);
  await enBas(page);
});

test('at 500 lines the list follows while at its end, and only then', async ({ page }) => {
  await ouvrir(page, { programme: lectures('') });
  await essayer(page);
  await expect(lignes(page)).toHaveCount(500, { timeout: 30_000 });
  // Thousands of lines forgotten at the top while others come at the bottom.
  const loin = async () => {
    const avant = await premierNumero(page);
    await expect.poll(() => premierNumero(page)).toBeGreaterThan(avant + 3000);
  };
  await loin();
  expect(await reste(page)).toBeLessThanOrEqual(2);
  await liste(page).evaluate((e) => (e.scrollTop -= 200));
  await loin();
  expect(await reste(page)).toBeGreaterThan(2);
});

test('a long transfer: its first bytes are drawn, and it says how many', async ({ page }) => {
  await ouvrir(page, {
    programme: `from steami import Steami
Steami.i2c().writeto(0x76, bytes(200))
`,
  });
  await essayer(page);
  const longue = lignes(page).filter({ hasText: '199 octets' });
  await longue.click({ timeout: 30_000 });
  // D, the address, 64 bytes: the stop is not reached.
  await expect(cases(page)).toHaveCount(66);
  await expect(page.getByText(S.tronque(64, 200))).toBeVisible();
  await expect(page.locator('[data-octet]')).toHaveCount(65);
});

test('a chosen byte stays chosen while the simulator goes on', async ({ page }) => {
  await ouvrir(page, { programme: MESURES });
  await essayer(page);
  await mesure(page).first().click({ timeout: 30_000 });
  await cases(page).nth(2).click();
  const combien = await lignes(page).count();
  await expect.poll(() => lignes(page).count(), { timeout: 10_000 }).toBeGreaterThan(combien);
  await expect(caseChoisie(page)).toContainText('0xF7');
  // Another exchange: no byte is chosen.
  await lignes(page).first().click();
  await expect(caseChoisie(page)).toHaveCount(0);
  await expect(marques(page)).toHaveCount(0);
});

// --- The Série view ---------------------------------------------------------------------------

const SERIE = TEXTES_BUS.serie;
const messages = (page) => page.getByRole('listbox', { name: SERIE.liste });
const lignesSerie = (page) => messages(page).getByRole('option');
const caracteres = (page) =>
  page.getByRole('listbox', { name: SERIE.signal.octets }).getByRole('option');
const bits = (page) => page.locator('.signal-bits button');
const sansDebordement = async (page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBe(0);

async function ouvrirSerie(page, options) {
  await ouvrir(page, options);
  await bouton(page, TEXTES_BUS.vueSerie).click();
}
async function essayerSerie(page) {
  await essayer(page);
  await expect(bouton(page, TEXTES_BUS.vueSerie)).toHaveAttribute('aria-pressed', 'true');
}

for (const largeur of [1366, 390]) {
  test(`at ${largeur} px, with the keyboard: a message, a character, its bits`, async ({
    page,
  }) => {
    await ouvrirSerie(page, { programme: 'print("Été 21")\nprint("fin")\n', largeur });
    await expect(page.getByText(SERIE.vide)).toBeVisible();
    await expect(bouton(page, TEXTES_BUS.pasAPas)).toHaveCount(0);
    await essayerSerie(page);
    await expect(lignesSerie(page)).toHaveCount(2, { timeout: 30_000 });
    await expect(lignesSerie(page).first()).toContainText('Été 21');
    await expect(page.getByText(SERIE.simule)).toBeVisible();
    await expect(page.getByText(SERIE.choisir)).toBeVisible();
    await expect(bouton(page, TEXTES_BUS.pasAPas)).toHaveCount(0);

    await messages(page).focus();
    await page.keyboard.press('Home');
    await expect(vue(page)).toContainText(SERIE.titre(1));
    await expect(vue(page)).toContainText('le texte «\u00a0\u2068Été 21\u2069\u00a0»');
    // É, t, é, space, 2, 1, \r, \n.
    await expect(caracteres(page)).toHaveCount(8);
    await expect(caracteres(page).first()).toContainText('É');
    await expect(caracteres(page).first()).toContainText('0xC3 0x89');

    await page.getByRole('listbox', { name: SERIE.signal.octets }).focus();
    await page.keyboard.press('Home');
    await expect(bits(page)).toHaveText('01100001110100100011'.split(''));
    await expect(vue(page)).toContainText(SERIE.signal.ordre);
    await expect(vue(page)).toContainText(SERIE.signal.accord);
    await expect(page.getByRole('img', { name: SERIE.signal.traceSchema })).toBeVisible();
    await expect(page.locator('.signal-noms')).toHaveText(SERIE.signal.tx);
    await expect(page.locator('.signal-valeur')).toHaveCount(20);
    await expect(marques(page)).toHaveCount(1);
    // A bit, from the keyboard.
    await bits(page).nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(bits(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(marques(page)).toHaveCount(1);
    // Nothing is measured.
    for (const unite of ['µs', 'ms', 'Hz']) await expect(vue(page)).not.toContainText(unite);
    await sansDebordement(page);

    // A new run empties the list, and nothing is chosen.
    await remplir(page, 'print("autre")\n');
    await essayerSerie(page);
    await expect(lignesSerie(page)).toHaveCount(1, { timeout: 30_000 });
    await expect(lignesSerie(page)).toContainText('autre');
    await expect(page.getByText(SERIE.choisir)).toBeVisible();
  });
}

test('an endless print loop: the page answers, and the I²C list is intact', async ({ page }) => {
  await ouvrirSerie(page, {
    programme: `from steami import Steami
from time import sleep
Steami.i2c().readfrom_mem(0x76, 0xD0, 1)
# The exchange leaves with a wait.
sleep(0.2)
n = 0
# Each one its own: the same lines one after the other make one.
while True:
    n += 1
    print("%040d" % n)
`,
    largeur: 390,
  });
  await essayerSerie(page);
  await expect.poll(() => lignesSerie(page).count(), { timeout: 30_000 }).toBeGreaterThan(100);
  await lignesSerie(page).last().click();
  await expect(caracteres(page)).toHaveCount(42);
  await sansDebordement(page);
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  // The exchanges of the start of the program, not pushed out by the messages.
  await expect(lignes(page).filter({ hasText: 'BME280' }).first()).toBeVisible();
  // A choice made in one view selects nothing in the other.
  await expect(choisie(page)).toHaveCount(0);
  await bouton(page, TEXTES.arreter).click();
  await expect(page.getByText(TEXTES.simulateurFins.arret)).toBeVisible();
});

test('the messages of the observed line stand out, with its value', async ({ page }) => {
  await ouvrirSerie(page, {
    programme: 'print("a")\nb = print("b")\nprint("c")\n',
    largeur: 1366,
  });
  await page.locator('.cm-content .cm-line').nth(1).click();
  await bouton(page, TEXTES_BUS.observer(2)).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(lignesSerie(page)).toHaveCount(3, { timeout: 30_000 });
  await expect(lignesSerie(page).filter({ hasText: '◆' })).toHaveText(/b/);
  await expect(page.getByRole('group', { name: TEXTES_BUS.valeurs })).toContainText('b = None');
});

test('a step by step that stands still is told in Série, and nothing of it is lost', async ({
  page,
}) => {
  await ouvrirSerie(page, { programme: 'print("a")\nprint("b")\n', largeur: 1366 });
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await bouton(page, TEXTES_BUS.pasAPas).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(page.getByText(TEXTES_BUS.prochaineLigne(1))).toBeVisible({ timeout: 30_000 });
  await bouton(page, TEXTES_BUS.etapeSuivante).click();
  await expect(page.getByText(TEXTES_BUS.prochaineLigne(2))).toBeVisible();
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await expect(page.getByText(SERIE.pasArrete(2))).toBeVisible();
  await expect(bouton(page, TEXTES_BUS.etapeSuivante)).toHaveCount(0);
  await expect(bouton(page, TEXTES_BUS.pasAPas)).toHaveCount(0);
  await expect(lignesSerie(page)).toHaveCount(1);
  await bouton(page, SERIE.revenirAuPas).click();
  await expect(page.getByText(TEXTES_BUS.prochaineLigne(2))).toBeVisible();
  await expect(bouton(page, TEXTES_BUS.etapeSuivante)).toBeVisible();
});

test('a line too long for one message: it goes on in the next one', async ({ page }) => {
  await ouvrirSerie(page, { programme: 'print("x" * 1500)\n' });
  await essayerSerie(page);
  await expect(lignesSerie(page)).toHaveCount(2, { timeout: 30_000 });
  await expect(lignesSerie(page).first()).toContainText(SERIE.suiteCourte);
  await lignesSerie(page).first().click();
  await expect(vue(page)).toContainText('la suite est dans le message suivant');
  await expect(vue(page)).not.toContainText('n’a pas été enregistrée');
});

test('empty lines, spaces and characters that are not seen are written out', async ({ page }) => {
  await ouvrirSerie(page, {
    programme:
      'print()\nprint("ligne vide")\nprint("   ")\nprint("a\\u202eb\\xa0c")\nprint("\\x00é")\n',
  });
  await essayerSerie(page);
  const l = lignesSerie(page);
  await expect(l).toHaveCount(5, { timeout: 30_000 });
  const style = (texte) =>
    texte.evaluate((e) => [getComputedStyle(e).fontStyle, getComputedStyle(e).fontFamily]);
  const [penche, police] = await style(l.nth(0).getByText(SERIE.videCourt));
  expect(penche).toBe('italic');
  expect(await style(l.nth(1).getByText(SERIE.videCourt))).not.toContain(police);
  await expect(l.nth(2)).toContainText(SERIE.espaces(3));
  await expect(l.nth(3)).toContainText('aU+202EbU+00A0c');
  await l.nth(3).click();
  await expect(vue(page)).toContainText('aU+202EbU+00A0c');
  await expect(caracteres(page).nth(1)).toContainText('U+202E');
  // A byte that is not of a text: written once.
  await l.nth(4).click();
  const octet = caracteres(page).first();
  await expect(octet).toContainText(SERIE.signal.pasUnCaractere);
  expect((await octet.textContent()).split('0x00')).toHaveLength(2);
  // Each row of bits of a character of two bytes has its name.
  await caracteres(page).nth(1).click();
  for (const nom of ['0xC3', '0xA9']) {
    await expect(
      page.getByRole('group', { name: SERIE.signal.enBits(nom) }).getByRole('button'),
    ).toHaveCount(10);
  }
});

test('at 390 px, a character wider than the drawing shows its start', async ({ page }) => {
  await ouvrirSerie(page, { programme: 'print("😀")\n', largeur: 390 });
  await essayerSerie(page);
  await lignesSerie(page).click({ timeout: 30_000 });
  await caracteres(page).first().click();
  const bord = async () => {
    const [choix, defile] = await Promise.all(
      ['.signal-choix', '.signal-defile'].map((s) => page.locator(s).boundingBox()),
    );
    expect(choix.width).toBeGreaterThan(defile.width);
    return choix.x - defile.x;
  };
  await expect.poll(bord).toBeGreaterThanOrEqual(0);
  expect(await bord()).toBeLessThan(20);
});

const auClavier = async (page, nom) => {
  await bouton(page, nom).focus();
  await page.keyboard.press('Enter');
};

async function pasAPas(page, programme) {
  await ouvrirSerie(page, { programme, largeur: 1366 });
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await bouton(page, TEXTES_BUS.pasAPas).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(page.getByText(TEXTES_BUS.prochaineLigne(1))).toBeVisible({ timeout: 30_000 });
  await bouton(page, TEXTES_BUS.etapeSuivante).click();
  await expect(page.getByText(TEXTES_BUS.prochaineLigne(2))).toBeVisible();
}

test('the focus is not lost with « Revenir au pas à pas »', async ({ page }) => {
  await pasAPas(page, 'from time import sleep\nsleep(3)\n');
  await auClavier(page, TEXTES_BUS.vueSerie);
  await auClavier(page, SERIE.revenirAuPas);
  await expect(bouton(page, TEXTES_BUS.etapeSuivante)).toBeFocused();
  // It leaves with the program while it has the focus.
  await auClavier(page, TEXTES_BUS.continuer);
  await auClavier(page, TEXTES_BUS.vueSerie);
  await bouton(page, SERIE.revenirAuPas).focus();
  await expect(bouton(page, SERIE.revenirAuPas)).toHaveCount(0, { timeout: 15_000 });
  await expect(bouton(page, TEXTES_BUS.vueSerie)).toBeFocused();
});

test('« Continuer » given to a running step is kept while another view shows', async ({ page }) => {
  await pasAPas(page, 'from time import sleep\nsleep(2)\nprint("fin")\n');
  // At once: the step is not said to run yet.
  await bouton(page, TEXTES_BUS.etapeSuivante).click();
  await bouton(page, TEXTES_BUS.continuer).click();
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await expect(lignesSerie(page)).toHaveCount(1, { timeout: 15_000 });
  await expect(bouton(page, SERIE.revenirAuPas)).toHaveCount(0);
});

test('« Continuer » given to a running step is kept while another tab shows', async ({ page }) => {
  await pasAPas(page, 'from time import sleep\nsleep(3)\nprint("fin")\n');
  await bouton(page, TEXTES_BUS.etapeSuivante).click();
  await bouton(page, TEXTES_BUS.continuer).click();
  await onglet(page, 'Courbes').click();
  await expect(bouton(page, TEXTES.arreter).first()).toBeDisabled({ timeout: 15_000 });
  await onglet(page, 'Console').click();
  await expect(page.getByRole('tabpanel').last()).toContainText('fin');
});

test('a pause asked is still said after the other views', async ({ page }) => {
  await pasAPas(page, 'from time import sleep\nsleep(8)\nprint("fin")\n');
  await bouton(page, TEXTES_BUS.etapeSuivante).click();
  await bouton(page, TEXTES_BUS.mettreEnPause).click();
  await expect(page.getByText(TEXTES_BUS.pauseDemandee)).toBeVisible();
  await bouton(page, TEXTES_BUS.vueSerie).click();
  await bouton(page, TEXTES_BUS.vueLibre).click();
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await expect(page.getByText(TEXTES_BUS.pauseDemandee)).toBeVisible({ timeout: 100 });
  await expect(page.getByText(TEXTES_BUS.prochaineLigne(3))).toBeVisible({ timeout: 15_000 });
});

test('with the board as target, the Série view says what observing shows', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrirSerie(page);
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(bouton(page, TEXTES_BUS.vueSerie)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(SERIE.observerAide, { exact: true })).toBeVisible();
  await expect(lignesSerie(page)).toHaveCount(0);
});

// --- The Jacdac view --------------------------------------------------------------------------

const JACDAC = TEXTES_BUS.jacdac;
const echangesJacdac = (page) => page.getByRole('listbox', { name: JACDAC.liste, exact: true });
const lignesJacdac = (page) => echangesJacdac(page).getByRole('option');
const contenu = (page) => page.getByRole('listbox', { name: JACDAC.signal.octets });
const trame = (page, nom) => contenu(page).getByRole('group', { name: nom, exact: true });
const fond = (page) => page.getByRole('button', { name: /^Trafic de fond : / });
const tramesDeFond = (page) => page.getByRole('listbox', { name: JACDAC.fond.liste });
const lignesDeFond = (page) => tramesDeFond(page).getByRole('option');
const nombreDeFond = async (page) => parseInt((await fond(page).textContent()).split(': ')[1], 10);

async function ouvrirJacdac(page, options) {
  await ouvrir(page, options);
  await bouton(page, TEXTES_BUS.vueJacdac).click();
}
async function essayerJacdac(page) {
  await essayer(page);
  await expect(bouton(page, TEXTES_BUS.vueJacdac)).toHaveAttribute('aria-pressed', 'true');
}

const LUMIERE = `from time import sleep
from jacdac import LightSensor
capteur = LightSensor()
while True:
    print(capteur.light_level())
    sleep(1)
`;

for (const largeur of [1366, 390]) {
  test(`at ${largeur} px, with the keyboard: a Jacdac reading, the bits of its value, the background`, async ({
    page,
  }) => {
    await ouvrirJacdac(page, { programme: LUMIERE, largeur });
    await expect(page.getByText(JACDAC.vide)).toBeVisible();
    await expect(fond(page)).toHaveCount(0);
    await expect(bouton(page, TEXTES_BUS.pasAPas)).toHaveCount(0);
    // The four views are all in the page.
    for (const nom of ['vueEchanges', 'vueSerie', 'vueJacdac', 'vueLibre']) {
      await expect(bouton(page, TEXTES_BUS[nom])).toBeInViewport({ ratio: 1 });
    }
    await sansDebordement(page);
    await essayerJacdac(page);
    await expect(lignesJacdac(page).first()).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(JACDAC.simule)).toBeVisible();

    await echangesJacdac(page).focus();
    await page.keyboard.press('Home');
    await expect(phrase(page)).toHaveText(
      /^La carte demande sa mesure au capteur de lumière \(module [0-9a-f]{4}\)\. Le module répond [\d,]+ %\.$/,
    );
    const lue = await phrase(page).textContent();
    const valeur = lue.match(/répond (.*)\.$/)[1];
    // A question, its reply: a row and a colour for each, and their names.
    await expect(trame(page, 'Question').getByRole('option')).toHaveCount(7);
    await expect(trame(page, 'Réponse').getByRole('option')).toHaveCount(9);
    await expect(page.locator('.signal-defile .signal-trame')).toHaveText(['Question', 'Réponse']);
    const couleurs = await page
      .locator('.signal-defile polyline')
      .evaluateAll((l) => l.map((e) => e.getAttribute('stroke')));
    expect(new Set(couleurs).size).toBe(2);
    await expect(page.locator('.signal-noms')).toHaveText(JACDAC.signal.data);
    await expect(page.getByText(S.schema, { exact: true })).toBeVisible();

    // From the last box, the padding, to the one before: the value.
    await contenu(page).focus();
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    const choisie = contenu(page).getByRole('option', { selected: true });
    await expect(choisie).toContainText(`valeur ${valeur}`);
    await expect(choisie).toBeInViewport();
    await expect(vue(page)).toContainText(JACDAC.signal.dit.valeur);
    await expect(bits(page)).toHaveCount(20);
    await expect(page.locator('.signal-valeur')).toHaveCount(20);
    await expect(marques(page)).toHaveCount(1);
    await bits(page).nth(1).focus();
    await page.keyboard.press('Enter');
    await expect(bits(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
    // Nothing is measured.
    for (const unite of ['µs', 'ms', 'Hz', 'bits par seconde']) {
      await expect(vue(page)).not.toContainText(unite);
    }
    await sansDebordement(page);

    // The background: closed, then opened, its frames told, then closed again.
    await expect(fond(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(tramesDeFond(page)).toHaveCount(0);
    await fond(page).focus();
    await page.keyboard.press('Enter');
    await expect(fond(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(fond(page)).toBeFocused();
    await expect(phrase(page)).toHaveText(lue);
    await page.keyboard.press('Tab');
    await expect(tramesDeFond(page)).toBeFocused();
    await page.keyboard.press('Home');
    await expect(vue(page)).toContainText(/Trame de fond \d+/);
    await expect(phrase(page)).not.toHaveText(lue);
    await expect(trame(page, 'Trame')).toBeVisible();
    await expect(trame(page, 'Question')).toHaveCount(0);
    // Not two choices at once.
    await expect(page.locator('.echanges-ligne[aria-selected="true"]')).toHaveCount(1);
    await expect(lignesDeFond(page).filter({ hasText: 'annonce' }).first()).toBeVisible();
    await sansDebordement(page);
    await fond(page).focus();
    await page.keyboard.press('Enter');
    await expect(tramesDeFond(page)).toHaveCount(0);
    await expect(phrase(page)).toHaveText(lue);
    await expect(fond(page)).toBeFocused();

    // A new run empties all, and nothing is chosen.
    await bouton(page, TEXTES.arreter).click();
    await remplir(page, 'print("autre")\n');
    await essayerJacdac(page);
    await expect(page.getByText(JACDAC.videFini)).toBeVisible({ timeout: 30_000 });
    await expect(fond(page)).toHaveText(/aucune trame/);
    await expect(phrase(page)).toHaveCount(0);
  });
}

const KIT = `from time import sleep
from jacdac import KeycapButton, LightSensor, MagnetSensor, RgbRing, RotaryButton, Slider
capteur = LightSensor()
modules = [m() for m in (KeycapButton, MagnetSensor, RgbRing, RotaryButton, Slider)]
print([m.is_connected() for m in modules])
while True:
    capteur.light_level()
    sleep(1)
`;

for (const [largeur, hauteur] of [
  [1366, 768],
  [390, 844],
]) {
  test(`at ${largeur} px, a choice shows its sentence, whatever was looked at before`, async ({
    page,
  }) => {
    await ouvrirJacdac(page, { programme: KIT, largeur });
    await page.setViewportSize({ width: largeur, height: hauteur });
    await essayerJacdac(page);
    await expect(lignesJacdac(page).nth(1)).toBeVisible({ timeout: 30_000 });
    const detail = page.locator('.echanges-detail');
    // The box of the value, whose bits are far below the sentence.
    const regarderLaValeur = async () => {
      await contenu(page).getByRole('option').last().click();
      await detail.evaluate((e) => (e.scrollTop = e.scrollHeight));
      await expect.poll(() => detail.evaluate((e) => e.scrollTop)).toBeGreaterThan(20);
      await expect(phrase(page)).not.toBeInViewport();
    };
    await lignesJacdac(page).first().click();
    await verifierEnVue(phrase(page));
    await regarderLaValeur();
    await lignesJacdac(page).nth(1).click();
    await verifierEnVue(phrase(page));
    await regarderLaValeur();
    await fond(page).click();
    await expect(lignesDeFond(page).nth(1)).toBeVisible();
    await lignesDeFond(page).nth(1).click();
    await expect(phrase(page)).toContainText('nnonce');
    await verifierEnVue(phrase(page));
  });
}

test('on a narrow panel, the detail of a choice stays in view while frames keep coming', async ({
  page,
}) => {
  await ouvrirJacdac(page, { programme: KIT, largeur: 390 });
  await essayerJacdac(page);
  await fond(page).click({ timeout: 30_000 });
  // The oldest ones are forgotten at each batch.
  await expect.poll(() => nombreDeFond(page), { timeout: 30_000 }).toBeGreaterThan(55);
  const corps = page.locator('.echanges-corps');
  await lignesDeFond(page).nth(45).click();
  // The view, or the lists in it.
  const defilement = () =>
    corps.evaluate((e) => e.scrollTop + e.closest('.observation-vue').scrollTop);
  const place = async () => (await phrase(page).boundingBox()).y;
  const [choisi, lue] = [await defilement(), await place()];
  expect(choisi).toBeGreaterThan(0);
  await expect(phrase(page)).toBeInViewport();
  const avant = await nombreDeFond(page);
  await expect.poll(() => nombreDeFond(page), { timeout: 15_000 }).toBeGreaterThan(avant + 12);
  expect(await defilement()).toBe(choisi);
  expect(Math.abs((await place()) - lue)).toBeLessThan(1);
  await expect(phrase(page)).toBeInViewport();
});

for (const largeur of [1366, 390]) {
  test(`at ${largeur} px, the names of the frames are beside their boxes, and no stop of the keyboard`, async ({
    page,
  }) => {
    await ouvrirJacdac(page, {
      programme: `from jacdac import KeycapButton
bouton = KeycapButton()
bouton.identify()
`,
      largeur,
    });
    await essayerJacdac(page);
    await lignesJacdac(page).first().click({ timeout: 30_000 });
    const rangee = trame(page, 'Commande');
    await expect(rangee).toBeVisible();
    // The longest names, whatever the font of the browser.
    for (const nom of ['Commande', 'Événement']) {
      const ecart = await rangee.evaluate((boites, texte) => {
        const nom = boites.previousElementSibling;
        nom.textContent = texte;
        const mots = document.createRange();
        mots.selectNodeContents(nom);
        return boites.getBoundingClientRect().left - mots.getBoundingClientRect().right;
      }, nom);
      expect(ecart, nom).toBeGreaterThanOrEqual(0);
    }

    // A row wider than the panel is no control.
    await rangee.evaluate((e) => {
      e.style.maxWidth = '120px';
    });
    expect(await rangee.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeGreaterThan(0);
    await contenu(page).focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('group', { name: JACDAC.signal.traceSchema })).toBeFocused();
    // A click on a box leaves the focus to the list, for its arrows.
    await rangee.getByRole('option').first().click();
    await expect(contenu(page)).toBeFocused();
  });
}

test('the background stays usable while its frames keep coming', async ({ page }) => {
  await ouvrirJacdac(page, {
    programme: `from time import sleep
from jacdac import KeycapButton, LightSensor, MagnetSensor, RgbRing, RotaryButton, Slider
modules = [m() for m in (KeycapButton, LightSensor, MagnetSensor, RgbRing, RotaryButton, Slider)]
print([m.is_connected() for m in modules])
while True:
    sleep(1)
`,
    largeur: 1366,
  });
  await essayerJacdac(page);
  await fond(page).click({ timeout: 30_000 });
  // More than the list keeps: the first ones are forgotten.
  await expect.poll(() => nombreDeFond(page), { timeout: 30_000 }).toBeGreaterThan(55);
  await expect(lignesDeFond(page)).toHaveCount(50);
  // Nothing chosen: it follows its end. Scrolled up, the line in view stays where it is.
  await expect(lignesDeFond(page).last()).toBeInViewport();
  const lue = await tramesDeFond(page).evaluate((liste) => {
    liste.scrollTop -= 200;
    const haut = liste.getBoundingClientRect().top;
    const ligne = [...liste.children].find((e) => e.getBoundingClientRect().top >= haut);
    ligne.dataset.essai = 'vue';
    return ligne.getBoundingClientRect().top - haut;
  });
  const place = () =>
    page
      .locator('[data-essai]')
      .evaluate((e) => e.getBoundingClientRect().top - e.parentElement.getBoundingClientRect().top);
  const avant = await nombreDeFond(page);
  await expect.poll(() => nombreDeFond(page), { timeout: 15_000 }).toBeGreaterThan(avant + 12);
  expect(Math.abs((await place()) - lue)).toBeLessThan(2);

  // Chosen, then forgotten: its detail stays, and the focus too.
  await tramesDeFond(page).focus();
  await page.keyboard.press('Home');
  const dite = await phrase(page).textContent();
  const ensuite = await nombreDeFond(page);
  await expect.poll(() => nombreDeFond(page), { timeout: 15_000 }).toBeGreaterThan(ensuite + 12);
  await expect(phrase(page)).toHaveText(dite);
  await expect(tramesDeFond(page)).toBeFocused();
  // Back to nothing chosen.
  await page.keyboard.press('Escape');
  await expect(phrase(page)).toHaveCount(0);
});

test('the Jacdac exchanges of the observed line stand out; the calls that send nothing', async ({
  page,
}) => {
  await ouvrirJacdac(page, {
    programme: `from time import sleep
from jacdac import KeycapButton, LightSensor
capteur = LightSensor()
bouton = KeycapButton()
a = capteur.light_level()
sleep(0.2)
b = capteur.light_level()
c = bouton.was_pressed()
`,
    largeur: 1366,
  });
  const observer = async (ligne, lignes) => {
    await page
      .locator('.cm-content .cm-line')
      .nth(ligne - 1)
      .click();
    await bouton(page, TEXTES_BUS.observer(ligne)).click();
    await onglet(page, TEXTES.ongletAnalyseur).click();
    await expect(lignesJacdac(page)).toHaveCount(lignes, { timeout: 30_000 });
  };
  await observer(5, 2);
  const reperees = lignesJacdac(page).filter({ hasText: '◆' });
  await expect(reperees).toHaveCount(1);
  await expect(reperees).toHaveText(/^1/);
  await expect(page.getByRole('group', { name: TEXTES_BUS.valeurs })).toContainText('a = ');
  // The same reading twice, of no line: gathered in one.
  await observer(8, 1);
  await expect(lignesJacdac(page)).toContainText(TEXTES_BUS.fois(2));
  await expect(reperees).toHaveCount(0);
  await expect(page.getByText(JACDAC.videLigne(8))).toBeVisible();
  expect(JACDAC.videLigne(8)).toContain('was_pressed()');
});

test('a long Jacdac frame: its header whole, its first bytes drawn, and how many are not', async ({
  page,
}) => {
  await ouvrirJacdac(page, {
    programme: `from jacdac import RgbRing
anneau = RgbRing()
anneau.fill((1, 2, 3))
anneau._services[0].set_pixels(bytes(range(225)))
`,
    largeur: 390,
  });
  await essayerJacdac(page);
  const longue = lignesJacdac(page).filter({ hasText: '75 couleurs' });
  await longue.click({ timeout: 30_000 });
  await expect(trame(page, 'Écriture').getByRole('option')).toHaveCount(9);
  await expect(trame(page, 'Accusé').getByRole('option')).toHaveCount(7);
  // Without any box chosen: the drawing alone would look whole.
  const omis = page.getByText('201 des 225 octets de la valeur ne sont pas dessinés.');
  await expect(omis).toBeVisible();
  await contenu(page).getByRole('option').filter({ hasText: '75 couleurs' }).click();
  await expect(omis).toHaveCount(1);
  await expect(bits(page)).toHaveCount(240);
  await expect(page.locator('.signal-valeur')).toHaveCount(240);
  await sansDebordement(page);
});

test('an endless loop on the Jacdac line: the page answers, the background pushes nothing out', async ({
  page,
}) => {
  await ouvrirJacdac(page, {
    programme: `import jacdac
bus = jacdac.get_bus()
capteur = jacdac.LightSensor()
capteur.light_level()
rang = capteur._services[0]._index
i = 0
while True:
    i = (i + 1) % 2
    getattr(bus, '_port', bus)._uart.write(jacdac.pack_frame(capteur._device.id, 1, rang, 0x1101 + 0x80 * i))
`,
    largeur: 1366,
  });
  await essayerJacdac(page);
  // The same ones in a row make one line: not always 500.
  await expect.poll(() => lignesJacdac(page).count(), { timeout: 30_000 }).toBeGreaterThan(400);
  const numero = async () => parseInt(await lignesJacdac(page).first().textContent(), 10);
  const avant = await numero();
  await expect.poll(numero).toBeGreaterThan(avant + 500);
  // Pressed on a line, released once the list has moved on: that line is chosen all the same.
  const presse = await numero();
  await lignesJacdac(page).last().hover();
  await page.mouse.down();
  await expect.poll(numero).toBeGreaterThan(presse + 100);
  await page.mouse.up();
  await expect(phrase(page)).toBeVisible();
  await fond(page).click();
  await expect(lignesDeFond(page).first()).toBeVisible();
  await bouton(page, TEXTES.arreter).click();
  await expect(page.getByText(TEXTES.simulateurFins.arret)).toBeVisible();
});

test('a step by step that stands still is told in Jacdac too', async ({ page }) => {
  await ouvrir(page, {
    programme: `from jacdac import LightSensor
a = LightSensor().light_level()
print(a)
`,
    largeur: 1366,
  });
  await bouton(page, TEXTES_BUS.pasAPas).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  for (const ligne of [1, 2]) {
    await expect(page.getByText(TEXTES_BUS.prochaineLigne(ligne))).toBeVisible({ timeout: 30_000 });
    await bouton(page, TEXTES_BUS.etapeSuivante).click();
  }
  await expect(page.getByText(TEXTES_BUS.prochaineLigne(3))).toBeVisible({ timeout: 30_000 });
  await auClavier(page, TEXTES_BUS.vueJacdac);
  await expect(page.getByText(SERIE.pasArrete(3))).toBeVisible();
  await expect(bouton(page, TEXTES_BUS.etapeSuivante)).toHaveCount(0);
  await expect(lignesJacdac(page)).toHaveCount(1);
  await auClavier(page, SERIE.revenirAuPas);
  await expect(bouton(page, TEXTES_BUS.etapeSuivante)).toBeFocused();
});

test('with the board as target, the Jacdac view says what observing shows', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrirJacdac(page, { largeur: 390 });
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(bouton(page, TEXTES_BUS.vueJacdac)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(JACDAC.observerAide, { exact: true })).toBeVisible();
  await expect(lignesJacdac(page)).toHaveCount(0);
  await expect(fond(page)).toHaveCount(0);
  await expect(bouton(page, TEXTES_BUS.pasAPas)).toHaveCount(0);
});

// --- The SPI view -------------------------------------------------------------------------------

const SPI = TEXTES_BUS.spi;
const echangesSpi = (page) => page.getByRole('listbox', { name: SPI.liste, exact: true });
const lignesSpi = (page) => echangesSpi(page).getByRole('option');
const octetsSpi = (page) => page.getByRole('listbox', { name: SPI.signal.octets });
const fil = (page) => page.getByRole('checkbox', { name: SPI.fil });

async function ouvrirSpi(page, options) {
  await ouvrir(page, options);
  await bouton(page, TEXTES_BUS.vueSpi).click();
}
async function essayerSpi(page) {
  await essayer(page);
  await expect(bouton(page, TEXTES_BUS.vueSpi)).toHaveAttribute('aria-pressed', 'true');
}

const MOT = `from machine import SPI, Pin
spi = SPI(2)
cs = Pin("P16", Pin.OUT, value=1)
cs.off()
spi.write(b'STeaMi')
cs.on()
print('fin')
`;

for (const largeur of [1366, 390]) {
  test(`at ${largeur} px, with the keyboard: the wire, an SPI exchange, its bytes and bits`, async ({
    page,
  }) => {
    await ouvrirSpi(page, { programme: MOT, largeur });
    await expect(page.getByText(SPI.vide)).toBeVisible();
    // True with the box ticked or not.
    await expect(page.getByText('Avec ce fil, la carte reçoit ce qu’elle envoie.')).toBeVisible();
    await expect(fil(page)).not.toBeChecked();
    await expect(bouton(page, TEXTES_BUS.pasAPas)).toHaveCount(0);
    for (const nom of ['vueEchanges', 'vueSerie', 'vueJacdac', 'vueSpi', 'vueLibre']) {
      await expect(bouton(page, TEXTES_BUS[nom])).toBeInViewport({ ratio: 1 });
    }
    await sansDebordement(page);
    await fil(page).focus();
    await page.keyboard.press('Space');
    await expect(fil(page)).toBeChecked();
    await essayerSpi(page);
    await expect(lignesSpi(page)).toHaveCount(1, { timeout: 30_000 });
    await expect(lignesSpi(page)).toContainText('6 octets dans chaque sens');
    await expect(page.getByText(SPI.simule)).toBeVisible();
    // The wire is kept, and shown again after another view.
    await bouton(page, TEXTES_BUS.vueEchanges).click();
    await expect(fil(page)).toHaveCount(0);
    await bouton(page, TEXTES_BUS.vueSpi).click();
    await expect(fil(page)).toBeChecked();

    await echangesSpi(page).focus();
    await page.keyboard.press('Home');
    await expect(phrase(page)).toContainText('les mêmes');
    // One column for each byte: what is sent above what is received, the rows named.
    await expect(page.locator('.signal-entetes span')).toHaveText([
      SPI.signal.envoye,
      SPI.signal.recu,
    ]);
    const colonnes = octetsSpi(page).getByRole('option');
    await expect(colonnes).toHaveCount(6);
    await expect(colonnes.first()).toHaveAccessibleName(SPI.signal.dit('0x53 S', '0x53 S'));
    const [haut, bas] = await Promise.all(
      ['.signal-case-texte', '.signal-recu'].map((c) => colonnes.first().locator(c).boundingBox()),
    );
    expect(bas.y).toBeGreaterThanOrEqual(haut.y + haut.height - 1);
    await expect(page.locator('.signal-noms span')).toHaveText([
      SPI.signal.cs,
      SPI.signal.sck,
      SPI.signal.mosi,
      SPI.signal.miso,
    ]);
    await expect(page.getByRole('img', { name: SPI.signal.traceSchema })).toBeVisible();

    await octetsSpi(page).focus();
    await page.keyboard.press('Home');
    await expect(colonnes.first()).toHaveAttribute('aria-selected', 'true');
    await expect(bits(page)).toHaveCount(16);
    await expect(bits(page).first()).toHaveAccessibleName('bit 7 envoyé : 0');
    await expect(bits(page).nth(8)).toHaveAccessibleName('bit 7 reçu : 0');
    await expect(page.locator('.signal-valeur')).toHaveCount(16);
    await bits(page).nth(1).focus();
    await page.keyboard.press('Enter');
    // One pulse of the clock moves a bit each way.
    await expect(bits(page).nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(bits(page).nth(9)).toHaveAttribute('aria-pressed', 'true');
    await expect(vue(page)).toContainText(SPI.signal.sansReglage);
    for (const unite of ['µs', 'ms', 'Hz']) await expect(vue(page)).not.toContainText(unite);
    await sansDebordement(page);
  });
}

test('at 390 px, a choice shows its sentence on a low panel', async ({ page }) => {
  await ouvrirSpi(page, { programme: MOT, largeur: 390 });
  await page.setViewportSize({ width: 390, height: 844 });
  await essayerSpi(page);
  await lignesSpi(page).first().click({ timeout: 30_000 });
  // The panel is low: the start of the sentence, at least.
  await verifierEnVue(page.locator('.echanges-titre'));
  // Room for two lines of the list, whatever is above it.
  const rangee = (await lignesSpi(page).first().boundingBox()).height;
  expect((await echangesSpi(page).boundingBox()).height).toBeGreaterThanOrEqual(2 * rangee - 1);
  await sansDebordement(page);
});

test('the SPI view says what it shows, and nothing of the screen or of SPI(1)', async ({
  page,
}) => {
  await ouvrirSpi(page, {
    programme: `from machine import SPI
SPI(1).write(b'ecran')
print('fin')
`,
  });
  await essayerSpi(page);
  await expect(page.getByText(SPI.videFini)).toBeVisible({ timeout: 30_000 });
  await expect(lignesSpi(page)).toHaveCount(0);
});

test('a long SPI transfer goes on in the next exchange, its first bytes drawn', async ({
  page,
}) => {
  await ouvrirSpi(page, {
    programme: `from machine import SPI
SPI(2).write(bytes(300))
print('fin')
`,
  });
  await essayerSpi(page);
  await expect(lignesSpi(page)).toHaveCount(2, { timeout: 30_000 });
  await lignesSpi(page).first().click();
  await expect(lignesSpi(page).first()).toContainText(SPI.suiteCourte(256));
  await expect(phrase(page)).toContainText(SPI.suite);
  await expect(vue(page)).toContainText(S.tronque(64, 256));
  await expect(octetsSpi(page).getByRole('option')).toHaveCount(64);
  await expect(phrase(page)).not.toContainText(SPI.reprise);
  await lignesSpi(page).nth(1).click();
  await expect(phrase(page)).toContainText(SPI.reprise);
});

test('a selection never released is shown, and said so', async ({ page }) => {
  await ouvrirSpi(page, {
    programme: `from machine import SPI, Pin
from time import sleep_ms
spi = SPI(2)
Pin("P16", Pin.OUT, value=0)
while True:
    spi.write(b'a')
    sleep_ms(100)
`,
  });
  await essayerSpi(page);
  await expect(lignesSpi(page)).toHaveCount(1, { timeout: 30_000 });
  await lignesSpi(page).first().click();
  await expect(phrase(page)).toContainText(SPI.tenue);
  // It grows while it is looked at, and stays chosen.
  const lue = await phrase(page).textContent();
  await expect(phrase(page)).not.toHaveText(lue);
  await expect(phrase(page)).toContainText(SPI.tenue);
  await expect(lignesSpi(page).first()).toHaveAttribute('aria-selected', 'true');
  // Stopped: nothing more will come.
  await bouton(page, TEXTES.arreter).click();
  await expect(phrase(page)).toContainText(SPI.restee);
  await expect(phrase(page)).not.toContainText(SPI.tenue);
});

test('a module selected by another pin than P16: only P16 is spoken of', async ({ page }) => {
  await ouvrirSpi(page, {
    programme: `from machine import SPI, Pin
cs = Pin("P8", Pin.OUT, value=1)
cs.off()
SPI(2).write(b'deux')
cs.on()
`,
  });
  await essayerSpi(page);
  await lignesSpi(page).first().click({ timeout: 30_000 });
  await expect(phrase(page)).toContainText(SPI.nonSelectionne);
  await expect(phrase(page)).toContainText(SPI.sansFil);
});

test('zeros read with the wire: it is not said that no module answers', async ({ page }) => {
  await ouvrirSpi(page, {
    programme: `from machine import SPI, Pin
cs = Pin("P16", Pin.OUT, value=0)
SPI(2).read(4)
cs.on()
`,
  });
  await fil(page).check();
  await essayerSpi(page);
  await lignesSpi(page).first().click({ timeout: 30_000 });
  await expect(phrase(page)).toContainText('les mêmes');
  await expect(phrase(page)).not.toContainText('répond');
});

test('an SPI loop without a pause: the view answers', async ({ page }) => {
  await ouvrirSpi(page, {
    programme: `from machine import SPI
spi = SPI(2)
n = 0
while True:
    n += 1
    spi.write(str(n))
`,
  });
  await essayerSpi(page);
  await expect(lignesSpi(page)).toHaveCount(500, { timeout: 30_000 });
  await lignesSpi(page).first().click();
  await bouton(page, TEXTES_BUS.vueEchanges).click();
  await bouton(page, TEXTES_BUS.vueSpi).click();
  await expect(fil(page)).toBeVisible();
  await bouton(page, TEXTES.arreter).click();
  await expect(page.getByText(TEXTES.simulateurFins.arret)).toBeVisible();
});

test('an observed line: its SPI exchanges stand out', async ({ page }) => {
  await ouvrirSpi(page, {
    programme: `from machine import SPI
spi = SPI(2)
spi.write(b'a')
spi.write(b'b')
`,
  });
  await page.locator('.cm-line').nth(2).click();
  await bouton(page, TEXTES_BUS.observer(3)).click();
  await onglet(page, TEXTES.ongletAnalyseur).click();
  await expect(lignesSpi(page)).toHaveCount(2, { timeout: 30_000 });
  await expect(lignesSpi(page).first()).toHaveAttribute('data-observee', 'true');
  await expect(lignesSpi(page).nth(1)).not.toHaveAttribute('data-observee');
});

test('with the board as target, the SPI view says what observing shows', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrirSpi(page);
  await bouton(page, TEXTES.cibles.carte.nom).click();
  await expect(bouton(page, TEXTES_BUS.vueSpi)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(SPI.observerAide, { exact: true })).toBeVisible();
  await expect(fil(page)).toHaveCount(0);
  await expect(lignesSpi(page)).toHaveCount(0);
});
