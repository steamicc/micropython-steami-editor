// The help on the code: the list of the completion, the help on the parameters, the
// card on hover.
import { readFileSync } from 'node:fs';
import { CompletionContext } from '@codemirror/autocomplete';
import { python } from '@codemirror/lang-python';
import { EditorState } from '@codemirror/state';
import { expect, test } from '@playwright/test';
import { completer } from '../src/reference/completion.mjs';
import { listeMontree } from '../src/reference/liste.mjs';
import { completerApi } from '../src/reference/micropython.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { agirFichier } from './menuFichiers.mjs';
import { attendreAide, remplir, saisir } from './navigateurs.mjs';

const DEBUT = `from steami import Distance, Led, Screen, tone

ecran = Screen()
distance = Distance()
led = Led()
`;
const code = (page) => page.locator('.cm-content');
const liste = (page) => page.getByRole('listbox', { name: TEXTES.codePhrases.Completions });
const choix = (page) => liste(page).getByRole('option', { selected: true });
const parametres = (page) => page.locator('#bulles-code .bulle-aide:has(strong)');
const bulles = (page) => page.locator('#bulles-code .cm-tooltip:visible');

// Where a bubble or the list is, once CodeMirror has placed it: first it is drawn far above the
// page, to be measured.
async function placeDe(cible) {
  let place = null;
  const haut = async () => {
    place = await cible.boundingBox();
    return place?.y ?? -1;
  };
  await expect.poll(haut).toBeGreaterThanOrEqual(0);
  return place;
}

// CodeMirror ignores a key that comes less than 75 ms after the list: it was meant for
// the text.
async function presser(page, touche) {
  await expect(choix(page)).toBeVisible();
  await page.waitForTimeout(100);
  await page.keyboard.press(touche);
}

// The program of main.py, with the cursor at its end.
async function ecrire(page, texte) {
  await remplir(page, DEBUT + texte);
  await code(page).press('Control+End');
}

async function ouvrir(page) {
  const api = page.waitForResponse('**/reference/api.json');
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await api;
  await attendreAide(page);
}

const derniereLigne = (page) => page.locator('.cm-line').last();

async function ajouterFichier(page, nom) {
  await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
  await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), nom);
  await page.getByRole('textbox', { name: 'Nom du fichier' }).press('Enter');
  await expect(page.getByRole('tab', { name: nom })).toHaveAttribute('aria-selected', 'true');
}

