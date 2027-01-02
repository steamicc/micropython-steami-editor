import {
  attendreFragmentConsole,
  attendreTexteConsole,
  lignesRendues,
  positionConsole,
  texteRendu,
} from './consoleTerminal.mjs';
import { expect, test } from '@playwright/test';
import { unzipSync } from 'fflate';
import { readFile, stat } from 'node:fs/promises';
import epinglage from '../epinglage/firmware.json' with { type: 'json' };
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { agirLiaison, choisirCarte } from './menuFichiers.mjs';
import { permettreCopie, remplir, texteColle } from './navigateurs.mjs';

const SANS_WEBUSB =
  'Ce navigateur ne sait pas parler à la carte : utiliser Chrome ou Edge. Le simulateur, l’édition, l’enregistrement et le partage restent disponibles.';
const FICHIER = `steami-micropython-firmware-${epinglage.version}.bin`;
const FIRMWARE_SERVI = new URL(`../dist/firmware/${FICHIER}`, import.meta.url);
const ANCIENNE = 'v0.1.0';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const sortie = (page) => page.getByRole('region', { name: 'Sortie du programme' });
const pastille = (page) => page.locator('.etat-carte');

async function ouvrir(page, { webusb = true } = {}) {
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  if (webusb) await choisirCarte(page);
}

async function ecrire(page, code) {
  await remplir(page, code);
}

const journal = (page) => page.evaluate(() => window.__carte.journal);

test.describe('without WebUSB', () => {
  // The simulator is left, in WebKit too (playwright.config.mjs).
  test.use({ serviceWorkers: 'allow' });

  test.beforeEach(async ({ context, page }) => {
    await context.addInitScript(() => {
      delete Navigator.prototype.usb;
    });
    await ouvrir(page, { webusb: false });
  });

  test('the board buttons are disabled and the message says what still works', async ({ page }) => {
    for (const nom of ['Arrêter', 'Envoyer sur la carte']) {
      await expect(bouton(page, nom)).toBeDisabled();
    }
    // In the simulator.
    await expect(bouton(page, 'Essayer')).toBeEnabled();
    await expect(page.locator('.messages-carte').getByText(SANS_WEBUSB)).toBeVisible();
    await pastille(page).click();
    await expect(page.getByText(/copier le fichier sur le volume STeaMi/)).toBeVisible();
    await expect(bouton(page, 'Connecter la carte')).toHaveCount(0);
  });

  test('a program is still written, saved, downloaded and shared', async ({ context, page }) => {
    expect(await page.evaluate(() => 'usb' in navigator)).toBe(false);
    await permettreCopie(context);
    const programme = "print('sans carte')";
    await ecrire(page, programme);
    await expect(page.locator('header')).toContainText(TEXTES.enregistreNavigateur);
    await page.reload();
    await expect(page.locator('.cm-content')).toHaveText(programme);

    const projet = page.getByRole('navigation', { name: TEXTES.projetActions });
    const telechargement = page.waitForEvent('download');
    await bouton(projet, TEXTES.enregistrer).click();
    expect(await readFile(await (await telechargement).path(), 'utf8')).toBe(programme);

    await bouton(projet, TEXTES.partagerLien).click();
    await expect(page.locator('.avis')).toContainText(TEXTES.lienCopie);
    const autre = await context.newPage();
    await autre.goto(await texteColle(context));
    await expect(autre.locator('.cm-content')).toHaveText(programme);
    await expect(autre.locator('.messages-carte').getByText(SANS_WEBUSB)).toBeVisible();
  });

  test('the pinned firmware can be downloaded', async ({ page }) => {
    const telechargement = page.waitForEvent('download');
    await pastille(page).click();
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

test('access refused by the system: the message comes with the link to the udev rule', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'usb', {
      configurable: true,
      value: {
        getDevices: async () => [],
        requestDevice: async () => {
          throw new DOMException('Access denied.', 'SecurityError');
        },
        addEventListener: () => {},
      },
    });
  });
  await ouvrir(page);
  const lien = page.getByRole('link', { name: TEXTES.reglesUdev });
  await expect(lien).toHaveCount(0);
  await bouton(page, 'Essayer').click();
  await expect(page.getByText(/^Accès à la carte refusé par le système\./)).toBeVisible();
  await expect(lien).toBeVisible();
});

