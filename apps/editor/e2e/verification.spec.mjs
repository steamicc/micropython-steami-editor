// The mistakes shown while typing, with the real engine of MicroPython.
import { expect, test } from '@playwright/test';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { choisirCarte } from './menuFichiers.mjs';
import { attendreAide, fermerOnglet, remplir, saisir } from './navigateurs.mjs';

const T = TEXTES.verification;
const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const code = (page) => page.locator('.editeur-projet .cm-content');
const ligne = (page, n) => page.locator('.editeur-projet .cm-line').nth(n - 1);
const faute = (page) => page.locator('.cm-faute');
const cause = (page) => page.locator('.cm-cause');
const marque = (page) => page.locator('.cm-marque-faute');
const message = (page) => page.locator('#bulles-code .bulle-faute:visible');
const annonce = (page) => page.locator('.editeur-projet .code-conteneur > [role="status"]');
const essaiDe = (page, n) => bouton(page, T.ligne(n));
const liste = (page) => page.getByRole('listbox', { name: TEXTES.codePhrases.Completions });

const PARENTHESE = "x = 1\nprint('a'\ny = 2\nz = 3\n";

// The engine loads with the first check, on a machine that runs other tests.
const CHARGEMENT = { timeout: 20_000 };
const PAUSE_COURTE = 500;
const PAUSE_LONGUE = 3000;

// A project whose main.py is this text; autres: { name: text }.
async function ouvrir(page, texte, autres = {}) {
  const fichiers = Object.entries({ 'main.py': texte, ...autres });
  const projet = { nom: 'Essai', fichiers: fichiers.map(([nom, contenu]) => ({ nom, contenu })) };
  await page.goto(`/#${await encoderPartage(projet)}`);
  await expect(code(page)).toBeVisible();
  await attendreAide(page);
}

async function montree(page, n, texte) {
  await expect(essaiDe(page, n)).toBeVisible(CHARGEMENT);
  await expect(cause(page)).toHaveText(texte);
  // In one piece: strict.
  await expect(faute(page)).toContainText(texte);
  await expect(marque(page)).toHaveText(String(n));
}

// The checker is there: a mistake has been shown, then the text is a correct one.
async function pret(page, texte) {
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await remplir(page, texte);
  await expect(faute(page)).toHaveCount(0);
  await code(page).press('Control+End');
}

async function auDessusDuBouton(page) {
  const curseur = await page.locator('.cm-cursor-primary').boundingBox();
  const { y } = await page.locator('.code-erreur').boundingBox();
  return curseur.y + curseur.height <= y;
}

async function aucune(page) {
  await expect(cause(page)).toHaveCount(0);
  await expect(faute(page)).toHaveCount(0);
  await expect(marque(page)).toHaveCount(0);
  await expect(page.locator('.code-erreur')).toHaveCount(0);
  await expect(message(page)).toHaveCount(0);
}

