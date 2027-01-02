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

// The fonts of the page (Inter, font-display: swap) held back 1.5 s, as on a slow
// network: until then a fallback font draws the header, taller here (a wide font wraps
// the notice).
async function retarderPolices(page) {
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
}

// The page laid out for good: its fonts there (Inter comes after the first layout and
// changes the height of the header, #303), and its panels the same from one look to the
// next. A layout read before would not be the one of the page.
async function posee(page) {
  await page.evaluate(() => document.fonts.ready);
  let derniere = null;
  await expect
    .poll(
      async () => {
        const vue = JSON.stringify(await boites(page));
        const meme = vue === derniere;
        derniere = vue;
        return meme;
      },
      { intervals: [100] },
    )
    .toBe(true);
}

async function ouvrir(page, width, height = 720) {
  await page.setViewportSize({ width, height });
  await installerFausseCarte(page);
  await page.goto('/');
  await expect(page.locator('.editeur-projet .onglet-code').first()).toBeAttached();
  await posee(page);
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
  await retarderPolices(page);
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

// The fonts held back: the layout of before is read once they are there (#303).
test('1280 px: the left panel shown while presenting leaves the layout of before', async ({
  page,
}) => {
  await retarderPolices(page);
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

// The simulator in mirror: while presenting, aimed at the board, the board and the
// simulator run the same program; the console is that of the board.
test.describe('the simulator in mirror', () => {
  // The simulator needs it (playwright.config.mjs).
  test.use({ serviceWorkers: 'allow' });
  test.setTimeout(90_000);
  // Loading the engine takes seconds on a machine that runs other tests.
  const CHARGEMENT = { timeout: 45_000 };

  const panneau = (page) =>
    page.getByRole('region', { name: TEXTES.ongletSimulateur, exact: true });
  const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
  const cible = (page, nom) => bouton(page, TEXTES.cibles[nom].nom);
  const etatSimulateur = (page) => page.locator('.messages-simulateur');
  const codes = (page) => page.evaluate(() => window.__carte.journal.codes.join('\n'));
  const essayer = (page) => bouton(page, TEXTES.essayer).click();
  const arreter = (page) => bouton(page, TEXTES.arreter).click();
  // Painted white by the program: nothing is white before it runs.
  const blancs = (page) =>
    page.locator('.simu-ecran').evaluate((toile) => {
      const { data } = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height);
      let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] && data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 255) n += 1;
      }
      return n;
    });
  const dessine = (page) => expect.poll(() => blancs(page), CHARGEMENT).toBeGreaterThan(0);

  // A white screen, then a loop (the fake board runs it until stopped).
  const PROGRAMME = [
    'from time import sleep_ms',
    'from steami import Screen',
    'from steami_screen import WHITE',
    '',
    'ecran = Screen()',
    'ecran.clear(WHITE)',
    'ecran.show()',
    "print('miroir')",
    'while True:',
    '    sleep_ms(50)',
  ].join('\n');

  async function connecter(page) {
    await page.locator('.etat-carte').click();
    await bouton(page, TEXTES.connecter).click();
    await expect(page.locator('.etat-carte-connectee')).toBeVisible();
    await page.keyboard.press('Escape');
  }

  // The board connected, the program written; presenting, the simulator ready.
  // The board connected, the program written; presenting, the simulator ready (pret).
  async function enMiroir(page, programme = PROGRAMME, { presenter = true, pret = true } = {}) {
    await ouvrir(page, 1280);
    await remplir(page, programme);
    await connecter(page);
    await expect(cible(page, 'carte')).toHaveAttribute('aria-pressed', 'true');
    if (!presenter) return;
    await bouton(page, TEXTES.presentation).click();
    if (pret) await expect(panneau(page)).toContainText(TEXTES.miroirLegende, CHARGEMENT);
  }

  // The engine made slow: from the loading numero (1 for the first), its « pret » is held
  // back 3 s.
  const retenirPret = (page, numero) =>
    page.addInitScript((depuis) => {
      let prets = 0;
      window.Worker = class extends window.Worker {
        addEventListener(type, ecouteur, ...reste) {
          if (type !== 'message') return super.addEventListener(type, ecouteur, ...reste);
          return super.addEventListener(
            type,
            (evenement) => {
              if (evenement.data?.type !== 'pret') return ecouteur(evenement);
              prets += 1;
              return prets < depuis
                ? ecouteur(evenement)
                : setTimeout(() => ecouteur(evenement), 3000);
            },
            ...reste,
          );
        }
      };
    }, numero);

  test('Essayer runs it on the board and in the simulator; Arrêter stops both', async ({
    page,
  }) => {
    await enMiroir(page);
    await essayer(page);
    await expect.poll(() => codes(page)).toContain("print('miroir')");
    await dessine(page);
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await page.evaluate(() => window.__carte.imprimer('de la carte'));
    await expect(sortie(page)).toContainText('de la carte');
    await expect(panneau(page)).toContainText(TEXTES.miroirLegende);

    await arreter(page);
    await expect(page.locator('.etat-carte')).not.toHaveText(TEXTES.etatsCarte.programme);
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurFins.arret);
  });

  test('the exchange chosen in the simulator is forgotten with the run of the mirror', async ({
    page,
  }) => {
    const tours = (n) =>
      `from steami import Steami\nbus = Steami.i2c()\nfor i in range(${n}):\n    bus.readfrom_mem(0x76, 0xD0, 1)\n    bus.readfrom_mem(0x20, 0x09, 1)\nprint('fini')\n`;
    const lignes = page.locator('.echanges-liste > li');
    const analyseur = page.getByRole('tab', { name: TEXTES.ongletAnalyseur, exact: true });
    await enMiroir(page, tours(4));
    await cible(page, 'simulateur').click();
    await essayer(page);
    await analyseur.click();
    await expect(lignes).toHaveCount(8, CHARGEMENT);
    await lignes.nth(2).click();
    await expect(page.locator('.echanges-phrase')).toBeVisible();
    await cible(page, 'carte').click();
    await remplir(page, tours(60));
    await essayer(page);
    await expect(panneau(page)).toContainText(TEXTES.miroirLegende);
    await cible(page, 'simulateur').click();
    await analyseur.click();
    await expect(lignes).toHaveCount(120, CHARGEMENT);
    await expect(page.locator('.echanges-phrase')).toHaveCount(0);
  });

  // The engine is loaded again after each program: a run at once still goes to it. That
  // reload is made slow here (its « pret » held back), to be sure the run comes during it.
  test('Essayer, Arrêter, Essayer at once: both runs go to the simulator too', async ({ page }) => {
    await retenirPret(page, 2);
    await enMiroir(page);
    await essayer(page);
    await dessine(page);
    await arreter(page);
    // As soon as the board takes a run again: the engine of the simulator is reloading.
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.connectee);
    await essayer(page);
    // Read once, not waited for: the reload is still going on.
    expect(await panneau(page).innerText()).not.toContain(TEXTES.miroirChargement);
    // The board runs again.
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await expect(panneau(page)).toContainText(TEXTES.miroirLegende);
    // Not the screen: its pixels outlive the reload of the engine. Still running there:
    // its state, shown with its output.
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurEnCours, CHARGEMENT);
  });

  test('a run of the target Simulateur stops when the board is aimed at', async ({ page }) => {
    await enMiroir(page);
    await cible(page, 'simulateur').click();
    await essayer(page);
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurEnCours, CHARGEMENT);
    await cible(page, 'carte').click();
    await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurFins.arret);
  });

  test('the first loading: the board runs alone, the panel does not claim to follow it', async ({
    page,
  }) => {
    await retenirPret(page, 1);
    await enMiroir(page, PROGRAMME, { pret: false });
    await expect(panneau(page)).toContainText(TEXTES.miroirChargement);
    await essayer(page);
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await expect(panneau(page)).toContainText(TEXTES.miroirProchain, CHARGEMENT);
    await expect(panneau(page)).not.toContainText(TEXTES.miroirLegende);
    // The next run goes to both.
    await arreter(page);
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.connectee);
    await essayer(page);
    await dessine(page);
    await expect(panneau(page)).toContainText(TEXTES.miroirLegende);
  });

  test('« Carte » chosen by hand, then unplugged: Arrêter still stops the simulator', async ({
    page,
  }) => {
    await enMiroir(page);
    await cible(page, 'simulateur').click();
    await cible(page, 'carte').click();
    await expect(panneau(page)).toContainText(TEXTES.miroirLegende);
    await essayer(page);
    await dessine(page);
    await page.evaluate(() => window.__carte.debrancher());
    await expect(page.locator('.etat-carte-connectee')).toHaveCount(0);
    // The choice holds.
    await expect(cible(page, 'carte')).toHaveAttribute('aria-pressed', 'true');
    await expect(bouton(page, TEXTES.arreter)).not.toHaveAttribute('aria-disabled', 'true');
    await arreter(page);
    await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurFins.arret);
  });

  test('leaving the presentation mode stops the simulator; the board goes on', async ({ page }) => {
    await enMiroir(page);
    await essayer(page);
    await dessine(page);
    await bouton(page, TEXTES.presentation).click();
    await expect(bouton(page, TEXTES.presentation)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurFins.arret);
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
  });

  test('back in the presentation mode, the board still running: no legend over a stopped run', async ({
    page,
  }) => {
    await enMiroir(page);
    await essayer(page);
    await dessine(page);
    await bouton(page, TEXTES.presentation).click();
    await expect(bouton(page, TEXTES.presentation)).toHaveAttribute('aria-pressed', 'false');
    await bouton(page, TEXTES.presentation).click();
    await expect(bouton(page, TEXTES.presentation)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await expect(panneau(page)).toContainText(TEXTES.miroirProchain);
    await expect(panneau(page)).not.toContainText(TEXTES.miroirLegende);
  });

  test('a page without the simulator: the board runs alone, the panel says why, once', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      ServiceWorkerContainer.prototype.register = () =>
        Promise.reject(new DOMException('denied', 'SecurityError'));
    });
    await enMiroir(page, PROGRAMME, { pret: false });
    const raison = TEXTES.simulateurIsolation.refusee;
    await expect(panneau(page)).toContainText(`${TEXTES.miroirIndisponible} ${raison}`);
    await essayer(page);
    await expect.poll(() => codes(page)).toContain("print('miroir')");
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    const texte = await panneau(page).innerText();
    expect(texte.split(raison)).toHaveLength(2);
    expect(texte).not.toContain(TEXTES.miroirLegende);
  });

  // For a look by eye, as the screenshots above: the legend while the mirror runs, and
  // the line of an error of the simulator alone.
  // The trial on a V1c (#295): Chrome in a 1280 x 720 window leaves the page 633 px.
  test('1280 x 633: the screen at its own size, and nothing cut', async ({ page }) => {
    const programme = PROGRAMME.replace(
      "print('miroir')",
      'from steami import Temperature\nprint(Temperature().read())',
    );
    await enMiroir(page, programme);
    await page.setViewportSize({ width: 1280, height: 633 });
    await essayer(page);
    await dessine(page);
    // The same white screen, larger than on the photo.
    const loupe = page.locator('.simu-loupe');
    await expect(loupe).toBeVisible();
    const [grande, petite] = await Promise.all(
      [loupe, page.locator('.simu-ecran')].map((e) => e.boundingBox()),
    );
    expect(grande.width).toBeGreaterThanOrEqual(1.8 * petite.width);
    await expect
      .poll(() =>
        loupe.evaluate((toile) => {
          const { data } = toile.getContext('2d').getImageData(120, 120, 1, 1);
          return [...data].join();
        }),
      )
      .toBe('255,255,255,255');
    // The state of the board: its dot, and its whole text for screen readers.
    const pastille = page.locator('.etat-carte');
    await expect(pastille).toHaveText(TEXTES.etatsCarte.programme);
    expect(await pastille.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    // The help of the line typed, on its line.
    const champ = page.locator('.saisie-champ');
    await expect(champ).toHaveAttribute('placeholder', TEXTES.saisieAide.programme);
    expect(await champ.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    // The sensors, whole without scrolling (the panel that scrolls clips them).
    const autres = page.getByRole('button', { name: TEXTES.simulateurAutresCapteurs });
    await expect(autres).toBeInViewport({ ratio: 1 });
  });

  test('1280 x 720: screenshots of the mirror', async ({ page }) => {
    test.skip(!CAPTURES, 'CAPTURES_PRESENTATION is not set');
    mkdirSync(CAPTURES, { recursive: true });
    await enMiroir(page);
    await essayer(page);
    await dessine(page);
    await page.screenshot({ path: join(CAPTURES, 'miroir-1280x720-2.png') });
    await arreter(page);
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.connectee);
    await remplir(page, "print('avant')\nimport module_absent");
    await essayer(page);
    await expect(panneau(page)).toContainText(TEXTES.miroirArret(''), CHARGEMENT);
    await page.screenshot({ path: join(CAPTURES, 'miroir-arret-1280x720-2.png') });
  });

  test('Envoyer writes main.py on the board and runs the project in the simulator', async ({
    page,
  }) => {
    await enMiroir(page);
    await bouton(page, TEXTES.envoyer).click();
    await expect
      .poll(() => page.evaluate(() => window.__carte.fichiers()['main.py']))
      .toBe(PROGRAMME);
    await dessine(page);
  });

  test('input(): the answer goes to the board and to the simulator', async ({ page }) => {
    await enMiroir(page);
    await remplir(
      page,
      "nom = input('Nom ? ')\nprint('Bonjour', nom)\nfrom steami import Led\nLed().on(Led.RED)\n",
    );
    await essayer(page);
    const champ = page.locator('.saisie-champ');
    await expect(champ).toHaveAttribute('placeholder', TEXTES.saisieAide.entree);
    await expect(page.locator('.simu-led')).not.toHaveAttribute('data-couleur', 'rouge');
    await champ.fill('Zoe');
    await champ.press('Enter');
    await expect(page.locator('.console-sortie')).toContainText('Bonjour Zoe');
    await expect(page.locator('.simu-led')).toHaveAttribute('data-couleur', 'rouge');
  });

  // The answer in the colour of the LED: red for Zoe, green for anything else.
  // The fake board asks at the first line only.
  const DEMANDE = [
    "nom = input('Nom ? ')",
    "print('Bonjour', nom)",
    'from steami import Led',
    "Led().on(Led.RED if nom == 'Zoe' else Led.GREEN)",
  ].join('\n');
  const led = (page) => page.locator('.simu-led');
  const champ = (page) => page.locator('.saisie-champ');
  const attendReponse = (page) =>
    expect(champ(page)).toHaveAttribute('placeholder', TEXTES.saisieAide.entree);

  test('input(): an answer that the board refuses does not go to the simulator', async ({
    page,
  }) => {
    await enMiroir(page, DEMANDE);
    await essayer(page);
    await attendReponse(page);
    // The board takes no accent (saisie.mjs).
    await champ(page).fill('Zoé');
    await champ(page).press('Enter');
    await expect(champ(page)).toHaveValue('Zoé');
    await champ(page).fill('Zoe');
    await champ(page).press('Enter');
    await expect(sortie(page)).toContainText('Bonjour Zoe');
    await expect(led(page)).toHaveAttribute('data-couleur', 'rouge');
  });

  test('input(): an answer given while the simulator loads again is kept for it', async ({
    page,
  }) => {
    await retenirPret(page, 2);
    await enMiroir(page, "print('un')");
    await essayer(page);
    await expect(sortie(page)).toContainText('un');
    await remplir(page, DEMANDE);
    await essayer(page);
    await attendReponse(page);
    await champ(page).fill('Zoe');
    await champ(page).press('Enter');
    await expect(sortie(page)).toContainText('Bonjour Zoe');
    await expect(led(page)).toHaveAttribute('data-couleur', 'rouge', CHARGEMENT);
  });

  test('Ctrl-C at input() stops both', async ({ page }) => {
    await enMiroir(page, DEMANDE);
    await essayer(page);
    await attendReponse(page);
    await champ(page).press('Control+c');
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.connectee);
    await expect(bouton(page, TEXTES.arreter)).toBeDisabled();
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurFins.arret);
  });

  test('Ctrl-D restarts the board; the simulator stops, and follows the next run', async ({
    page,
  }) => {
    await enMiroir(page);
    await essayer(page);
    await dessine(page);
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await champ(page).press('Control+d');
    await expect(bouton(page, TEXTES.arreter)).toBeDisabled();
    await essayer(page);
    await expect(bouton(page, TEXTES.arreter)).toBeEnabled();
    await expect(panneau(page)).toContainText(TEXTES.miroirLegende);
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurEnCours);
  });

  test('aimed at the simulator, the board gets nothing', async ({ page }) => {
    await enMiroir(page);
    await cible(page, 'simulateur').click();
    await expect(panneau(page)).not.toContainText(TEXTES.miroirLegende);
    await essayer(page);
    await dessine(page);
    expect(await codes(page)).not.toContain('miroir');
  });

  test('out of the presentation mode, the simulator does not run the program of the board', async ({
    page,
  }) => {
    await enMiroir(page, PROGRAMME, { presenter: false });
    await essayer(page);
    await expect.poll(() => codes(page)).toContain("print('miroir')");
    await expect(sortie(page)).toContainText('miroir');
    await expect(panneau(page)).not.toContainText(TEXTES.miroirLegende);
    await page.waitForTimeout(2000);
    expect(await blancs(page)).toBe(0);
  });

  test('the board unplugged during the run: Arrêter stops the simulator', async ({ page }) => {
    const erreurs = [];
    page.on('pageerror', (e) => erreurs.push(e.message));
    await enMiroir(page);
    await essayer(page);
    await dessine(page);
    await page.evaluate(() => window.__carte.debrancher());
    await expect(page.locator('.etat-carte-connectee')).toHaveCount(0);
    // The board stays the target (issue 284).
    await expect(cible(page, 'carte')).toHaveAttribute('aria-pressed', 'true');
    // The simulator went on: Arrêter acts on it, and nothing runs after it.
    await expect(bouton(page, TEXTES.arreter)).not.toHaveAttribute('aria-disabled', 'true');
    await arreter(page);
    await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');
    // Its state, shown with its output.
    await cible(page, 'simulateur').click();
    await expect(etatSimulateur(page)).toHaveText(TEXTES.simulateurFins.arret);
    expect(erreurs).toEqual([]);
  });

  test('an error of the simulator alone is told in its panel, not in the console', async ({
    page,
  }) => {
    // The fake board knows no module, and ends without an error.
    await enMiroir(page, "print('avant')\nimport module_absent\nprint('apres')");
    await essayer(page);
    await expect(sortie(page)).toContainText('apres');
    await expect(panneau(page)).toContainText(
      TEXTES.miroirArret("ImportError: no module named 'module_absent'"),
      CHARGEMENT,
    );
    await expect(sortie(page)).not.toContainText('ImportError');
    await expect(page.locator('.erreur-titre')).toHaveCount(0);
  });

  test('1366 x 768: Simulation terminée scales with A- and A+ in presentation mode', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto('/');
    await bouton(page, TEXTES.presentation).click();
    await bouton(page, TEXTES.essayer).click();
    const etat = page.locator('.messages-simulateur .message-carte-etat');
    await expect(etat).toHaveText(TEXTES.simulateurFins.fin, CHARGEMENT);
    const taille = () => etat.evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const defaut = await taille();
    expect(defaut).toBeGreaterThanOrEqual(20);
    await bouton(page, TEXTES.textePlus).click();
    expect(await taille()).toBeGreaterThan(defaut);
    await bouton(page, TEXTES.texteMoins).click();
    await bouton(page, TEXTES.texteMoins).click();
    expect(await taille()).toBeLessThan(defaut);
  });
});