test('a board whose main.py runs: found without waiting for a loop of resets (#285)', async ({
  page,
}) => {
  await installerFausseCarte(page, {
    autonome: true,
    fichiers: { 'main.py': "while True: print('x')" },
  });
  await ouvrir(page);
  await ecrire(page, "print('ok')");
  const debut = Date.now();
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Programme terminé.')).toBeVisible({ timeout: 15_000 });
  // The reset of the connection raised the flag of the core: before, it was read
  // again 3 s later, to tell a loop of resets: about 6.5 s here, 3.5 s now.
  expect(Date.now() - debut).toBeLessThan(5000);
});

test('the output stays when the console is hidden then shown', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "print('bonjour °')");
  await bouton(page, 'Essayer').click();
  await attendreTexteConsole(sortie(page), 'bonjour °\n');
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

  await bouton(page, 'Effacer la console').click();
  await expect(sortie(page)).not.toContainText('tour');
});

test('Essayer says when main.py is empty, or the project too big, before any exchange', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, '');
  await bouton(page, 'Essayer').click();
  await expect(page.getByText(TEXTES.mainVide)).toBeVisible();

  const fichiers = [
    { nom: 'main.py', contenu: "print('x')" },
    { nom: 'donnees.csv', contenu: 'x'.repeat(33_000) },
  ];
  await page.goto(`/?2#${await encoderPartage({ nom: 'Gros', fichiers })}`);
  await choisirCarte(page);
  await bouton(page, 'Essayer').click();
  await expect(page.getByText(TEXTES.essaiTropGros(32))).toBeVisible();
  expect((await journal(page)).connexions).toBe(0);
});

test('the Reset button pressed while a program runs is told, Arrêter still works', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await expect(pastille(page)).toHaveText('Programme en cours');
  // A reset older than the run is forgotten.
  await page.waitForTimeout(1500);
  await expect(page.getByText(TEXTES.resetDetecte)).toHaveCount(0);
  await page.evaluate(() => window.__carte.appuyerReset());
  await expect(page.getByText(TEXTES.resetDetecte)).toBeVisible();
  await expect(pastille(page)).toHaveText('Programme en cours');
  await bouton(page, 'Arrêter').click();
  await expect(page.getByText('Programme arrêté.')).toBeVisible();
});

test('the Reset button of a board without main.py ends the run: Arrêter is off, the console free', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await expect(pastille(page)).toHaveText('Programme en cours');
  await page.waitForTimeout(1500);
  // The core restarts, and with no main.py the board shows its prompt.
  await page.evaluate(() => {
    window.__carte.appuyerReset();
    window.__carte.finir();
  });
  await expect(page.getByText(TEXTES.resetFini)).toBeVisible();
  await expect(bouton(page, 'Arrêter')).toBeDisabled();
  await expect(pastille(page)).not.toHaveText('Programme en cours');
});

test('the Reset button is told too after MicroPython was installed from the page', async ({
  page,
}) => {
  await installerFausseCarte(page, { version: 'v0.1.0' });
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await page.getByRole('button', { name: /^Installer MicroPython/ }).click();
  await expect(pastille(page)).toHaveText('Programme en cours');
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__carte.appuyerReset());
  await expect(page.getByText(TEXTES.resetDetecte)).toBeVisible();
});