test.describe('the list', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));

  // The unit tests and scripts/frappe.mjs do not have CodeMirror: they ask liste.mjs.
  test('liste.mjs gives the order that CodeMirror shows', async ({ page }) => {
    const lire = (chemin) => JSON.parse(readFileSync(new URL(chemin, import.meta.url), 'utf8'));
    const api = completerApi(lire('../public/reference/api.json'));
    const source = completer(api, lire('../src/reference/usages.json'));
    for (const fin of [
      'led.',
      'x = re',
      'x = LE',
      'pri',
      'import ',
      "ecran.title('a', color=re",
      "ecran.title('a', ",
      'duree = 3\ntone(',
      'len_max = 1\nx = len',
    ]) {
      const doc = DEBUT + fin;
      const etat = EditorState.create({
        doc,
        selection: { anchor: doc.length },
        extensions: [python()],
      });
      const attendue = listeMontree(source(new CompletionContext(etat, doc.length, true)), etat);
      const labels = attendue.options.map((o) => o.label);
      expect(labels.length, fin).toBeGreaterThan(1);
      await page.keyboard.press('Escape');
      await ecrire(page, fin);
      await page.keyboard.press('Control+Space');
      // CodeMirror draws the first 100.
      await expect(liste(page).locator('.cm-completionLabel'), fin).toHaveText(
        labels.slice(0, 100),
      );
    }
  });

  test('distance. gives read() first, with its sentence, and Enter writes it', async ({ page }) => {
    await ecrire(page, 'mesure = ');
    await page.keyboard.type('distance.');
    await expect(choix(page)).toHaveAccessibleName(/read\s?\(\).*Donne la distance/);
    await expect(liste(page).getByRole('option').nth(1)).toHaveAccessibleName(/^begin/);
    // A screen reader follows the choice from the code.
    const id = await choix(page).getAttribute('id');
    await expect(code(page)).toHaveAttribute('aria-activedescendant', id);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('mesure = distance.read()');
    await expect(liste(page)).toHaveCount(0);
    // The second Enter goes to the next line.
    await page.keyboard.press('Enter');
    await page.keyboard.type('x = 1');
    await expect(derniereLigne(page)).toHaveText('x = 1');
  });

  test("title('a', co gives color=, and no word out of place", async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type("ecran.title('a', co");
    await expect(choix(page)).toHaveAccessibleName(/^color=.*GRAY par défaut/);
    await expect(liste(page).getByRole('option', { name: 'continue' })).toHaveCount(0);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=");
    // The colours come by themselves, and the help once they are closed.
    await expect(choix(page)).toHaveAccessibleName(/^RED.*Rouge/);
    await expect(parametres(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(parametres(page).locator('strong')).toHaveText('color=GRAY');
  });

  test('the arrows choose, Tab accepts, then indents again', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('distance.');
    await expect(choix(page)).toContainText('read');
    await presser(page, 'ArrowDown');
    await expect(choix(page)).toContainText('begin');
    await presser(page, 'ArrowDown');
    await expect(choix(page)).toContainText('error');
    await page.keyboard.type('c');
    await expect(choix(page)).toHaveAccessibleName(/centimètres/);
    await page.waitForTimeout(100);
    await page.keyboard.press('Tab');
    await expect(derniereLigne(page)).toHaveText('distance.cm()');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('#');
    await expect(derniereLigne(page)).toHaveText('    #');
  });

  test('Escape closes the list only, and Ctrl+Space opens it', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('led.');
    await expect(choix(page)).toContainText('off');
    await page.keyboard.press('Escape');
    await expect(liste(page)).toHaveCount(0);
    await expect(code(page)).toBeFocused();
    await expect(derniereLigne(page)).toHaveText('led.');
    await page.keyboard.press('Control+Space');
    await expect(choix(page)).toContainText('off');
  });

  test('scrolled out of view, the list closes: Enter goes to the next line', async ({ page }) => {
    await ecrire(page, 'x = 1\n'.repeat(60));
    await page.keyboard.type('ecran.ti');
    await expect(choix(page)).toContainText('title');
    const zone = await page.locator('.cm-scroller').boundingBox();
    await page.mouse.move(zone.x + zone.width - 40, zone.y + 40);
    await page.mouse.wheel(0, -200);
    await expect(derniereLigne(page)).not.toBeInViewport();
    await expect(liste(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-line').nth(-2)).toHaveText('ecran.ti');
  });

  test('a word typed whole: Enter goes to the next line', async ({ page }) => {
    await ecrire(page, 'while True:\n    ');
    await page.keyboard.type('bre');
    await expect(choix(page)).toHaveText('break');
    await page.keyboard.type('ak');
    await presser(page, 'Enter');
    await expect(liste(page)).toHaveCount(0);
    await expect(page.locator('.cm-line').nth(-2)).toHaveText('    break');
    await expect(derniereLigne(page)).toHaveText(/^\s*$/);
    // And Tab keeps it.
    await page.keyboard.type('led');
    await expect(choix(page)).toHaveText('led');
    await presser(page, 'Tab');
    await expect(derniereLigne(page)).toHaveText(/^\s*led$/);
    await expect(liste(page)).toHaveCount(0);
  });

  test('an import on several lines: Enter after the comma goes to the next line', async ({
    page,
  }) => {
    await ecrire(page, '');
    const avant = page.locator('.cm-line').nth(-2);
    await page.keyboard.type('from steami import (');
    await presser(page, 'Enter');
    await expect(avant).toHaveText('from steami import (');
    await page.keyboard.type('    Buttons,');
    await presser(page, 'Enter');
    await expect(avant).toHaveText(/^\s*Buttons,$/);
    await expect(derniereLigne(page)).toHaveText(/^\s*$/);
    await expect(liste(page)).toHaveCount(0);
    // A letter, Tab, the arrows and Ctrl+Space say that the student chooses.
    await page.keyboard.type('    Comp');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText(/^\s*Compass$/);
    for (const touches of [['Tab'], ['ArrowDown', 'Enter'], ['ArrowDown', 'ArrowUp', 'Enter']]) {
      await page.keyboard.type(',');
      for (const touche of touches) await presser(page, touche);
      await expect(derniereLigne(page)).toHaveText(/,\w+$/);
    }
    await page.keyboard.type(',');
    await expect(choix(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Space');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText(/,\w+$/);
  });

  test('a function typed whole: Enter goes to the next line, unless it is chosen', async ({
    page,
  }) => {
    await ecrire(page, 'def mesurer():\n    pass\n\n');
    const avant = page.locator('.cm-line').nth(-2);
    await page.keyboard.type('f = mesurer');
    await presser(page, 'Enter');
    await expect(avant).toHaveText('f = mesurer');
    await expect(derniereLigne(page)).toHaveText(/^$/);
    await page.keyboard.type('f = mesurer');
    await presser(page, 'Tab');
    await expect(derniereLigne(page)).toHaveText('f = mesurer()');
    await page.keyboard.press('Enter');
    await page.keyboard.type('f = mesurer');
    // The only row: the arrow comes back to it.
    await presser(page, 'ArrowDown');
    await page.keyboard.press('Enter');
    await expect(derniereLigne(page)).toHaveText('f = mesurer()');
    await page.keyboard.press('Enter');
    await page.keyboard.type('f = mesurer');
    await expect(choix(page)).toBeVisible();
    await page.keyboard.press('Control+Space');
    // The list that was asked for takes the place of the one that came by itself.
    await page.waitForTimeout(300);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('f = mesurer()');
  });

  test('a word that nobody knows stays as it is: Enter goes to the next line', async ({ page }) => {
    await ecrire(page, '');
    const mots = ['x = age', 'x = prix', 'x = val', 'on', 'x = image'];
    const entiers = ['pass', 'break', 'continue', 'return', 'else'];
    for (const ligne of [...mots, ...entiers]) {
      // As a student types: the list has the time to come after each letter.
      await page.keyboard.type(ligne, { delay: 150 });
      await page.waitForTimeout(250);
      await page.keyboard.press('Enter');
      await expect(page.locator('.cm-line').nth(-2)).toHaveText(new RegExp(`^\\s*${ligne}$`));
      await expect(derniereLigne(page)).toHaveText(/^\s*$/);
    }
  });

  test('the parenthesis written by the list is typed over', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('ton');
    await expect(choix(page)).toContainText('tone');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('tone()');
    await page.keyboard.type('str(440))');
    await expect(derniereLigne(page)).toHaveText('tone(str(440))');
    await page.keyboard.type('\necran.valu');
    await expect(choix(page)).toContainText('value');
    await presser(page, 'Enter');
    await page.keyboard.type('distance.re');
    await expect(choix(page)).toContainText('read');
    await presser(page, 'Enter');
    await page.keyboard.type(')');
    await expect(derniereLigne(page)).toHaveText('ecran.value(distance.read())');
    await page.keyboard.type(' # a)');
    await expect(derniereLigne(page)).toHaveText('ecran.value(distance.read()) # a)');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await expect(derniereLigne(page)).not.toContainText('read()');
    // A parenthesis that the student wrote is not.
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\nprint()');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.type(')');
    await expect(derniereLigne(page)).toHaveText('print())');
  });

  test('a file of the project hides the module of its name', async ({ page }) => {
    await ecrire(page, 'import random\n');
    await page.keyboard.type('random.');
    await expect(liste(page)).toContainText('randint');
    await page.keyboard.press('Escape');
    await ajouterFichier(page, 'random.py');
    await page.getByRole('tab', { name: 'main.py' }).click();
    await code(page).press('Control+End');
    await page.keyboard.press('Control+Space');
    await page.waitForTimeout(400);
    await expect(liste(page)).toHaveCount(0);
    await agirFichier(page, 'renommer', 'random.py');
    await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), 'hasard.py');
    await page.getByRole('textbox', { name: 'Nom du fichier' }).press('Enter');
    await expect(page.getByRole('tab', { name: 'hasard.py' })).toBeVisible();
    await page.getByRole('tab', { name: 'main.py' }).click();
    await code(page).press('Control+End');
    await page.keyboard.press('Control+Space');
    await expect(liste(page)).toContainText('randint');
  });

  test('a click accepts', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('Led.');
    await liste(page).getByRole('option', { name: 'GREEN' }).click();
    await expect(derniereLigne(page)).toHaveText('Led.GREEN');
    await expect(code(page)).toBeFocused();
  });

  test('nothing in a string, a comment or a file of data', async ({ page }) => {
    await ecrire(page, '');
    for (const texte of ["'distance.", '# distance.']) {
      await page.keyboard.type(`\n${texte}`);
      // Longer than the wait before the list.
      await page.waitForTimeout(400);
      await expect(bulles(page)).toHaveCount(0);
    }
    await ajouterFichier(page, 'notes.txt');
    await code(page).click();
    await page.keyboard.type('import ');
    await page.waitForTimeout(400);
    await expect(bulles(page)).toHaveCount(0);
  });

  test('what is typed after a choice goes after it, not before', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('led.on');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('led.on()');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('led.on(Led.RED)');
    await page.keyboard.type(', 2');
    await expect(derniereLigne(page)).toHaveText('led.on(Led.RED, 2)');
  });

  test('no request while typing', async ({ page }) => {
    // What loads by itself after the opening: the photo of the board, what finds the
    // sensors, the engine of the simulator, the checker and its second worker.
    const recues = [];
    page.on('requestfinished', (r) => recues.push(r.url()));
    await ouvrir(page);
    const attendues = [/steami-v1c-recto/, /capteursUtilises/, /pyright\/types\.json/];
    if (await page.evaluate(() => window.crossOriginIsolated)) {
      attendues.push(/simulateur\/lib\.json/, /micropython\.mjs/, /micropython\.wasm/);
    }
    await expect
      .poll(() => attendues.filter((a) => !recues.some((url) => a.test(url))), { timeout: 20_000 })
      .toEqual([]);
    const dePyright = () => page.workers().filter((w) => /pyright/.test(w.url())).length;
    await expect.poll(dePyright, { timeout: 20_000 }).toBe(2);
    await ecrire(page, '');
    const demandes = [];
    page.on('request', (r) => demandes.push(r.url()));
    await page.keyboard.type('led.on');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('led.on()');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('led.on(Led.RED)');
    await expect(parametres(page)).toBeVisible();
    await page.keyboard.type(")\necran.title('a', color=");
    await presser(page, 'Enter');
    await expect(code(page)).toContainText('import RED');
    expect(demandes).toEqual([]);
  });
});

