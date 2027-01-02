import {
  attendreFragmentConsole,
  attendreTexteConsole,
  lignesRendues,
} from './consoleTerminal.mjs';
// The simulated board with the real engine and the real library, as a student uses it. A
// slow machine takes seconds to load the engine: every check waits for a state.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { setTimeout as attendre } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { CARTE_RADIO } from './carteRadio.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { remplir, saisir, verifierEnVue } from './navigateurs.mjs';

// The simulator needs it (playwright.config.mjs).
test.use({ serviceWorkers: 'allow' });
test.setTimeout(90_000);
// The first run loads the engine, on a machine that runs other tests.
const CHARGEMENT = { timeout: 45_000 };

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const panneau = (page) => page.getByRole('region', { name: TEXTES.ongletSimulateur, exact: true });
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const ecran = (page) => page.locator('.simu-ecran');
const led = (page) => page.locator('.simu-led');
const cible = (page, nom) => bouton(page, TEXTES.cibles[nom].nom);
const etat = (page) => page.locator('.messages-simulateur');
const reglage = (page, nom) => page.getByRole('slider', { name: nom });
const { A, B, UP } = TEXTES.simulateurBoutons;
// A program that the simulator cannot run, at its line 3.
const NON_SIMULE = "print('avant')\n\nimport dht\n";

async function ouvrir(page, { largeur = 1440, hauteur = 900, programme, prefs } = {}) {
  await page.setViewportSize({ width: largeur, height: hauteur });
  if (prefs) {
    await page.addInitScript(
      ([cle, valeur]) => localStorage.getItem(cle) ?? localStorage.setItem(cle, valeur),
      [CLE_PREFERENCES, JSON.stringify({ version: 1, ...prefs })],
    );
  }
  await page.goto('/');
  if (programme !== undefined) await remplir(page, programme);
}

// The projects in the base of the browser, as text.
const projetsEnregistres = (page) =>
  page.evaluate(async () => {
    const attendre = (requete) =>
      new Promise((resoudre, rejeter) => {
        requete.onsuccess = () => resoudre(requete.result);
        requete.onerror = () => rejeter(requete.error);
      });
    const base = await attendre(indexedDB.open('steami-editeur'));
    try {
      const projets = base.transaction('projets').objectStore('projets');
      return JSON.stringify(await attendre(projets.getAll()));
    } finally {
      base.close();
    }
  });

const essayer = (page) => bouton(page, TEXTES.essayer).click();
const arreter = (page) => bouton(page, TEXTES.arreter).click();

// How many pixels of the screen have this colour, [red, green, blue].
const pixels = (page, couleur) =>
  ecran(page).evaluate((toile, [r, v, b]) => {
    const { data } = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] && data[i] === r && data[i + 1] === v && data[i + 2] === b) n += 1;
    }
    return n;
  }, couleur);
const BLANC = [255, 255, 255];
const dessine = (page) => expect.poll(() => pixels(page, BLANC), CHARGEMENT).toBeGreaterThan(0);
const SURFACE = 240 * 240;
// Whatever its colour.
const allume = (page) =>
  expect
    .poll(
      () =>
        ecran(page).evaluate((toile) => {
          const { data } = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height);
          return data.some((octet, i) => i % 4 < 3 && octet > 0);
        }),
      CHARGEMENT,
    )
    .toBe(true);

// The screen is white while A is held, the LED is red above 25 degrees. Each change is
// printed.
const PROGRAMME = `from time import sleep_ms
from steami import Buttons, Led, Screen, Temperature
from steami_screen import BLACK, WHITE

ecran = Screen()
boutons = Buttons()
led = Led()
temperature = Temperature()
avant = None
while True:
    a = boutons.is_pressed('A')
    haut = boutons.is_pressed('UP')
    t = round(temperature.read(), 1)
    if (a, haut, t) != avant:
        avant = (a, haut, t)
        if t > 25:
            led.on(Led.RED)
        else:
            led.off()
        ecran.clear(WHITE if a else BLACK)
        if not a:
            ecran.title('Serre')
            ecran.value(t, 'C')
        ecran.show()
        print(a, haut, t)
    sleep_ms(20)
`;

for (const [largeur, hauteur] of [
  [1440, 900],
  [1000, 800],
  [700, 900],
  [400, 800],
]) {
  const enBas = largeur <= 1100;

  test(`${largeur} px: the whole board shows, nothing overflows, the keyboard reaches all of it`, async ({
    page,
  }) => {
    await ouvrir(page, { largeur, hauteur, programme: PROGRAMME });
    if (enBas) {
      // The first tab, and never over the code.
      const onglets = page.getByRole('tablist', { name: TEXTES.panneauBasOnglets });
      await expect(onglets.getByRole('tab').first()).toHaveText(TEXTES.ongletSimulateur);
      await expect(onglet(page, TEXTES.ongletSimulateur)).toHaveAttribute('aria-selected', 'true');
      await expect(bouton(page, TEXTES.panneauSimulateur)).toHaveCount(0);
    } else {
      await expect(onglet(page, TEXTES.ongletSimulateur)).toHaveCount(0);
      await expect(bouton(page, TEXTES.panneauSimulateur)).toHaveAttribute('aria-pressed', 'true');
    }
    const photo = page.locator('.simu-photo');
    await expect.poll(() => photo.evaluate((e) => e.naturalWidth)).toBe(700);
    await verifierEnVue(photo);
    await expect(page.locator('.cm-line').first()).toBeVisible();
    const deborde = await page.evaluate(() => {
      const boite = document.querySelector('.simu-reglages');
      const bords = [...document.querySelectorAll('.bandeau button')].map(
        (b) => b.getBoundingClientRect().right,
      );
      return {
        page: document.documentElement.scrollWidth > window.innerWidth,
        bandeau: Math.max(...bords) > window.innerWidth,
        reglages: boite.scrollWidth > boite.clientWidth,
      };
    });
    expect(deborde).toEqual({ page: false, bandeau: false, reglages: false });
    for (const nom of Object.values(TEXTES.simulateurBoutons)) {
      const { width, height } = await bouton(page, nom).boundingBox();
      // 24 px: the minimum of WCAG 2.5.8.
      expect(Math.min(width, height), nom).toBeGreaterThanOrEqual(24);
    }

    // From the board to the settings, then to those that are folded.
    await expect(reglage(page, 'Température')).toBeVisible();
    await bouton(page, TEXTES.simulateurBoutons.RIGHT).focus();
    // Safari leaves buttons out of Tab, unless the student asks for them.
    await reglage(page, 'Température').focus();
    await verifierEnVue(reglage(page, 'Température'));
    await page.keyboard.press('ArrowRight');
    await expect(reglage(page, 'Température')).toHaveAttribute('aria-valuetext', '21,6 °C');
    await bouton(page, TEXTES.simulateurAutresCapteurs).press('Enter');
    await reglage(page, 'Pression').focus();
    await verifierEnVue(reglage(page, 'Pression'));
    await page.keyboard.press('ArrowLeft');
    await expect(reglage(page, 'Pression')).toHaveValue('1012');
  });

  test(`${largeur} px: A and the temperature change the screen and the LED`, async ({ page }) => {
    await ouvrir(page, { largeur, hauteur, programme: PROGRAMME });
    await essayer(page);
    await dessine(page);
    expect(await pixels(page, BLANC)).toBeLessThan(SURFACE / 2);
    await expect(led(page)).toHaveAttribute('aria-label', TEXTES.simulateurLed.eteinte);

    // Where the photo shows it, not in the middle of its area.
    const { x, y, width, height } = await page.locator('.simu-carte').boundingBox();
    await page.mouse.move(x + (517 / 700) * width, y + (784 / 1064) * height);
    await page.mouse.down();
    await expect.poll(() => pixels(page, BLANC)).toBe(SURFACE);
    await page.mouse.up();
    await expect.poll(() => pixels(page, BLANC)).toBeLessThan(SURFACE / 2);

    await reglage(page, 'Température').fill('27.3');
    await expect(led(page)).toHaveAttribute('aria-label', TEXTES.simulateurLed.rouge);
    await expect(page.locator('.simu-valeur').first()).toHaveText('27,3 °C');
    if (enBas) await onglet(page, TEXTES.ongletConsole).click();
    await expect(sortie(page)).toContainText('False False 27.3');
    if (enBas) {
      // The board painted again when its tab comes back.
      await onglet(page, TEXTES.ongletSimulateur).click();
      await dessine(page);
      await expect(led(page)).toHaveAttribute('data-couleur', 'rouge');
    }
  });
}

test('a line typed in the console runs on the simulated board', async ({ page }) => {
  const champ = page.getByRole('textbox', { name: TEXTES.saisieEtiquetteSimulateur });
  const taper = async (texte) => {
    await champ.fill(texte);
    await champ.press('Enter');
  };
  await ouvrir(page, { programme: "import time\nx = 41\nprint('go')\ntime.sleep(3600)" });
  // Before any program.
  await expect(champ).toBeEditable(CHARGEMENT);
  await taper('20 + 22');
  await attendreTexteConsole(sortie(page), '>>> 20 + 22\n42\n');

  await essayer(page);
  await expect(sortie(page)).toContainText('go', CHARGEMENT);
  await expect(champ).not.toBeEditable();
  await expect(champ).toHaveAttribute('placeholder', TEXTES.saisieAide.programme);

  // Stopped, its variables are still there.
  await bouton(page, TEXTES.arreter).click();
  await expect(champ).toBeEditable();
  await taper('x + 1');
  await attendreTexteConsole(sortie(page), 'go\n>>> x + 1\n42\n');
  await taper('from steami import Led; Led().on(Led.RED)');
  await expect(led(page)).toHaveAttribute('data-couleur', 'rouge');
  // Lit a little before the line ends, and the next one is refused until then.
  await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');

  // A block, whose next line is proposed with its indentation.
  await taper('for i in range(2):');
  await expect(page.locator('.saisie-invite')).toHaveText('...');
  await expect(champ).toHaveValue('    ');
  await taper('    print(i)');
  await taper('');
  await attendreFragmentConsole(sortie(page), '...     print(i)\n...\n0\n1\n');

  // A line without end is stopped by Ctrl-C, even when its engine must go with it.
  await taper('while True: pass');
  await expect(bouton(page, TEXTES.arreter)).not.toHaveAttribute('aria-disabled', 'true');
  await champ.press('Control+c');
  await expect(champ).toBeEditable(CHARGEMENT);
  await taper('1 / 0');
  await expect(sortie(page)).toContainText('ZeroDivisionError');
});