// Looks at each image: absences, without the underline or the mark; causes, the texts shown as
// the cause; annonces, those put in the status region. Gives a function that reads them.
async function surveiller(page) {
  await page.evaluate(() => {
    window.__vu = { absences: 0, causes: [], annonces: [] };
    const regarder = () => {
      if (!document.querySelector('.cm-faute') || !document.querySelector('.cm-marque-faute'))
        window.__vu.absences += 1;
      const cause = document.querySelector('.cm-cause')?.textContent;
      if (!window.__vu.causes.includes(cause)) window.__vu.causes.push(cause);
      requestAnimationFrame(regarder);
    };
    regarder();
    const region = document.querySelector('.editeur-projet .code-conteneur > [role="status"]');
    new MutationObserver(() => window.__vu.annonces.push(region.textContent)).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  return () => page.evaluate(() => window.__vu);
}

// The answers of the checker come 1 s late.
const ralentir = (page) =>
  page.addInitScript(() => {
    const ecouter = Worker.prototype.addEventListener;
    Worker.prototype.addEventListener = function (type, agir, ...reste) {
      const tard = (e) =>
        e.data?.type === 'reponse'
          ? setTimeout(() => agir.call(this, e), 1000)
          : agir.call(this, e);
      return ecouter.call(this, type, type === 'message' ? tard : agir, ...reste);
    };
  });

// window.__attente: the time in ms from the last change of the code to the mark.
const chronometrer = (page) =>
  page.addInitScript(() => {
    let derniere = 0;
    window.__attente = null;
    addEventListener(
      'input',
      () => {
        derniere = performance.now();
        window.__attente = null;
      },
      true,
    );
    const regarder = () => {
      if (window.__attente === null && document.querySelector('.cm-marque-faute'))
        window.__attente = performance.now() - derniere;
      requestAnimationFrame(regarder);
    };
    requestAnimationFrame(regarder);
  });
const attente = (page) => page.evaluate(() => window.__attente);

test('a bracket never closed: shown where it is, until it is closed', async ({ page }) => {
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await expect(faute(page)).toHaveText("print('a'");
  // Told once, and the message is only on its line.
  await expect(annonce(page)).toHaveText(T.annonce(2, T.ouvert('(')));
  await expect(message(page)).toHaveCount(0);

  await essaiDe(page, 2).click();
  await expect(code(page)).toBeFocused();
  await expect(page.locator('.cm-activeLine')).toHaveText("print('a'");
  await expect(message(page)).toHaveText(T.ouvert('('));
  // Under its line, which stays readable.
  const { y, height } = await ligne(page, 2).boundingBox();
  await expect
    .poll(async () => (await message(page).boundingBox())?.y ?? 0)
    .toBeGreaterThanOrEqual(y + height - 1);

  await page.keyboard.press('End');
  await page.keyboard.type(')');
  await aucune(page);
  await expect(annonce(page)).toHaveText('');
  await expect(ligne(page, 2)).toHaveText("print('a')");
});

test('the gutter and the code do not move when the mark comes', async ({ page }) => {
  await pret(page, "x = 1\nprint('a')\ny = 2\n");
  const places = async () => [
    await page.locator('.cm-gutters').boundingBox(),
    await ligne(page, 3).boundingBox(),
    await page.locator('.cm-scroller').evaluate((e) => [e.scrollTop, e.clientHeight]),
  ];
  const avant = await places();
  await ligne(page, 2).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await ligne(page, 3).click();
  await montree(page, 2, '(');
  expect(await places()).toEqual(avant);
});

test('the whole text of the line is underlined, and moves nothing', async ({ page }) => {
  await ouvrir(page, 'x = 3\nwhile True:\n    if x > 2  # grand\n        x = 1\n');
  await montree(page, 3, '2');
  await expect(faute(page)).toHaveText('if x > 2');
  const hauteurs = await page
    .locator('.editeur-projet .cm-line')
    .evaluateAll((lignes) => lignes.map((e) => e.getBoundingClientRect().height));
  expect(new Set(hauteurs).size).toBe(1);
  // The spaces at the start, when they are the cause.
  await remplir(page, 'x = 3\n    y = 2  # trop\nz = 1\n');
  await code(page).press('Control+End');
  await expect.poll(() => cause(page).allTextContents()).toEqual(['    ']);
  expect(await faute(page).allTextContents()).toEqual(['    y = 2']);
});

test('a block being written: nothing before the long pause', async ({ page }) => {
  await chronometrer(page);
  await pret(page, 'x = 3\n');
  await page.keyboard.type('if x > 2:');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1500);
  await aucune(page);
  await montree(page, 2, ':');
  const ms = await attente(page);
  expect(ms).toBeGreaterThanOrEqual(PAUSE_LONGUE - 100);
  // On a loaded machine too.
  expect(ms).toBeLessThan(PAUSE_LONGUE + 1500);
  await essaiDe(page, 2).click();
  await expect(message(page)).toHaveText(T.blocVideFin());
});

test('a mistake that waited comes when the cursor leaves, without a key', async ({ page }) => {
  await pret(page, 'x = 1\ny = 2\n');
  await page.keyboard.type("print('a'");
  await page.waitForTimeout(PAUSE_COURTE + 300);
  await aucune(page);
  const debut = Date.now();
  await ligne(page, 1).click();
  await montree(page, 3, '(');
  expect(Date.now() - debut).toBeLessThan(PAUSE_LONGUE - 200);
});

test('once shown, it stays while other lines are written, and under the list', async ({ page }) => {
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  const vu = await surveiller(page);
  await code(page).press('Control+End');
  for (const texte of ['if x', ' > 2:', '\n', 'pri']) {
    if (texte === '\n') await page.keyboard.press('Enter');
    else await page.keyboard.type(texte, { delay: 40 });
    await page.waitForTimeout(PAUSE_COURTE + 200);
  }
  await expect(liste(page)).toBeVisible();
  await montree(page, 2, '(');
  // On its own line, the list open: the mistake stays, its message gives way.
  await page.keyboard.press('Escape');
  await ligne(page, 2).click();
  await page.keyboard.press('Home');
  await expect(message(page)).toBeVisible();
  await page.keyboard.press('Control+Space');
  await expect(liste(page)).toBeVisible();
  await expect(message(page)).toHaveCount(0);
  await montree(page, 2, '(');
  await page.keyboard.press('Escape');
  await expect(message(page)).toBeVisible();
  expect((await vu()).absences).toBe(0);
  // A line above: it follows, and is not told again.
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('# a');
  await page.keyboard.press('Enter');
  await montree(page, 3, '(');
  await expect(annonce(page)).toHaveText(T.annonce(2, T.ouvert('(')));
});

test('typing on the line of the mistake keeps it, until it is fixed', async ({ page }) => {
  for (const suite of [" and y == 'a", ' and (y']) {
    await page.goto('about:blank');
    await ouvrir(page, 'x = 3\ny = 2\nif x > 2\n    x = 1\n');
    await montree(page, 3, '2');
    const vu = await surveiller(page);
    await ligne(page, 3).click();
    await page.keyboard.press('End');
    await page.keyboard.type(suite);
    await page.waitForTimeout(PAUSE_COURTE + 700);
    await expect(essaiDe(page, 3)).toBeVisible();
    expect((await vu()).absences, suite).toBe(0);
  }
  await page.keyboard.type(' > 1):');
  await aucune(page);
});

test('typed before the checker comes: it waits as well', async ({ page }) => {
  await chronometrer(page);
  let laisser;
  const retenu = new Promise((resolve) => {
    laisser = resolve;
  });
  await page.route('**/assets/client-*.js', async (route) => {
    await retenu;
    await route.continue();
  });
  await ouvrir(page, 'x = 1\n');
  await code(page).press('Control+End');
  await page.keyboard.type("print('a'");
  laisser();
  await montree(page, 2, '(');
  expect(await attente(page)).toBeGreaterThanOrEqual(PAUSE_LONGUE - 100);
});

test('undo and redo: the mistake comes and goes with the text', async ({ page }) => {
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await ligne(page, 2).click();
  await page.keyboard.press('End');
  await page.keyboard.type(')');
  await aucune(page);
  await page.keyboard.press('Control+z');
  await expect(ligne(page, 2)).toHaveText("print('a'");
  await montree(page, 2, '(');
  await page.keyboard.press('Control+y');
  await expect(ligne(page, 2)).toHaveText("print('a')");
  await aucune(page);
});

test('cut and paste: the mistake goes and comes with its line', async ({ page }) => {
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await ligne(page, 2).click();
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ControlOrMeta+x');
  await expect(ligne(page, 2)).toHaveText('y = 2');
  await aucune(page);
  await code(page).press('Control+Home');
  await page.keyboard.press('ControlOrMeta+v');
  await expect(ligne(page, 1)).toHaveText("print('a'");
  await montree(page, 1, '(');
});

test('« Insérer » adds lines above: the mistake follows', async ({ page }) => {
  await ouvrir(page, "from steami import Screen\n\necran = Screen()\nprint('a'\ny = 2\n");
  await montree(page, 4, '(');
  const vu = await surveiller(page);
  await code(page).press('Control+End');
  await page.getByRole('tab', { name: TEXTES.ongletReference, exact: true }).click();
  await page.locator('.reference-rangee-nom').getByText('Microphone', { exact: true }).click();
  await bouton(page, TEXTES.referenceInsererNom('read', 'Microphone')).click();
  await expect(code(page)).toContainText('Microphone()');
  const n = (await page.locator('.editeur-projet .cm-line').allTextContents()).indexOf("print('a'");
  expect(n).toBeGreaterThan(3);
  await montree(page, n + 1, '(');
  await page.waitForTimeout(PAUSE_COURTE + 300);
  await montree(page, n + 1, '(');
  // Also before the next check.
  expect(await vu()).toMatchObject({ absences: 0, causes: ['('] });
});

test('the mark, the underline and the message under the mouse; Escape', async ({ page }) => {
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await marque(page).hover();
  await expect(message(page)).toHaveText(T.ouvert('('));
  // The pointer can go to the message.
  await message(page).hover();
  await page.waitForTimeout(500);
  await expect(message(page)).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(message(page)).toHaveCount(0);
  // Any part of the text of the line.
  await faute(page).hover({ position: { x: 3, y: 8 } });
  await expect(message(page)).toBeVisible();
  await page.mouse.move(5, 5);
  await expect(message(page)).toHaveCount(0);

  await marque(page).click();
  await expect(message(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(message(page)).toHaveCount(0);
  await montree(page, 2, '(');
  // Back on the line, it is there again.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowDown');
  await expect(message(page)).toBeVisible();
});

test('typing goes on where it was when the mistake comes', async ({ page }) => {
  await pret(page, 'x = 3\n');
  await page.keyboard.type('print(x');
  await montree(page, 2, '(');
  await page.keyboard.type(', 2)');
  await expect(ligne(page, 2)).toHaveText('print(x, 2)');
  await aucune(page);
});

test('in a call, the button still shows the message', async ({ page }) => {
  await ouvrir(page, 'from steami import tone\n\ntone(440 20, 1)\nx = 1\n');
  await montree(page, 3, 'tone(440 20, 1)');
  await essaiDe(page, 3).click();
  await expect(message(page)).toHaveText(T.autre());
});

test('in a call on several lines, the button and the mark show the message', async ({ page }) => {
  await ouvrir(page, 'from steami import tone\nduree = 3\ntone(\n    duree 20,\n    1)\nx = 1\n');
  await montree(page, 4, 'duree 20,');
  for (const cible of [essaiDe(page, 4), marque(page)]) {
    await cible.click();
    await expect(message(page)).toHaveText(T.autre());
    // Then the help comes first again.
    await page.keyboard.press('ArrowRight');
    await expect(message(page)).toHaveCount(0);
    await cible.click();
    await expect(message(page)).toBeVisible();
    await page.keyboard.press('Control+Space');
    await expect(liste(page)).toBeVisible();
    await expect(message(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await code(page).press('Control+Home');
  }
});

test('the button that comes does not cover the end of the line being written', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  const lignes = Array.from({ length: 40 }, (_, i) => `x${i} = ${i}`).join('\n');
  await pret(page, `${lignes}\n`);
  const texte = `'${'a'.repeat(90)}`;
  await page.keyboard.type(`y = ${texte}`);
  await montree(page, 41, texte);
  await expect.poll(() => auDessusDuBouton(page)).toBe(true);
});

test('the line being written does not stay under the button', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 600 });
  const lignes = Array.from({ length: 40 }, (_, i) => `x${i} = ${i}`).join('\n');
  await ouvrir(page, `print('a'\n${lignes}\n`);
  await montree(page, 1, '(');
  await code(page).press('Control+End');
  await page.keyboard.type(`y = '${'a'.repeat(90)}`);
  await expect.poll(() => auDessusDuBouton(page)).toBe(true);
});

test('« Essayer » still runs a program with a mistake', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await choisirCarte(page);
  await bouton(page, TEXTES.essayer).click();
  await expect(page.getByText(TEXTES.programmeTermine)).toBeVisible();
  const codes = await page.evaluate(() => window.__carte.journal.codes);
  expect(codes.some((c) => c.includes("print('a'"))).toBe(true);
});