test('a short confirmation closes after its delay while a program prints', async ({
  context,
  page,
}) => {
  await permettreCopie(context);
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await expect(pastille(page)).toHaveText('Programme en cours');
  await page
    .getByRole('navigation', { name: 'Projet' })
    .getByRole('button', { name: 'Partager le lien', exact: true })
    .click();
  await expect(page.locator('.avis')).toContainText(TEXTES.lienCopie);
  // Every frame of output re-renders the page: the delay (6 s) must not restart.
  await expect(page.locator('.avis')).toHaveCount(0, { timeout: 10_000 });
  await expect(pastille(page)).toHaveText('Programme en cours');
  await bouton(page, 'Arrêter').click();
});

test('Effacer empties the console while the program runs', async ({ page }) => {
  await lancerBoucle(page);
  await bouton(page, 'Effacer la console').click();
  await expect(lignesRendues(sortie(page))).not.toContainText('ligne avant 79');
  await page.evaluate(() => window.__carte.imprimer('ligne après effacement\r\n'));
  await expect(lignesRendues(sortie(page))).toContainText('ligne après effacement');
  await hautDeConsole(page);
  await expect(lignesRendues(sortie(page))).not.toContainText('ligne avant');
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
  await agirLiaison(page, 'connecter');
  await expect(bouton(page, 'Déconnecter')).toBeFocused();
  await expect(pastille(page)).toHaveText('Carte connectée');
  await agirLiaison(page, 'deconnecter');
  await expect(bouton(page, 'Connecter la carte')).toBeFocused();
  await expect(pastille(page)).toHaveText('Carte non connectée');
});

test('Essayer works in a read-only project', async ({ page, context }) => {
  await ouvrir(page, { webusb: false });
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
  await expect(question).toContainText(TEXTES.installationProposee.absent(epinglage.version));
  await expect(question).toContainText(
    'efface tout ce que contient la carte, le programme présent',
  );
  await expect(question).toContainText('L’éditeur ne peut pas les copier');
  await expect(question).not.toContainText('Les copier avant de continuer');
  // Without MicroPython, there is nothing to run the program on.
  await expect(bouton(question, TEXTES.continuerSansMiseAJour)).toHaveCount(0);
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
    version: ANCIENNE,
    fichiers: { 'main.py': "print('ancien °')", 'mes notes.txt': 'x' },
  });
  await ouvrir(page);
  await ecrire(page, "print('installe')");
  await bouton(page, 'Essayer').click();
  const question = page.getByRole('dialog', { name: 'Installer MicroPython' });
  await expect(question).toBeVisible();
  await expect(bouton(question, 'Annuler')).toBeFocused();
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
  expect((await journal(page)).flashs).toEqual([(await stat(FIRMWARE_SERVI)).size]);
});

// Opens the install question over an older MicroPython.
async function demanderInstallation(page, options = {}) {
  await installerFausseCarte(page, { version: ANCIENNE, ...options });
  await ouvrir(page);
  await ecrire(page, "print('installe')");
  await bouton(page, 'Essayer').click();
  const question = page.getByRole('dialog', { name: 'Installer MicroPython' });
  await expect(question).toBeVisible();
  return question;
}

const installer = (question) =>
  bouton(question, `Installer MicroPython ${epinglage.version}`).click();

test('the buttons of the installation hold their text at every width', async ({ page }) => {
  const question = await demanderInstallation(page);
  for (const width of [1440, 1060, 700, 400]) {
    await page.setViewportSize({ width, height: 800 });
    const boutons = await question.locator('.dialogue-actions').evaluate((actions) => {
      const bord = actions.getBoundingClientRect();
      return [...actions.querySelectorAll('button')].map((b) => {
        const portee = document.createRange();
        portee.selectNodeContents(b);
        const texte = portee.getBoundingClientRect();
        const boite = b.getBoundingClientRect();
        return {
          nom: b.textContent,
          lignes: new Set([...portee.getClientRects()].map((r) => r.top)).size,
          depasse:
            texte.top < boite.top || texte.bottom > boite.bottom || texte.right > boite.right,
          dehors: boite.left < bord.left - 1 || boite.right > bord.right + 1,
        };
      });
    });
    expect(boutons, `${width} px`).toHaveLength(3);
    for (const { nom, ...mesure } of boutons) {
      expect(mesure, `${nom}, ${width} px`).toEqual({ lignes: 1, depasse: false, dehors: false });
    }
  }
});