test('input(): the program waits for the answer typed under the console', async ({ page }) => {
  const champ = page.getByRole('textbox', { name: TEXTES.saisieEtiquetteSimulateur });
  await ouvrir(page, {
    programme: "nom = input('Nom ? ')\nprint('Bonjour', nom)\ninput('Encore ? ')\n",
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('Nom ? ', CHARGEMENT);
  await expect(etat(page)).toHaveText(TEXTES.simulateurAttend);
  await expect(champ).toHaveAttribute('placeholder', TEXTES.saisieAide.entree);
  await champ.fill('Zoé');
  await champ.press('Enter');
  await attendreTexteConsole(sortie(page), 'Nom ? Zoé\nBonjour Zoé\nEncore ? ');
  await expect(champ).toHaveValue('');
  await expect(champ).toBeFocused();

  // Stopped while it waits: the line is that of the commands again.
  await bouton(page, TEXTES.arreter).click();
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.arret);
  await expect(champ).toBeEditable();
  await champ.fill('nom');
  await champ.press('Enter');
  await expect(sortie(page)).toContainText("'Zoé'");
});

test('a program is written, run and stopped, again and again', async ({ page }) => {
  await ouvrir(page, { programme: "print('un')" });
  await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');
  await essayer(page);
  await expect(sortie(page)).toContainText('un', CHARGEMENT);
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.normale);

  await remplir(page, "import time\nprint('deux')\ntime.sleep(3600)");
  await essayer(page);
  await expect(sortie(page)).toContainText('deux', CHARGEMENT);
  await expect(sortie(page)).not.toContainText('un');
  await expect(etat(page)).toHaveText(TEXTES.simulateurEnCours);
  await arreter(page);
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.arret);

  // Neither output nor wait.
  await remplir(page, "print('trois')\nwhile True:\n    pass");
  await essayer(page);
  await expect(sortie(page)).toContainText('trois', CHARGEMENT);
  await arreter(page);
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.arret);
  await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');
});

test('the page still answers to a program that prints and draws without pause', async ({
  page,
}) => {
  await ouvrir(page, {
    programme: `from steami import Screen
ecran = Screen()
n = 0
while True:
    n += 1
    ecran.clear()
    ecran.value(n)
    ecran.show()
    print('n:', n)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('n: 20', CHARGEMENT);
  await onglet(page, TEXTES.ongletCourbes).click();
  await expect(page.locator('.courbes-nom')).toHaveText('n');
  await remplir(page, 'x = 1');
  await expect(page.locator('.cm-content')).toHaveText('x = 1');
  await arreter(page);
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.arret);
});

// The colours of the screen at some places, as 'r,v,b'.
const couleurs = (page, places) =>
  ecran(page).evaluate(
    (toile, liste) =>
      liste.map(([x, y]) =>
        [...toile.getContext('2d').getImageData(x, y, 1, 1).data].slice(0, 3).join(),
      ),
    places,
  );

test('the screen shows what the program drew, in its place, and keeps it once stopped', async ({
  page,
}) => {
  await ouvrir(page, {
    programme: `import time
from steami import Led, Screen
from steami_screen import BLACK, BLUE, RED, WHITE
ecran = Screen()
ecran.clear(BLACK)
ecran.circle(70, 100, 12, RED, fill=True)
ecran.circle(170, 100, 12, BLUE, fill=True)
ecran.line(60, 180, 180, 180, WHITE)
ecran.show()
Led().on(Led.BLUE)
print('dessin')
time.sleep(3600)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('dessin', CHARGEMENT);
  // The two discs and the line, then the background around them.
  const places = [
    [70, 100],
    [170, 100],
    [120, 180],
    [70, 140],
    [120, 100],
    [120, 170],
    [40, 180],
  ];
  const noir = '0,0,0';
  const dessin = ['255,85,85', '85,85,255', '255,255,255', noir, noir, noir, noir];
  await expect.poll(() => couleurs(page, places)).toEqual(dessin);
  await expect(led(page)).toHaveAttribute('data-couleur', 'bleue');

  await arreter(page);
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.arret);
  // The next engine is there: it has changed nothing.
  await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');
  expect(await couleurs(page, places)).toEqual(dessin);
  await expect(led(page)).toHaveAttribute('data-couleur', 'bleue');
  // Painted again when the panel comes back.
  await bouton(page, TEXTES.panneauSimulateur).click();
  await expect(panneau(page)).toHaveCount(0);
  await bouton(page, TEXTES.panneauSimulateur).click();
  await expect.poll(() => couleurs(page, places)).toEqual(dessin);
  await expect(led(page)).toHaveAttribute('data-couleur', 'bleue');
});

// Too little height for the whole board: it keeps its size, and its view scrolls.
for (const [largeur, hauteur] of [
  [360, 640],
  [320, 568],
  [844, 390],
]) {
  test(`${largeur}×${hauteur}: every button is large enough for a finger, and can be reached`, async ({
    page,
  }) => {
    await ouvrir(page, { largeur, hauteur, programme: PROGRAMME });
    await expect(reglage(page, 'Température')).toBeVisible();
    for (const nom of Object.values(TEXTES.simulateurBoutons)) {
      await bouton(page, nom).evaluate((e) => e.scrollIntoView({ block: 'center' }));
      const { width, height } = await bouton(page, nom).boundingBox();
      expect(Math.min(width, height), nom).toBeGreaterThanOrEqual(24);
      await verifierEnVue(bouton(page, nom));
      await bouton(page, nom).click();
    }
    await ecran(page).scrollIntoViewIfNeeded();
    const deborde = await page.evaluate(() => {
      const boites = ['html', '.simu-vue', '.simu-reglages'].map((s) => document.querySelector(s));
      return boites.map((b) => b.scrollWidth > b.clientWidth);
    });
    expect(deborde).toEqual([false, false, false]);
    // The value of a sensor is not over its name.
    const texte = (selecteur) =>
      page
        .locator(selecteur)
        .first()
        .evaluate((e) => {
          const zone = document.createRange();
          zone.selectNodeContents(e);
          const { left, right, top, bottom } = zone.getBoundingClientRect();
          return { left, right, top, bottom };
        });
    const nom = await texte('.simu-reglage label');
    const valeur = await texte('.simu-valeur');
    expect(nom.right <= valeur.left || nom.bottom <= valeur.top).toBe(true);
    await reglage(page, 'Température').focus();
    await verifierEnVue(reglage(page, 'Température'));
  });
}

test('an error names its line, and the student goes to it', async ({ page }) => {
  await ouvrir(page, { programme: 'x = 1\n\nprint(1 / 0)' });
  await onglet(page, TEXTES.ongletCourbes).click();
  await essayer(page);
  await expect(page.locator('.erreur-titre')).toHaveText(TEXTES.erreurs.zero.titre, CHARGEMENT);
  await expect(lignesRendues(sortie(page))).toContainText('ZeroDivisionError');
  await bouton(page, TEXTES.erreurVoir('main.py', 3)).click();
  await expect(page.locator('.cm-content')).toBeFocused();
});

test('a name of Python on a computer: the console says what to write instead', async ({ page }) => {
  await ouvrir(page, { programme: 'import random\ncartes = [1, 2, 3]\nrandom.shuffle(cartes)' });
  await essayer(page);
  const conseil = `Ce nom n’existe pas dans MicroPython. ${TEXTES.verification.remplacements.unParUn('random.')}`;
  await expect(page.locator('.erreur-texte')).toContainText(conseil, CHARGEMENT);
  if (process.env.CAPTURES_NOMS)
    await page.screenshot({ path: `${process.env.CAPTURES_NOMS}/console-1280.png` });
});

test.describe('the buttons of the board', () => {
  const tenu = (page, nom) => expect(bouton(page, nom)).toHaveAttribute('data-tenu', 'true');
  const libre = (page, nom) => expect(bouton(page, nom)).not.toHaveAttribute('data-tenu');

  test('held with Space and Enter, released with the focus', async ({ page }) => {
    await ouvrir(page, { programme: PROGRAMME });
    await essayer(page);
    await expect(sortie(page)).toContainText('False False 21.5', CHARGEMENT);
    await bouton(page, UP).focus();
    await page.keyboard.down('Space');
    await expect(sortie(page)).toContainText('False True 21.5');
    await bouton(page, A).focus();
    await libre(page, UP);
    await page.keyboard.up('Space');
    await page.keyboard.down('Enter');
    await expect(sortie(page)).toContainText('True False 21.5');
    await page.keyboard.up('Enter');
    await libre(page, A);
  });

  test('the board in the focus: A and B together, Space for MENU, the arrows for the pad', async ({
    page,
  }) => {
    await ouvrir(page, { programme: '' });
    await expect(bouton(page, TEXTES.simulateurTousCapteurs)).toBeVisible();
    const carte = page.getByRole('group', { name: TEXTES.simulateurCarte });
    await carte.focus();
    await expect(page.locator('.simu-clavier')).toBeVisible();
    const haut = await page.evaluate(() => document.scrollingElement.scrollTop);
    await page.keyboard.down('a');
    await page.keyboard.down('B');
    await tenu(page, A);
    await tenu(page, B);
    await page.keyboard.up('a');
    await libre(page, A);
    await tenu(page, B);
    await page.keyboard.up('B');
    await libre(page, B);
    for (const [touche, nom] of [
      [' ', TEXTES.simulateurBoutons.MENU],
      ['ArrowUp', UP],
      ['ArrowDown', TEXTES.simulateurBoutons.DOWN],
      ['ArrowLeft', TEXTES.simulateurBoutons.LEFT],
      ['ArrowRight', TEXTES.simulateurBoutons.RIGHT],
    ]) {
      await page.keyboard.down(touche === ' ' ? 'Space' : touche);
      await tenu(page, nom);
      await page.keyboard.up(touche === ' ' ? 'Space' : touche);
      await libre(page, nom);
    }
    expect(await page.evaluate(() => document.scrollingElement.scrollTop)).toBe(haut);
    await expect(carte).toBeFocused();

    // On a button, Space presses that one; the letters still work.
    await bouton(page, A).focus();
    await page.keyboard.down('Space');
    await tenu(page, A);
    await libre(page, TEXTES.simulateurBoutons.MENU);
    await page.keyboard.down('b');
    await tenu(page, B);
    await page.keyboard.up('Space');
    await page.keyboard.up('b');
    await libre(page, A);
    await libre(page, B);

    // A shortcut is not a press; leaving the board releases.
    await carte.focus();
    await page.keyboard.press('Control+b');
    await libre(page, B);
    await carte.focus();
    await page.keyboard.down('a');
    await tenu(page, A);
    await bouton(page, TEXTES.simulateurTousCapteurs).focus();
    await libre(page, A);
    await page.keyboard.up('a');
  });

  test('released with the key, whatever the other keys, and with the window', async ({ page }) => {
    await ouvrir(page, { programme: '' });
    await expect(bouton(page, TEXTES.simulateurTousCapteurs)).toBeVisible();
    await bouton(page, A).focus();
    for (const touche of ['Control', 'Alt', 'Meta']) {
      await page.keyboard.down('Space');
      await tenu(page, A);
      await page.keyboard.down(touche);
      await page.keyboard.up('Space');
      await libre(page, A);
      await page.keyboard.up(touche);
    }
    await page.keyboard.down('Space');
    await tenu(page, A);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await libre(page, A);
    await page.keyboard.up('Space');
    await libre(page, A);
  });

  test('a program answers to B', async ({ page }) => {
    await ouvrir(page, {
      programme: `from time import sleep_ms
from steami import Buttons, Led
boutons = Buttons()
led = Led()
# A press counts from the first call, which detects the board: listen before saying ready.
boutons.begin()
print('pret')
while True:
    if boutons.was_pressed('B'):
        led.on(Led.GREEN)
        print('appui sur B')
    sleep_ms(20)
`,
    });
    await essayer(page);
    await expect(sortie(page)).toContainText('pret', CHARGEMENT);
    await bouton(page, A).click();
    await bouton(page, B).click();
    await expect(sortie(page)).toContainText('appui sur B');
    await expect(led(page)).toHaveAttribute('data-couleur', 'verte');
  });

  test('released when the pointer leaves, with the window and with the panel', async ({ page }) => {
    await ouvrir(page, { programme: '' });
    await expect(bouton(page, TEXTES.simulateurTousCapteurs)).toBeVisible();
    const presser = async () => {
      await bouton(page, B).hover();
      await page.mouse.down();
      await tenu(page, B);
    };
    await presser();
    await page.mouse.move(5, 500);
    await libre(page, B);
    await page.mouse.up();

    await presser();
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await libre(page, B);
    await page.mouse.up();

    await presser();
    await page.keyboard.press('Control+j'); // another panel: it stays held
    await tenu(page, B);
    await bouton(page, TEXTES.panneauSimulateur).evaluate((e) => e.click());
    await expect(panneau(page)).toHaveCount(0);
    await page.mouse.up();
    await bouton(page, TEXTES.panneauSimulateur).click();
    await libre(page, B);
  });

  test('several fingers hold several buttons, without moving nor selecting the page', async ({
    page,
  }) => {
    await ouvrir(page, { programme: '' });
    const doigt = (nom, type, pointerId) =>
      bouton(page, nom).dispatchEvent(type, {
        pointerId,
        pointerType: 'touch',
        button: 0,
        isPrimary: pointerId === 1,
      });
    await doigt(A, 'pointerdown', 1);
    await doigt(UP, 'pointerdown', 2);
    await tenu(page, A);
    await tenu(page, UP);
    // The browser gives the focus to the last one.
    await bouton(page, A).focus();
    await bouton(page, UP).focus();
    await tenu(page, A);
    await doigt(A, 'pointerup', 1);
    await libre(page, A);
    await tenu(page, UP);
    await doigt(UP, 'pointercancel', 2);
    await libre(page, UP);

    const style = await bouton(page, A).evaluate((e) => {
      const { touchAction } = getComputedStyle(e);
      const carte = getComputedStyle(e.closest('.simu-carte'));
      return [touchAction, carte.userSelect || carte.webkitUserSelect];
    });
    expect(style).toEqual(['none', 'none']);
    const menu = await bouton(page, A).evaluate((e) =>
      e.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })),
    );
    expect(menu).toBe(false);
  });

  test('a tap on a touch screen presses the button', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, hasTouch: true });
    const page = await context.newPage();
    await ouvrir(page, {
      largeur: 700,
      // Not wait_for_press(): it drops a tap made before the call, and « pret » shows before it.
      programme: `from steami import Buttons
from time import sleep_ms
b = Buttons()
b.begin()
print('pret')
while not b.was_pressed('UP'):
    sleep_ms(10)
print('appui UP')
`,
    });
    await essayer(page);
    await onglet(page, TEXTES.ongletConsole).click();
    await expect(sortie(page)).toContainText('pret', CHARGEMENT);
    await onglet(page, TEXTES.ongletSimulateur).click();
    await bouton(page, UP).tap({ position: { x: 20, y: 4 } });
    await onglet(page, TEXTES.ongletConsole).click();
    await expect(sortie(page)).toContainText('appui UP');
    await context.close();
  });
});

