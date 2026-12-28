// The « Jacdac » tab of the board and the Jacdac view of the analyser: what the frames in its memory tell.
import { expect, test } from '@playwright/test';
import { TEXTES_BUS } from '../src/textes/bus.fr.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { trame } from '../src/simulateur/puces/ligneJacdac.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { choisirCarte } from './menuFichiers.mjs';

const T = TEXTES.modulesJacdac;
const onglet = (page) => page.getByRole('tab', { name: TEXTES.ongletModules, exact: true });
const panneau = (page) => page.getByRole('region', { name: T.titre });

const CURSEUR = [0x1a, 0x2b, 3, 4, 5, 6, 7, 8];
const ANNEAU = [0x9c, 0x0d, 3, 4, 5, 6, 7, 8];
const quatre = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, n >>> 24];
const annonce = (id, classe) =>
  trame(id, 0, [{ index: 0, commande: 0, charge: [0x1f, 3, 1, 0, ...quatre(classe)] }]);

// A program that uses Jacdac: its frames, again and again, one each time that the page frees the
// buffer.
const lancerJacdac = (page, trames) =>
  page.evaluate(
    (liste) => {
      const { memoire, ecouterMemoire } = window.__carte;
      const ZONE = 0x200300c4;
      memoire.set(0x200327fc, ZONE);
      [0x786d444a, 0xb0a6c0e9, 49, 0xff << 16].forEach((m, i) => memoire.set(ZONE + 4 * i, m));
      let i = 0;
      ecouterMemoire((adresse) => {
        if (adresse < 0xe0000000) return;
        const octets = liste[i++ % liste.length];
        setTimeout(() => {
          const mots = new Uint32Array(Uint8Array.from(octets).buffer);
          mots.forEach((mot, k) => memoire.set(ZONE + 12 + 4 * k, mot));
        }, 20);
      });
    },
    trames.map((t) => Array.from(t)),
  );

test.beforeEach(async ({ page }) => {
  await installerFausseCarte(page);
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
});

test.describe(() => {
  // The simulator, the first target, needs the isolation.
  test.use({ serviceWorkers: 'allow' });

  test('the tab is that of the board, not of the simulator', async ({ page }) => {
    await expect(page.getByRole('tab', { name: TEXTES.ongletConsole })).toBeVisible();
    await expect(onglet(page)).toHaveCount(0);
    await choisirCarte(page);
    await onglet(page).click();
    await expect(panneau(page)).toContainText(T.sansCarte);
  });
});

test('the modules show with the values of the program, until it stops', async ({ page }) => {
  await choisirCarte(page);
  await page.getByRole('button', { name: 'Essayer', exact: true }).click();
  await onglet(page).click();
  await expect(panneau(page)).toContainText(T.sansProgramme);

  await lancerJacdac(page, [
    annonce(CURSEUR, 0x1f274746),
    annonce(ANNEAU, 0x1609d4f0),
    trame(CURSEUR, 0, [{ index: 1, commande: 0x1101, charge: [0xff, 0x7f] }]),
  ]);
  const curseur = panneau(page)
    .getByRole('listitem')
    .filter({ hasText: T.module('1a2b') });
  await expect(curseur).toContainText('Potentiomètre');
  await expect(curseur).toContainText('50 %');
  const anneau = panneau(page)
    .getByRole('listitem')
    .filter({ hasText: T.module('9c0d') });
  await expect(anneau).toContainText(T.pasLu);

  await page.evaluate(() => window.__carte.ecouterMemoire(null));
  await expect(panneau(page)).toContainText(T.arrete);
  await expect(curseur).toContainText('50 %');
});

test('a board that leaves takes its modules with it', async ({ page }) => {
  await choisirCarte(page);
  await page.getByRole('button', { name: 'Essayer', exact: true }).click();
  await onglet(page).click();
  await lancerJacdac(page, [annonce(CURSEUR, 0x1f274746)]);
  await expect(panneau(page).getByRole('listitem')).toHaveCount(1);
  await page.evaluate(() => window.__carte.debrancher());
  await expect(panneau(page)).toContainText(T.sansCarte);
  await expect(panneau(page).getByRole('listitem')).toHaveCount(0);
});

test('the analyser lists the real exchanges, and the background apart', async ({ page }) => {
  await choisirCarte(page);
  await page.getByRole('button', { name: 'Essayer', exact: true }).click();
  await page.getByRole('tab', { name: TEXTES.ongletAnalyseur, exact: true }).click();
  await page.getByRole('button', { name: TEXTES_BUS.vueJacdac, exact: true }).click();
  const J = TEXTES_BUS.jacdac;
  await expect(page.getByText(J.observerAide)).toBeVisible();
  await lancerJacdac(page, [
    annonce(CURSEUR, 0x1f274746),
    trame(CURSEUR, 1, [{ index: 1, commande: 0x1101, charge: [] }]),
    trame(CURSEUR, 0, [{ index: 1, commande: 0x1101, charge: [0xff, 0x7f] }]),
  ]);
  await expect(page.getByText(J.reels)).toBeVisible();
  const liste = page.getByRole('listbox', { name: J.liste });
  await liste.getByRole('option').last().click();
  await expect(page.locator('.echanges-phrase')).toContainText('50 %');
});
