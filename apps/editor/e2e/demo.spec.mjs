// The page of the demo (demo/) as a reader of the wiki uses it, with the real engine: a page of the
// same site around it, isolated by a service worker, gives it the programs (wikiDemo.mjs).
import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { TEXTES_COURBES } from '../../../packages/docusaurus-steami/src/courbes/textes.mjs';
import { TEXTES as DEMO } from '../demo/textes.fr.mjs';
import { TEXTES_SIMULATEUR as SIMU } from '../src/textes/simulateur.fr.mjs';
import { PROGRAMMES, DOSSIER_DEMO, construireDemo, servirWiki } from './wikiDemo.mjs';

// The demo needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);
// An engine loads on a machine that runs other tests.
const CHARGEMENT = { timeout: 45_000 };

// What a reader downloads for a demo, compressed.
const POIDS_MAX = 860_000;
// The heights that the wiki gives to the frame, border included: README.md.
const HAUTEURS = {
  etroit: { boutons: 570, dino: 570, thermometre: 625 },
  large: { boutons: 470, dino: 470, thermometre: 470 },
};

let demo;
let site;
test.beforeAll(async () => {
  demo = await construireDemo();
  site = await servirWiki(demo);
});
test.afterAll(async () => {
  await site?.fermer();
  await demo?.retirer();
});

// The page of the wiki, ready; then a click on « Simuler ». Gives the frame.
async function ouvrir(page, nom, { largeur = 1280, hauteur, url = site.url, ...reste } = {}) {
  const parLargeur = HAUTEURS[largeur < 500 ? 'etroit' : 'large'];
  await page.setViewportSize({ width: largeur, height: 800 });
  const parametres = { demo: nom, hauteur: hauteur ?? parLargeur[nom] ?? 740, ...reste };
  await page.goto(`${url}/?${new URLSearchParams(parametres)}`);
  await expect(page.locator('body[data-prete]')).toBeAttached();
  await page.getByRole('button', { name: 'Simuler' }).click();
  return page.frameLocator('iframe');
}
const etat = (cadre, nom) => cadre.locator(`.demo[data-etat="${nom}"]`);
const enMarche = (cadre) => expect(etat(cadre, 'marche')).toBeVisible(CHARGEMENT);
const message = (cadre) => cadre.getByRole('status');
const bouton = (cadre, name) => cadre.getByRole('button', { name, exact: true });
const carte = (cadre) => cadre.locator('.simu-carte');
const led = (cadre) => cadre.locator('.simu-led');
const texte = (cadre) => cadre.getByRole('region', { name: DEMO.texte });
const opacite = (cadre) => carte(cadre).evaluate((e) => Number(getComputedStyle(e).opacity));
const recus = (page, type) =>
  page.evaluate((t) => window.recus.filter((m) => m.type === `steami-demo:${t}`), type);

// The image of the screen, as a text to compare.
const image = (cadre) => cadre.locator('.simu-ecran').evaluate((toile) => toile.toDataURL());
const changeApres = async (cadre, faire) => {
  const avant = await image(cadre);
  await faire();
  await expect.poll(() => image(cadre), { timeout: 15_000 }).not.toBe(avant);
};
// The game goes on: its screen always changes. The start screen does not.
const joue = (cadre) =>
  expect
    .poll(
      async () => {
        const vues = new Set();
        for (let i = 0; i < 5; i++) {
          vues.add(await image(cadre));
          await new Promise((resolve) => setTimeout(resolve, 60));
        }
        return vues.size;
      },
      { timeout: 15_000 },
    )
    .toBeGreaterThan(3);
// The game is lost: its last screen stays, once the cactus has come.
async function perdre(cadre) {
  let avant = null;
  await expect
    .poll(
      async () => {
        const vue = await image(cadre);
        const fixe = vue === avant;
        avant = vue;
        return fixe;
      },
      { timeout: 30_000, intervals: [700] },
    )
    .toBe(true);
}

