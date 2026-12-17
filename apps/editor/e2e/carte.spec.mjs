import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFile } from 'node:fs/promises';
import epinglage from '../epinglage/firmware.json' with { type: 'json' };
import { installerFausseCarte } from './fausseCarte.mjs';

const SANS_WEBUSB =
  "Ce navigateur ne sait pas parler à la carte : utiliser Chrome ou Edge. L'édition, l'enregistrement et le partage restent disponibles.";
const FICHIER = `steami-micropython-firmware-${epinglage.version}.bin`;

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const sortie = (page) => page.getByRole('region', { name: 'Sortie du programme' });
const pastille = (page) => page.locator('.etat-carte');

async function ouvrir(page) {
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
}

async function ecrire(page, code) {
  await page.locator('.cm-content').fill(code);
}

const journal = (page) => page.evaluate(() => window.__carte.journal);

test.describe('without WebUSB', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      delete Navigator.prototype.usb;
    });
    await ouvrir(page);
  });

  test('the board buttons are disabled and the message says what still works', async ({ page }) => {
    for (const nom of ['Essayer', 'Arrêter', 'Envoyer sur la carte']) {
      await expect(bouton(page, nom)).toBeDisabled();
    }
    await expect(page.getByText(SANS_WEBUSB)).toBeVisible();
    await expect(page.getByText(/copier le fichier sur le volume STeaMi/)).toBeVisible();
    await expect(bouton(page, 'Connecter la carte')).toHaveCount(0);
  });

  test('the message stays when the right panel is hidden', async ({ page }) => {
    await page.keyboard.press('Control+Alt+b');
    await expect(bouton(page, 'Afficher ou masquer le panneau de droite')).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(page.getByText(SANS_WEBUSB)).toBeVisible();
  });

  test('the pinned firmware can be downloaded', async ({ page }) => {
    const telechargement = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Télécharger le firmware' }).click();
    const fichier = await telechargement;
    expect(fichier.suggestedFilename()).toBe(FICHIER);
    const { createHash } = await import('node:crypto');
    const octets = await readFile(await fichier.path());
    expect(createHash('sha256').update(octets).digest('hex')).toBe(epinglage.sha256);
  });
});

test('no board chosen: the message says so, and Essayer can be used again', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'usb', {
      configurable: true,
      value: {
        getDevices: async () => [],
        requestDevice: async () => {
          throw new DOMException('No device selected.', 'NotFoundError');
        },
        addEventListener: () => {},
      },
    });
  });
  await ouvrir(page);
  await expect(pastille(page)).toHaveText('Carte non connectée');
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Aucune carte choisie.')).toBeVisible();
  await expect(bouton(page, 'Essayer')).toBeEnabled();
  await expect(bouton(page, 'Essayer')).toBeFocused();
});

test('the output stays when the console is hidden then shown', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "print('bonjour °')");
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toHaveText('bonjour °\n', { useInnerText: false });
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  await expect(pastille(page)).toHaveText('Carte connectée');

  await page.keyboard.press('Control+j');
  await expect(sortie(page)).toHaveCount(0);
  await page.keyboard.press('Control+j');
  await expect(sortie(page)).toContainText('bonjour °');
});

test('a running program goes on while the console is hidden, and Arrêter stops it', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await expect(bouton(page, 'Arrêter')).toBeDisabled();
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText('tour');
  await expect(pastille(page)).toHaveText('Programme en cours');

  // The shortcuts still work, the focus being on a board button.
  await page.keyboard.press('Control+j');
  await expect(sortie(page)).toHaveCount(0);
  await page.keyboard.press('Control+j');
  await expect(sortie(page)).toContainText('tour');

  await bouton(page, 'Arrêter').click();
  await expect(page.getByText('Programme arrêté.')).toBeVisible();
  await expect(pastille(page)).toHaveText('Carte connectée');
  await expect(bouton(page, 'Arrêter')).toBeFocused();
  const texte = await sortie(page).textContent();
  await page.waitForTimeout(100);
  expect(await sortie(page).textContent()).toBe(texte);

  await bouton(page, 'Effacer').click();
  await expect(sortie(page)).not.toContainText('tour');
});