// Defects that students met in another editor (SQL): they must not come here.
test.describe('the list does not surprise', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));

  const commencer = async (page) => {
    await ecrire(page, '');
    await page.keyboard.type('ecran.ti');
    await expect(choix(page)).toContainText('title');
  };
  const lignes = async (page) => (await programme(page)).split('\n');

  for (const [geste, bouger] of [
    ['a click elsewhere', (page) => page.locator('.cm-line').nth(3).click()],
    ['the left arrow', (page) => page.keyboard.press('ArrowLeft')],
    ['Home', (page) => page.keyboard.press('Home')],
  ]) {
    test(`the cursor moved by ${geste}: Enter only breaks the line`, async ({ page }) => {
      await commencer(page);
      const avant = await programme(page);
      await bouger(page);
      await expect(liste(page)).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(page.locator('.cm-line')).toHaveCount(avant.split('\n').length + 1);
      const serre = (texte) => texte.replace(/\s/g, '');
      expect(serre(await programme(page))).toBe(serre(avant));
    });
  }

  for (const touche of ['Enter', 'Tab']) {
    test(`Ctrl+Z takes back the choice made with ${touche}, and keeps the letters`, async ({
      page,
    }) => {
      await commencer(page);
      await presser(page, touche);
      await expect(derniereLigne(page)).toHaveText('ecran.title()');
      await page.keyboard.press('ControlOrMeta+z');
      await expect(derniereLigne(page)).toHaveText('ecran.ti');
    });
  }

  test('Shift+Tab takes the indentation back, not the choice', async ({ page }) => {
    await ecrire(page, 'while True:\n    ');
    await page.keyboard.type('ecran.ti');
    await expect(choix(page)).toContainText('title');
    await page.waitForTimeout(100); // as in presser()
    await page.keyboard.press('Shift+Tab');
    await expect.poll(async () => (await lignes(page)).at(-1)).toBe('ecran.ti');
  });

  test('the chosen row keeps its colours under the mouse', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('ecran.');
    const couleurs = () =>
      choix(page).evaluate((e) => {
        const { color, backgroundColor } = getComputedStyle(e);
        return [color, backgroundColor];
      });
    await expect(choix(page)).toBeVisible();
    const avant = await couleurs();
    await choix(page).hover();
    expect(await choix(page).evaluate((e) => e.matches(':hover'))).toBe(true);
    expect(await couleurs()).toEqual(avant);
  });

  test('a long list: the chosen row is whole, down and back to the top', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('ecran.');
    await expect(choix(page)).toBeVisible();
    await page.waitForTimeout(100); // as in presser()
    const depasse = () =>
      choix(page).evaluate((e) => {
        const ligne = e.getBoundingClientRect();
        const cadre = e.parentElement.getBoundingClientRect();
        return Math.max(cadre.top - ligne.top, ligne.bottom - cadre.bottom);
      });
    const premier = await choix(page).textContent();
    const defile = () => choix(page).evaluate((e) => e.parentElement.scrollTop);
    for (let i = 0; i < 15; i += 1) {
      await page.keyboard.press('ArrowDown');
      expect(await depasse()).toBeLessThanOrEqual(1);
    }
    expect(await defile()).toBeGreaterThan(0);
    for (let i = 0; i < 15; i += 1) {
      await page.keyboard.press('ArrowUp');
      expect(await depasse()).toBeLessThanOrEqual(1);
    }
    await expect(choix(page)).toHaveText(premier);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });
});