test('with the red line of a program that stopped, both are there', async ({ page }) => {
  await installerFausseCarte(page);
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await page.evaluate(() =>
    window.__carte.tracer(
      'Traceback (most recent call last):\n  File "<stdin>", line 2\nSyntaxError: invalid syntax\n',
    ),
  );
  await choisirCarte(page);
  await bouton(page, TEXTES.essayer).click();
  await bouton(page, TEXTES.erreurVoir('main.py', 2)).click();
  await expect(page.locator('.cm-ligne-erreur .cm-faute .cm-cause')).toHaveText('(');
  await expect(message(page)).toBeVisible();
});

test('without the engine: no message, and one can write', async ({ page }) => {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(String(e)));
  let demandes = 0;
  await page.route('**/simulateur/micropython.wasm', (route) => {
    demandes += 1;
    return route.abort();
  });
  await ouvrir(page, PARENTHESE);
  await expect.poll(() => demandes).toBeGreaterThan(0);
  await code(page).press('Control+End');
  await page.keyboard.type('z = (4');
  await page.waitForTimeout(PAUSE_LONGUE + 1000);
  await aucune(page);
  await expect(page.locator('.cm-line').last()).toHaveText('z = (4');
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(erreurs).toEqual([]);

  // The network is back.
  await page.unroute('**/simulateur/micropython.wasm');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await montree(page, 2, '(');
});

