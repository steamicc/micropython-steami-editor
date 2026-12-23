// The unknown names shown while typing, with the real engine of MicroPython and the API of the
// board. The marks and the waits common with the syntax errors: verification.spec.mjs.
import { expect, test } from '@playwright/test';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { choisirCarte } from './menuFichiers.mjs';
import { fermerOnglet, remplir } from './navigateurs.mjs';

const T = TEXTES.verification;
const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const code = (page) => page.locator('.editeur-projet .cm-content');
const cause = (page) => page.locator('.cm-cause');
const marque = (page) => page.locator('.cm-marque-faute');
const message = (page) => page.locator('#bulles-code .bulle-faute:visible');
const annonce = (page) => page.locator('.editeur-projet .code-conteneur > [role="status"]');

const PRITN = 'x = 1\npritn(x)\ny = 2\n';
const PROCHE = 'Nom inconnu : pritn. Peut-être print ?';
const IMPORT = 'Nom inconnu : sleep. Il manque peut-être un import : from time import sleep';
const CAPTURES = process.env.CAPTURES_NOMS;

// The engine loads with the first check, on a machine that runs other tests.
const CHARGEMENT = { timeout: 20_000 };
const PAUSE_COURTE = 500;
const PAUSE_LONGUE = 3000;

async function ouvrir(page, texte, autres = {}) {
  const fichiers = Object.entries({ 'main.py': texte, ...autres });
  const projet = { nom: 'Essai', fichiers: fichiers.map(([nom, contenu]) => ({ nom, contenu })) };
  await page.goto(`/#${await encoderPartage(projet)}`);
  await expect(code(page)).toBeVisible();
}

async function montre(page, n, nom) {
  await expect(bouton(page, T.nomLigne(n))).toBeVisible(CHARGEMENT);
  await expect(cause(page)).toHaveText(nom);
  await expect(cause(page)).toHaveClass(/cm-nom/);
  await expect(page.locator('.cm-faute.cm-nom')).toContainText(nom);
  await expect(marque(page)).toHaveText(String(n));
  await expect(marque(page)).toHaveClass(/cm-nom/);
}

async function rien(page) {
  await expect(cause(page)).toHaveCount(0);
  await expect(marque(page)).toHaveCount(0);
  await expect(page.locator('.code-erreur')).toHaveCount(0);
}