// The program, without the numbers of the lines.
const programme = async (page) => (await page.locator('.cm-line').allTextContents()).join('\n');

for (const largeur of [1280, 400]) {
  test.describe(`the values of a parameter, ${largeur} pixels`, () => {
    test.use({ viewport: { width: largeur, height: 720 } });
    test.beforeEach(async ({ page }) => ouvrir(page));

    test('led.on( opens the list by itself', async ({ page }) => {
      await ecrire(page, '');
      await page.keyboard.type('led.on(');
      await expect(choix(page)).toHaveAccessibleName(/^Led\.RED/);
      await expect(liste(page).getByRole('option').nth(2)).toHaveAccessibleName(/^Led\.BLUE/);
      await expect(bulles(page)).toHaveCount(1);
      // The values, then the variables of the program only.
      const noms = liste(page).locator('.cm-completionLabel');
      await expect(noms).toHaveText([
        /^Led.RED/,
        /^Led.GREEN/,
        /^Led.BLUE/,
        'ecran',
        'distance',
        'led',
      ]);
      const b = await placeDe(liste(page));
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(largeur);
      await presser(page, 'ArrowDown');
      await page.keyboard.press('Enter');
      await expect(derniereLigne(page)).toHaveText('led.on(Led.GREEN');
      await expect(liste(page)).toHaveCount(0);
    });

    test('color= gives the colours, and the choice its import: one Ctrl+Z', async ({ page }) => {
      await ecrire(page, "ecran.title('a', ");
      await page.keyboard.type('color=');
      await expect(choix(page)).toHaveAccessibleName(/^RED.*Rouge/);
      const avant = await programme(page);
      await page.keyboard.type('gre');
      await expect(choix(page)).toHaveAccessibleName(/^GREEN.*Vert/);
      await presser(page, 'Enter');
      await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=GREEN");
      expect(await programme(page)).toBe(
        `${avant}GREEN`.replace('tone\n', 'tone\nfrom steami_screen import GREEN\n'),
      );
      // The value and its import go together.
      await page.keyboard.press('Control+z');
      await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=gre");
      expect(await programme(page)).toBe(`${avant}gre`);
      await page.keyboard.press('Control+y');
      await expect(code(page)).toContainText('from steami_screen import GREEN');
      // The cursor is after the value.
      await page.keyboard.type(')');
      await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=GREEN)");
      // Typed just after the choice, it is undone alone.
      await page.keyboard.press('Control+z');
      await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=GREEN");
      await expect(code(page)).toContainText('from steami_screen import GREEN');
      await page.keyboard.press('Control+z');
      expect(await programme(page)).toBe(`${avant}gre`);
    });

    test('a ) typed at once after the choice is undone alone', async ({ page }) => {
      await ecrire(page, "ecran.title('a', ");
      await page.keyboard.type('color=');
      await presser(page, 'Enter');
      await page.keyboard.type(')');
      await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=RED)");
      await page.keyboard.press('Control+z');
      await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=RED");
      await expect(code(page)).toContainText('from steami_screen import RED');
      await page.keyboard.press('Control+z');
      await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=");
      await expect(code(page)).not.toContainText('steami_screen');
    });
  });
}

for (const largeur of [1280, 400]) {
  test.describe(`a name with its import, ${largeur} pixels`, () => {
    test.use({ viewport: { width: largeur, height: 720 } });
    test.beforeEach(async ({ page }) => ouvrir(page));

    test('Scr gives Screen(), writes its import, and Ctrl+Z takes both back', async ({ page }) => {
      await remplir(page, '# l\'eau\nprint("l\'eau")\n');
      await code(page).press('Control+End');
      await page.keyboard.type('ecran = Scr');
      await expect(choix(page)).toHaveAccessibleName(/^Screen\s?\(\)\s?steami/);
      const module = choix(page).locator('.choix-module');
      await expect(module).toHaveText('steami');
      const [l, m] = [await placeDe(liste(page)), await module.boundingBox()];
      expect(m.x + m.width).toBeLessThanOrEqual(l.x + l.width);
      expect(l.x + l.width).toBeLessThanOrEqual(largeur);
      await presser(page, 'Enter');
      await expect(derniereLigne(page)).toHaveText('ecran = Screen()');
      await expect(code(page)).toContainText('from steami import Screen');
      await page.keyboard.press('Control+z');
      await expect(derniereLigne(page)).toHaveText('ecran = Scr');
      await expect(code(page)).not.toContainText('import');
    });
  });
}

