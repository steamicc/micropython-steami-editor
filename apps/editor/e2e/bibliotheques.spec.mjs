// Essayer and Envoyer with a program that imports a library of the site (Jacdac):
// its install on the simulated board, from the files really served.
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { choisirCarte } from './menuFichiers.mjs';
import { saisir } from './navigateurs.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const messages = (page) => page.locator('.messages-carte');
const pastille = (page) => page.locator('.etat-carte');
const section = (page) => page.getByRole('region', { name: TEXTES.sectionCarte });
const code = (page) => page.locator('.editeur-projet .cm-content');
const journal = (page) => page.evaluate(() => window.__carte.journal);
const flash = (page) => page.evaluate(() => window.__carte.fichiers());

const INDEX = '**/bibliotheques/index.json';
const FICHIERS = '**/bibliotheques/jacdac/*.mpy';
const INSTALLATION = 'Installation de jacdac…';
const PROGRAMME = "import jacdac\nprint('modules')";
const SANS_INDEX = TEXTES.bibliothequesIndisponibles(['jacdac'], TEXTES.bibliothequesReseau);
const EXEMPLE = 'communication/jacdac-bouton';

let jacdac;
test.beforeEach(async ({ request }) => {
  const index = await (await request.get('/bibliotheques/index.json')).json();
  jacdac = index.bibliotheques[0].fichiers.map((f) => f.nom);
});

// Every message shown since the page opened, even for a short time.
async function ouvrir(page, options) {
  await installerFausseCarte(page, options);
  await page.addInitScript(() => {
    window.__messages = [];
    const noter = () => {
      for (const p of document.querySelectorAll('.messages-carte p')) {
        if (window.__messages.at(-1) !== p.textContent) window.__messages.push(p.textContent);
      }
    };
    new MutationObserver(noter).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  await choisirCarte(page);
}
const messagesVus = (page) => page.evaluate(() => window.__messages);
const oublierMessages = (page) =>
  page.evaluate(() => {
    window.__messages = [];
  });

const installes = async (page) =>
  Object.keys(await flash(page))
    .filter((nom) => nom.startsWith('lib/'))
    .map((nom) => nom.slice(4));

// The install of the ten files takes about 5 s on the simulated board, the usual limit
// of a check: followed file by file, each one has this limit.
async function attendreInstallation(page) {
  for (const nom of jacdac) await expect.poll(() => installes(page)).toContain(nom);
}

// A board must never get a command while a program runs, or the reverse.
test.afterEach(async ({ page }) => {
  if (page.isClosed()) return;
  expect((await page.evaluate(() => window.__carte?.journal.melanges)) ?? []).toEqual([]);
});

test('Essayer installs, then runs; the second run writes nothing and says nothing', async ({
  page,
}) => {
  await ouvrir(page, { dureeEcriture: 60 });
  await code(page).fill(PROGRAMME);
  await bouton(page, TEXTES.essayer).click();
  await expect(messages(page)).toContainText(INSTALLATION);
  await expect(pastille(page)).toHaveText(TEXTES.etatsCarte.echange);
  await expect(bouton(page, TEXTES.essayer)).toBeDisabled();
  await attendreInstallation(page);
  await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false });
  await expect(messages(page)).toContainText(TEXTES.programmeTermine);
  expect(await installes(page)).toEqual(jacdac);
  // In /flash/lib only.
  expect(Object.keys(await flash(page)).filter((nom) => !nom.startsWith('lib/'))).toEqual([]);

  await oublierMessages(page);
  const demandes = [];
  page.on('request', (r) => demandes.push(r.url()));
  await bouton(page, TEXTES.essayer).click();
  await expect.poll(async () => (await journal(page)).codes.length).toBe(2);
  await expect(messages(page)).toContainText(TEXTES.programmeTermine);
  const { ecritures, empreintes } = await journal(page);
  expect(ecritures).toHaveLength(jacdac.length);
  expect(empreintes).toBe(2);
  expect((await messagesVus(page)).join()).not.toContain('Installation');
  expect(demandes).toEqual([]);
});

test('the files of the board, once read, show the new folder after an install', async ({
  page,
}) => {
  await ouvrir(page, { fichiers: { 'donnees.csv': '1;2' } });
  await code(page).fill("import jacdac\nwhile True: print('tour')");
  await bouton(page, TEXTES.carteLire).click();
  await expect(section(page).getByRole('listitem')).toHaveCount(1);
  await bouton(page, TEXTES.essayer).click();
  await attendreInstallation(page);
  await expect(section(page).getByRole('listitem')).toHaveCount(2);
  await expect(section(page).getByRole('listitem').filter({ hasText: 'lib' })).toContainText(
    TEXTES.carteDossier,
  );
  await expect(section(page)).toContainText(TEXTES.cartePerimeeProgramme);
  // Stopped before it leaves, it would be cancelled instead.
  await expect(sortie(page)).toContainText('tour');
  await bouton(page, TEXTES.arreter).click();
  await expect(messages(page)).toContainText('Programme arrêté.');
});

