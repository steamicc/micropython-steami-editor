// The bar of the editor, with the boxes it opens, and the left panel in a narrow
// window: folded for lack of room, opened over the code.
import { expect, test } from '@playwright/test';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { agirCarte, agirFichier, choisirCarte } from './menuFichiers.mjs';
import { remplir, saisir } from './navigateurs.mjs';

const MONTRE = 'ecran/montre';
const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const basculeGauche = (page) => bouton(page, TEXTES.panneauGauche);
const gauche = (page) => page.getByRole('complementary', { name: TEXTES.panneauFichiers });
const pastille = (page) => page.locator('.etat-carte');
const boiteCarte = (page) => page.getByRole('group', { name: TEXTES.titreCarte, exact: true });
const dessus = (page) => page.locator('.par-dessus');
const code = (page) => page.locator('.editeur-projet .cm-content');
const apercu = (page) => page.locator('.apercu');
const champ = (page) => page.getByRole('searchbox', { name: TEXTES.exemplesChercher });
const centre = async (page) => {
  const { x, width } = await page.locator('#centre').boundingBox();
  return { x, width };
};
const stockees = (page) =>
  page.evaluate((cle) => JSON.parse(localStorage.getItem(cle)), CLE_PREFERENCES);

const HAUTEUR = 800;
const largeur = (page, width) => page.setViewportSize({ width, height: HAUTEUR });

async function ouvrir(page, width, { prefs, adresse = '/' } = {}) {
  await largeur(page, width);
  if (prefs) {
    // Once: a reload must find what the editor wrote.
    await page.addInitScript(
      ([cle, valeur]) => localStorage.getItem(cle) ?? localStorage.setItem(cle, valeur),
      [CLE_PREFERENCES, JSON.stringify({ version: 1, ...prefs })],
    );
  }
  await page.goto(adresse);
  await expect(page.locator('.editeur-projet .onglet-code').first()).toBeAttached();
}

async function choisirExemple(page, id = MONTRE) {
  await onglet(page, TEXTES.ongletExemples).click();
  await champ(page).fill(id);
  await page.locator('.exemple').first().click();
  await expect(apercu(page)).toBeVisible();
}

const focusDans = (zone) => zone.evaluate((e) => e.contains(document.activeElement));

// What stays in view when a panel is open over the code.
async function verifierDessus(page, panneau, avant) {
  await expect(dessus(page)).toHaveCount(1);
  await expect(panneau).toBeInViewport({ ratio: 1 });
  expect(await focusDans(panneau)).toBe(true);
  expect(await centre(page)).toEqual(avant);
  const entete = await page.locator('.bandeau').boundingBox();
  expect((await dessus(page).boundingBox()).y).toBeGreaterThanOrEqual(entete.y + entete.height);
}

for (const [width, aGauche] of [
  [1280, true],
  [1000, true],
  [800, true],
  [799, false],
  [700, false],
]) {
  test(`${width} px: one bar, the left panel if it has its room, and nothing lost around`, async ({
    page,
  }) => {
    await ouvrir(page, width);
    await expect(gauche(page)).toHaveCount(aGauche ? 1 : 0);
    await expect(basculeGauche(page)).toHaveAttribute('aria-pressed', String(aGauche));
    await expect(dessus(page)).toHaveCount(0);
    const { height } = await page.locator('.bandeau').boundingBox();
    // At 700 px, a second row keeps the name of the project and the state of the board whole.
    expect(height).toBeLessThanOrEqual(width < 790 ? 76 : 40);
    const { x, width: large } = await centre(page);
    if (!aGauche) expect(x).toBe(0);
    // Above 1100 px the simulator has its panel on the right, after a separator.
    const droite = page.locator('#droite');
    await expect(droite).toHaveCount(width > 1100 ? 1 : 0);
    if (width > 1100) {
      const simulateur = await droite.boundingBox();
      expect(simulateur.x - (x + large)).toBeLessThan(10);
      expect(simulateur.x + simulateur.width).toBeCloseTo(width, 0);
    } else expect(x + large).toBeCloseTo(width, 0);
    // Folding stores nothing.
    expect(await stockees(page)).toBeNull();
  });
}