test.describe('a name with its import', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));

  test('a module is written with import, and its names come after the dot', async ({ page }) => {
    await ecrire(page, 'x = ');
    await page.keyboard.type('rand');
    await expect(choix(page)).toHaveAccessibleName(/^random\s?module/);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('x = random');
    await expect(code(page)).toContainText('import random');
    await page.keyboard.type('.');
    await expect(liste(page)).toContainText('randint');
  });

  test('typed whole: Enter goes to the next line, Tab imports', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('x = Buttons');
    await presser(page, 'Enter');
    await expect(page.locator('.cm-line').nth(-2)).toHaveText('x = Buttons');
    await expect(code(page)).not.toContainText('tone, Buttons');
    await page.keyboard.type('y = Buttons');
    await presser(page, 'Tab');
    await expect(derniereLigne(page)).toHaveText('y = Buttons()');
    await expect(code(page)).toContainText(
      'from steami import Distance, Led, Screen, tone, Buttons',
    );
  });

  test('the words of Python stay first, also after ;', async ({ page }) => {
    await ecrire(page, '');
    for (const [debut, mot] of [
      ['wh', 'while'],
      ['fo', 'for'],
      ['im', 'import'],
      ['x = 1; wh', 'while'],
      ['x = 1; ret', 'return'],
    ]) {
      await page.keyboard.type(debut);
      await expect(choix(page)).toHaveText(mot);
      await page.keyboard.press('Escape');
      await code(page).press('Control+End');
      await page.keyboard.type('\n');
    }
  });

  test('fewer letters, then others: the list follows', async ({ page }) => {
    await ecrire(page, 'x = ');
    await page.keyboard.type('Hum');
    await expect(choix(page)).toHaveAccessibleName(/^Humidity/);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.type('Pre');
    await expect(choix(page)).toHaveAccessibleName(/^Pressure/);
  });
});

test.describe('the most used names first', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));
  const premiers = async (page, n) =>
    (await liste(page).getByRole('option').locator('.cm-completionLabel').allTextContents()).slice(
      0,
      n,
    );

  test('ecran. gives begin once, then clear, show and title', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('ecran.');
    await expect(choix(page)).toContainText('begin');
    await presser(page, 'Enter');
    await page.keyboard.type('\necran.');
    await expect(choix(page)).toContainText('clear');
    expect(await premiers(page, 4)).toEqual(['clear', 'show', 'title', 'subtitle']);
  });

  test('Pin. gives OUT and IN', async ({ page }) => {
    await ecrire(page, 'from machine import Pin\n');
    await page.keyboard.type("p = Pin('P0', mode=1)\nx = Pin.");
    await expect(choix(page)).toContainText('OUT');
    expect(await premiers(page, 3)).toEqual(['OUT', 'IN', 'PULL_UP']);
  });
});

test.describe('after a dot, what the API file does not say', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));

  test('asyncio comes with its import, and gives its functions', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('asyn');
    await expect(choix(page)).toHaveAccessibleName(/^asyncio\s?module/);
    await presser(page, 'Enter');
    await expect(code(page)).toContainText('import asyncio');
    await page.keyboard.type('.');
    await expect(liste(page)).toContainText('create_task');
    await page.keyboard.type('run');
    await expect(choix(page)).toHaveAccessibleName(/^run.*tâche principale/);
  });

  test('a file of the project gives its classes, as it is now', async ({ page }) => {
    await ajouterFichier(page, 'robot.py');
    // The tab is marked a little before the editor shows its file: not in the other one.
    await expect(code(page)).toHaveText('');
    await remplir(page, 'class Robot:\n    def avancer(self, vitesse):\n        pass\n');
    await page.getByRole('tab', { name: 'main.py' }).click();
    await expect(code(page)).not.toContainText('class Robot');
    await ecrire(page, 'r = ');
    await page.keyboard.type('Rob');
    await expect(choix(page)).toHaveAccessibleName(/^Robot\s?\(\)\s?robot/);
    await presser(page, 'Enter');
    await expect(code(page)).toContainText('from robot import Robot');
    await page.keyboard.type('\nr.');
    await expect(choix(page)).toContainText('avancer');
    await presser(page, 'Enter');
    await expect(parametres(page).locator('strong')).toHaveText('vitesse');
    // Changed, then back: the new method is there.
    await page.getByRole('tab', { name: 'robot.py' }).click();
    await code(page).press('Control+End');
    await page.keyboard.type('\n    def reculer(self):\n        pass\n');
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'main.py' }).click();
    await code(page).press('Control+End');
    await page.keyboard.type('\nr.rec');
    await expect(choix(page)).toContainText('reculer');
  });

  test('a name that nobody knows: nothing at the dot, then the methods of a text', async ({
    page,
  }) => {
    await ecrire(page, 'def f(nom):\n    ');
    await page.keyboard.type('nom.');
    // Longer than the wait before the list.
    await page.waitForTimeout(400);
    await expect(liste(page)).toHaveCount(0);
    await page.keyboard.type('st');
    await expect(choix(page)).toContainText('startswith');
  });
});