const GENERAL = "x = 1\nprint('a'\ny = 2\nz = 3\n";

test('without Pyright: the line of MicroPython, no name, then the cause once it is there', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await page.route('**/pyright/**', (route) => route.abort());
  await ouvrir(page, GENERAL);
  await montree(page, 3, 'y = 2');
  await essaiDe(page, 3).click();
  await expect(message(page)).toHaveText(T.autre());
  await remplir(page, 'pritn(1)\n');
  await page.waitForTimeout(PAUSE_COURTE + 700);
  await aucune(page);
  await remplir(page, 'x = 3\nprint(x)\n');
  await choisirCarte(page);
  await bouton(page, TEXTES.essayer).click();
  await expect(page.getByText('Programme terminé.')).toBeVisible({ timeout: 15_000 });
  await remplir(page, GENERAL);
  await montree(page, 3, 'y = 2');

  await page.unroute('**/pyright/**');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await montree(page, 2, '(');
});

test('a Pyright that never answers: the general message comes, and one can write', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const poster = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...reste) {
      if (!m?.jsonrpc) poster.call(this, m, ...reste);
    };
  });
  await ouvrir(page, GENERAL);
  await montree(page, 3, 'y = 2');
  await code(page).press('Control+End');
  await page.keyboard.type('t = 4');
  await expect(page.locator('.cm-line').last()).toHaveText('t = 4');
  await expect(marque(page)).toHaveText('3');
});