test('Lire les boutons: hold A, stop, run again', async ({ page }) => {
  const cadre = await ouvrir(page, 'boutons');
  await enMarche(cadre);
  await expect(message(cadre)).toHaveText(PROGRAMMES.boutons.consigne);
  expect(await opacite(cadre)).toBe(1);
  // Neither sensor, text, sound nor answer for this program.
  await expect(cadre.locator('.simu-reglages')).toBeHidden();
  await expect(texte(cadre)).toHaveCount(0);
  await expect(bouton(cadre, SIMU.simulateurActiverSon)).toHaveCount(0);
  await expect(cadre.getByRole('textbox')).toHaveCount(0);

  await bouton(cadre, SIMU.simulateurBoutons.A).hover();
  await page.mouse.down();
  await expect(led(cadre)).toHaveAttribute('data-couleur', 'rouge');
  await page.mouse.up();
  await expect(led(cadre)).toHaveAttribute('data-couleur', 'eteinte');

  await bouton(cadre, DEMO.arreter).click();
  await expect(message(cadre)).toHaveText('Simulation arrêtée. Relancer pour continuer.');
  await expect.poll(() => opacite(cadre)).toBeLessThan(0.6);
  await bouton(cadre, DEMO.relancer).click();
  await enMarche(cadre);
  // It has taken the keyboard again.
  await page.keyboard.down('b');
  await expect(led(cadre)).toHaveAttribute('data-couleur', 'bleue');
  await page.keyboard.up('b');
  await expect(led(cadre)).toHaveAttribute('data-couleur', 'eteinte');

  await expect
    .poll(() => recus(page, 'prete'))
    .toEqual([{ type: 'steami-demo:prete', contrat: 1, isolation: 'ok' }]);
  const etats = (await recus(page, 'etat')).map((m) => m.etat);
  expect(etats.slice(0, 3)).toEqual(['chargement', 'marche', 'arret']);
  expect(etats.at(-1)).toBe('marche');
});

test('Thermomètre: the cursor changes the screen', async ({ page }) => {
  const cadre = await ouvrir(page, 'thermometre');
  await enMarche(cadre);
  // The only sensor there, and no list of the others.
  const curseur = cadre.getByRole('slider');
  await expect(curseur).toHaveCount(1);
  await expect(curseur).toHaveAccessibleName('Température');
  await expect(bouton(cadre, SIMU.simulateurAutresCapteurs)).toHaveCount(0);
  await expect(bouton(cadre, SIMU.simulateurTousCapteurs)).toHaveCount(0);
  await expect.poll(() => image(cadre)).not.toBe('');
  await changeApres(cadre, () => curseur.fill('5'));
  await expect(cadre.locator('.simu-valeur')).toHaveText('5,0 °C');
  // What the library says of the board is not of the program.
  await expect(texte(cadre)).toHaveCount(0);
});

test('a program with the drivers of the sensors: their settings too', async ({ page }) => {
  const cadre = await ouvrir(page, 'pilotes');
  await expect(texte(cadre)).toContainText('d 500 g 0', CHARGEMENT);
  await cadre.getByRole('slider', { name: 'Distance' }).fill('100');
  await expect(texte(cadre)).toContainText('d 100 g 0');
  await cadre.getByRole('slider', { name: 'Inclinaison gauche / droite' }).fill('90');
  await expect(texte(cadre)).toContainText(/d 100 g -?1/);
});

test('Dino Steam: Space starts it, lose, play again; the page of the wiki does not move', async ({
  page,
}) => {
  const cadre = await ouvrir(page, 'dino');
  await enMarche(cadre);
  await page.locator('iframe').evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const haut = await page.evaluate(() => window.scrollY);
  expect(haut).toBeGreaterThan(0);

  // Nothing was clicked in the frame: it has the keyboard. The start screen comes first.
  await expect(cadre.locator('.simu-photo')).toBeVisible();
  const vide = await cadre.locator('.simu-ecran').evaluate((e) => {
    const toile = Object.assign(document.createElement('canvas'), { width: e.width });
    toile.height = e.height;
    return toile.toDataURL();
  });
  await expect.poll(() => image(cadre)).not.toBe(vide);
  await changeApres(cadre, () => page.keyboard.press(' '));
  for (const touche of ['ArrowDown', 'ArrowUp', 'a']) await page.keyboard.press(touche);
  // Space is MENU after a click on another button of the board too. The click comes during the
  // game: just before Space, the program could read both presses at once, and wait_for_press()
  // would then give A and forget MENU.
  await bouton(cadre, SIMU.simulateurBoutons.A).click();
  await perdre(cadre);
  await changeApres(cadre, () => page.keyboard.press(' '));
  await expect(etat(cadre, 'marche')).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(haut);
  await expect
    .poll(async () => (await recus(page, 'etat')).map((m) => m.etat))
    .toEqual(['chargement', 'marche']);
});