test('an older MicroPython, « Continuer sans mettre à jour »: it runs, with a warning, until Déconnecter', async ({
  page,
}) => {
  const question = await demanderInstallation(page);
  await expect(question).toContainText(TEXTES.sansMiseAJourExplication);
  await bouton(question, TEXTES.continuerSansMiseAJour).click();
  await expect(question).toHaveCount(0);
  await expect(sortie(page)).toContainText('installe');
  await expect(page.getByText(TEXTES.firmwareAncienBref)).toBeVisible();
  expect((await journal(page)).flashs).toEqual([]);

  // Not asked again for this board.
  await ecrire(page, "print('encore')");
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText('encore');
  await expect(question).toHaveCount(0);

  // Another connection may be another board: the question comes back.
  await agirLiaison(page, 'deconnecter');
  await expect(page.getByText(TEXTES.firmwareAncienBref)).toHaveCount(0);
  // Without a board, « Essayer » is for the simulator again.
  await choisirCarte(page);
  await bouton(page, 'Essayer').click();
  await expect(question).toBeVisible();
  await expect(page.getByText(TEXTES.firmwareAncienBref)).toHaveCount(0);
  expect((await journal(page)).flashs).toEqual([]);
});

test('Annuler stops the copy of the files', async ({ page }) => {
  const question = await demanderInstallation(page, {
    fichiers: { 'a.py': 'a', 'b.py': 'b', 'c.py': 'c' },
    dureeLecture: 1000,
  });
  let telecharge = false;
  page.on('download', () => (telecharge = true));
  await bouton(question, 'Télécharger les fichiers de la carte d’abord').click();
  await expect(question).toContainText('Lecture de a.py');
  await expect.poll(async () => (await journal(page)).lectures).toEqual(['a.py']);
  await bouton(question, 'Annuler').click();
  await expect(question).toHaveCount(0);
  await page.waitForTimeout(1200);
  expect((await journal(page)).lectures).toEqual(['a.py']);
  expect(telecharge).toBe(false);
  // The board is free again at once.
  await bouton(page, 'Essayer').click();
  await expect(question).toBeVisible();
});

test('a file that is not the pinned firmware is never flashed', async ({ page }) => {
  await page.route('**/firmware/*.bin', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<html>filtre</html>' }),
  );
  const question = await demanderInstallation(page);
  await installer(question);
  await expect(page.getByText(/n’est pas celui attendu .* rien n’a été installé/)).toBeVisible();
  await expect(bouton(page, 'Essayer')).toBeEnabled();
  expect((await journal(page)).flashs).toEqual([]);
});

test('closing the tab during the install asks first', async ({ page }) => {
  const question = await demanderInstallation(page, { dureeFlash: 3000 });
  await installer(question);
  await expect(page.getByRole('progressbar')).toBeVisible();
  await expect(bouton(page, 'Arrêter')).toBeDisabled();
  const demande = page.waitForEvent('dialog');
  await page.close({ runBeforeUnload: true });
  const dialogue = await demande;
  expect(dialogue.type()).toBe('beforeunload');
  await dialogue.dismiss();
  await expect(sortie(page)).toContainText('installe');
});