test('Pyright comes late: the general message becomes the cause, without a key', async ({
  page,
}) => {
  let liberer;
  const retenue = new Promise((resolve) => (liberer = resolve));
  await page.route('**/pyright/types.json', async (route) => {
    await retenue;
    await route.continue();
  });
  await ouvrir(page, GENERAL);
  await montree(page, 3, 'y = 2');
  liberer();
  await montree(page, 2, '(');
});

test('nothing leaves the site', async ({ page }) => {
  const demandes = [];
  page.on('request', (r) => demandes.push(r.url()));
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  await expect.poll(() => demandes.some((u) => u.includes('/pyright/types.json'))).toBe(true);
  await remplir(page, PARENTHESE);
  await montree(page, 2, '(');
  const { origin } = new URL(page.url());
  const dehors = demandes.filter((u) => /^https?:/.test(u) && new URL(u).origin !== origin);
  expect(dehors).toEqual([]);
});

test('each file has its own mistake, and a .csv has none', async ({ page }) => {
  await ouvrir(page, PARENTHESE, {
    'autre.py': 'a = 1\nb = 2\n',
    'mesures.csv': 't,(\n1,2\n',
  });
  const onglet = (nom) => page.getByRole('tab', { name: nom }).click();
  await montree(page, 2, '(');
  await onglet('autre.py');
  await aucune(page);
  await page.waitForTimeout(PAUSE_COURTE);
  await aucune(page);
  await onglet('mesures.csv');
  await aucune(page);
  await onglet('main.py');
  await montree(page, 2, '(');
  await onglet('mesures.csv');
  await page.waitForTimeout(PAUSE_COURTE);
  await aucune(page);
  await expect(annonce(page)).toHaveText('');
});

test('a slow checker: a request replaced erases nothing, nor draws on another file', async ({
  page,
}) => {
  await ralentir(page);
  await ouvrir(page, PARENTHESE, { 'autre.py': 'a = 1\nb = 2\n' });
  await montree(page, 2, '(');
  await code(page).press('Control+End');
  // Each request takes the place of the one before, which has no answer yet.
  for (const texte of ['# a', 'b', 'c']) {
    await page.keyboard.type(texte);
    await page.waitForTimeout(PAUSE_COURTE + 200);
    // At once: it must not have gone and come back.
    expect(await faute(page).count()).toBe(1);
  }
  await page.getByRole('tab', { name: 'autre.py' }).click();
  for (let i = 0; i < 6; i += 1) {
    await aucune(page);
    await page.waitForTimeout(250);
  }
});