async function capturer(page, nom) {
  if (!CAPTURES) return;
  for (const largeur of [1280, 700]) {
    await page.setViewportSize({ width: largeur, height: 720 });
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${CAPTURES}/${nom}-${largeur}.png` });
  }
  await page.setViewportSize({ width: 1280, height: 720 });
}

test('an unknown name: in orange, with its message and its button, until it is right', async ({
  page,
}) => {
  await ouvrir(page, PRITN);
  await montre(page, 2, 'pritn');
  await expect(annonce(page)).toHaveText(T.nomAnnonce(2, PROCHE));
  await bouton(page, T.nomLigne(2)).click();
  await expect(message(page)).toHaveText(PROCHE);
  await expect(message(page)).toHaveClass(/bulle-nom/);
  await capturer(page, 'nom-proche');
  await remplir(page, PRITN.replace('pritn', 'print'));
  await rien(page);
  await expect(annonce(page)).toHaveText('');
});

test('a missing import: the line to write', async ({ page }) => {
  await ouvrir(page, 'sleep(1)\n');
  await bouton(page, T.nomLigne(1)).click(CHARGEMENT);
  await expect(message(page)).toHaveText(IMPORT);
  await capturer(page, 'import-manquant');
  await remplir(page, 'import time\nsleep(1)\n');
  await bouton(page, T.nomLigne(2)).click();
  await expect(message(page)).toHaveText('Nom inconnu : sleep. Écrire time.sleep ?');
});

test('a syntax error comes first, then the name', async ({ page }) => {
  await ouvrir(page, "pritn(1)\nprint('a'\nx = 1\n");
  await expect(bouton(page, T.ligne(2))).toBeVisible(CHARGEMENT);
  await expect(cause(page)).not.toHaveClass(/cm-nom/);
  await remplir(page, "pritn(1)\nprint('a')\nx = 1\n");
  await montre(page, 1, 'pritn');
});

test('the line being written waits for the long pause', async ({ page }) => {
  await ouvrir(page, PRITN);
  await montre(page, 2, 'pritn');
  await remplir(page, 'x = 1\n');
  await rien(page);
  await code(page).press('Control+End');
  await page.keyboard.type('foo(x)');
  await page.waitForTimeout(PAUSE_LONGUE / 2);
  await rien(page);
  await montre(page, 2, 'foo');
});

test('a function called before it is written: shown, then gone', async ({ page }) => {
  await ouvrir(page, PRITN);
  await montre(page, 2, 'pritn');
  await remplir(page, 'def lancer():\n    mesurer()\n\n');
  await code(page).press('Control+End');
  await page.keyboard.type('y = 1');
  await montre(page, 2, 'mesurer');
  await page.keyboard.press('Enter');
  await page.keyboard.type('def mesurer():');
  await page.keyboard.press('Enter');
  await page.keyboard.type('return 1');
  await rien(page);
});

test('a name shown stays while a bracket is open elsewhere, then the bracket is shown', async ({
  page,
}) => {
  await ouvrir(page, PRITN);
  await montre(page, 2, 'pritn');
  await code(page).press('Control+End');
  await page.evaluate(() => {
    window.__absences = 0;
    const regarder = () => {
      if (!document.querySelector('.cm-marque-faute')) window.__absences += 1;
      requestAnimationFrame(regarder);
    };
    regarder();
  });
  await page.keyboard.type("print('a'");
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await montre(page, 2, 'pritn');
  await expect(bouton(page, T.ligne(4))).toBeVisible();
  await expect(cause(page)).not.toHaveClass(/cm-nom/);
  expect(await page.evaluate(() => window.__absences)).toBe(0);
});

test('the API of the board comes late: the name shows without a key', async ({ page }) => {
  let liberer;
  const retenue = new Promise((resolve) => (liberer = resolve));
  await page.route('**/reference/api.json', async (route) => {
    await retenue;
    await route.continue();
  });
  await ouvrir(page, "print('a'\nx = 1\n");
  await expect(bouton(page, T.ligne(1))).toBeVisible(CHARGEMENT);
  await remplir(page, PRITN);
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await rien(page);
  liberer();
  await montre(page, 2, 'pritn');
});

test('without the API of the board: no name is reported, the code is written as before', async ({
  page,
}) => {
  await page.route('**/reference/api.json', (route) => route.abort());
  await ouvrir(page, "print('a'\nx = 1\n");
  await expect(bouton(page, T.ligne(1))).toBeVisible(CHARGEMENT);
  await remplir(page, PRITN);
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await rien(page);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('the API of the board fails, then comes with the help: the name shows without a key', async ({
  page,
}) => {
  let coupe = true;
  await page.route('**/reference/api.json', (route) => (coupe ? route.abort() : route.continue()));
  await ouvrir(page, "print('a'\nx = 1\n");
  await expect(bouton(page, T.ligne(1))).toBeVisible(CHARGEMENT);
  await remplir(page, PRITN);
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await rien(page);
  coupe = false;
  // Back in the code: the help is asked for again.
  await page.getByRole('tab', { name: 'main.py' }).focus();
  await code(page).focus();
  await montre(page, 2, 'pritn');
});

test('machine without an import: right in main.py, unknown in another file', async ({ page }) => {
  await ouvrir(page, PRITN, { 'capteurs.py': 'machine.reset()\n' });
  await montre(page, 2, 'pritn');
  await remplir(page, 'machine.reset()\n');
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await rien(page);
  await page.getByRole('tab', { name: 'capteurs.py' }).click();
  await montre(page, 1, 'machine');
});

test('the other files: those of this project only, as they are now', async ({ page }) => {
  const MAIN = 'from mesure import lire\nlire()\npritn(1)\n';
  await ouvrir(page, MAIN, { 'mesure.py': 'def lire():\n    return bidule\n' });
  await montre(page, 3, 'pritn');
  await page.getByRole('tab', { name: 'mesure.py' }).click();
  await montre(page, 2, 'bidule');
  await remplir(page, 'bidule = 3\ndef lire():\n    return bidule\n');
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await rien(page);
  await page.getByRole('tab', { name: 'main.py' }).click();
  await montre(page, 3, 'pritn');
});

test('a name after a dot: in orange, until it is right; the good one is never shown', async ({
  page,
}) => {
  await ouvrir(page, 'from steami import Led\nled = Led()\nled.onn(Led.RED)\n');
  await montre(page, 3, 'onn');
  await bouton(page, T.nomLigne(3)).click();
  await expect(message(page)).toHaveText('Nom inconnu après led : onn. Peut-être on ?');
  await capturer(page, 'membre');
  await remplir(page, 'from steami import Led\nled = Led()\nled.on(Led.RED)\nled.compte = 1\n');
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await rien(page);
  await remplir(page, 'from steami import Ledd\n');
  await montre(page, 1, 'Ledd');
  await bouton(page, T.nomLigne(1)).click();
  await expect(message(page)).toHaveText('Nom inconnu dans steami : Ledd. Peut-être Led ?');
  await capturer(page, 'import');
});

test('a name of Python on a computer that time does not have on the board', async ({ page }) => {
  await ouvrir(page, 'import time\ndebut = time.monotonic()\n');
  await montre(page, 2, 'monotonic');
  await bouton(page, T.nomLigne(2)).click();
  await expect(message(page)).toHaveText(
    'Nom inconnu après time : monotonic. Effacer jusqu’au point et le retaper montre ce qui existe.',
  );
  await capturer(page, 'module');
  // machine.mem8 has no description, and is on the board.
  await remplir(
    page,
    'import machine\nimport time\ndebut = time.ticks_ms()\nprint(machine.mem8[0])\n',
  );
  await page.waitForTimeout(PAUSE_LONGUE + 700);
  await rien(page);
});

test('a name being written after a dot waits for the long pause', async ({ page }) => {
  await ouvrir(page, PRITN);
  await montre(page, 2, 'pritn');
  await remplir(page, 'from steami import Led\nled = Led()\n');
  await code(page).press('Control+End');
  await page.keyboard.type('led.t');
  await page.waitForTimeout(PAUSE_LONGUE / 2);
  await rien(page);
  await montre(page, 3, 't');
});

test('« Essayer » still runs the program', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page, 'x = 1\nif x > 5:\n    pritn(x)\n');
  await choisirCarte(page);
  await montre(page, 3, 'pritn');
  await bouton(page, TEXTES.essayer).click();
  await expect(page.getByText('Programme terminé.')).toBeVisible({ timeout: 15_000 });
  await montre(page, 3, 'pritn');
});

test('read-only and presentation mode', async ({ page }) => {
  await ouvrir(page, PRITN);
  await montre(page, 2, 'pritn');
  const seconde = await page.context().newPage();
  await seconde.goto('/');
  await montre(seconde, 2, 'pritn');
  await fermerOnglet(seconde);
  await bouton(page, TEXTES.presentation).click();
  await bouton(page, T.nomLigne(2)).click();
  await expect(message(page)).toHaveText(PROCHE);
  await capturer(page, 'presentation');
});

test('a tab that takes the project over: the other files as they are now', async ({ page }) => {
  await ouvrir(page, 'mesurer()\n', { 'capteurs.py': 'x = 1\n' });
  await montre(page, 1, 'mesurer');
  const seconde = await page.context().newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(TEXTES.projetOuvertAilleurs)).toBeVisible();
  await montre(seconde, 1, 'mesurer');
  await page.getByRole('tab', { name: 'capteurs.py' }).click();
  await remplir(page, 'def mesurer():\n    pass\n');
  await page.getByRole('tab', { name: 'main.py' }).click();
  const conseil =
    'Nom inconnu : mesurer. Il manque peut-être un import : from capteurs import mesurer';
  await bouton(page, T.nomLigne(1)).click();
  await expect(message(page)).toHaveText(conseil);
  await expect(page.locator('header')).toContainText('Enregistré');
  await fermerOnglet(page);
  await expect(seconde.getByText(TEXTES.projetOuvertAilleurs)).toHaveCount(0);
  await bouton(seconde, T.nomLigne(1)).click();
  await expect(message(seconde)).toHaveText(conseil);
});

test('a long program: the help is right, though the parser of the editor is not at the end', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const long = Array.from({ length: 4000 }, (_, i) => `v${i} = [${i}, "abc", (${i} + 1) * 2]\n`);
  await page.addInitScript(() => {
    // A slow computer: the parser of the editor looks at this clock, and stops in the middle.
    const depart = Date.now();
    const heure = Date.now.bind(Date);
    Date.now = () => depart + (heure() - depart) * 8;
    // But not too slow: the page would give this text up after two seconds, for good. A loaded
    // machine goes past them.
    const attendre = window.setTimeout.bind(window);
    window.setTimeout = (f, ms, ...reste) => attendre(f, ms === 2000 ? 30_000 : ms, ...reste);
    window.__noms = new Set();
    new MutationObserver(() => {
      const nom = document.querySelector('.cm-marque-faute.cm-nom');
      if (nom) window.__noms.add(document.querySelector('.code-erreur')?.textContent ?? '');
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  // From a file: too long for a link.
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  await bouton(page, TEXTES.ouvrir).click();
  await page
    .getByRole('dialog', { name: TEXTES.ouvrirTitre })
    .locator('input[type=file]')
    .setInputFiles({
      name: 'long.py',
      mimeType: 'text/x-python',
      buffer: Buffer.from(`def debut():\n    fin()\n${long.join('')}def fin():\n    pritn(1)\n`),
    });
  await expect(code(page)).toContainText('fin()');
  await expect(bouton(page, T.nomLigne(4004))).toBeVisible({ timeout: 40_000 });
  expect(await page.evaluate(() => [...window.__noms].filter((t) => /ligne 2$/.test(t)))).toEqual(
    [],
  );
});