test('Envoyer installs too: the program starts on its own', async ({ page }) => {
  await ouvrir(page);
  await code(page).fill(PROGRAMME);
  await bouton(page, TEXTES.envoyer).click();
  await attendreInstallation(page);
  await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false });
  await expect(messages(page)).toContainText(TEXTES.programmeTermine);
  expect(await messagesVus(page)).toContain(INSTALLATION);
  expect((await journal(page)).ecritures).toEqual([
    ...jacdac.map((nom) => `lib/${nom}`),
    'main.py',
  ]);
  await expect(section(page).getByRole('listitem')).toHaveCount(2); // lib, main.py

  await oublierMessages(page);
  await bouton(page, TEXTES.envoyer).click();
  await expect.poll(async () => (await journal(page)).demarrages).toBe(2);
  await expect(messages(page)).toContainText(TEXTES.programmeTermine);
  expect((await journal(page)).ecritures).toHaveLength(jacdac.length + 1);
  expect((await messagesVus(page)).join()).not.toContain('Installation');
});

test('a project with its own jacdac.py installs nothing', async ({ page }) => {
  await ouvrir(page);
  await code(page).fill(PROGRAMME);
  await bouton(page, TEXTES.ajouterFichier).click();
  await saisir(page.getByRole('textbox', { name: TEXTES.nomDuFichier }), 'jacdac.py');
  await page.keyboard.press('Enter');
  await bouton(page, TEXTES.essayer).click();
  await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false });
  await bouton(page, TEXTES.envoyer).click();
  await expect.poll(async () => (await journal(page)).demarrages).toBe(1);
  await expect(messages(page)).toContainText(TEXTES.programmeTermine);
  expect(Object.keys(await flash(page)).sort()).toEqual(['jacdac.py', 'main.py']);
  expect((await journal(page)).empreintes).toBe(0);
});