test('a project that is only read: the mistake is shown', async ({ context }) => {
  const premiere = await context.newPage();
  await ouvrir(premiere, PARENTHESE);
  await montree(premiere, 2, '(');
  await expect(premiere.locator('header')).toContainText('Enregistré');
  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'false');
  await montree(seconde, 2, '(');
  await ligne(seconde, 2).click();
  await expect(message(seconde)).toHaveText(T.ouvert('('));
});

test('only read: the mistake stays in view while the other tab writes', async ({ context }) => {
  const premiere = await context.newPage();
  await ouvrir(premiere, PARENTHESE);
  await montree(premiere, 2, '(');
  await expect(premiere.locator('header')).toContainText('Enregistré');
  const seconde = await context.newPage();
  await seconde.goto('/');
  await montree(seconde, 2, '(');
  const vu = await surveiller(seconde);
  await code(premiere).press('Control+End');
  for (const n of [1, 2]) {
    await premiere.keyboard.type(`# ${n}`);
    await premiere.keyboard.press('Enter');
    await expect(code(seconde)).toContainText(`# ${n}`);
  }
  // Above it: it follows.
  await code(premiere).press('Control+Home');
  await premiere.keyboard.type('# 3');
  await premiere.keyboard.press('Enter');
  await montree(seconde, 3, '(');
  await seconde.waitForTimeout(PAUSE_COURTE);
  expect(await vu()).toEqual({ absences: 0, causes: ['('], annonces: [] });
  // Fixed by the writer, it goes.
  await ligne(premiere, 3).click();
  await premiere.keyboard.press('End');
  await premiere.keyboard.type(')');
  await aucune(seconde);
});

// Two tabs on the same project: the second one only reads it.
async function deuxOnglets(context, texte) {
  const premiere = await context.newPage();
  await ouvrir(premiere, texte);
  await expect(premiere.locator('header')).toContainText('Enregistré');
  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'false');
  return [premiere, seconde];
}
const lignes = (page) => page.locator('.editeur-projet .cm-line').allTextContents();

test('the reader becomes the writer: « Insérer » still goes at the end', async ({ context }) => {
  const programme = 'from steami import Screen\n\necran = Screen()\necran.show()\n';
  const [premiere, seconde] = await deuxOnglets(context, programme);
  await code(premiere).press('Control+End');
  await premiere.keyboard.type('x = 1');
  await expect(code(seconde)).toContainText('x = 1');
  await fermerOnglet(premiere);
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'true');
  await seconde.getByRole('tab', { name: TEXTES.ongletReference, exact: true }).click();
  await seconde.locator('.reference-rangee-nom').getByText('Microphone', { exact: true }).click();
  await bouton(seconde, TEXTES.referenceInsererNom('read', 'Microphone')).click();
  await expect(code(seconde)).toContainText('.read()');
  const apres = await lignes(seconde);
  const rang = (texte) => apres.findIndex((l) => l.includes(texte));
  expect(rang('.read()'), apres.join('\n')).toBeGreaterThan(rang('x = 1'));
});

test('Windows line endings: the reader keeps the lines, also once it writes', async ({
  context,
}) => {
  const attendues = ['a = 1', 'b = 2', 'c = 3', ''];
  const [premiere, seconde] = await deuxOnglets(context, attendues.join('\r\n'));
  await expect.poll(() => lignes(seconde)).toEqual(attendues);
  for (const nom of ['un.py', 'deux.py']) {
    await bouton(premiere, TEXTES.ajouterFichier).click();
    const champ = premiere.getByRole('textbox', { name: 'Nom du fichier' });
    await saisir(champ, nom);
    await champ.press('Enter');
    await expect(seconde.getByRole('tab', { name: nom })).toBeVisible();
    expect(await lignes(seconde)).toEqual(attendues);
  }
  await fermerOnglet(premiere);
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'true');
  await seconde.getByRole('tab', { name: 'main.py' }).click();
  await code(seconde).press('Control+End');
  await seconde.keyboard.type('d = 4');
  await expect(seconde.locator('header')).toContainText('Enregistré');
  await seconde.waitForTimeout(1000);
  await seconde.reload();
  await expect.poll(() => lignes(seconde)).toEqual([...attendues.slice(0, 3), 'd = 4']);
});