for (const [nom, options, couper] of [
  ['the flash fails', { flashEchoue: true }, async () => {}],
  [
    'the board is unplugged',
    { dureeFlash: 3000 },
    (page) => page.evaluate(() => window.__carte.debrancher()),
  ],
]) {
  test(`during the install, ${nom}: the message says how to start again`, async ({ page }) => {
    const question = await demanderInstallation(page, options);
    await installer(question);
    if (!options.flashEchoue) await expect(page.getByRole('progressbar')).toBeVisible();
    await couper(page);
    await expect(page.getByText(/n’est pas allée au bout/)).toBeVisible();
    await expect(bouton(page, 'Essayer')).toBeEnabled();
    expect((await journal(page)).flashs).toEqual([]);
    expect((await journal(page)).codes).toEqual([]);
  });
}

test('a double click on Essayer runs the program once', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "print('une fois')");
  await bouton(page, 'Essayer').dblclick();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  expect((await journal(page)).codes).toHaveLength(1);
});

test('Arrêter while the board is being looked for cancels the run', async ({ page }) => {
  await installerFausseCarte(page, { muette: true });
  await ouvrir(page);
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Recherche de MicroPython sur la carte…')).toBeVisible();
  await bouton(page, 'Arrêter').click();
  await expect(page.getByText('Essai annulé.')).toBeVisible();
  await expect(bouton(page, 'Essayer')).toBeEnabled();
  await page.waitForTimeout(2500);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('scrolled up, the output stays still; back down, it follows again', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  const lignes = () => nbLignes(page);
  await expect.poll(lignes).toBeGreaterThan(40);
  await hautDeConsole(page);
  await expect(page.getByText(/affichage en pause/)).toBeVisible();
  const avant = await texteRendu(sortie(page));
  await page.waitForTimeout(300);
  expect(await texteRendu(sortie(page))).toBe(avant);
  await toucheConsole(page, 'End');
  await expect(page.getByText(/affichage en pause/)).toHaveCount(0);
  await expect.poll(() => texteRendu(sortie(page))).not.toBe(avant);
});

// Written again as a whole at each frame, a long output delays the reading of the port on a slow
// computer, and the interface chip of the board drops what it cannot keep.
test('a full console only writes the lines that are new', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText('tour');
  const imprimer = (de, a) =>
    page.evaluate(
      ([de, a]) => {
        let texte = '';
        for (let n = de; n < a; n++) texte += `mesure ${n} ${'.'.repeat(30)}\r\n`;
        window.__carte.imprimer(texte);
      },
      [de, a],
    );
  // In pieces: the simulated board does not take it all at once.
  for (let n = 0; n < 3000; n += 100) await imprimer(n, n + 100);
  await expect(sortie(page)).toContainText('mesure 2999');
  await lignesRendues(sortie(page)).evaluate((el) => {
    window.ecrits = 0;
    window.images = 0;
    new MutationObserver((changements) => {
      window.images += 1;
      for (const { type, target, addedNodes } of changements) {
        if (type === 'characterData') window.ecrits += target.data.length;
        for (const noeud of addedNodes) window.ecrits += noeud.textContent.length;
      }
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  await imprimer(3000, 3001);
  await expect(sortie(page)).toContainText('mesure 3000');
  const { ecrits, images } = await page.evaluate(() => ({ ecrits, images }));
  // The first block and the last one, not the 2000 lines.
  expect(ecrits / images).toBeLessThan(10_000);
});

test('a console that gets smaller keeps following the output', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  const lignes = () => nbLignes(page);
  await expect.poll(lignes).toBeGreaterThan(30);
  for (const height of [560, 800, 600]) {
    await page.setViewportSize({ width: 1280, height });
    await page.waitForTimeout(100);
    const avant = await lignes();
    await expect.poll(lignes).toBeGreaterThan(avant + 10);
    await expect(page.getByText(/affichage en pause/)).toHaveCount(0);
  }
  // Going up still stops it, at the new size.
  await sortie(page).hover();
  await page.mouse.wheel(0, -200);
  await expect(page.getByText(/affichage en pause/)).toBeVisible();
});

const GESTES = {
  'the wheel': [(page) => page.mouse.wheel(0, -200), (page) => page.mouse.wheel(0, 5000)],
  'the keyboard': [(page) => page.keyboard.press('PageUp'), (page) => page.keyboard.press('End')],
  'Shift and the space bar': [
    (page) => page.keyboard.press('Shift+Space'),
    (page) => page.keyboard.press('End'),
  ],
};
for (const [nom, [monter, descendre]] of Object.entries(GESTES)) {
  test(`going up with ${nom} while a program prints: the view goes up and stays`, async ({
    page,
  }) => {
    await lancerBoucle(page);
    // A click, not focus(): Safari sends the keys where its selection is.
    await sortie(page).click();
    await monter(page);
    await expect(page.getByText(PAUSE)).toBeVisible();
    await expect.poll(() => ecartAuBas(page)).toBeGreaterThan(0);
    const avant = await texteRendu(sortie(page));
    await page.waitForTimeout(300);
    expect(await texteRendu(sortie(page))).toBe(avant);
    expect(await ecartAuBas(page)).toBeGreaterThan(0);
    await descendre(page);
    await expect(page.getByText(PAUSE)).toHaveCount(0);
    await page.evaluate(() => window.__carte.imprimer('après reprise\r\n'));
    await expect(lignesRendues(sortie(page))).toContainText('après reprise');
  });
}

const PETITS_GESTES = {
  'a touch of the wheel': (page) => page.mouse.wheel(0, -2),
  'the change of tab': (page) => page.keyboard.press('Control+PageUp'),
};
for (const [nom, faire] of Object.entries(PETITS_GESTES)) {
  test(`${nom} leaves the end in sight: the output goes on`, async ({ page }) => {
    await lancerBoucle(page);
    await sortie(page).click();
    await faire(page);
    // Longer than the pause given to a gesture.
    await page.waitForTimeout(600);
    await expect(page.getByText(PAUSE)).toHaveCount(0);
    const avant = await nbLignes(page);
    await expect.poll(() => nbLignes(page)).toBeGreaterThan(avant);
  });
}

// These keys scroll in one browser and not in another: whatever they do, the output
// is paused when its end is out of sight, and only then.
for (const touches of ['Shift+ArrowUp', 'Shift+Home']) {
  test(`${touches}: paused only if the end is out of sight`, async ({ page }) => {
    await lancerBoucle(page);
    await sortie(page).click();
    await page.keyboard.press(touches);
    await page.waitForTimeout(600);
    const horsDeVue = (await ecartAuBas(page)) > 0;
    await expect(page.getByText(PAUSE)).toHaveCount(horsDeVue ? 1 : 0);
    const avant = await texteRendu(sortie(page));
    await page.evaluate(() => window.__carte.imprimer('après raccourci\r\n'));
    if (horsDeVue) {
      await expect(lignesRendues(sortie(page))).not.toContainText('après raccourci');
      expect(await texteRendu(sortie(page))).toBe(avant);
    } else {
      await expect(lignesRendues(sortie(page))).toContainText('après raccourci');
    }
  });
}

test('paused, a console made large enough to show its end follows again', async ({ page }) => {
  await lancerBoucle(page);
  await toucheConsole(page, 'ArrowUp');
  await expect(page.getByText(PAUSE)).toBeVisible();
  const b = await page.locator('.poignee-horizontale').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y - 240, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText(PAUSE)).toHaveCount(0);
});

// A program that prints without end, the reader being back at its first lines.
const PAUSE = /affichage en pause/;
const toucheConsole = (page, touche) => sortie(page).press(touche);
const hautDeConsole = (page) => toucheConsole(page, 'Home');
const ecartAuBas = async (page) => {
  const { derniere, total } = await positionConsole(sortie(page));
  return total - derniere;
};
const nbLignes = async (page) => (await positionConsole(sortie(page))).total;

async function lancerBoucle(page) {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "while True: print('tour')");
  await bouton(page, 'Essayer').click();
  await expect(lignesRendues(sortie(page))).toContainText('tour');
  await page.evaluate(() => {
    window.__carte.imprimer(Array.from({ length: 80 }, (_, i) => `ligne avant ${i}\r\n`).join(''));
  });
  await expect(lignesRendues(sortie(page))).toContainText('ligne avant 79');
}

test('an error that comes during the pause ends it: the trace is in sight', async ({ page }) => {
  await lancerBoucle(page);
  await hautDeConsole(page);
  await expect(page.getByText(PAUSE)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__carte.echouer())).toBe(true);
  await expect(page.getByText(/lire le message dans la console/)).toBeVisible({ timeout: 15_000 });
  await attendreFragmentConsole(sortie(page), 'ZeroDivisionError: divide by zero', {
    timeout: 15_000,
  });
  await expect.poll(() => ecartAuBas(page)).toBeLessThanOrEqual(1);
  await expect(page.getByText(PAUSE)).toHaveCount(0);
});