test('Effacer empties the console while the program runs', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  const lignes = async () => (await sortie(page).textContent()).split('\n').length;
  await expect.poll(lignes).toBeGreaterThan(30);
  await bouton(page, 'Effacer').click();
  expect(await lignes()).toBeLessThan(20);
  await expect(sortie(page)).toContainText('tour');
});

test('a Python error is shown after the output', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "print('avant'); 1/0");
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText('avant');
  await expect(sortie(page)).toContainText('ZeroDivisionError: divide by zero');
});

test('the board unplugged during a program: said, and the output stays', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText('tour');
  await page.evaluate(() => window.__carte.debrancher());
  await expect(page.getByText(/Carte déconnectée : .* Cliquer sur « Essayer » pour/)).toBeVisible();
  await expect(pastille(page)).toHaveText('Carte non connectée');
  await expect(sortie(page)).toContainText('tour');
  await expect(bouton(page, 'Essayer')).toBeEnabled();
});

test('Connecter then Déconnecter, with the focus kept on the button', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await bouton(page, 'Connecter la carte').click();
  await expect(bouton(page, 'Déconnecter')).toBeFocused();
  await expect(pastille(page)).toHaveText('Carte connectée');
  await bouton(page, 'Déconnecter').click();
  await expect(bouton(page, 'Connecter la carte')).toBeFocused();
  await expect(pastille(page)).toHaveText('Carte non connectée');
});

test('Essayer works in a read-only project', async ({ page, context }) => {
  await ouvrir(page);
  await ecrire(page, "print('partage')");
  await expect(page.getByText('Enregistré dans ce navigateur seulement').first()).toBeVisible();
  const seconde = await context.newPage();
  await installerFausseCarte(seconde);
  await ouvrir(seconde);
  await expect(seconde.getByText(/il est en lecture seule ici/)).toBeVisible();
  // The last save of the first tab reaches this one.
  await expect(seconde.locator('.cm-content')).toContainText('partage');
  await bouton(seconde, 'Essayer').click();
  await expect(sortie(seconde)).toContainText('partage');
});

test('no MicroPython: nothing is installed without a yes', async ({ page }) => {
  test.slow(); // the sequence waits for a board that never answers
  await installerFausseCarte(page, { muette: true });
  await ouvrir(page);
  await ecrire(page, "print('installe')");
  await bouton(page, 'Essayer').click();
  const question = page.getByRole('dialog', { name: 'Installer MicroPython' });
  await expect(question).toBeVisible({ timeout: 20_000 });
  await expect(question).toContainText("l'installation efface les fichiers enregistrés");
  await expect(question).toContainText('ne peut pas copier les fichiers');
  await expect(bouton(question, 'Annuler')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(question).toHaveCount(0);
  await expect(bouton(page, 'Essayer')).toBeEnabled();
  await expect(bouton(page, 'Essayer')).toBeFocused();
  expect((await journal(page)).flashs).toEqual([]);
  expect((await journal(page)).codes).toEqual([]);
});

test('an older MicroPython: files downloaded, install, then the program runs', async ({ page }) => {
  await installerFausseCarte(page, {
    version: 'v0.73.0',
    fichiers: { 'main.py': "print('ancien °')", 'mes notes.txt': 'x' },
  });
  await ouvrir(page);
  await ecrire(page, "print('installe')");
  await bouton(page, 'Essayer').click();
  const question = page.getByRole('dialog', { name: 'Installer MicroPython' });
  await expect(question).toBeVisible();
  const telechargement = page.waitForEvent('download');
  await bouton(question, 'Télécharger les fichiers de la carte d’abord').click();
  const archive = unzipSync(await readFile(await (await telechargement).path()));
  expect(Object.keys(archive)).toEqual(['main.py']);
  expect(new TextDecoder().decode(archive['main.py'])).toBe("print('ancien °')");
  await expect(question).toContainText('Non copiés : mes notes.txt.');

  await bouton(question, `Installer MicroPython ${epinglage.version}`).click();
  await expect(page.getByRole('progressbar')).toBeVisible();
  await expect(sortie(page)).toContainText('installe');
  // The .bin served by the site went to the board, whole.
  expect((await journal(page)).flashs).toEqual([568020]);
});