test('a project changed during a check: nothing on the new one, and the same checker', async ({
  page,
}) => {
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(String(e)));
  await ralentir(page);
  await page.addInitScript(() => {
    // The checkers made: the worker of the simulator also gets a tampon.
    window.__verificateurs = 0;
    const poster = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...reste) {
      if (m?.type === 'preparer' && !m.tampon) window.__verificateurs += 1;
      return poster.call(this, m, ...reste);
    };
  });
  await ouvrir(page, 'x = 1\n');
  await code(page).press('Control+End');
  await page.waitForTimeout(3000);
  await page.keyboard.type("print('a'");
  await code(page).press('Control+Home');
  // The request is sent, its answer is held back.
  await page.waitForTimeout(PAUSE_COURTE + 300);
  await bouton(page, TEXTES.nouveau).click();
  await expect(code(page)).not.toContainText("print('a'");
  for (let i = 0; i < 6; i += 1) {
    await aucune(page);
    await page.waitForTimeout(250);
  }
  await expect(annonce(page)).toHaveText('');
  // The same checker serves the new project: its engine is not loaded again.
  await remplir(page, PARENTHESE);
  await montree(page, 2, '(');
  expect(await page.evaluate(() => window.__verificateurs)).toBe(1);
  expect(erreurs).toEqual([]);
});

test('a text of more than 200 000 characters is not checked', async ({ page }) => {
  await page.addInitScript(() => {
    window.__tailles = [];
    const poster = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (m, ...reste) {
      if (m?.type === 'verifier') window.__tailles.push(m.texte.length);
      return poster.call(this, m, ...reste);
    };
  });
  const remplissage = `# ${'a'.repeat(97)}\n`;
  await ouvrir(page, PARENTHESE + remplissage.repeat(2000), { 'court.py': PARENTHESE });
  await page.waitForTimeout(PAUSE_COURTE + 500);
  await aucune(page);
  // The checker is there.
  await page.getByRole('tab', { name: 'court.py' }).click();
  await montree(page, 2, '(');
  await page.getByRole('tab', { name: 'main.py' }).click();
  await page.waitForTimeout(PAUSE_COURTE + 500);
  await aucune(page);
  // Twice when Pyright comes late: the short text is then checked again.
  const tailles = await page.evaluate(() => window.__tailles);
  expect([...new Set(tailles)]).toEqual([PARENTHESE.length]);
});

test('presentation mode: the message grows with the text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await ouvrir(page, PARENTHESE);
  await montree(page, 2, '(');
  await essaiDe(page, 2).click();
  const taille = () => message(page).evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
  expect(await taille()).toBe(13);
  await bouton(page, TEXTES.presentation).click();
  await essaiDe(page, 2).click();
  await expect.poll(taille).toBe(26);
  await bouton(page, TEXTES.textePlus).click();
  await bouton(page, TEXTES.textePlus).click();
  await essaiDe(page, 2).click();
  await expect.poll(taille).toBe(39);
  // Whole on the screen, and not over its line.
  await expect
    .poll(async () => {
      const b = await message(page).boundingBox();
      const l = await ligne(page, 2).boundingBox();
      const dehors = b.y + b.height <= l.y + 1 || b.y >= l.y + l.height - 1;
      return dehors && b.x >= 0 && b.x + b.width <= 1280 && b.y >= 0 && b.y + b.height <= 720;
    })
    .toBe(true);
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });
  test('tapping the line shows the message', async ({ page }) => {
    await ouvrir(page, PARENTHESE);
    await montree(page, 2, '(');
    await ligne(page, 2).tap();
    await expect(message(page)).toHaveText(T.ouvert('('));
    await ligne(page, 4).tap();
    await expect(message(page)).toHaveCount(0);
  });
});

test.describe('with the simulator', () => {
  // It needs the isolation (playwright.config.mjs).
  test.use({ serviceWorkers: 'allow' });
  test.setTimeout(90_000);
  test('a program that runs does not stop the check', async ({ page }) => {
    await ouvrir(page, "from time import sleep\nwhile True:\n    print('tour')\n    sleep(0.2)\n");
    await bouton(page, TEXTES.essayer).click();
    await expect(page.getByRole('region', { name: TEXTES.consoleSortie })).toContainText('tour', {
      timeout: 45_000,
    });
    await code(page).press('Control+End');
    await page.keyboard.type('x = (1');
    await montree(page, 5, '(');
  });
});