test.describe('the values of a parameter', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));

  test('after a method that the list writes, and its ) is typed over', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('led.on');
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('led.on()');
    await expect(choix(page)).toHaveAccessibleName(/^Led\.RED/);
    // No letter yet, and the student closes the call.
    await page.keyboard.type(')');
    await expect(liste(page)).toHaveCount(0);
    await expect(derniereLigne(page)).toHaveText('led.on()');
    await page.keyboard.press('Enter');
    await page.keyboard.type('ecran.face("ha');
    await expect(choix(page)).toHaveAccessibleName(/^happy.*Content/);
    await presser(page, 'Enter');
    await page.keyboard.type(')');
    await expect(derniereLigne(page)).toHaveText('ecran.face("happy")');
  });

  test('Escape, and the student goes on', async ({ page }) => {
    await ecrire(page, 'x = 1\n');
    await page.keyboard.type('led.on(');
    await expect(choix(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(liste(page)).toHaveCount(0);
    await expect(parametres(page)).toBeVisible();
    await page.keyboard.type('x)');
    await page.keyboard.press('Enter');
    await expect(page.locator('.cm-line').nth(-2)).toHaveText('led.on(x)');
    await expect(derniereLigne(page)).toHaveText(/^\s*$/);
  });

  test('a call on several lines: Enter goes to the next line', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type("ecran.title(\n'a',\ncolor=");
    await expect(choix(page)).toHaveAccessibleName(/^RED/);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText(/^\s*color=RED$/);
    await expect(liste(page)).toHaveCount(0);
    await page.keyboard.press('Enter');
    await page.keyboard.type(')');
    await expect(derniereLigne(page)).toHaveText(/^\s*\)$/);
  });

  test('the page does not jump when the import goes above it', async ({ page }) => {
    await ecrire(page, `${'x = 1\n'.repeat(80)}ecran.title('a', color=`);
    await page.keyboard.press('Control+Space');
    await expect(choix(page)).toHaveAccessibleName(/^RED/);
    const avant = await derniereLigne(page).boundingBox();
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText("ecran.title('a', color=RED");
    await expect
      .poll(async () => Math.abs((await derniereLigne(page).boundingBox()).y - avant.y))
      .toBeLessThan(2);
    await page.keyboard.press('Control+Home');
    await expect(code(page)).toContainText('from steami_screen import RED');
  });
});

const CAPTEURS = `from steami import Buttons, Compass, Gesture, Radio
boutons = Buttons()
boussole = Compass()
geste = Gesture()
radio = Radio()
`;

for (const largeur of [1280, 400]) {
  test.describe(`what the functions give, ${largeur} pixels`, () => {
    test.use({ viewport: { width: largeur, height: 720 } });
    test.beforeEach(async ({ page }) => ouvrir(page));

    test('after == , the values of the other side open by themselves', async ({ page }) => {
      await ecrire(page, CAPTEURS);
      await page.keyboard.type('if geste.read() == ');
      await expect(choix(page)).toHaveAccessibleName(/^Gesture\.LEFT/);
      await expect(bulles(page)).toHaveCount(1);
      const b = await placeDe(liste(page));
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(largeur);
      await presser(page, 'ArrowDown');
      await page.keyboard.press('Enter');
      await expect(derniereLigne(page)).toHaveText('if geste.read() == Gesture.RIGHT');
      await page.keyboard.type(':');
      await page.keyboard.press('Enter');
      await page.keyboard.type('pass');
      await expect(derniereLigne(page)).toHaveText(/^\s+pass$/);
    });

    test('a list kept in a variable has its methods after the dot', async ({ page }) => {
      await ecrire(page, 'noms = []\n');
      await page.keyboard.type('noms.');
      await expect(choix(page)).toHaveAccessibleName(/^append.*fin de la liste/);
      await presser(page, 'Enter');
      await expect(derniereLigne(page)).toHaveText('noms.append()');
      await expect(parametres(page).locator('strong')).toHaveText('value');
    });
  });
}

test.describe('what the functions give', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));

  test('a variable with a gesture; a text takes its quotes', async ({ page }) => {
    await ecrire(page, `${CAPTEURS}g = geste.read()\n`);
    await page.keyboard.type('if led and g != ');
    await expect(choix(page)).toHaveAccessibleName(/^Gesture\.LEFT/);
    await page.keyboard.press('Escape');
    await expect(liste(page)).toHaveCount(0);
    await page.keyboard.type("g:\nif boussole.direction() == 'n");
    await expect(choix(page)).toHaveAccessibleName(/^N.*Nord/);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText(/if boussole\.direction\(\) == 'N'$/);
  });

  test('a variable that starts with an empty text; a comment after the cursor', async ({
    page,
  }) => {
    await ecrire(page, `${CAPTEURS}sens = ''\nsens = boussole.direction()\nif sens == # nord`);
    for (let i = 0; i < '# nord'.length + 1; i += 1) await page.keyboard.press('ArrowLeft');
    await page.keyboard.type(' ');
    await expect(choix(page)).toHaveAccessibleName(/^'N'.*Nord/);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText(/if sens == 'N' # nord$/);
  });

  test('nothing by itself for a number', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('if distance.read() == ');
    // Longer than the wait before the list.
    await page.waitForTimeout(400);
    await expect(bulles(page)).toHaveCount(0);
  });

  test('hover on a variable says what it holds', async ({ page }) => {
    await ecrire(page, 'mesure = 3\nprint(mesure)\n');
    const carte = page.locator('#bulles-code .cm-tooltip-hover');
    const nom = page.locator('.cm-line', { hasText: 'mesure = 3' });
    await nom.hover({ position: { x: 20, y: 8 } });
    await expect(carte).toHaveText(/mesure.*Nombre entier\./);
    await expect(carte.getByRole('button')).toHaveCount(0);
  });

  test('a colour typed whole, perhaps from an unknown import *, is not imported', async ({
    page,
  }) => {
    await remplir(page, `from couleurs import *\n${DEBUT}ecran.title('a',\n    `);
    await code(page).press('Control+End');
    await page.keyboard.type('color=RED');
    await expect(choix(page)).toHaveAccessibleName(/^RED/);
    await presser(page, 'Enter');
    await expect(liste(page)).toHaveCount(0);
    await expect(page.locator('.cm-line').nth(-2)).toHaveText(/color=RED$/);
    await expect(code(page)).not.toContainText('steami_screen');
  });
});