// annule: stopped before anything is written; interrompu: after some libraries.
for (const [action, annule, interrompu] of [
  [TEXTES.essayer, TEXTES.essaiAnnule, TEXTES.essaiAnnule],
  [TEXTES.envoyer, TEXTES.envoiAnnule, TEXTES.envoiAnnuleProjet],
]) {
  test(`${action}: Arrêter during the install, then it completes`, async ({ page }) => {
    await ouvrir(page, { dureeEcriture: 300 });
    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    await expect(messages(page)).toContainText(INSTALLATION);
    await expect.poll(async () => (await journal(page)).ecritures.length).toBeGreaterThan(1);
    await bouton(page, TEXTES.arreter).click();
    await expect(messages(page)).toContainText(interrompu);
    const { codes, demarrages } = await journal(page);
    expect([codes.length, demarrages]).toEqual([0, 0]);
    expect((await installes(page)).length).toBeLessThan(jacdac.length);

    await page.evaluate(() => window.__carte.changer({ dureeEcriture: 0 }));
    await bouton(page, action).click();
    await attendreInstallation(page);
    await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false });
    expect((await installes(page)).sort()).toEqual([...jacdac].sort());
  });

  test(`${action}: Arrêter during a download that never ends`, async ({ page }) => {
    await page.route(FICHIERS, () => {}); // no answer
    await ouvrir(page);
    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    await expect(messages(page)).toContainText(INSTALLATION);
    await bouton(page, TEXTES.arreter).click();
    await expect(messages(page)).toContainText(annule);
    await expect(bouton(page, action)).toBeEnabled();
    expect((await journal(page)).ecritures).toEqual([]);
  });

  test(`${action}, index out of reach: only a Jacdac program stops, until the network is back`, async ({
    page,
  }) => {
    let coupe = true;
    await page.route(INDEX, (r) => (coupe ? r.abort() : r.continue()));
    await ouvrir(page);
    await code(page).fill("print('simple')");
    await bouton(page, action).click();
    await expect(sortie(page)).toHaveText('simple\n', { useInnerText: false });
    await expect(messages(page)).toContainText(TEXTES.programmeTermine);
    const avant = await journal(page);

    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    await expect(messages(page)).toContainText(SANS_INDEX);
    expect((await journal(page)).codes).toEqual(avant.codes);
    expect((await journal(page)).ecritures).toEqual(avant.ecritures);

    coupe = false;
    await bouton(page, action).click();
    await attendreInstallation(page);
    await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false });
    expect(await installes(page)).toEqual(jacdac);
  });

  test(`${action}, a full board: the message, and the program does not run`, async ({ page }) => {
    await ouvrir(page, { placeFlash: 8000 });
    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    await expect(messages(page)).toContainText('La mémoire de la carte est pleine');
    const { codes, demarrages } = await journal(page);
    expect([codes.length, demarrages]).toEqual([0, 0]);
    expect(Object.keys(await flash(page)).join()).not.toContain('steami');
    await page.evaluate(() => window.__carte.changer({ placeFlash: 200_000 }));
    await bouton(page, action).click();
    await attendreInstallation(page);
    await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false });
  });

  test(`${action}: unplugged during the install, then it completes`, async ({ page }) => {
    await ouvrir(page, { dureeEcriture: 200 });
    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    await expect.poll(async () => (await journal(page)).ecritures.length).toBeGreaterThan(1);
    await page.evaluate(() => window.__carte.debrancher());
    await expect(messages(page)).toContainText(TEXTES.actionPerdue);
    await expect(messages(page)).not.toContainText('la console ne suit plus');
    await expect(pastille(page)).toHaveText(TEXTES.etatsCarte.deconnectee);
    await page.evaluate(() => {
      window.__carte.changer({ dureeEcriture: 0 });
      window.__carte.rebrancher();
    });
    // Without a board, « Essayer » is for the simulator again.
    await choisirCarte(page);
    await bouton(page, action).click();
    await attendreInstallation(page);
    await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false });
    expect((await installes(page)).sort()).toEqual([...jacdac].sort());
  });

  test(`${action}: MicroPython installed in the same click, then the library`, async ({ page }) => {
    await ouvrir(page, { version: 'v0.1.0' });
    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    const question = page.getByRole('dialog', { name: TEXTES.installationTitre });
    await question.getByRole('button', { name: /^Installer MicroPython/ }).click();
    // The simulated flash and the ten files: longer than the usual limit under load.
    await expect(sortie(page)).toHaveText('modules\n', { useInnerText: false, timeout: 20_000 });
    expect((await journal(page)).flashs).toHaveLength(1);
    expect(await installes(page)).toEqual(jacdac);
  });

  test(`${action}: Arrêter while the index never comes`, async ({ page }) => {
    await page.route(INDEX, () => {}); // no answer
    await ouvrir(page);
    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    await expect(messages(page)).toContainText('Vérification de la carte…');
    await bouton(page, TEXTES.arreter).click();
    await expect(messages(page)).toContainText(annule);
    await expect(bouton(page, action)).toBeEnabled();
    const { codes, demarrages, ecritures } = await journal(page);
    expect([codes, demarrages, ecritures]).toEqual([[], 0, []]);
  });

  test(`${action}: unplugged while the index never comes`, async ({ page }) => {
    await page.route(INDEX, () => {}); // no answer
    await ouvrir(page);
    await code(page).fill(PROGRAMME);
    await bouton(page, action).click();
    await expect(messages(page)).toContainText('Vérification de la carte…');
    await page.evaluate(() => window.__carte.debrancher());
    // Well before the limit of the request (10 s).
    await expect(messages(page)).toContainText(TEXTES.actionPerdue, { timeout: 3000 });
    await expect(pastille(page)).toHaveText(TEXTES.etatsCarte.deconnectee);
    await expect(bouton(page, action)).toBeEnabled();
  });

  for (const [cas, reponse] of [
    ['changed', { status: 200, body: 'another version' }],
    ['removed', { status: 404, body: '' }],
  ]) {
    test(`${action}, files ${cas} by a deployment since the page opened`, async ({ page }) => {
      const index = page.waitForResponse(INDEX);
      await ouvrir(page);
      await (await index).finished();
      await page.route(FICHIERS, (r) => r.fulfill(reponse));
      await code(page).fill(PROGRAMME);
      await bouton(page, action).click();
      await expect(messages(page)).toContainText('recharger la page');
      const { codes, demarrages, ecritures } = await journal(page);
      expect([codes, demarrages, ecritures]).toEqual([[], 0, []]);
      expect(await flash(page)).toEqual({});
    });
  }
}

test('a Jacdac example: tried from its preview, then from the project opened', async ({ page }) => {
  await ouvrir(page, { dureeEcriture: 60 });
  await page.goto(`/?exemple=${EXEMPLE}`);
  const apercu = page.locator('.apercu');
  await choisirCarte(page);
  await bouton(page, TEXTES.essayer).click();
  await expect(messages(page)).toContainText(INSTALLATION);
  await expect(apercu).not.toContainText(TEXTES.exempleEnCours.avant.carte);
  await attendreInstallation(page);
  await expect.poll(async () => (await journal(page)).codes.length).toBe(1);
  expect(await installes(page)).toEqual(jacdac);
  await expect(page.locator('.console-erreur')).toHaveCount(0);
  const arreter = bouton(page, TEXTES.arreter);
  if (await arreter.isEnabled()) await arreter.click();

  await bouton(page, TEXTES.exempleOuvrir).click();
  await expect(apercu).toHaveCount(0);
  await bouton(page, TEXTES.essayer).click();
  await expect.poll(async () => (await journal(page)).codes.length).toBe(2);
  const { codes, ecritures } = await journal(page);
  expect(codes[1]).toBe(codes[0]);
  expect(ecritures).toHaveLength(jacdac.length);
});