test('stopped during the pause: it stays, and says so until the reader is back down', async ({
  page,
}) => {
  await lancerBoucle(page);
  await hautDeConsole(page);
  await expect(page.getByText(PAUSE)).toBeVisible();
  const figees = await texteRendu(sortie(page));
  await bouton(page, 'Arrêter').click();
  await expect(page.getByText('Programme arrêté.')).toBeVisible();
  await expect(page.getByText(PAUSE)).toBeVisible();
  expect(await texteRendu(sortie(page))).toBe(figees);
  await expect.poll(async () => (await positionConsole(sortie(page))).premiere).toBe(1);

  await toucheConsole(page, 'End');
  await expect(page.getByText(PAUSE)).toHaveCount(0);
  await expect.poll(() => texteRendu(sortie(page))).not.toBe(figees);
  await expect.poll(() => ecartAuBas(page)).toBeLessThanOrEqual(1);
});

test('after the end, the reader can go up and read again, with no pause shown', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, `${"print('ligne')\n".repeat(80)}1/0`);
  await bouton(page, 'Essayer').click();
  const trace = lignesRendues(sortie(page)).getByText(/ZeroDivisionError/);
  await expect(trace).toContainText('ZeroDivisionError', { timeout: 15_000 });
  await expect.poll(() => ecartAuBas(page), { timeout: 15_000 }).toBeLessThanOrEqual(1);
  // The trace leaves the viewport, and the reader can return to it.
  await toucheConsole(page, 'PageUp');
  await hautDeConsole(page);
  await expect.poll(async () => (await positionConsole(sortie(page))).premiere).toBe(1);
  await expect(trace).toHaveCount(0);
  await toucheConsole(page, 'End');
  await expect.poll(() => ecartAuBas(page)).toBeLessThanOrEqual(1);
  await expect(trace).toContainText('ZeroDivisionError');
  await expect(page.getByText(PAUSE)).toHaveCount(0);
});