test.describe('the parameters', () => {
  test.beforeEach(async ({ page }) => ouvrir(page));

  test('they come with the call, and follow the commas', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('ecran.tit');
    await expect(choix(page)).toContainText('title');
    await expect(parametres(page)).toHaveCount(0);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('ecran.title()');
    await expect(liste(page)).toHaveCount(0);
    await expect(parametres(page).locator('strong')).toHaveText('text');
    await expect(page.locator('.bulles-annonce')).toHaveText(
      `title(text, color=GRAY), ${TEXTES.codeParametre('text')}`,
    );
    await page.keyboard.type("'a, b', ");
    await expect(parametres(page).locator('strong')).toHaveText('color=GRAY');
    await expect(page.locator('.bulles-annonce')).toHaveText(TEXTES.codeParametre('color'));
    // Above the line that is being written.
    const bulle = await placeDe(parametres(page));
    const ligne = await derniereLigne(page).boundingBox();
    expect(bulle.y + bulle.height).toBeLessThanOrEqual(ligne.y + 1);
  });

  test('never with the list, which comes first', async ({ page }) => {
    await ecrire(page, '');
    await page.keyboard.type('led.off(');
    await expect(parametres(page)).toBeVisible();
    await page.keyboard.type('Led.');
    await expect(choix(page)).toContainText('RED');
    await expect(bulles(page)).toHaveCount(1);
    await presser(page, 'Enter');
    await expect(derniereLigne(page)).toHaveText('led.off(Led.RED');
    await expect(parametres(page)).toBeVisible();
    await expect(bulles(page)).toHaveCount(1);
  });

  test('Escape closes them until the cursor leaves the call', async ({ page }) => {
    await ecrire(page, 'tone(440, 200)');
    await page.keyboard.press('ArrowLeft');
    await expect(parametres(page).locator('strong')).toHaveText('duration_ms=0');
    await page.keyboard.press('Escape');
    await expect(parametres(page)).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(parametres(page)).toHaveCount(0);
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowLeft');
    await expect(parametres(page)).toBeVisible();
  });

  test('they go with the focus', async ({ page }) => {
    await ecrire(page, 'tone(');
    await expect(parametres(page)).toBeVisible();
    await page.getByRole('tab', { name: 'main.py' }).focus();
    await expect(parametres(page)).toBeHidden();
    await code(page).focus();
    await expect(parametres(page)).toBeVisible();
  });
});

test('hover: the signature and the sentence, under the name', async ({ page }) => {
  await ouvrir(page);
  await ecrire(page, 'tone(440)\nx = 1\n');
  const nom = page.locator('.cm-line', { hasText: 'tone(440)' }).getByText('tone', { exact: true });
  await nom.hover();
  const carte = page.locator('#bulles-code .cm-tooltip-hover');
  await expect(carte).toContainText(/tone\(frequency, duration_ms=0\).*fréquence/);
  const dessus = await nom.boundingBox();
  const bulle = await placeDe(carte);
  expect(bulle.y).toBeGreaterThanOrEqual(dessus.y + dessus.height - 1);
  await page.mouse.move(5, 5);
  await expect(carte).toHaveCount(0);
});

test('one bubble at a time', async ({ page }) => {
  await ouvrir(page);
  await ecrire(page, 'tone(440)\n');
  const nom = page.locator('.cm-line', { hasText: 'tone(440)' }).getByText('tone', { exact: true });
  const carte = page.locator('#bulles-code .cm-tooltip-hover');
  await nom.hover();
  await expect(carte).toBeVisible();
  // The list, opened without a change of the program.
  await page.keyboard.press('Control+Space');
  await expect(choix(page)).toBeVisible();
  await expect(bulles(page)).toHaveCount(1);
  await page.keyboard.press('Escape');
  // The parameters: no card comes over them.
  await page.mouse.move(5, 5);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowLeft');
  await expect(parametres(page)).toBeVisible();
  await nom.hover();
  await page.waitForTimeout(600);
  await expect(carte).toHaveCount(0);
  await expect(bulles(page)).toHaveCount(1);
});