test('the motion of the board: two cursors and three buttons, first for a program that uses them', async ({
  page,
}) => {
  const { tangage, roulis, retourner, secousse, chute } = TEXTES.simulateurCapteurs;
  await ouvrir(page, {
    programme: `from time import sleep_ms
from steami import Accelerometer
a = Accelerometer()
while True:
    print(a.orientation(), a.is_shaken(), a.is_falling())
    sleep_ms(100)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('SCREEN_UP False False', CHARGEMENT);
  await expect(
    page.getByRole('heading', { name: TEXTES.simulateurCapteursUtilises }),
  ).toBeVisible();
  await expect(reglage(page, 'Température')).toBeHidden();
  for (const nom of [retourner.nom, secousse.nom, chute.nom]) {
    const { width, height } = await bouton(page, nom).boundingBox();
    expect(Math.min(width, height), nom).toBeGreaterThanOrEqual(24);
  }

  await reglage(page, tangage.nom).fill('-30');
  await expect(reglage(page, tangage.nom)).toHaveAttribute('aria-valuetext', '30° vers l’arrière');
  await bouton(page, retourner.nom).click();
  await expect(bouton(page, retourner.nom)).toHaveAttribute('aria-pressed', 'true');
  await expect(reglage(page, tangage.nom)).toHaveAttribute('aria-valuetext', 'écran vers le bas');
  await expect(sortie(page)).toContainText('SCREEN_DOWN False False');
  await bouton(page, retourner.nom).click();
  await expect(bouton(page, retourner.nom)).toHaveAttribute('aria-pressed', 'false');
  await expect(reglage(page, tangage.nom)).toHaveAttribute('aria-valuetext', 'à plat');
  await reglage(page, roulis.nom).focus();
  for (let i = 0; i < 60; i += 1) await page.keyboard.press('ArrowLeft');
  await expect(reglage(page, roulis.nom)).toHaveAttribute('aria-valuetext', '60° à gauche');
  await expect(sortie(page)).toContainText('LEFT_EDGE_DOWN False False');

  await bouton(page, secousse.nom).click();
  await expect(sortie(page)).toContainText('True False');
  await bouton(page, chute.nom).click();
  await expect(sortie(page)).toContainText('MOVING False True');
});

test('the compass: the direction, a magnet and the button that turns the board', async ({
  page,
}) => {
  const { cap, aimant, tourner, tangage, secousse } = TEXTES.simulateurCapteurs;
  await ouvrir(page, {
    programme: `from time import sleep_ms
from steami import Compass, Magnetometer
c = Compass()
m = Magnetometer()
while True:
    print(c.direction(), round(m.z()))
    sleep_ms(100)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('N 43', CHARGEMENT);
  await expect(reglage(page, tangage.nom)).toBeVisible();
  await expect(bouton(page, secousse.nom)).toBeHidden();

  await reglage(page, cap.nom).fill('90');
  await expect(reglage(page, cap.nom)).toHaveAttribute('aria-valuetext', '90° (est)');
  await expect(sortie(page)).toContainText('E 43');
  await reglage(page, aimant.nom).fill('50');
  await expect(reglage(page, aimant.nom)).toHaveAttribute('aria-valuetext', '50 µT');
  await expect(sortie(page)).toContainText('E 93');
  // As strong as a real one against the board, at the end of the cursor.
  await reglage(page, aimant.nom).press('End');
  await expect(reglage(page, aimant.nom)).toHaveAttribute('aria-valuetext', '3000 µT');
  await expect(sortie(page)).toContainText('E 3043');
  await reglage(page, aimant.nom).fill('0');
  // Turned in every direction: the screen looks down at times, z changes sign.
  await bouton(page, tourner.nom).click();
  await attendreFragmentConsole(sortie(page), /\n[A-Z]+ -\d/);
  // Held again: the board stops turning.
  await reglage(page, cap.nom).fill('180');
  await expect(sortie(page)).toContainText('S 43');
});

test('the distance and the battery: two cursors and the USB cable', async ({ page }) => {
  const { distance, batterie, enCharge } = TEXTES.simulateurCapteurs;
  await ouvrir(page, {
    programme: `from time import sleep_ms
from steami import Battery, Distance
b = Battery()
d = Distance()
while True:
    print(d.read(), b.percent(), b.is_charging())
    sleep_ms(100)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('500 80 False', CHARGEMENT);
  await reglage(page, distance.nom).fill('1200');
  await expect(reglage(page, distance.nom)).toHaveAttribute('aria-valuetext', '1,20 m');
  await expect(sortie(page)).toContainText('1200 80 False');
  await reglage(page, distance.nom).fill('2000');
  await expect(reglage(page, distance.nom)).toHaveAttribute('aria-valuetext', 'rien devant');
  await expect(sortie(page)).toContainText('-1 80 False');
  await reglage(page, batterie.nom).fill('35');
  await bouton(page, enCharge.nom).click();
  await expect(bouton(page, enCharge.nom)).toHaveAttribute('aria-pressed', 'true');
  await expect(sortie(page)).toContainText('-1 35 True');
});

test('the microphone: the sound of the room, its frequency and a clap', async ({ page }) => {
  const { son, frequenceSon, claquement } = TEXTES.simulateurCapteurs;
  await ouvrir(page, {
    programme: `from time import sleep_ms
from steami import Microphone
m = Microphone()
# A window of 50 ms holds the whole clap (30 ms), looked at every 5 ms; frequency() blocks
# 32 ms, once in 20 turns.
m.set_window(50)
claps = 0
tour = 0
while True:
    if m.level_ready() and m.is_loud(90):
        claps += 1
    tour += 1
    if tour % 20 == 0:
        print(round(m.read()), m.frequency(60), claps)
    sleep_ms(5)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('40 nan 0', CHARGEMENT);
  await reglage(page, son.nom).fill('75');
  await expect(reglage(page, son.nom)).toHaveAttribute('aria-valuetext', '75 dB');
  await reglage(page, frequenceSon.nom).fill('880');
  await expect(reglage(page, frequenceSon.nom)).toHaveAttribute('aria-valuetext', '880 Hz');
  await expect(sortie(page)).toContainText('75 880.0 0');
  await bouton(page, claquement.nom).click();
  await attendreFragmentConsole(sortie(page), /75 880\.0 [1-3](?:\n|$)/);
});

test('the pins: a voltage on P2, a wire from P1 to GND, the PWM of P10 and a pad', async ({
  page,
}) => {
  await ouvrir(page, {
    programme: `from time import sleep_ms
from machine import ADC, PWM, Pin
from steami import PAD_P24, Pad
a = ADC(Pin('P2'))
p = Pin('P1', Pin.IN, Pin.PULL_UP)
pwm = PWM(Pin('P10'), freq=1000, duty_u16=16384)
pad = Pad(PAD_P24)
pad.set_input(True)
while True:
    print(a.read_u16(), p.value(), pad.read())
    sleep_ms(100)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('32776 1 1', CHARGEMENT);
  await expect(page.getByRole('heading', { name: TEXTES.simulateurBroches })).toBeVisible();
  await expect(page.getByText('P10 : PWM 1 kHz, 25 %')).toBeVisible();
  const tension = reglage(page, TEXTES.simulateurTension.nom('P2'));
  await tension.fill('3.3');
  await expect(tension).toHaveAttribute('aria-valuetext', '3,30 V');
  await bouton(page, TEXTES.simulateurMasse('P1')).click();
  await expect(bouton(page, TEXTES.simulateurMasse('P1'))).toHaveAttribute('aria-pressed', 'true');
  await bouton(page, TEXTES.simulateurCapteurs.masseP24.nom).click();
  await expect(sortie(page)).toContainText('65535 0 0');
  // Stopped: the settings stay for the next run, nothing drives P10 any more.
  await arreter(page);
  await expect(page.getByText('P10 : PWM 1 kHz, 25 %')).toHaveCount(0);
  await expect(tension).toHaveValue('3.3');
});

test('the file of the USB drive: shown, downloaded, erased, kept for the next run', async ({
  page,
}) => {
  await ouvrir(page, {
    programme: `from steami import Steami, UsbFile
f = UsbFile()
f.set_name('mesures', 'csv')
f.write_line('t;v')
f.write_line('1;2')
c = Steami.config()
c.board_name = 'STeaMi-07'
c.save()
print('fait')
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('fait', CHARGEMENT);
  await expect(page.getByRole('heading', { name: TEXTES.simulateurFichierUsb })).toBeVisible();
  await expect(page.getByText(TEXTES.simulateurFichierTaille('MESURES.CSV', 8))).toBeVisible();
  await expect(page.getByLabel(TEXTES.simulateurFichierUsb, { exact: true })).toHaveText(
    /^t;v\s+1;2\s*$/,
  );
  await expect(page.getByText('{"rev":131,"name":"STeaMi-07"}')).toBeVisible();
  const telechargement = page.waitForEvent('download');
  await bouton(page, TEXTES.simulateurTelecharger.nom).click();
  const fichier = await telechargement;
  expect(fichier.suggestedFilename()).toBe('MESURES.CSV');
  // Kept by the board for the next run, until the student erases it.
  await essayer(page);
  await expect(page.getByText(TEXTES.simulateurFichierTaille('MESURES.CSV', 16))).toBeVisible(
    CHARGEMENT,
  );
  await bouton(page, TEXTES.simulateurEffacerFichier.nom).click();
  await expect(page.getByText(TEXTES.simulateurFichierTaille('MESURES.CSV', 0))).toBeVisible();
  await expect(bouton(page, TEXTES.simulateurTelecharger.nom)).toBeDisabled();
});

test('the tabs under the board: those that serve, the one of the program, with the keyboard', async ({
  page,
}) => {
  const { nom, ...noms } = TEXTES.simulateurOnglets;
  const rangee = page.getByRole('tablist', { name: nom, exact: true });
  const o = (name) => rangee.getByRole('tab', { name, exact: true });
  const choisi = (name) => expect(o(name)).toHaveAttribute('aria-selected', 'true');
  const fichier = page.getByRole('heading', { name: TEXTES.simulateurFichierUsb });
  await ouvrir(page, {
    programme: "from steami import UsbFile\nf = UsbFile()\nf.write_line('1')\nprint('fait')\n",
  });
  // Nothing but the sensors: no row of tabs.
  await expect(bouton(page, TEXTES.simulateurTousCapteurs)).toBeVisible(CHARGEMENT);
  await expect(rangee).toHaveCount(0);
  await essayer(page);
  await expect(sortie(page)).toContainText('fait', CHARGEMENT);
  await choisi(noms.stockage);
  await expect(fichier).toBeVisible();
  await expect(rangee.getByRole('tab')).toHaveText([noms.capteurs, noms.stockage]);

  // The file is kept, and takes no room from a program that does not use it.
  await remplir(page, 'from steami import Radio, Temperature\nt = Temperature()\nr = Radio()\n');
  await choisi(noms.capteurs);
  await expect(rangee.getByRole('tab')).toHaveText(Object.values(noms));
  await expect(reglage(page, 'Température')).toBeInViewport();
  await expect(fichier).toBeHidden();

  // An address being typed is still there after another tab.
  await o(noms.capteurs).press('ArrowRight');
  await expect(o(noms.voisins)).toBeFocused();
  await bouton(page, V.ajouter.nom).click();
  await page.getByRole('menuitem', { name: TEXTES.simulateurExtensions.parAdresse }).click();
  const adresse = page.getByLabel(TEXTES.simulateurExtensions.adresse, { exact: true });
  await saisir(adresse, 'https://github.com/');
  await o(noms.voisins).press('End');
  await expect(fichier).toBeVisible();
  await expect(adresse).toBeHidden();
  await o(noms.stockage).press('ArrowLeft');
  await expect(adresse).toHaveValue('https://github.com/');

  // The radio alone: its tab, without a choice.
  await remplir(page, 'from steami import Radio\nr = Radio()\n');
  await choisi(noms.voisins);
});

test('the Jacdac modules: a press counted, a slider read, unplugged, a ring drawn', async ({
  page,
}) => {
  const J = TEXTES.simulateurJacdac;
  await ouvrir(page, {
    programme: `from time import sleep_ms
from jacdac import KeycapButton, RgbRing, Slider
bouton = KeycapButton()
curseur = Slider()
anneau = RgbRing()
anneau.set_brightness(100)
anneau.fill((255, 0, 0))
appuis = 0
while True:
    appuis += bouton.get_presses()
    p = curseur.position()
    print('appuis', appuis, 'curseur', round(p) if p == p else 'absent')
    sleep_ms(100)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('appuis 0 curseur 0', CHARGEMENT);
  await expect(page.getByRole('heading', { name: J.titre })).toBeVisible();
  // One module of each kind that the program names.
  await expect(page.locator('.simu-module-nom')).toHaveText([
    'Keycap Button',
    'Slider',
    'RGB Ring',
  ]);

  await bouton(page, J.appuyer.nom('Keycap Button')).click();
  await expect(sortie(page)).toContainText('appuis 1 curseur 0');
  await reglage(page, J.curseurs.Slider('Slider')).fill('40');
  await expect(sortie(page)).toContainText('appuis 1 curseur 40');

  const anneau = page.getByRole('img', { name: J.anneau('RGB Ring', 255) });
  await expect(anneau).toBeVisible();
  await expect(anneau.locator('.simu-anneau-led').first()).toHaveAttribute(
    'fill',
    'rgb(255, 0, 0)',
  );

  await bouton(page, J.debrancher.nom('Slider')).click();
  await expect(sortie(page)).toContainText('[STeaMi] Slider: not on the Jacdac bus (J01)', {
    timeout: 10_000,
  });
  await expect(page.getByText(J.debranche('Slider'), { exact: true })).toBeVisible();
  // It stays so at the next run, until it is plugged.
  await bouton(page, TEXTES.arreter).click();
  await essayer(page);
  await expect(sortie(page)).toContainText('appuis 0 curseur absent', { timeout: 10_000 });
  await expect(page.getByText(J.debranche('Slider'), { exact: true })).toBeVisible();
  await bouton(page, J.brancher.nom('Slider')).click();
  await expect(sortie(page)).toContainText(/curseur absent[\s\S]*curseur 40/, { timeout: 10_000 });

  // A program without jacdac has no module.
  await remplir(page, "print('rien')");
  await essayer(page);
  await expect(sortie(page)).toContainText('rien', CHARGEMENT);
  await expect(page.getByRole('heading', { name: J.titre })).toHaveCount(0);
});

test('the Jacdac modules: two of a kind numbered, a knob turned, a button held with Space', async ({
  page,
}) => {
  const J = TEXTES.simulateurJacdac;
  await ouvrir(page, {
    programme: `from time import sleep_ms
from jacdac import RotaryButton, Slider
a = Slider(0)
b = Slider(1)
molette = RotaryButton()
while True:
    print('crans', molette.position(), 'tenu', molette.is_pressed())
    sleep_ms(100)
`,
  });
  await essayer(page);
  await expect(sortie(page)).toContainText('crans 0 tenu False', CHARGEMENT);
  await expect(page.locator('.simu-module-nom')).toHaveText([
    'Rotary Button',
    'Slider 1',
    'Slider 2',
  ]);
  await expect(reglage(page, J.curseurs.Slider('Slider 2'))).toBeVisible();
  await bouton(page, J.droite.nom('Rotary Button')).click();
  await bouton(page, J.droite.nom('Rotary Button')).click();
  await bouton(page, J.gauche.nom('Rotary Button')).click();
  await expect(page.getByText(J.crans(1), { exact: true })).toBeVisible();
  await expect(sortie(page)).toContainText('crans 1 tenu False');
  const appuyer = bouton(page, J.appuyer.nom('Rotary Button'));
  await appuyer.focus();
  await page.keyboard.down(' ');
  await expect(appuyer).toHaveAttribute('aria-pressed', 'true');
  await expect(sortie(page)).toContainText('crans 1 tenu True');
  await page.keyboard.up(' ');
  await expect(appuyer).toHaveAttribute('aria-pressed', 'false');
});

test('the button of a Jacdac module: released with the focus, the page or its row', async ({
  page,
}) => {
  const J = TEXTES.simulateurJacdac;
  const PROGRAMME = `from time import sleep_ms
from jacdac import KeycapButton
b = KeycapButton()
avant = None
while True:
    tenu = b.is_pressed()
    if tenu != avant:
        print('tenu' if tenu else 'libre')
        avant = tenu
    sleep_ms(20)
`;
  await ouvrir(page, { programme: PROGRAMME });
  await essayer(page);
  const appuyer = bouton(page, J.appuyer.nom('Keycap Button'));
  await attendreFragmentConsole(sortie(page), /libre\s*$/, CHARGEMENT);
  const relache = async () => {
    await expect(appuyer).toHaveAttribute('aria-pressed', 'false');
    await attendreFragmentConsole(sortie(page), /tenu\s+libre\s*$/);
  };
  const tenu = async () => {
    await expect(appuyer).toHaveAttribute('aria-pressed', 'true');
    await attendreFragmentConsole(sortie(page), /tenu\s*$/);
  };

  await appuyer.focus();
  await page.keyboard.down('Space');
  await tenu();
  await bouton(page, J.debrancher.nom('Keycap Button')).focus();
  await relache();
  await page.keyboard.up('Space');

  await appuyer.hover();
  await page.mouse.down();
  await tenu();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
  });
  await relache();
  await page.mouse.up();

  // Held by the mouse, while a program that has no module starts.
  await remplir(page, "print('rien')");
  // Once the page has read this text, the row of the module is made again under another title, and
  // a press made before that is released.
  await expect(bouton(page, J.ajouter.nom)).toHaveCount(0);
  await appuyer.hover();
  await page.mouse.down();
  await tenu();
  await bouton(page, TEXTES.essayer).evaluate((e) => e.click());
  await expect(sortie(page)).toContainText('rien', CHARGEMENT);
  await expect(appuyer).toHaveCount(0);
  await page.mouse.up();
  await remplir(page, PROGRAMME);
  await essayer(page);
  await expect(appuyer).toHaveAttribute('aria-pressed', 'false', CHARGEMENT);
  await expect(lignesRendues(sortie(page))).toHaveText(/^\s*libre\s*$/, CHARGEMENT);
});

// Wherever a module lives, in the engine or in the page: its row does not move the others.
for (const [largeur, attendues] of [
  [1280, [67.84, 130.69, 95.84, 99.84, 99.84, 171.84]],
  [390, [103.84, 202.69, 117.84, 133.84, 133.84, 171.84]],
]) {
  test(`the rows of kit A keep their height, ${largeur} px wide`, async ({ page }) => {
    await ouvrir(page, { largeur, programme: 'from jacdac import devices\ndevices()\n' });
    await essayer(page);
    // In their final place: once the program has been read, new rows replace the first ones, which
    // measure 0 if they leave the page just before they are measured.
    const lignes = page.locator('.simu-voisins > .simu-module');
    await expect(lignes).toHaveCount(6, CHARGEMENT);
    const hauteurs = await lignes.evaluateAll((lis) =>
      lis.map((li) => li.getBoundingClientRect().height),
    );
    hauteurs.forEach((hauteur, i) => {
      expect(Math.abs(hauteur - attendues[i]), `row ${i + 1}: ${hauteur}`).toBeLessThan(1);
    });
  });
}

test('a Jacdac module that identify() makes blink stops, also after the end of the program', async ({
  page,
}) => {
  await ouvrir(page, { programme: 'from jacdac import Slider\nSlider().identify()\n' });
  await essayer(page);
  const module = page.locator('.simu-module');
  await expect(module).toHaveAttribute('data-identifie', 'true', CHARGEMENT);
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.normale);
  await expect(module).not.toHaveAttribute('data-identifie');
});

test('the radio between two tabs: a text received, the other board and its distance', async ({
  context,
}) => {
  const V = TEXTES.simulateurVoisins;
  const exemple = JSON.parse(
    readFileSync(new URL('../public/exemples/communication/radio-texte.json', import.meta.url)),
  );
  const premiere = await context.newPage();
  await ouvrir(premiere, { programme: exemple.fichiers.find((f) => f.nom === 'main.py').contenu });
  // In the base, that the second tab reads: the header may still say « Enregistré » of the
  // version before.
  await expect.poll(() => projetsEnregistres(premiere)).toContain('radio = Radio()');
  // The same project in a second tab: read-only, it runs in the simulator all the same.
  const seconde = await context.newPage();
  await ouvrir(seconde);
  await expect(seconde.getByText(/lecture seule/)).toBeVisible();
  await expect(seconde.locator('.cm-content')).toContainText('radio = Radio()');

  await essayer(premiere);
  await essayer(seconde);
  for (const page of [premiere, seconde]) {
    await expect(page.getByText(V.aucun, { exact: true })).toBeVisible(CHARGEMENT);
    // The block is there before the program runs: its radio is on once it has drawn.
    await allume(page);
  }
  // A message of each board: each one hears the other, named by the end of its address.
  await bouton(premiere, A).click();
  await expect(sortie(seconde)).toContainText(/[0-9A-F]{4} : Bonjour !/, { timeout: 20_000 });
  await bouton(seconde, B).click();
  await expect(sortie(premiere)).toContainText(/[0-9A-F]{4} : Salut !/, { timeout: 20_000 });
  const emetteur = (await sortie(seconde).textContent()).match(/([0-9A-F]{4}) : Bonjour !/)[1];
  const curseur = seconde.getByRole('slider', {
    name: V.distance(`STeaMi-${emetteur}`),
    exact: true,
  });
  await expect(curseur).toHaveAttribute('aria-valuetext', V.metres(1));
  const autre = premiere.getByRole('slider', { name: new RegExp(`^${V.distance('')}`) });
  await expect(autre).toHaveAttribute('aria-valuetext', V.metres(1));

  // The distance of the pair, set in one tab, is the same in the other.
  await curseur.focus();
  for (let i = 0; i < 5; i += 1) await curseur.press('ArrowLeft');
  await expect(curseur).toHaveAttribute('aria-valuetext', V.metres(0.5));
  await expect(autre).toHaveAttribute('aria-valuetext', V.metres(0.5));

  // Stopped, the board leaves the list of the other tab.
  await arreter(premiere);
  await expect(seconde.getByText(V.aucun, { exact: true })).toBeVisible({ timeout: 10_000 });
});

// The devices added by the pupil: the radio board (public/extensions/carte-radio.mjs).
const V = TEXTES.simulateurVoisins;
const RADIO = CARTE_RADIO;
const ajouterAppareil = (page) => bouton(page, V.ajouter.nom);
const titreVoisins = (page) => page.getByRole('heading', { name: V.titre, exact: true });
const appareil = (page, nom) => page.getByRole('group', { name: nom, exact: true });
const champ = (page, nom) => page.getByLabel(nom, { exact: true });

async function ajouterCarteRadio(page) {
  await ajouterAppareil(page).click();
  await page.getByRole('menuitem', { name: V.nomUtile(RADIO.nom), exact: true }).click();
}

test('one tab: a radio board added sends a text and a value to the program, and hears it', async ({
  page,
}) => {
  const exemple = JSON.parse(
    readFileSync(new URL('../public/exemples/communication/radio-texte.json', import.meta.url)),
  );
  // It ignores the values: one more line prints them.
  const programme = exemple.fichiers
    .find((f) => f.nom === 'main.py')
    .contenu.replace(
      '        # Genre 0',
      "        print('valeur', _nom, texte)\n        # Genre 0",
    );
  await ouvrir(page, { programme });
  // Before any run: the program names the radio.
  await expect(titreVoisins(page)).toBeVisible(CHARGEMENT);
  await expect(page.getByText(V.aucun, { exact: true })).toBeVisible();
  await ajouterCarteRadio(page);
  await expect(appareil(page, RADIO.nom)).toBeVisible();
  await expect(page.getByText(V.aucun, { exact: true })).toHaveCount(0);
  await expect(reglage(page, V.distance(RADIO.nom))).toHaveAttribute('aria-valuetext', V.metres(1));
  // The group of the program.
  await expect(champ(page, RADIO.groupe)).toHaveValue('1');

  await essayer(page);
  await expect(etat(page)).toHaveText(TEXTES.simulateurEnCours, CHARGEMENT);
  await allume(page);
  const journal = page.getByRole('log', { name: RADIO.messages, exact: true });
  await saisir(champ(page, RADIO.message), 'Salut la carte');
  await champ(page, RADIO.message).press('Enter');
  await expect(champ(page, RADIO.message)).toHaveValue('');
  await expect(sortie(page)).toContainText(/[0-9A-F]{4} : Salut la carte/, { timeout: 20_000 });
  await saisir(champ(page, RADIO.message), '21,5');
  // Its name is asked for on demand only.
  await expect(champ(page, RADIO.nomValeur)).toBeHidden();
  await bouton(page, RADIO.envoyerValeur).click();
  await saisir(champ(page, RADIO.nomValeur), 'temperature');
  await bouton(page, RADIO.envoyer.nom).click();
  await expect(sortie(page)).toContainText('valeur temperature 21.5', { timeout: 20_000 });
  await expect(journal.locator('p')).toHaveText([
    `${RADIO.envoye} Salut la carte`,
    `${RADIO.envoye} temperature = 21.5`,
  ]);
  // Folded again: a text alone, whatever the name left there.
  await bouton(page, RADIO.envoyerValeur).click();
  await saisir(champ(page, RADIO.message), 'Fin');
  await champ(page, RADIO.message).press('Enter');
  await expect(journal.locator('p').last()).toHaveText(`${RADIO.envoye} Fin`);
  await expect(sortie(page)).toContainText(/[0-9A-F]{4} : Fin/, { timeout: 20_000 });
  await bouton(page, A).click();
  await expect(journal.locator('p').last()).toHaveText(/^STeaMi-[0-9A-F]{4} Bonjour !$/, {
    timeout: 20_000,
  });

  // Another group: nothing comes, and a line says why.
  await saisir(champ(page, RADIO.groupe), '7');
  await bouton(page, B).click();
  await expect(appareil(page, RADIO.nom).getByText(/envoie dans le groupe 1 /)).toBeVisible({
    timeout: 20_000,
  });
  await expect(journal.locator('p')).toHaveCount(4);

  // Folded, its distance stays.
  await bouton(page, RADIO.nom).click();
  await expect(bouton(page, RADIO.nom)).toHaveAttribute('aria-expanded', 'false');
  await expect(journal).toBeHidden();
  await expect(reglage(page, V.distance(RADIO.nom))).toBeVisible();

  // A program without the radio: the block stays with the device, then goes away with it.
  await arreter(page);
  await remplir(page, "print('rien')");
  await expect(bouton(page, RADIO.nom)).toBeVisible();
  await bouton(page, V.retirer(RADIO.nom)).click();
  await expect(titreVoisins(page)).toHaveCount(0);
});

test('the errors of a message: nothing written, too long; a group that is not one', async ({
  page,
}) => {
  await ouvrir(page, { programme: 'from steami import Radio\nradio = Radio()\n' });
  await expect(ajouterAppareil(page)).toBeVisible(CHARGEMENT);
  await ajouterCarteRadio(page);
  const message = champ(page, RADIO.message);
  await bouton(page, RADIO.envoyer.nom).click();
  await expect(page.getByText(RADIO.vide, { exact: true })).toBeVisible();
  await expect(message).toBeFocused();
  await saisir(message, 'é'.repeat(70));
  await expect(page.getByText(RADIO.vide, { exact: true })).toHaveCount(0);
  await message.press('Enter');
  await expect(page.getByText(RADIO.tropLong(140), { exact: true })).toBeVisible();
  await expect(message).toHaveValue('é'.repeat(70));
  await expect(page.getByText(RADIO.aucunMessage, { exact: true })).toBeVisible();
  const groupe = champ(page, RADIO.groupe);
  await saisir(groupe, '256');
  await expect(page.getByText(RADIO.groupeFaux, { exact: true })).toBeVisible();
  await groupe.press('Tab');
  await expect(groupe).toHaveValue('0');
});

test('the menu of the devices with the keyboard, two of a kind, one removed', async ({ page }) => {
  await ouvrir(page, { programme: "print('rien')" });
  await expect(
    reglage(page, 'Température').or(bouton(page, TEXTES.simulateurTousCapteurs)).first(),
  ).toBeVisible(CHARGEMENT);
  await expect(titreVoisins(page)).toHaveCount(0);
  await remplir(page, 'import aioble\n');
  const ajouter = ajouterAppareil(page);
  await expect(ajouter).toBeVisible();
  await ajouter.focus();
  await page.keyboard.press('Enter');
  // Bluetooth without steami.Radio: not marked.
  const entree = page.getByRole('menuitem', { name: RADIO.nom, exact: true });
  await expect(entree).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(entree).toBeHidden();
  await expect(ajouter).toBeFocused();
  for (let i = 1; i <= 2; i += 1) {
    await page.keyboard.press('Enter');
    await expect(entree).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(ajouter).toBeFocused();
    await expect(page.locator('.simu-appareil')).toHaveCount(i);
  }
  await expect(page.locator('.simu-appareil-tete .simu-deplier')).toHaveText([
    V.numerote(RADIO.nom, 1),
    V.numerote(RADIO.nom, 2),
  ]);
  await bouton(page, V.retirer(V.numerote(RADIO.nom, 1))).click();
  await expect(page.locator('.simu-appareil-tete .simu-deplier')).toHaveText([RADIO.nom]);
  await expect(ajouter).toBeFocused();
});

test('a radio board is a neighbour in the other tab too, without its settings', async ({
  context,
}) => {
  const premiere = await context.newPage();
  await ouvrir(premiere, { programme: 'from steami import Radio\nradio = Radio()\n' });
  await expect.poll(() => projetsEnregistres(premiere)).toContain('radio = Radio()');
  await ajouterCarteRadio(premiere);
  const seconde = await context.newPage();
  await ouvrir(seconde);
  const curseur = seconde.getByRole('slider', {
    name: new RegExp(`^${V.distance('STeaMi-')}[0-9A-F]{4}$`),
  });
  await expect(curseur).toBeVisible(CHARGEMENT);
  await expect(seconde.locator('.simu-retirer')).toHaveCount(0);
  await premiere.close();
  await expect(curseur).toHaveCount(0);
});

// A thermometer: another board connects to it, reads its value and writes in it.
const PERIPHERIQUE = `import asyncio
import aioble
import bluetooth
service = aioble.Service(bluetooth.UUID(0x181A))
valeur = aioble.Characteristic(service, bluetooth.UUID(0x2A6E), read=True, write=True)
aioble.register_services(service)
valeur.write(b'21 degres')
async def principal():
    while True:
        print('annonce')
        connexion = await aioble.advertise(100_000, name='Thermo')
        print('client connecte')
        await valeur.written()
        print('recu', valeur.read())
        await connexion.disconnected()
        print('client parti')
asyncio.run(principal())
`;
const CENTRAL = `import asyncio
import aioble
import bluetooth
async def trouver():
    while True:
        async with aioble.scan(1000, 30000, 30000, True) as scanner:
            async for resultat in scanner:
                if resultat.name() == 'Thermo':
                    return resultat.device
async def principal():
    connexion = await (await trouver()).connect()
    service = await connexion.service(bluetooth.UUID(0x181A))
    valeur = await service.characteristic(bluetooth.UUID(0x2A6E))
    print('lu', await valeur.read())
    await valeur.write(b'merci')
    await connexion.disconnected()
    print('deconnecte')
asyncio.run(principal())
`;

test('Bluetooth between two tabs: connected, a value read, then one of them stops', async ({
  context,
}) => {
  const V = TEXTES.simulateurVoisins;
  const peripherique = await context.newPage();
  await ouvrir(peripherique, { programme: PERIPHERIQUE });
  await expect.poll(() => projetsEnregistres(peripherique)).toContain('client connecte');
  // A project of its own in the second tab: it opens that of the first one, read-only.
  const central = await context.newPage();
  await ouvrir(central);
  await expect(central.getByText(/lecture seule/)).toBeVisible();
  await bouton(central, TEXTES.nouveau).click();
  await expect(central.getByText(/lecture seule/)).toHaveCount(0);
  await expect(central.locator('.cm-content')).not.toContainText('aioble');
  await remplir(central, CENTRAL);

  await essayer(peripherique);
  await expect(sortie(peripherique)).toContainText('annonce', CHARGEMENT);
  await essayer(central);
  await expect(sortie(central)).toContainText("lu b'21 degres'", CHARGEMENT);
  await expect(sortie(peripherique)).toContainText("recu b'merci'");
  // Each panel shows the other board, connected: said for its cursor too.
  for (const page of [peripherique, central]) {
    await expect(
      page.locator('.simu-voisins').getByText(V.connectee, { exact: true }),
    ).toBeVisible();
    const curseur = page.locator('.simu-voisins').getByRole('slider');
    await expect(curseur).toHaveCount(1);
    await expect(curseur).toHaveAccessibleDescription(V.connectee);
  }
  await expect(reglage(central, V.distance('Thermo'))).toBeVisible();

  await arreter(peripherique);
  await expect(sortie(central)).toContainText('deconnecte', { timeout: 10_000 });
  await expect(central.getByText(V.connectee, { exact: true })).toHaveCount(0);

  // The other way: the central stops, and the thermometer advertises again.
  await essayer(peripherique);
  await expect(sortie(peripherique)).toContainText('annonce', CHARGEMENT);
  await essayer(central);
  await expect(sortie(peripherique)).toContainText("recu b'merci'", CHARGEMENT);
  await arreter(central);
  await expect(sortie(peripherique)).toContainText(/client parti\s*annonce/, { timeout: 10_000 });
  await expect(peripherique.getByText(V.connectee, { exact: true })).toHaveCount(0);
});

test('the panel is as the student left it, and the simulation goes on', async ({ page }) => {
  await ouvrir(page, { programme: PROGRAMME });
  await essayer(page);
  await dessine(page);
  await reglage(page, 'Température').fill('30');
  await page.setViewportSize({ width: 1000, height: 800 });
  await onglet(page, TEXTES.ongletSimulateur).click();
  await dessine(page);
  await expect(reglage(page, 'Température')).toHaveValue('30');
  await expect(led(page)).toHaveAttribute('data-couleur', 'rouge');
  await page.setViewportSize({ width: 1440, height: 900 });
  await dessine(page);
  await expect(etat(page)).toHaveText(TEXTES.simulateurEnCours);

  await bouton(page, TEXTES.panneauSimulateur).click();
  await expect(panneau(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.cm-content')).toBeVisible();
  await expect(panneau(page)).toHaveCount(0);
  await expect(bouton(page, TEXTES.panneauSimulateur)).toHaveAttribute('aria-pressed', 'false');
});

test('narrow: a run shows the board, unless another tab was chosen; an error shows the console', async ({
  page,
}) => {
  // A student who came before the simulator.
  await ouvrir(page, {
    largeur: 1000,
    programme: "print('a')",
    prefs: { ongletBas: 'console', bas: true },
  });
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute('aria-selected', 'true');
  await essayer(page);
  await expect(onglet(page, TEXTES.ongletSimulateur)).toHaveAttribute('aria-selected', 'true');
  await expect(etat(page)).toHaveText(TEXTES.simulateurFins.normale, CHARGEMENT);
  await remplir(page, 'x');
  await essayer(page);
  await expect(onglet(page, TEXTES.ongletConsole)).toHaveAttribute(
    'aria-selected',
    'true',
    CHARGEMENT,
  );
  await expect(page.locator('.erreur-titre')).toHaveText(TEXTES.erreurs.nom.titre('x'));
  await onglet(page, TEXTES.ongletConsole).click();
  await remplir(page, "print('b')");
  await essayer(page);
  await expect(sortie(page)).toContainText('b', CHARGEMENT);
});

test.describe('the target', () => {
  const estCible = (page, nom) => expect(cible(page, nom)).toHaveAttribute('aria-pressed', 'true');
  const connecter = async (page) => {
    await page.locator('.etat-carte').click();
    await bouton(page, TEXTES.connecter).click();
    await expect(page.locator('.etat-carte-connectee')).toBeVisible();
    await page.keyboard.press('Escape');
  };
  const debrancher = (page) => page.evaluate(() => window.__carte.debrancher());

  test('follows the board plugged and unplugged; each one keeps its output', async ({ page }) => {
    await installerFausseCarte(page);
    await ouvrir(page, { programme: "import time\nprint('simulation')\ntime.sleep(3600)" });
    await estCible(page, 'simulateur');
    await essayer(page);
    await expect(sortie(page)).toContainText('simulation', CHARGEMENT);

    await connecter(page);
    await estCible(page, 'carte');
    await expect(sortie(page)).not.toContainText('simulation');
    await remplir(page, "print('sur la carte')");
    await essayer(page);
    await expect(sortie(page)).toContainText('sur la carte');
    await expect(page.locator('.saisie-champ')).toBeVisible();

    // The simulation was stopped, and its output is still there.
    await cible(page, 'simulateur').click();
    await expect(etat(page)).toHaveText(TEXTES.simulateurFins.arret);
    await expect(sortie(page)).toContainText('simulation');
    await expect(sortie(page)).not.toContainText('sur la carte');
    await cible(page, 'carte').click();
    await expect(sortie(page)).toContainText('sur la carte');
  });

  // Issue 284: going back to the simulator by itself would run the next program there
  // without the student noticing.
  test('unplugged, the board stays the target; the simulator only by a choice', async ({
    page,
  }) => {
    await installerFausseCarte(page);
    await ouvrir(page);
    await connecter(page);
    await estCible(page, 'carte');
    await remplir(page, "print('avant')");
    await essayer(page);
    await expect(sortie(page)).toContainText('avant');
    await debrancher(page);
    await expect(page.locator('.etat-carte-connectee')).toHaveCount(0);
    await estCible(page, 'carte');
    // What the board printed stays.
    await expect(sortie(page)).toContainText('avant');
    await cible(page, 'simulateur').click();
    await remplir(page, "print('ensuite')");
    await essayer(page);
    await expect(sortie(page)).toContainText('ensuite', CHARGEMENT);
    await expect(sortie(page)).not.toContainText('avant');
    // A connection aims at the board again; the choice of the simulator then holds.
    await page.evaluate(() => window.__carte.rebrancher());
    await connecter(page);
    await estCible(page, 'carte');
    await cible(page, 'simulateur').click();
    await debrancher(page);
    await estCible(page, 'simulateur');
  });

  test('« Déconnecter »: the board stays the target, and « Essayer » connects it again', async ({
    page,
  }) => {
    await installerFausseCarte(page);
    await ouvrir(page);
    await connecter(page);
    await page.locator('.etat-carte').click();
    await bouton(page, TEXTES.deconnecter).click();
    await expect(page.locator('.etat-carte-connectee')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await estCible(page, 'carte');
    await remplir(page, "print('de nouveau')");
    await essayer(page);
    await expect(page.locator('.etat-carte-connectee')).toBeVisible();
    await expect(sortie(page)).toContainText('de nouveau');
    await estCible(page, 'carte');
  });

  test('unplugged: the message says to choose « Carte » only when it is not', async ({ page }) => {
    await installerFausseCarte(page);
    await ouvrir(page, { programme: "while True: print('tour')" });
    const message = page.locator('.messages-carte').getByText(/^Carte déconnectée/);
    const perdre = async () => {
      await essayer(page);
      await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
      await expect(sortie(page)).toContainText('tour');
      await debrancher(page);
    };
    await connecter(page);
    await perdre();
    // The board stays the target: nothing to choose.
    await estCible(page, 'carte');
    await expect(message).toBeVisible();
    await expect(message).not.toContainText('choisi');
    await cible(page, 'simulateur').click();
    await expect(message).toContainText('après avoir choisi « Carte »');
    await cible(page, 'carte').click();
    await expect(message).not.toContainText('choisi');
  });

  test('leaving the board does not stop its program', async ({ page }) => {
    await installerFausseCarte(page);
    await ouvrir(page, { programme: 'while True:\n    pass' });
    await connecter(page);
    await essayer(page);
    const pastille = page.locator('.etat-carte');
    await expect(pastille).toHaveText(TEXTES.etatsCarte.programme);
    await cible(page, 'simulateur').click();
    await expect(bouton(page, TEXTES.arreter)).toHaveAttribute('aria-disabled', 'true');
    await remplir(page, "print('ici')");
    await essayer(page);
    await expect(sortie(page)).toContainText('ici', CHARGEMENT);
    await expect(etat(page)).toHaveText(TEXTES.simulateurFins.normale);
    await expect(pastille).toHaveText(TEXTES.etatsCarte.programme);
  });

  test('a function not simulated: the way to the board', async ({ page }) => {
    await installerFausseCarte(page);
    await ouvrir(page, { programme: NON_SIMULE });
    await essayer(page);
    await expect(page.locator('.erreur-titre')).toHaveText(
      'Ligne 3 : le module dht n’existe pas dans le simulateur',
      CHARGEMENT,
    );
    await bouton(page, TEXTES.essayerSurCarte).click();
    await estCible(page, 'carte');
    await expect
      .poll(() => page.evaluate(() => window.__carte.journal.codes.join()))
      .toContain('import dht');
    await expect(page.locator('.erreur-titre')).toHaveCount(0);
  });
});

test('a function not simulated: the board is offered for the project of the error only', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page, { programme: NON_SIMULE });
  await essayer(page);
  const surCarte = bouton(page, TEXTES.essayerSurCarte);
  await expect(surCarte).toBeVisible(CHARGEMENT);
  await bouton(page, TEXTES.nouveau).click();
  await expect(page.locator('.cm-content')).not.toContainText('dht');
  await expect(page.locator('.erreur-titre')).toContainText('le module dht');
  await expect(surCarte).toHaveCount(0);
});

test('a function not simulated, the code changed since: the board runs what is on screen', async ({
  page,
}) => {
  await installerFausseCarte(page);
  await ouvrir(page, { programme: NON_SIMULE });
  await essayer(page);
  await expect(bouton(page, TEXTES.essayerSurCarte)).toBeVisible(CHARGEMENT);
  await remplir(page, "print('corrige')");
  await bouton(page, TEXTES.essayerSurCarte).click();
  await expect
    .poll(() => page.evaluate(() => window.__carte.journal.codes.join()))
    .toContain('corrige');
  expect(await page.evaluate(() => window.__carte.journal.codes.join())).not.toContain('dht');
});

test.describe('from the preview of an example', () => {
  const apercu = (page) => page.locator('.apercu');
  const voir = async (page, id) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/?exemple=${encodeURIComponent(id)}`);
    await expect(apercu(page).locator('.cm-content')).toBeVisible();
  };
  // Every example of the catalogue only uses simulated functions: this one is given to the
  // page with a first line more. Not by page.route, which WebKit does not let see this request.
  const EXEMPLE = 'io/led';
  const avecDht = (page) =>
    page.addInitScript((fin) => {
      const demander = window.fetch;
      window.fetch = async (adresse, options) => {
        const reponse = await demander(adresse, options);
        if (!String(adresse).endsWith(fin)) return reponse;
        const exemple = await reponse.json();
        const principal = exemple.fichiers.find((f) => f.nom === 'main.py');
        principal.contenu = `import dht\n${principal.contenu}`;
        return new Response(JSON.stringify(exemple), {
          headers: { 'content-type': 'application/json' },
        });
      };
    }, `${EXEMPLE}.json`);

  test('it runs on the simulated board, and the project stays as it is', async ({ page }) => {
    await voir(page, 'io/led');
    await expect(cible(page, 'simulateur')).toHaveAttribute('aria-pressed', 'true');
    await essayer(page);
    const { avant, apres } = TEXTES.exempleEnCours;
    await expect(apercu(page).locator('.apercu-etat')).toHaveText(
      `${avant.simulateur}Sans titre${apres}`,
      CHARGEMENT,
    );
    await expect(led(page)).toHaveAttribute('aria-label', TEXTES.simulateurLed.bleue);
    await arreter(page);
    await expect(etat(page)).toContainText(TEXTES.simulateurFins.arret);
    await expect(apercu(page).locator('.apercu-etat')).toHaveText('');

    await bouton(page, TEXTES.exempleFermer).click();
    await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
    await expect(page.locator('.editeur-projet .cm-content')).not.toContainText('Led.BLUE');
  });

  test('a function not simulated: its line in the preview, then the board', async ({ page }) => {
    await installerFausseCarte(page);
    await avecDht(page);
    await voir(page, EXEMPLE);
    await essayer(page);
    const titre = page.locator('.erreur-titre');
    await expect(titre).toContainText(TEXTES.simulateurNonSimule.noms.dht, CHARGEMENT);
    await page.getByRole('button', { name: /^Voir la ligne/ }).click();
    await expect(apercu(page).locator('.cm-ligne-erreur')).toContainText('import dht');
    await expect(apercu(page)).toBeFocused();

    await bouton(page, TEXTES.essayerSurCarte).click();
    await expect(cible(page, 'carte')).toHaveAttribute('aria-pressed', 'true');
    await expect
      .poll(() => page.evaluate(() => window.__carte.journal.codes.join()))
      .toContain('import dht');
    await expect(apercu(page)).toContainText(TEXTES.exempleEnCours.avant.carte);
    await expect(page.locator('header .projet-nom')).toHaveText('Sans titre');
  });

  test('the preview closed: the error has no link, and no way to the board', async ({ page }) => {
    await installerFausseCarte(page);
    await avecDht(page);
    await voir(page, EXEMPLE);
    await essayer(page);
    await expect(bouton(page, TEXTES.essayerSurCarte)).toBeVisible(CHARGEMENT);
    await bouton(page, TEXTES.exempleFermer).click();
    await expect(page.locator('.erreur-titre')).toBeVisible();
    await expect(bouton(page, TEXTES.essayerSurCarte)).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Voir la ligne/ })).toHaveCount(0);
  });
});

test('neither WebUSB nor simulator: the simulator is not said available', async ({ page }) => {
  await page.addInitScript(() => {
    delete Navigator.prototype.usb;
    ServiceWorkerContainer.prototype.register = () =>
      Promise.reject(new DOMException('denied', 'SecurityError'));
  });
  await ouvrir(page);
  const message = page.locator('.messages-carte');
  await expect(message).toContainText('utiliser Chrome ou Edge');
  await expect(message).not.toContainText(/simulateur/i);
  await page.locator('.etat-carte').click();
  const boite = page.getByRole('group', { name: TEXTES.titreCarte, exact: true });
  await expect(boite).toContainText('utiliser Chrome ou Edge');
  await expect(boite).not.toContainText(/simulateur/i);
});

test('without WebUSB: the simulator runs the program, « Carte » says why it cannot', async ({
  page,
}) => {
  await page.addInitScript(() => delete Navigator.prototype.usb);
  await ouvrir(page, { programme: NON_SIMULE });
  await expect(cible(page, 'carte')).toHaveAttribute('aria-disabled', 'true');
  // Playwright waits for a button that is not aria-disabled: the keyboard goes to it.
  await cible(page, 'carte').press('Enter');
  await expect(page.locator('.avis')).toContainText(TEXTES.carteInaccessible.absentSimulateur);
  await expect(cible(page, 'simulateur')).toHaveAttribute('aria-pressed', 'true');
  await essayer(page);
  await expect(page.locator('.erreur-titre')).toContainText('le module dht', CHARGEMENT);
  await expect(bouton(page, TEXTES.essayerSurCarte)).toHaveCount(0);
});

test('a page that is not isolated: « Simulateur » says why, the board works', async ({ page }) => {
  await page.addInitScript(() => {
    ServiceWorkerContainer.prototype.register = () =>
      Promise.reject(new DOMException('denied', 'SecurityError'));
  });
  await installerFausseCarte(page);
  const demandes = [];
  page.on('request', (r) => demandes.push(new URL(r.url()).pathname));
  await ouvrir(page, { programme: "print('carte seule')" });
  await expect(cible(page, 'carte')).toHaveAttribute('aria-pressed', 'true');
  const raison = TEXTES.simulateurIsolation.refusee;
  await expect(panneau(page)).toContainText(raison);
  await expect(bouton(page, A)).toHaveCount(0);
  await cible(page, 'simulateur').press('Enter');
  await expect(page.locator('.avis')).toContainText(raison);
  await essayer(page);
  await expect(sortie(page)).toContainText('carte seule');
  // The checker of the editor loads and works there: only its two files are allowed.
  const permis = ['/simulateur/micropython.mjs', '/simulateur/micropython.wasm'];
  expect(demandes.filter((d) => d.startsWith('/simulateur/') && !permis.includes(d))).toEqual([]);
  await remplir(page, "x = 1\nprint('a'\ny = 2\n");
  await expect(bouton(page, TEXTES.verification.ligne(2))).toBeVisible(CHARGEMENT);
});

test.describe('the loading', () => {
  test('the editor does not wait for it, and a failure that nobody asked for is silent', async ({
    page,
    context,
    browserName,
  }) => {
    test.skip(browserName === 'webkit', 'Playwright cannot cut these requests in WebKit');
    let coupe = true;
    let refus = 0;
    await context.route('**/simulateur/**', (route) => {
      if (!coupe) return route.continue();
      refus += 1;
      return route.abort();
    });
    await ouvrir(page, { programme: "print('enfin')" });
    await expect.poll(() => refus, CHARGEMENT).toBeGreaterThan(0);
    await expect(page.locator('.message-carte-erreur')).toHaveCount(0);

    await essayer(page);
    await expect(etat(page)).toContainText(TEXTES.simulateurEchec, CHARGEMENT);
    coupe = false;
    await bouton(etat(page), TEXTES.reessayer).click();
    await expect(sortie(page)).toContainText('enfin', CHARGEMENT);
    await expect(etat(page)).toHaveText(TEXTES.simulateurFins.normale);
  });

  test('where the data count, the engine comes with the first run only', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: { saveData: true, effectiveType: '4g' },
      });
    });
    const demandes = [];
    page.on('request', (r) => demandes.push(new URL(r.url()).pathname));
    await ouvrir(page, { programme: "print('a')" });
    await expect(bouton(page, TEXTES.simulateurTousCapteurs)).toBeVisible();
    expect(demandes.filter((d) => /moteur\.worker/.test(d))).toEqual([]);
    await essayer(page);
    await expect(sortie(page)).toContainText('a', CHARGEMENT);
  });
});