test('paused on an output that never changes, the note stays', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, `while True: ${"print('t');".repeat(100)}`);
  await bouton(page, 'Essayer').click();
  // The journal is full: from now on its text is always the same.
  await expect.poll(() => nbLignes(page), { timeout: 15_000 }).toBeGreaterThanOrEqual(2000);
  await hautDeConsole(page);
  await expect(page.getByText(PAUSE)).toBeVisible();
  const absente = await page.evaluate(async () => {
    let n = 0;
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (!document.querySelector('.console-note').textContent.includes('en pause')) n += 1;
    }
    return n;
  });
  expect(absente).toBe(0);
});

// Clicks on Arrêter as soon as the page says that the program runs: its code
// is still on its way to the board.
const arreterAuDepart = (page) =>
  page.evaluate(
    () =>
      new Promise((resoudre) => {
        const messages = document.querySelector('.messages-carte');
        let nouveau = false;
        const observateur = new MutationObserver(() => {
          const encours = messages.textContent.includes('Programme en cours.');
          if (!encours) nouveau = true;
          if (!encours || !nouveau) return;
          observateur.disconnect();
          [...document.querySelectorAll('button')].find((b) => b.ariaLabel === 'Arrêter').click();
          resoudre();
        });
        observateur.observe(messages, { childList: true, subtree: true, characterData: true });
        [...document.querySelectorAll('button')].find((b) => b.textContent === 'Essayer').click();
      }),
  );