test('Dino Steam: Space just after « Simuler », before the program reads the buttons', async ({
  page,
}) => {
  test.setTimeout(180_000); // three starts, and a game to lose
  let cadre = await ouvrir(page, 'dino');
  await expect(etat(cadre, 'chargement')).toBeVisible();
  await expect(carte(cadre)).toBeFocused();
  await page.keyboard.press(' ');
  await enMarche(cadre);
  await joue(cadre);

  // Also as soon as the page says that the program runs.
  cadre = await ouvrir(page, 'dino');
  await enMarche(cadre);
  await page.keyboard.press(' ');
  await joue(cadre);
  await perdre(cadre);

  // And after « Relancer », whose screen was that of the game.
  await bouton(cadre, DEMO.arreter).click();
  await bouton(cadre, DEMO.relancer).click();
  await page.keyboard.press(' ');
  await joue(cadre);
});

test('Tab goes out of the frame, by each of its buttons', async ({ page, browserName }) => {
  const cadre = await ouvrir(page, 'boutons');
  await enMarche(cadre);
  await page.evaluate(() => {
    const suivant = document.createElement('button');
    suivant.id = 'suivant';
    document.getElementById('place').after(suivant);
  });
  await expect(carte(cadre)).toBeFocused();
  // Safari goes to the buttons with Option and Tab.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  for (let i = 0; i < 7; i++) await page.keyboard.press(tab);
  await expect(bouton(cadre, SIMU.simulateurBoutons.RIGHT)).toBeFocused();
  await page.keyboard.press(tab);
  await expect(page.locator('#suivant')).toBeFocused();
});

test.describe('with a finger', () => {
  test.use({ hasTouch: true });

  test('at 390 px: the board whole, without scrolling, and large enough', async ({ page }) => {
    for (const nom of ['boutons', 'thermometre', 'dino']) {
      const cadre = await ouvrir(page, nom, { largeur: 390 });
      await enMarche(cadre);
      const mesures = await cadre.locator('.demo').evaluate((e) => {
        const { scrollWidth, scrollHeight } = document.documentElement;
        const { top, bottom } = e.querySelector('.simu-carte').getBoundingClientRect();
        const haut = e.querySelector('.simu-bouton[aria-label="Croix : haut"]');
        return {
          deborde: [scrollWidth - innerWidth, scrollHeight - innerHeight],
          carteEntiere: top >= 0 && bottom <= innerHeight,
          // The other directions are the same, turned.
          croix: haut.getBoundingClientRect().height,
        };
      });
      expect(mesures.deborde, nom).toEqual([0, 0]);
      expect(mesures.carteEntiere, nom).toBe(true);
      expect(mesures.croix, nom).toBeGreaterThanOrEqual(37);
    }
  });

  test('Dino Steam: a tap on MENU, lose, a tap on MENU', async ({ page }) => {
    const cadre = await ouvrir(page, 'dino', { largeur: 390 });
    await enMarche(cadre);
    const menu = bouton(cadre, SIMU.simulateurBoutons.MENU);
    await menu.tap();
    await joue(cadre);
    await perdre(cadre);
    await changeApres(cadre, () => menu.tap());
    await bouton(cadre, DEMO.arreter).tap();
    await expect(etat(cadre, 'arret')).toBeVisible();
    await bouton(cadre, DEMO.relancer).tap();
    await enMarche(cadre);
  });
});

test('the theme of the wiki, and its changes', async ({ page }) => {
  const cadre = await ouvrir(page, 'boutons', { theme: 'sombre' });
  await enMarche(cadre);
  const couleurs = () =>
    cadre.locator('body').evaluate((e) => {
      const { backgroundColor, color } = getComputedStyle(e);
      return [backgroundColor, color];
    });
  expect(await couleurs()).toEqual(['rgb(36, 37, 38)', 'rgb(232, 234, 237)']);
  await page.evaluate(() => window.envoyer({ type: 'steami-demo:theme', theme: 'clair' }));
  await expect.poll(couleurs).toEqual(['rgb(255, 255, 255)', 'rgb(21, 23, 28)']);
  await expect(etat(cadre, 'marche')).toBeVisible();
});