test('700 px, left panel: opened over the code, closed by every way', async ({ page }) => {
  await ouvrir(page, 700);
  const avant = await centre(page);
  const ferme = async () => {
    await expect(dessus(page)).toHaveCount(0);
    await expect(gauche(page)).toHaveCount(0);
    await expect(basculeGauche(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(basculeGauche(page)).toBeFocused();
  };
  const ouvert = async () => {
    await verifierDessus(page, gauche(page), avant);
    await expect(basculeGauche(page)).toHaveAttribute('aria-pressed', 'true');
  };

  await basculeGauche(page).click();
  await ouvert();
  await basculeGauche(page).click();
  await ferme();

  await code(page).click();
  await page.keyboard.press('Control+b');
  await ouvert();
  await page.keyboard.press('Control+b');
  await ferme();

  await page.keyboard.press('Control+b');
  await ouvert();
  await page.keyboard.press('Escape');
  await ferme();

  await basculeGauche(page).click();
  await ouvert();
  const { x, y, width } = await gauche(page).boundingBox();
  await page.mouse.click(x + width + 20, y + 200);
  await ferme();
  expect(await stockees(page)).toBeNull();
});

test('700 px: Tab goes from the header to the panel, never to the code behind', async ({
  page,
}) => {
  await ouvrir(page, 700);
  await basculeGauche(page).click();
  const vus = new Set();
  for (let i = 0; i < 40; i += 1) {
    await page.keyboard.press(i < 20 ? 'Tab' : 'Shift+Tab');
    vus.add(
      await page.evaluate(() => {
        const e = document.activeElement;
        if (e.closest('.disposition')) return 'code';
        if (e.closest('.par-dessus')) return 'panel';
        return e.closest('.bandeau') ? 'header' : 'other';
      }),
    );
  }
  expect(vus.has('panel')).toBe(true);
  expect(vus.has('header')).toBe(true);
  expect(vus.has('code')).toBe(false);
});

test('1000 px: the left panel still works as in a wide window', async ({ page }) => {
  await ouvrir(page, 1000);
  await basculeGauche(page).click();
  await expect(gauche(page)).toHaveCount(0);
  await expect(basculeGauche(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await stockees(page)).toMatchObject({ gauche: false });
  await page.keyboard.press('Control+b');
  await expect(gauche(page)).toBeVisible();
  await expect(dessus(page)).toHaveCount(0);
  expect(await stockees(page)).toMatchObject({ gauche: true });
});

test('a window resized both ways gives the panel back, and stores nothing', async ({ page }) => {
  await ouvrir(page, 1280, { prefs: { ongletGauche: 'exemples' } });
  const avant = await stockees(page);
  await champ(page).fill('boussole');
  await largeur(page, 1000);
  await expect(gauche(page)).toBeVisible();
  await largeur(page, 700);
  await expect(gauche(page)).toHaveCount(0);
  // The focus was in the panel: the shortcuts still answer.
  await page.keyboard.press('Control+b');
  await expect(champ(page)).toHaveValue('boussole');
  expect(await stockees(page)).toEqual(avant);

  // Open over the code while the window grows: the panel as the student left it.
  await largeur(page, 1280);
  await expect(dessus(page)).toHaveCount(0);
  await expect(champ(page)).toHaveValue('boussole');
  await expect(onglet(page, TEXTES.ongletExemples)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Control+b');
  await expect(gauche(page)).toHaveCount(0);
  await page.keyboard.press('Control+b');
  expect(await stockees(page)).toMatchObject({ gauche: true });

  // It does not come back by itself over the code.
  await largeur(page, 700);
  await expect(dessus(page)).toHaveCount(0);
});

test('700 px: Escape closes the panel and keeps the search', async ({ page }) => {
  await ouvrir(page, 700);
  await basculeGauche(page).click();
  await onglet(page, TEXTES.ongletExemples).click();
  await champ(page).fill('snake');
  await page.keyboard.press('Escape');
  await expect(dessus(page)).toHaveCount(0);
  await basculeGauche(page).click();
  await expect(onglet(page, TEXTES.ongletExemples)).toHaveAttribute('aria-selected', 'true');
  await expect(champ(page)).toHaveValue('snake');
});

test('700 px: an example chosen closes the panel, the focus goes to the preview', async ({
  page,
}) => {
  await ouvrir(page, 700);
  await basculeGauche(page).click();
  await choisirExemple(page);
  await expect(dessus(page)).toHaveCount(0);
  await expect(apercu(page)).toBeFocused();
  // Again, the same one.
  await basculeGauche(page).click();
  await page.locator('.exemple[aria-current]').click();
  await expect(dessus(page)).toHaveCount(0);
  await expect(apercu(page)).toBeFocused();
});

test('700 px: a file chosen or added closes the panel, the focus goes to the code', async ({
  page,
}) => {
  await ouvrir(page, 700);
  await basculeGauche(page).click();
  await bouton(page, TEXTES.ajouterFichier).click();
  // Escape is for the dialog first.
  await page.keyboard.press('Escape');
  await expect(gauche(page)).toBeVisible();
  await expect(bouton(page, TEXTES.ajouterFichier)).toBeFocused();
  await bouton(page, TEXTES.ajouterFichier).click();
  await saisir(page.getByRole('textbox', { name: TEXTES.nomDuFichier }), 'aide.py');
  await page.keyboard.press('Enter');
  await expect(dessus(page)).toHaveCount(0);
  await expect(onglet(page, 'aide.py')).toHaveAttribute('aria-selected', 'true');
  await expect(code(page)).toBeFocused();

  await basculeGauche(page).click();
  await gauche(page).getByRole('button', { name: 'main.py', exact: true }).click();
  await expect(dessus(page)).toHaveCount(0);
  await expect(onglet(page, 'main.py')).toHaveAttribute('aria-selected', 'true');
  await expect(code(page)).toBeFocused();

  // Escape closes the menu of a file, and leaves the panel open over the code.
  await basculeGauche(page).click();
  await bouton(page, TEXTES.actionsFichier('aide.py')).click();
  await expect(page.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  await expect(gauche(page)).toBeVisible();

  // A file deleted: nothing was chosen, the panel stays, with the focus.
  await agirFichier(page, 'supprimer', 'aide.py');
  await page.getByRole('dialog').getByRole('button', { name: TEXTES.supprimer }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(gauche(page)).toBeVisible();
  expect(await focusDans(gauche(page))).toBe(true);
});

test('700 px: a file of the board opened closes the panel', async ({ page }) => {
  await installerFausseCarte(page, { fichiers: { 'mesures.csv': '1;2' } });
  await ouvrir(page, 700);
  await basculeGauche(page).click();
  await bouton(page, TEXTES.carteLire).click();
  await bouton(page, TEXTES.carteNom.ouvrir('mesures.csv')).click();
  await expect(onglet(page, 'mesures.csv')).toHaveAttribute('aria-selected', 'true');
  await expect(dessus(page)).toHaveCount(0);
  await expect(code(page)).toBeFocused();
});

test('left for « Préparer les cartes » while a file of the board is read: the project stays', async ({
  page,
}) => {
  await installerFausseCarte(page, { fichiers: { 'mesures.csv': '1;2' }, dureeLecture: 800 });
  await ouvrir(page, 1280);
  await bouton(page, TEXTES.carteLire).click();
  const fichier = bouton(page, TEXTES.carteNom.ouvrir('mesures.csv'));
  await fichier.click();
  await expect.poll(() => page.evaluate(() => window.__carte.journal.lectures.length)).toBe(1);
  await page.evaluate(() => {
    window.location.hash = '#preparer';
  });
  await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
  await page.getByRole('link', { name: 'Retour à l’éditeur' }).click();
  // The reading has ended.
  await expect(fichier).toBeEnabled();
  await expect(onglet(page, 'main.py')).toBeVisible();
  await expect(onglet(page, 'mesures.csv')).toHaveCount(0);
});

test('700 px: what the board answers to the panel shows in the panel', async ({ page }) => {
  test.slow(); // the sequence waits for a board that never answers
  await installerFausseCarte(page, { muette: true });
  await ouvrir(page, 700);
  await basculeGauche(page).click();
  await bouton(page, TEXTES.carteLire).click();
  const erreur = dessus(page).locator('.message-carte-erreur');
  await expect(erreur).toHaveText(TEXTES.carteSansReponse, { timeout: 20_000 });
  await expect(erreur).toBeInViewport({ ratio: 1 });
});

for (const width of [1280, 1000, 700]) {
  test(`${width} px: the board is connected from the box under its state`, async ({ page }) => {
    await installerFausseCarte(page);
    await ouvrir(page, width);
    await expect(boiteCarte(page)).toBeHidden();
    await pastille(page).focus();
    await page.keyboard.press('Enter');
    await expect(boiteCarte(page)).toBeInViewport({ ratio: 1 });
    await expect(pastille(page)).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Tab');
    await expect(bouton(page, TEXTES.connecter)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(pastille(page)).toHaveText(TEXTES.etatsCarte.connectee);
    await expect(pastille(page)).toBeInViewport({ ratio: 1 });
    await expect(bouton(page, TEXTES.deconnecter)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(boiteCarte(page)).toBeHidden();
    await expect(pastille(page)).toBeFocused();
    await expect(pastille(page)).toHaveAttribute('aria-expanded', 'false');
  });
}

test('the box of the help: what Essayer does, the version; a click beside it closes it', async ({
  page,
}) => {
  await ouvrir(page, 700);
  const boite = page.getByRole('group', { name: TEXTES.aide, exact: true });
  await bouton(page, TEXTES.aide).click();
  await expect(boite).toBeInViewport({ ratio: 1 });
  await expect(boite).toContainText(TEXTES.aideEssayer);
  await expect(boite).toContainText(/version \S+/);
  await expect(boite).toContainText(TEXTES.versionPreliminaire);
  // One box at a time.
  await pastille(page).click();
  await expect(boite).toBeHidden();
  await expect(boiteCarte(page)).toBeVisible();
  // Without WebUSB the box says more, and goes down over the middle of the code.
  await code(page).click({ position: { x: 20, y: 60 } });
  await expect(boiteCarte(page)).toBeHidden();
});

test('Escape closes the box, and leaves the panel under it open', async ({ page }) => {
  await ouvrir(page, 700);
  await basculeGauche(page).click();
  await pastille(page).click();
  await expect(boiteCarte(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(boiteCarte(page)).toBeHidden();
  await expect(gauche(page)).toBeVisible();
});

test('a button with an icon alone says its name on hover and on keyboard focus', async ({
  page,
}) => {
  await ouvrir(page, 1280);
  const bulle = page.locator('.info-bulle');
  const nouveau = bouton(page, TEXTES.nouveau);
  await expect(bulle).toBeHidden();
  await nouveau.hover();
  await expect(bulle).toHaveText(TEXTES.nouveauBulle);
  await expect(bulle).toBeInViewport({ ratio: 1 });
  await page.mouse.move(600, 300);
  await expect(bulle).toBeHidden();

  await page.locator('.projet-nom').focus();
  await page.keyboard.press('Tab');
  await expect(nouveau).toBeFocused();
  await expect(bulle).toHaveText(TEXTES.nouveauBulle);
  await page.keyboard.press('Tab');
  await expect(bulle).toHaveText(TEXTES.ouvrirBulle);
  await page.keyboard.press('Escape');
  await expect(bulle).toBeHidden();

  // The last one of the bar: not cut by the edge of the window.
  await bouton(page, TEXTES.panneauBas).hover();
  await expect(bulle).toHaveText(TEXTES.titreBas);
  await expect(bulle).toBeInViewport({ ratio: 1 });
});

for (const width of [1280, 1000, 700]) {
  test(`${width} px: every button without words has a name and a tooltip`, async ({ page }) => {
    await ouvrir(page, width);
    const muets = await page.locator('button').evaluateAll((l) =>
      l
        .filter((b) => b.checkVisibility() && !b.innerText.trim())
        .filter((b) => !b.getAttribute('aria-label') || !(b.dataset.bulle || b.title))
        .map((b) => b.outerHTML.slice(0, 120)),
    );
    expect(muets).toEqual([]);
  });
}

test('1280 × 800: 20 lines of code in view, with the console open', async ({ page }) => {
  // A board can be used: without WebUSB, a message takes a line of this place.
  await installerFausseCarte(page);
  await ouvrir(page, 1280);
  await bouton(page, TEXTES.conseilFermer).click();
  await code(page).fill(Array.from({ length: 40 }, (_, i) => `x${i} = ${i}`).join('\n'));
  const { clientHeight } = await page
    .locator('.editeur-projet .cm-scroller')
    .evaluate((e) => ({ clientHeight: e.clientHeight }));
  expect(clientHeight / 22).toBeGreaterThanOrEqual(20);
});

for (const width of [1280, 1000, 700]) {
  test(`${width} px: a question during a run shows over everything`, async ({ page }) => {
    await installerFausseCarte(page, { version: 'v0.1.0' });
    await ouvrir(page, width);
    const question = page.getByRole('dialog', { name: TEXTES.installationTitre });
    await choisirCarte(page);
    await bouton(page, TEXTES.essayer).click();
    await expect(question).toBeInViewport({ ratio: 1 });
    await question.getByRole('button', { name: TEXTES.annuler }).click();
    await expect(question).toHaveCount(0);
    await expect(bouton(page, TEXTES.essayer)).toBeFocused();
    if (width !== 700) return;

    // The panel opened after the click, before the question.
    await page.evaluate(
      ([essayer, panneau]) => {
        [...document.querySelectorAll('.actions-carte button')]
          .find((b) => b.textContent === essayer)
          .click();
        document.querySelector(`[aria-label="${panneau}"]`).click();
      },
      [TEXTES.essayer, TEXTES.panneauGauche],
    );
    await expect(question).toBeInViewport({ ratio: 1 });
    await expect(gauche(page)).toBeVisible();
    const annuler = question.getByRole('button', { name: TEXTES.annuler });
    await expect(annuler).toBeFocused();
    // Escape answers the question, not the panel.
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(gauche(page)).toBeVisible();
    expect(await focusDans(gauche(page))).toBe(true);
  });
}

test.describe('the ?exemple= address', () => {
  const adresse = `/?exemple=${encodeURIComponent(MONTRE)}`;

  test('700 px: the preview shows alone, and the left panel keeps its preference', async ({
    page,
  }) => {
    await ouvrir(page, 700, { prefs: { gauche: false }, adresse });
    await expect(apercu(page)).toBeVisible();
    await expect(dessus(page)).toHaveCount(0);
    await expect(gauche(page)).toHaveCount(0);
    expect((await stockees(page)).gauche).toBe(false);
    // Opened, the panel shows the example in its list.
    await basculeGauche(page).click();
    const entree = page.locator('[data-groupe="ecran"] .exemple[aria-current]');
    await expect(entree).toBeInViewport({ ratio: 1 });
    await largeur(page, 1280);
    await expect(apercu(page)).toBeVisible();
    await expect(gauche(page)).toHaveCount(0);
  });

  test('1000 px: the left panel has its room, it shows as in a wide window', async ({ page }) => {
    await ouvrir(page, 1000, { prefs: { gauche: false }, adresse });
    await expect(apercu(page)).toBeVisible();
    await expect(gauche(page)).toBeVisible();
    await expect(dessus(page)).toHaveCount(0);
    expect((await stockees(page)).gauche).toBe(true);
  });

  test('700 px: an unknown example gives the way to the list', async ({ page }) => {
    await ouvrir(page, 700, { adresse: '/?exemple=ecran/disparu' });
    await expect(page.getByRole('alert')).toContainText(TEXTES.exempleAdresse);
    await bouton(page, TEXTES.afficherExemples).click();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(champ(page)).toBeVisible();
    expect(await focusDans(gauche(page))).toBe(true);
    expect((await stockees(page)).gauche).toBe(true);
  });
});

test('700 px: a message about the board opens the box of the board', async ({ page }) => {
  await installerFausseCarte(page, { version: 'v0.1.0' });
  await ouvrir(page, 700);
  await choisirCarte(page);
  await bouton(page, TEXTES.essayer).click();
  await bouton(page, TEXTES.continuerSansMiseAJour).click();
  const avertissement = page.locator('.message-carte-avertissement');
  await expect(avertissement).toContainText(TEXTES.firmwareAncienBref);
  await bouton(page, TEXTES.afficherCarte).click();
  // Whole next to the button it is about.
  await expect(boiteCarte(page).getByText(TEXTES.firmwareAncien)).toBeInViewport({ ratio: 1 });
  await expect(bouton(page, TEXTES.deconnecter)).toBeFocused();
});

test('without WebUSB, the reason shows under the code and in the box of the board', async ({
  page,
}) => {
  await page.addInitScript(() => {
    delete Navigator.prototype.usb;
  });
  await ouvrir(page, 1000);
  await expect(page.locator('.disposition .messages-carte')).toContainText(/Chrome ou Edge/);
  await pastille(page).click();
  await expect(boiteCarte(page)).toContainText('Chrome ou Edge');
  await expect(page.getByRole('link', { name: TEXTES.telechargerFirmware })).toBeVisible();
});

// The lines of code of the preview that can be read whole.
const lignesVues = (page) =>
  page.locator('.apercu .cm-scroller').evaluate((e) => {
    const zone = e.closest('.apercu').getBoundingClientRect();
    const { top } = e.getBoundingClientRect();
    const bas = Math.min(top + e.clientHeight, zone.bottom);
    return [...e.querySelectorAll('.cm-line')].filter((l) => {
      const r = l.getBoundingClientRect();
      return r.top >= top && r.bottom <= bas;
    }).length;
  });

for (const width of [1000, 800, 700]) {
  test(`${width} px, an example runs: lines of code in view, the sentence whole`, async ({
    page,
  }) => {
    await installerFausseCarte(page);
    await ouvrir(page, width, { adresse: `/?exemple=${encodeURIComponent(MONTRE)}` });
    await expect(page.locator('.conseil')).toBeVisible();
    await choisirCarte(page);
    await bouton(page, TEXTES.essayer).click();
    const phrase = page.locator('.apercu-etat');
    await expect(phrase).toContainText('Programme en cours');
    const coupe = () => phrase.evaluate((e) => e.scrollWidth - e.clientWidth);
    await expect.poll(coupe).toBeLessThanOrEqual(1);
    await expect.poll(() => lignesVues(page)).toBeGreaterThanOrEqual(3);
  });
}

for (const width of [1000, 800, 700]) {
  test(`${width} px, an older MicroPython: the button is whole, and takes no line of code`, async ({
    page,
  }) => {
    await installerFausseCarte(page, { version: 'v0.1.0' });
    const adresse = `/?exemple=${encodeURIComponent(MONTRE)}`;
    await ouvrir(page, width, { adresse });
    await choisirCarte(page);
    await bouton(page, TEXTES.essayer).click();
    await bouton(page, TEXTES.continuerSansMiseAJour).click();
    const afficher = bouton(page, TEXTES.afficherCarte);
    await expect(page.locator('.messages-carte')).toContainText('Programme en cours.');
    await expect(afficher).toBeInViewport({ ratio: 1 });
    const { height } = await afficher.boundingBox();
    expect(height).toBeLessThanOrEqual(36);
    expect(await afficher.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
    // Not the lines of code: the header of the preview is whole or short, as room allows.
    expect(await lignesVues(page)).toBeGreaterThanOrEqual(2);
    const hauteur = async () => (await page.locator('.messages-carte').boundingBox()).height;
    const avec = await hauteur();
    // The message of before, without a button.
    await page.locator('.message-carte-avertissement').evaluate((e, texte) => {
      e.textContent = texte;
    }, TEXTES.firmwareAncien);
    expect(avec).toBeLessThanOrEqual((await hauteur()) + 1);
  });
}

for (const width of [1280, 1101, 700]) {
  for (const projet of [
    'Station météo du lycée : température, humidité et pression',
    'WWWWWWWWWWWWWWWWWWWW',
  ]) {
    test(`${width} px, an example runs: only the name ${projet.slice(0, 7)}... is cut`, async ({
      page,
    }) => {
      await installerFausseCarte(page);
      await ouvrir(page, width, { adresse: `/?exemple=${encodeURIComponent(MONTRE)}` });
      await page.locator('.projet-nom').click();
      const nom = page.getByRole('textbox', { name: TEXTES.nomDuProjet });
      await saisir(nom, projet);
      await nom.press('Enter');
      await choisirCarte(page);
      await bouton(page, TEXTES.essayer).click();
      const phrase = page.locator('.apercu-etat');
      const { avant, apres } = TEXTES.exempleEnCours;
      await expect(phrase).toHaveText(`${avant.carte}${projet}${apres}`);
      expect(await phrase.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
      // The start of the name shows, and all that is around it.
      const r = await phrase.evaluate((e) => {
        const [debut, milieu, fin] = [...e.querySelectorAll('span span')];
        const zone = e.getBoundingClientRect();
        // The text itself: a span in a line has no width of its own (clientWidth is 0).
        const coupe = (x) => {
          const texte = document.createRange();
          texte.selectNodeContents(x);
          const bord = x.clientWidth > 0 ? x.getBoundingClientRect() : zone;
          return [...texte.getClientRects()].some(
            (t) => t.left < bord.left - 1 || t.right > Math.min(bord.right, zone.right) + 1,
          );
        };
        return {
          nom: milieu.getBoundingClientRect().width,
          coupes: [debut, fin].filter(coupe).length,
        };
      });
      expect(r.nom).toBeGreaterThan(30);
      expect(r.coupes).toBe(0);
    });
  }
}

for (const width of [1000, 800]) {
  test(`${width} px: the left panel keeps room for the actions of the files`, async ({ page }) => {
    await ouvrir(page, width, { prefs: { tailles: { gauche: 18, bas: null, droite: 26 } } });
    const avant = await stockees(page);
    const colonne = gauche(page);
    const large = async () => (await colonne.boundingBox()).width;
    await bouton(page, TEXTES.ajouterFichier).click();
    await saisir(page.getByRole('textbox', { name: TEXTES.nomDuFichier }), 'capteurs.py');
    await page.keyboard.press('Enter');
    const menu = bouton(page, TEXTES.actionsFichier('capteurs.py'));
    await expect(menu).toBeInViewport({ ratio: 1 });
    // Not cut by the panel, and Escape closes the menu only.
    await menu.click();
    for (const entree of await page.getByRole('menuitem').all()) {
      await expect(entree).toBeInViewport({ ratio: 1 });
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem')).toHaveCount(0);
    const depasse = () =>
      colonne.evaluate((e) => {
        const bord = e.querySelector('.fichiers').getBoundingClientRect().right;
        return [...e.querySelectorAll('.fichier-action')].some(
          (a) => a.getBoundingClientRect().right > bord + 0.5,
        );
      });
    expect(await depasse()).toBe(false);
    expect(await stockees(page)).toEqual(avant);

    const poignee = page.locator('.poignee-verticale');
    const tirer = async (dx) => {
      const b = await poignee.boundingBox();
      await page.mouse.move(b.x, b.y + 100);
      await page.mouse.down();
      await page.mouse.move(b.x + dx, b.y + 100, { steps: 5 });
      await page.mouse.up();
    };
    await tirer(-150);
    expect(await depasse()).toBe(false);
    await tirer(60);
    const choisie = await large();
    expect(choisie).toBeGreaterThan(250);
    const { tailles } = await stockees(page);
    await page.reload();
    await expect(colonne).toBeVisible();
    expect(Math.abs((await large()) - choisie)).toBeLessThan(5);
    expect((await stockees(page)).tailles).toEqual(tailles);
  });
}

test('700 px: another project opened closes the panel, the focus goes to its code', async ({
  page,
}) => {
  await ouvrir(page, 700);
  await remplir(page, 'x = 1');
  await basculeGauche(page).click();
  await expect(dessus(page)).toHaveCount(1);
  await bouton(page, TEXTES.nouveau).click();
  await expect(dessus(page)).toHaveCount(0);
  await expect(code(page)).toContainText('ecran');
  await expect(code(page)).toBeFocused();
  await basculeGauche(page).click();
  await page.getByRole('navigation').getByRole('button', { name: TEXTES.ouvrir }).click();
  await page.locator('.projet-ouvrir').last().click();
  await expect(code(page)).toHaveText('x = 1');
  await expect(dessus(page)).toHaveCount(0);
  await expect(code(page)).toBeFocused();
});

for (const [depart, arrivee] of [
  [1280, 700],
  [700, 1280],
]) {
  test(`a file being named from ${depart} to ${arrivee} px keeps its dialog and its name`, async ({
    page,
  }) => {
    await ouvrir(page, depart);
    const ajouter = async () => {
      if (depart === 700) await basculeGauche(page).click();
      await bouton(page, TEXTES.ajouterFichier).click();
    };
    const nom = page.getByRole('textbox', { name: TEXTES.nomDuFichier });
    await ajouter();
    await saisir(nom, 'aide.py');
    await largeur(page, arrivee);
    await expect(gauche(page)).toHaveCount(arrivee === 700 ? 0 : 1);
    await expect(nom).toHaveValue('aide.py');
    await expect(nom).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(onglet(page, 'aide.py')).toHaveAttribute('aria-selected', 'true');
    await expect(code(page)).toBeFocused();

    // Cancelled: the button that opened it is gone, the shortcuts still answer.
    await largeur(page, depart);
    await ajouter();
    await largeur(page, arrivee);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.press('Control+b');
    await expect(gauche(page)).toHaveCount(arrivee === 700 ? 1 : 0);
  });
}

test('a file of the board about to be deleted keeps its question in a narrower window', async ({
  page,
}) => {
  await installerFausseCarte(page, { fichiers: { 'mesures.csv': '1;2' } });
  await ouvrir(page, 1280);
  await bouton(page, TEXTES.carteLire).click();
  await agirCarte(page, 'supprimer', 'mesures.csv');
  await largeur(page, 700);
  const question = page.getByRole('dialog', { name: TEXTES.carteConfirmerTitre });
  await question.getByRole('button', { name: TEXTES.supprimer }).click();
  await expect(question).toHaveCount(0);
  await expect(page.locator('.messages-carte')).toContainText(TEXTES.carteSupprime('mesures.csv'));
  expect(await page.evaluate(() => window.__carte.fichiers())).toEqual({});
});

for (const arrivee of [1280, 700]) {
  test(`the board unplugged with its delete question open, at ${arrivee} px: the shortcuts still answer`, async ({
    page,
  }) => {
    await installerFausseCarte(page, { fichiers: { 'mesures.csv': '1;2' } });
    await ouvrir(page, 1280);
    await bouton(page, TEXTES.carteLire).click();
    await agirCarte(page, 'supprimer', 'mesures.csv');
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await largeur(page, arrivee);
    await expect(gauche(page)).toHaveCount(arrivee === 700 ? 0 : 1);
    await page.evaluate(() => window.__carte.debrancher());
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // With its panel in view, the title of the section takes the focus.
    if (arrivee === 1280) {
      await expect(page.getByRole('heading', { name: TEXTES.sectionCarte })).toBeFocused();
    }
    await page.keyboard.press('Control+b');
    await expect(gauche(page)).toHaveCount(arrivee === 700 ? 1 : 0);
  });
}

test('700 px: nothing of the curves shows through an open panel', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page, 700);
  await onglet(page, TEXTES.ongletCourbes).click();
  await remplir(page, 'while True:\n    pass');
  await choisirCarte(page);
  await bouton(page, TEXTES.essayer).click();
  await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
  await page.evaluate(() => window.__carte.imprimer('temp: 21\r\ntemp: 22\r\n'));
  const entete = page.locator('.courbes-entete');
  await expect(entete).toBeVisible();
  await basculeGauche(page).click();
  // inert hides the curves from elementFromPoint: without it, what is painted on top.
  const dessusTout = await entete.evaluate((e) => {
    const { left, top, width, height } = e.getBoundingClientRect();
    e.closest('[inert]').inert = false;
    const vu = document.elementFromPoint(left + width / 2, top + height / 2);
    return Boolean(vu.closest('.par-dessus'));
  });
  expect(dessusTout).toBe(true);
});

test('1280 px: separators grab from ±10 px with a fine pointer without blocking bottom tabs', async ({
  page,
}) => {
  await ouvrir(page, 1280);
  const verticale = page.locator('.poignee-verticale').first();
  const horizontale = page.locator('.poignee-horizontale');
  expect((await verticale.boundingBox()).width).toBe(1);
  expect((await horizontale.boundingBox()).height).toBe(1);

  const largeurGauche = async () => (await gauche(page).boundingBox()).width;
  const hauteurBas = async () => (await page.locator('#bas').boundingBox()).height;

  // Vertical separator: drag starting 10 px left, then 10 px right of its center.
  for (const [decalage, dx] of [
    [-10, 40],
    [10, -40],
  ]) {
    const avant = await largeurGauche();
    const b = await verticale.boundingBox();
    const x = b.x + b.width / 2 + decalage;
    const y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 6 });
    await page.mouse.up();
    const apres = await largeurGauche();
    if (dx > 0) expect(apres).toBeGreaterThan(avant + 20);
    else expect(apres).toBeLessThan(avant - 20);
  }

  // Horizontal separator: drag starting 10 px above, then 10 px below its center.
  for (const [decalage, dy] of [
    [-10, -50],
    [10, 50],
  ]) {
    const avant = await hauteurBas();
    const b = await horizontale.boundingBox();
    const x = b.x + b.width / 2;
    const y = b.y + b.height / 2 + decalage;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + dy, { steps: 6 });
    await page.mouse.up();
    const apres = await hauteurBas();
    if (dy < 0) expect(apres).toBeGreaterThan(avant + 20);
    else expect(apres).toBeLessThan(avant - 20);
  }

  // Bottom tabs adjacent to the horizontal separator remain clickable across their full height.
  const courbes = onglet(page, TEXTES.ongletCourbes);
  const consoleOnglet = onglet(page, TEXTES.ongletConsole);
  const boxCourbes = await courbes.boundingBox();
  await courbes.click({ position: { x: boxCourbes.width / 2, y: 2 } });
  await expect(courbes).toHaveAttribute('aria-selected', 'true');
  const boxConsole = await consoleOnglet.boundingBox();
  await consoleOnglet.click({ position: { x: boxConsole.width / 2, y: boxConsole.height - 2 } });
  await expect(consoleOnglet).toHaveAttribute('aria-selected', 'true');
  await courbes.click({ position: { x: boxCourbes.width / 2, y: boxCourbes.height / 2 } });
  await expect(courbes).toHaveAttribute('aria-selected', 'true');
});

test('1280 px: hidden simulator and bottom panels reopen when an action needs them', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page, 1280, { prefs: { droite: false, bas: false } });
  const droite = page.locator('#droite');
  const bas = page.locator('#bas');
  await expect(droite).toHaveCount(0);
  await expect(bas).toHaveCount(0);

  // Choosing Simulator reveals the right panel.
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await expect(droite).toBeVisible();
  // Switching to Carte leaves the right panel open on a wide screen.
  await choisirCarte(page);
  await expect(droite).toBeVisible();
  // Essayer on Carte reopens the hidden bottom panel on the console.
  await remplir(page, 'print("ok")');
  await bouton(page, TEXTES.essayer).click();
  await expect(bas).toBeVisible();
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
  await expect(droite).toBeVisible();
});

test('800 px: hidden bottom panel reopens on Simulator when chosen', async ({ page }) => {
  await ouvrir(page, 800, { prefs: { bas: false, ongletBas: 'console' } });
  const bas = page.locator('#bas');
  await expect(bas).toHaveCount(0);
  await bouton(page, TEXTES.cibles.simulateur.nom).click();
  await expect(bas).toBeVisible();
  await expect(onglet(page, TEXTES.ongletSimulateur)).toHaveAttribute('aria-selected', 'true');
});