for (const precedent of [false, true]) {
  test(`Arrêter before the program leaves${precedent ? ', after another one' : ''}: cancelled`, async ({
    page,
  }) => {
    if (precedent) await lancerBoucle(page);
    else {
      await installerFausseCarte(page);
      await ouvrir(page);
    }
    await ecrire(page, "while True: print('nouveau')");
    await arreterAuDepart(page);
    await expect(page.getByText('Essai annulé.')).toBeVisible();
    await expect(page.getByText('Programme arrêté.')).toHaveCount(0);
    const { codes } = await journal(page);
    expect(codes.filter((c) => c.includes('nouveau'))).toEqual([]);

    // The board is at rest: the next run starts.
    await bouton(page, 'Essayer').click();
    await expect(sortie(page)).toContainText('nouveau');
  });
}

test('Déconnecter clears the status of the last run, the output stays', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page);
  await ecrire(page, "print('bonjour')");
  await bouton(page, 'Essayer').click();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  await agirLiaison(page, 'deconnecter');
  await expect(pastille(page)).toHaveText('Carte non connectée');
  await expect(page.locator('.message-carte')).toHaveCount(0);
  await expect(sortie(page)).toContainText('bonjour');

  // During a program too.
  await ecrire(page, "while True: print('tour')");
  await choisirCarte(page);
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText('tour');
  await agirLiaison(page, 'deconnecter');
  await expect(pastille(page)).toHaveText('Carte non connectée');
  await expect(page.locator('.message-carte')).toHaveCount(0);
});

test('one kind of apostrophe in the texts, the output of the program left as it is', async ({
  page,
}) => {
  const droite = /\p{L}'\p{L}/u;
  const question = await demanderInstallation(page);
  expect(await question.innerText()).toContain('L’installation dure moins d’une minute');
  expect(await question.innerText()).not.toMatch(droite);
  await installer(question);
  await expect(page.getByText(/Installation de MicroPython \(moins d’une minute\)/)).toBeVisible();
  await expect(page.getByText('Programme terminé.')).toBeVisible();
  // "l'ecran" comes from the board.
  await page.evaluate(() => window.__carte.imprimer("l'ecran"));
  await bouton(page, 'Essayer').click();
  await expect(sortie(page)).toContainText("l'ecran");
});

test('Essayer with a data file reads the one of the project, not the one of the board', async ({
  page,
}) => {
  await installerFausseCarte(page, { fichiers: { 'donnees.csv': 'carte' } });
  const code = "print(open('donnees.csv').read())";
  const ouvrir = async (fichiers) => {
    await page.goto(`/?${fichiers.length}#${await encoderPartage({ nom: 'Mesures', fichiers })}`);
    await choisirCarte(page);
  };
  await ouvrir([
    { nom: 'main.py', contenu: code },
    { nom: 'donnees.csv', contenu: 'projet' },
  ]);
  await bouton(page, 'Essayer').click();
  await attendreTexteConsole(sortie(page), 'projet\n');
  await bouton(page, TEXTES.carteLire).click();
  await expect(page.locator('.fichier-carte')).toHaveCount(1);
  expect(await page.evaluate(() => window.__carte.dossier())).toBe('/flash');
  // No data file: as before, the one of the board.
  await ouvrir([{ nom: 'main.py', contenu: code }]);
  await bouton(page, 'Essayer').click();
  await attendreTexteConsole(sortie(page), 'carte\n');
});