test('the photo of the board shows on a slow network', async ({ page, baseURL }) => {
  // The site, with the photo in pieces, as the Internet delivers it.
  const serveur = createServer(async (req, res) => {
    const reponse = await fetch(new URL(req.url, baseURL));
    const corps = Buffer.from(await reponse.arrayBuffer());
    res.writeHead(reponse.status, { 'Content-Type': reponse.headers.get('Content-Type') ?? '' });
    if (!req.url.endsWith('.webp')) return void res.end(corps);
    for (let i = 0; i < corps.length; i += 16_000) {
      res.write(corps.subarray(i, i + 16_000));
      await attendre(20);
    }
    res.end();
  });
  await new Promise((r) => serveur.listen(0, 'localhost', r));
  try {
    await page.goto(`http://localhost:${serveur.address().port}/`);
    // Drawn: WebKit may say that an image is complete and show nothing.
    const peinte = () =>
      page.locator('.simu-photo').evaluate((photo) => {
        const toile = new OffscreenCanvas(50, 50).getContext('2d');
        toile.drawImage(photo, 0, 0, 50, 50);
        return toile.getImageData(0, 0, 50, 50).data.some((v) => v > 0);
      });
    await expect.poll(peinte).toBe(true);
  } finally {
    serveur.closeAllConnections();
    await new Promise((r) => serveur.close(r));
  }
});