test('an example is read only: hover, and no list', async ({ page }) => {
  await page.goto('/?exemple=activites/led-basic-toggle');
  const apercu = page.locator('.apercu .cm-content');
  // The help may come after the code, and nothing says so here: hover again until it is there.
  await expect(async () => {
    await page.mouse.move(5, 5);
    await apercu.getByText('Led', { exact: true }).first().hover();
    const carte = page.locator('#bulles-code .cm-tooltip-hover');
    await expect(carte).toContainText('Led()', { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  // Click a word of the code, not the centre of the preview: a longer example
  // puts its centre under the bottom panel.
  await apercu.getByText('Led', { exact: true }).first().click();
  await page.keyboard.press('Control+Space');
  await page.waitForTimeout(400);
  await expect(liste(page)).toHaveCount(0);
});

test('the code shows what is typed: != is not one sign', async ({ page }) => {
  await ouvrir(page);
  await expect(code(page)).toHaveCSS('font-variant-ligatures', 'none');
});

test('each file has the help, also when it was shown before the help came', async ({ page }) => {
  let laisser;
  const attente = new Promise((resolve) => {
    laisser = resolve;
  });
  await page.route('**/reference/api.json', async (route) => {
    await attente;
    await route.continue();
  });
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await ecrire(page, '');
  await ajouterFichier(page, 'b.py');
  laisser();
  await attendreAide(page);
  await code(page).click();
  await page.keyboard.type('import ran');
  await expect(choix(page)).toHaveText('random');
  // Closed by hand: closed by the blur, it goes late and can take the next list with it.
  await page.keyboard.press('Escape');
  await expect(liste(page)).toHaveCount(0);
  // main.py kept its state, and its undo history.
  await page.getByRole('tab', { name: 'main.py' }).click();
  await expect(liste(page)).toHaveCount(0);
  await code(page).press('Control+End');
  await page.keyboard.type('led.');
  await expect(choix(page)).toContainText('off');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  await expect(code(page)).not.toContainText('led.');
  await page.keyboard.press('Control+z');
  await expect(code(page)).not.toContainText('distance = Distance()');
});

// Redrawn, the code would lose what is being typed.
test('the help comes without redrawing the code', async ({ page }) => {
  let laisser;
  const attente = new Promise((resolve) => {
    laisser = resolve;
  });
  await page.route('**/reference/api.json', async (route) => {
    await attente;
    await route.continue();
  });
  await page.goto('/');
  await ecrire(page, '');
  const numero = await page.locator('.cm-lineNumbers .cm-gutterElement').nth(1).elementHandle();
  const ligne = await page.locator('.cm-line').first().elementHandle();
  laisser();
  await attendreAide(page);
  await page.keyboard.type('import ran');
  await expect(choix(page)).toHaveText('random');
  expect(await numero.evaluate((e) => e.isConnected)).toBe(true);
  expect(await ligne.evaluate((e) => e.isConnected)).toBe(true);
});

// The browser tells CodeMirror about the focus and the selection a little later: the help
// may come in between.
test('the help comes without losing a selection just made', async ({ page }) => {
  let laisser;
  const attente = new Promise((resolve) => {
    laisser = resolve;
  });
  await page.addInitScript(() => {
    for (const type of ['focus', 'selectionchange']) {
      window.addEventListener(type, (e) => window.retenir && e.stopImmediatePropagation(), true);
    }
  });
  await page.route('**/reference/api.json', async (route) => {
    await attente;
    await route.continue();
  });
  await page.goto('/');
  await code(page).evaluate((e) => {
    window.retenir = true;
    e.focus();
    getSelection().selectAllChildren(e);
  });
  laisser();
  await expect(page.locator('#bulles-code')).toBeAttached();
  // Time for the help to be put in, if it did not wait.
  await page.waitForTimeout(100);
  await page.evaluate(() => {
    window.retenir = false;
    document.dispatchEvent(new Event('selectionchange'));
  });
  // CodeMirror reads the selection a little after the event: a key pressed sooner
  // would only delete one letter. It draws the selection once it has it.
  await expect(page.locator('.cm-selectionBackground').first()).toBeAttached();
  await page.keyboard.press('Delete');
  await expect(code(page)).toHaveText('');
  await page.keyboard.type('import ran');
  // Nor does it wait for ever.
  await expect(async () => {
    await page.keyboard.press('Control+Space');
    await expect(choix(page)).toHaveText('random', { timeout: 300 });
  }).toPass({ timeout: 5000 });
});

test('without the API file, the editor works, and tries again later', async ({ page }) => {
  const erreurs = [];
  const avis = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  // Where the configuration blocks the service workers, Playwright writes a warning of its own.
  const dePlaywright = (m) => m.text().includes('blocked by Playwright');
  page.on('console', (m) => m.type() === 'warning' && !dePlaywright(m) && avis.push(m.text()));
  let demandes = 0;
  let coupe = true;
  await page.route('**/reference/api.json', (route) => {
    demandes += 1;
    return coupe ? route.abort() : route.continue();
  });
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await expect.poll(() => avis.length).toBe(1);
  await ecrire(page, '');
  await page.waitForTimeout(300);
  const avant = demandes;
  await page.keyboard.type('distance.');
  await page.waitForTimeout(400);
  await page.keyboard.press('Tab');
  await expect(derniereLigne(page)).toHaveText(/^\s+distance\.$/);
  await expect(bulles(page)).toHaveCount(0);
  expect(demandes).toBe(avant);
  expect(avis).toHaveLength(1);
  expect(erreurs).toEqual([]);
  // Back in the code, with the network.
  coupe = false;
  await page.getByRole('tab', { name: 'main.py' }).focus();
  await code(page).focus();
  await attendreAide(page);
  // WebKit puts the cursor at the start on focus. CodeMirror moves it back, but not when the
  // page was busy for 200 ms.
  await code(page).press('Control+End');
  await page.keyboard.type('\nled.');
  await expect(choix(page)).toContainText('off');
});

test.describe('a narrow screen, with a finger', () => {
  test.use({ viewport: { width: 400, height: 700 }, hasTouch: true, isMobile: true });

  test('everything stays in the screen, and the rows are high enough', async ({ page }) => {
    await ouvrir(page);
    await ecrire(page, 'mesure_de_la_distance = ');
    const dedans = async (cible) => {
      await expect(cible).toBeVisible();
      await expect
        .poll(async () => {
          const b = await cible.boundingBox();
          return b.x >= 0 && b.y >= 0 && b.x + b.width <= 400 && b.y + b.height <= 700;
        })
        .toBe(true);
    };
    await page.keyboard.type('ecran.');
    await dedans(liste(page));
    for (const rangee of await liste(page).getByRole('option').all()) {
      // To a hundredth: Firefox gives 35.99997 for 36, depending on the place of the row.
      const { height } = await rangee.boundingBox();
      expect(Math.round(height * 100) / 100).toBeGreaterThanOrEqual(36);
    }
    await page.keyboard.type('val');
    await expect(choix(page)).toContainText('value');
    await presser(page, 'Enter');
    await dedans(parametres(page));
    // A finger on a value.
    await page.keyboard.type('3, color=');
    await dedans(liste(page));
    await liste(page).getByRole('option', { name: 'GREEN' }).tap();
    await expect(derniereLigne(page)).toContainText('ecran.value(3, color=GREEN)');
    await expect(code(page)).toContainText('from steami_screen import GREEN');
    await expect(code(page)).toBeFocused();
  });
});