test('input(): a field for the answer, then the end', async ({ page }) => {
  const cadre = await ouvrir(page, 'question');
  const champ = cadre.getByRole('textbox', { name: DEMO.reponse });
  await expect(champ).toBeFocused(CHARGEMENT);
  await expect(message(cadre)).toHaveText(DEMO.attendReponse);
  await expect(texte(cadre)).toContainText('Prénom ?');
  // The keys of the board are letters here.
  await page.keyboard.type('Baba b');
  await page.keyboard.press('Enter');
  await expect(texte(cadre)).toContainText('Bonjour Baba b');
  await expect(texte(cadre)).toContainText('Âge ?');
  await champ.fill('12');
  await bouton(cadre, DEMO.envoyer).click();
  await expect(texte(cadre)).toContainText('12 ans');
  await expect(message(cadre)).toHaveText(DEMO.etats.fin);
  await expect(champ).toHaveCount(0);
  await expect.poll(async () => (await recus(page, 'etat')).at(-1)?.etat).toBe('fin');
  // The result stays in full light, as on a real board.
  expect(await opacite(cadre)).toBe(1);
});

test('an error of the program: told in French, its text below', async ({ page }) => {
  const cadre = await ouvrir(page, 'erreur');
  await expect(message(cadre)).toHaveText(DEMO.etats.erreur, CHARGEMENT);
  await expect(texte(cadre)).toContainText('avant');
  await expect(texte(cadre)).toContainText("NameError: name 'temperature' isn't defined");
  const explication = cadre.locator('.demo-explication');
  await expect(explication).toContainText('Ligne 2 : Nom inconnu : temperature');
  await expect(explication).toContainText('orthographe');
  await expect.poll(async () => (await recus(page, 'etat')).at(-1)?.etat).toBe('erreur');
});

test('the values of a table: their curve, folded, and the CSV', async ({ page }) => {
  const cadre = await ouvrir(page, 'mesures');
  await expect(message(cadre)).toHaveText(DEMO.etats.fin, CHARGEMENT);
  const titre = cadre.getByText(TEXTES_COURBES.titre, { exact: true });
  await expect(titre).toBeVisible();
  await expect(cadre.getByRole('figure')).toHaveCount(0);
  await titre.click();
  const figure = cadre.getByRole('figure', { name: 'distance_mm', exact: true });
  await expect(figure.locator('.courbes-serie-valeur')).toHaveText('461');
  await expect(figure).toContainText('il y a 1 s');
  const telechargement = page.waitForEvent('download');
  await bouton(cadre, TEXTES_COURBES.telecharger).click();
  const texteDuFichier = await readFile(await (await telechargement).path(), 'utf8');
  expect(texteDuFichier.split('\r\n').slice(0, 3)).toEqual([
    '\uFEFFtemps (s);temps_ms;distance_mm',
    '0,000;0;100',
    '0,050;50;101',
  ]);
});

test('a program that prints no number: no curves', async ({ page }) => {
  const cadre = await ouvrir(page, 'erreur');
  await expect(message(cadre)).toHaveText(DEMO.etats.erreur, CHARGEMENT);
  await expect(cadre.getByText(TEXTES_COURBES.titre, { exact: true })).toHaveCount(0);
});

test('the button of the sound, for a program that plays some', async ({ page }) => {
  const cadre = await ouvrir(page, 'son');
  await enMarche(cadre);
  await bouton(cadre, SIMU.simulateurActiverSon).click();
  await expect(bouton(cadre, SIMU.simulateurCouperSon)).toBeVisible();
  // What the engine says of the sound is for the editor.
  await expect(texte(cadre)).toHaveCount(0);
  // Space is MENU again after the mouse.
  await expect(carte(cadre)).toBeFocused();
  await page.keyboard.press(' ');
  await expect(bouton(cadre, SIMU.simulateurCouperSon)).toBeVisible();
  // With the keyboard, the button keeps it.
  await bouton(cadre, SIMU.simulateurCouperSon).focus();
  await page.keyboard.press('Enter');
  await expect(bouton(cadre, SIMU.simulateurActiverSon)).toBeFocused();
});

test('a program that goes on writing: its beginning can be read again', async ({ page }) => {
  const cadre = await ouvrir(page, 'lignes');
  await enMarche(cadre);
  await expect(texte(cadre)).toContainText('suite 3');
  const zone = () =>
    texte(cadre).evaluate((e) => ({
      haut: e.scrollTop,
      reste: e.scrollHeight - e.scrollTop - e.clientHeight,
    }));
  expect((await zone()).reste).toBeLessThan(2);
  await texte(cadre).hover();
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await zone()).reste).toBeGreaterThan(150);
  await page.waitForTimeout(500); // the end of a smooth scroll
  const { haut, reste } = await zone();
  await expect.poll(async () => (await zone()).reste).toBeGreaterThan(reste + 30);
  expect((await zone()).haut).toBe(haut);
  // Back at the end, it follows it again.
  await page.mouse.wheel(0, 5000);
  await expect.poll(async () => (await zone()).reste).toBeLessThan(2);
  const fin = (await zone()).haut;
  await expect.poll(async () => (await zone()).haut).toBeGreaterThan(fin + 30);
  expect((await zone()).reste).toBeLessThan(2);
});

test('going up in the text while a line arrives: the text stays there', async ({ page }) => {
  const cadre = await ouvrir(page, 'lignes');
  await enMarche(cadre);
  await expect(texte(cadre)).toContainText('suite 3');
  // The wheel turns after the page has followed a line, before the browser tells that scroll.
  await texte(cadre).evaluate(
    (e) =>
      new Promise((resolve) => {
        const molette = () => {
          e.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, bubbles: true }));
          resolve();
        };
        window.addEventListener('scroll', molette, { capture: true, once: true });
      }),
  );
  const reste = () => texte(cadre).evaluate((e) => e.scrollHeight - e.scrollTop - e.clientHeight);
  await expect.poll(reste).toBeGreaterThan(30);
});

test('what a reader downloads: from this site only, and light', async ({ page }) => {
  const neuf = await servirWiki(demo);
  const ailleurs = [];
  page.on('request', (demande) => {
    const url = demande.url();
    if (!/^(?:data|blob):/.test(url) && !url.startsWith(neuf.url)) ailleurs.push(url);
  });
  try {
    const cadre = await ouvrir(page, 'thermometre', { url: neuf.url });
    await enMarche(cadre);
    await expect(cadre.locator('.simu-photo')).toBeVisible();
    await expect.poll(() => image(cadre)).not.toBe('');
    const absents = neuf.servis.filter((f) => f.absent && f.nom !== '/favicon.ico');
    expect(absents).toEqual([]);
    const pris = neuf.servis.filter((f) => !f.nom.startsWith('/'));
    test.info().annotations.push({ type: 'poids', description: JSON.stringify(pris) });
    // Each file once.
    expect(new Set(pris.map((f) => f.nom)).size).toBe(pris.length);
    expect(pris.reduce((n, f) => n + f.octets, 0)).toBeLessThan(POIDS_MAX);
    expect(ailleurs).toEqual([]);
  } finally {
    await neuf.fermer();
  }
});

test('the loading shows what has come; without the engine, it fails', async ({ page }) => {
  let lib;
  const lent = await servirWiki(demo, {
    repondre(nom, res) {
      if (nom !== 'simulateur/lib.json') return false;
      lib = res;
      return true;
    },
  });
  try {
    const cadre = await ouvrir(page, 'boutons', { url: lent.url });
    await expect(message(cadre)).toHaveText('Chargement du simulateur…');
    const barre = cadre.getByRole('progressbar');
    // The other file: between a quarter and two fifths of the whole.
    await expect.poll(() => barre.evaluate((e) => e.value)).toBeGreaterThan(0.25);
    expect(await barre.evaluate((e) => e.value)).toBeLessThan(0.4);
    await expect.poll(() => lib !== undefined).toBe(true);
    lib.writeHead(404).end();
    await expect(cadre.getByRole('alert')).toHaveText('Le simulateur ne s’est pas chargé.');
    await expect
      .poll(() => recus(page, 'echec'))
      .toEqual([{ type: 'steami-demo:echec', code: 'chargement' }]);
  } finally {
    await lent.fermer();
  }
});

test('a page that is not isolated, or a wiki of another version: told, and nothing runs', async ({
  page,
}) => {
  let cadre = await ouvrir(page, 'boutons', { nu: '' });
  await expect(cadre.getByRole('alert')).toHaveText(DEMO.echecs.isolation);
  await expect.poll(() => recus(page, 'prete')).toMatchObject([{ isolation: 'refusee' }]);
  await expect
    .poll(() => recus(page, 'echec'))
    .toEqual([{ type: 'steami-demo:echec', code: 'isolation' }]);

  cadre = await ouvrir(page, 'boutons', { contrat: 2 });
  await expect(cadre.getByRole('alert')).toHaveText(DEMO.echecs.contrat);
  await expect
    .poll(() => recus(page, 'echec'))
    .toEqual([{ type: 'steami-demo:echec', code: 'contrat' }]);
});

test('opened alone: where to open it from, for the readers only', async ({ page }) => {
  await page.goto(`${site.url}${DOSSIER_DEMO}index.html`);
  await expect(page.getByRole('main')).toContainText('cliquer sur « Simuler »');
  await expect(page.getByRole('link', { name: DEMO.horsDuWiki.lien })).toHaveAttribute('href', '/');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');
});
