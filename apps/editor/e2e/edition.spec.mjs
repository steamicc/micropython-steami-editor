import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { agirFichier } from './menuFichiers.mjs';
import { fermerOnglet, permettreCopie, saisir, texteColle } from './navigateurs.mjs';

const BOUTON_GAUCHE = 'Afficher ou masquer le panneau de gauche';
const BOUTON_BAS = 'Afficher ou masquer le panneau du bas';
const LECTURE_SEULE = TEXTES.projetOuvertAilleurs;
const ENREGISTRE = 'Enregistré dans ce navigateur seulement';

function code(page) {
  return page.locator('.cm-content');
}

// The app mounts after the load event, and the project after that: a key
// pressed sooner would be lost.
async function attendreEditeur(page) {
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
  await expect(code(page)).toBeVisible();
}

async function remplacer(page, texte) {
  await code(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(texte);
}

async function ajouterFichier(page, nom) {
  await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
  await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), nom);
  await page.getByRole('textbox', { name: 'Nom du fichier' }).press('Enter');
}

test.describe('one page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await attendreEditeur(page);
  });

  test('the starter program is shown in main.py', async ({ page }) => {
    await expect(code(page)).toContainText('from steami import Screen');
    await expect(page.getByRole('tab', { name: 'main.py' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('typed text survives a reload that comes before the 800 ms delay', async ({ page }) => {
    await remplacer(page, 'print(1)');
    await expect(code(page)).toHaveText('print(1)');
    await page.reload();
    await attendreEditeur(page);
    await expect(code(page)).toHaveText('print(1)');
  });

  test('emoji and the degree sign are kept after a reload', async ({ page }) => {
    await remplacer(page, "print('Il fait 21.5 °C 🌡️ café')");
    await expect(code(page)).toContainText('21.5 °C');
    await page.reload();
    await attendreEditeur(page);
    await expect(code(page)).toContainText("print('Il fait 21.5 °C 🌡️ café')");
  });

  test('a new file gets a tab, and deleting it asks for a confirmation', async ({ page }) => {
    await ajouterFichier(page, 'capteurs.py');
    const onglet = page.getByRole('tab', { name: 'capteurs.py' });
    await expect(onglet).toBeVisible();
    await expect(onglet).toHaveAttribute('aria-selected', 'true');

    await agirFichier(page, 'supprimer', 'capteurs.py');
    const dialogue = page.getByRole('dialog');
    await expect(dialogue).toContainText('Supprimer capteurs.py ?');
    await dialogue.getByRole('button', { name: 'Annuler' }).click();
    await expect(onglet).toBeVisible();

    await agirFichier(page, 'supprimer', 'capteurs.py');
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await expect(onglet).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'main.py' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('a data file: accepted, without the colours of Python', async ({ page }) => {
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    const couleurs = page.locator('.cm-line span[class]');
    await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
    await saisir(champ, 'projet.json');
    await champ.press('Enter');
    await expect(page.getByRole('dialog')).toContainText(TEXTES.erreurNomReserve);
    // The board runs boot.py at every start: never a file of the project.
    await saisir(champ, 'Boot.py');
    await champ.press('Enter');
    await expect(page.getByRole('dialog')).toContainText(TEXTES.erreurNomDemarrage);
    await saisir(champ, 'mesures.csv');
    await champ.press('Enter');
    await expect(page.getByRole('tab', { name: 'mesures.csv' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await page.locator('.cm-content').fill('import 12 "a"');
    await expect(couleurs).toHaveCount(0);
    let ancien = 'mesures.csv';
    for (const [nom, colore] of [
      ['mesures.py', true],
      ['mesures.txt', false],
    ]) {
      await agirFichier(page, 'renommer', ancien);
      ancien = nom;
      await saisir(champ, nom);
      await champ.press('Enter');
      await expect(page.getByRole('tab', { name: nom })).toBeVisible();
      if (colore) await expect(couleurs).not.toHaveCount(0);
      else await expect(couleurs).toHaveCount(0);
    }
  });

  test('a file can be renamed, and main.py cannot', async ({ page }) => {
    await ajouterFichier(page, 'a.py');
    await agirFichier(page, 'renommer', 'a.py');
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    await saisir(champ, 'b.py');
    await champ.press('Enter');
    await expect(page.getByRole('tab', { name: 'b.py' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'a.py' })).toHaveCount(0);

    await expect(page.getByRole('button', { name: TEXTES.actionsFichier('b.py') })).toBeVisible();
    await expect(page.getByRole('button', { name: TEXTES.actionsFichier('main.py') })).toHaveCount(
      0,
    );
  });

  test('an invalid or duplicate name shows its error under the field', async ({ page }) => {
    await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    await saisir(champ, 'mon fichier.py');
    await champ.press('Enter');
    await expect(page.getByRole('alert')).toContainText('Nom de fichier invalide');
    await saisir(champ, 'MAIN.py');
    await champ.press('Enter');
    await expect(page.getByRole('alert')).toContainText('Un fichier porte déjà ce nom');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('the arrow keys move between the file tabs', async ({ page }) => {
    await ajouterFichier(page, 'capteurs.py');
    const main = page.getByRole('tab', { name: 'main.py' });
    const capteurs = page.getByRole('tab', { name: 'capteurs.py' });
    await main.click();
    await main.press('ArrowRight');
    await expect(capteurs).toHaveAttribute('aria-selected', 'true');
    await expect(capteurs).toBeFocused();
    await capteurs.press('ArrowRight');
    await expect(main).toBeFocused();
    await main.press('ArrowLeft');
    await expect(capteurs).toBeFocused();
  });

  test('each file keeps its own text and its own undo history', async ({ page }) => {
    await remplacer(page, 'x = 1');
    await ajouterFichier(page, 'capteurs.py');
    await code(page).click();
    await page.keyboard.type('y = 2');
    await page.keyboard.press('Control+z');
    await expect(code(page)).toHaveText('');

    await page.getByRole('tab', { name: 'main.py' }).click();
    await expect(code(page)).toHaveText('x = 1');
    await code(page).click();
    await page.keyboard.press('Control+z');
    await expect(code(page)).toContainText('from steami import Screen');
  });

  test('Tab indents with four spaces', async ({ page }) => {
    await remplacer(page, 'a = 1');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await page.keyboard.type('pass');
    const lignes = await page.locator('.cm-line').allTextContents();
    expect(lignes.at(-1).replace(/\s/g, ' ')).toBe('    pass');
  });

  test('text and Ctrl+Z survive hiding and showing the side and bottom panels', async ({
    page,
  }) => {
    await remplacer(page, 'abc');
    await page.keyboard.type('def');
    await page.getByRole('button', { name: BOUTON_GAUCHE }).click();
    await expect(page.getByRole('button', { name: BOUTON_GAUCHE })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await page.getByRole('button', { name: BOUTON_GAUCHE }).click();
    await page.getByRole('button', { name: BOUTON_BAS }).click();
    await page.getByRole('button', { name: BOUTON_BAS }).click();
    await expect(code(page)).toHaveText('abcdef');

    await code(page).click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('!');
    await expect(code(page)).toHaveText('abcdef!');
    await page.keyboard.press('Control+z');
    await expect(code(page)).toHaveText('abcdef');
    await page.keyboard.press('Control+z');
    await expect(code(page)).toContainText('from steami import Screen');
  });

  test('the file chosen survives hiding the left panel', async ({ page }) => {
    await ajouterFichier(page, 'capteurs.py');
    await page.getByRole('button', { name: BOUTON_GAUCHE }).click();
    await page.getByRole('button', { name: BOUTON_GAUCHE }).click();
    await expect(page.getByRole('tab', { name: 'capteurs.py' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('Ctrl+B and Ctrl+J work with the focus in the editor', async ({ page }) => {
    await code(page).click();
    await page.keyboard.type('x');
    for (const [touche, nom] of [
      ['Control+b', BOUTON_GAUCHE],
      ['Control+j', BOUTON_BAS],
    ]) {
      const bouton = page.getByRole('button', { name: nom });
      await page.keyboard.press(touche);
      await expect(bouton).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press(touche);
      await expect(bouton).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(code(page)).toContainText('x');
    await expect(code(page)).toBeVisible();
  });

  test('Escape then Tab leaves the code, and the way out is announced', async ({ page }) => {
    await code(page).click();
    await expect(code(page)).toHaveAttribute('aria-describedby', 'code-aide');
    await expect(page.locator('#code-aide')).toHaveText(TEXTES.aideSortieCode('Ctrl+M'));
    await expect(code(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    await expect(code(page)).not.toBeFocused();
  });

  test('deleting a file with the keyboard keeps the shortcuts working', async ({ page }) => {
    await ajouterFichier(page, 'capteurs.py');
    // After an add, the focus is in the editor.
    await expect(code(page)).toBeFocused();
    const menu = page.getByRole('button', { name: TEXTES.actionsFichier('capteurs.py') });
    const entree = (cle) => page.getByRole('menuitem', { name: `${TEXTES[cle]} capteurs.py` });
    await menu.focus();
    await page.keyboard.press('Enter');
    await expect(entree('renommer')).toBeFocused();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(entree('renommer')).toBeHidden();
    await expect(menu).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(entree('renommer')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(entree('supprimer')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(entree('renommer')).toBeFocused();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).press('Enter');
    await expect(page.getByRole('tab', { name: 'capteurs.py' })).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'main.py' })).toBeFocused();
    await page.keyboard.press('Control+b');
    await expect(page.getByRole('button', { name: BOUTON_GAUCHE })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  test('the menu of a file: a second click or a click beside closes it', async ({ page }) => {
    await ajouterFichier(page, 'capteurs.py');
    const menu = page.getByRole('button', { name: TEXTES.actionsFichier('capteurs.py') });
    const entrees = page.getByRole('menuitem');
    await menu.click();
    await expect(entrees).toHaveText([TEXTES.renommer, TEXTES.supprimer]);
    await menu.click();
    await expect(entrees).toHaveCount(0);
    await menu.click();
    await expect(entrees).toHaveCount(2);
    await code(page).click();
    await expect(entrees).toHaveCount(0);

    // Dialog cancelled: the focus comes back to the button.
    await agirFichier(page, 'renommer', 'capteurs.py');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(menu).toBeFocused();
  });

  test('the menu of a file opens upwards at the bottom of the window', async ({ page }) => {
    // With the section of the board, which a browser without WebUSB does not show, the
    // panel is high enough to scroll.
    await installerFausseCarte(page);
    await page.reload();
    await attendreEditeur(page);
    await ajouterFichier(page, 'capteurs.py');
    const menu = page.getByRole('button', { name: TEXTES.actionsFichier('capteurs.py') });
    const b = await menu.boundingBox();
    await page.setViewportSize({ width: 1280, height: Math.ceil(b.y + b.height + 20) });
    await menu.click();
    const liste = page.getByRole('menu');
    await expect(liste).toBeInViewport({ ratio: 1 });
    const m = await liste.boundingBox();
    expect(m.y + m.height).toBeLessThanOrEqual((await menu.boundingBox()).y);

    // The row moves: the menu does not stay behind.
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await page.getByRole('button', { name: 'capteurs.py', exact: true }).hover();
    await page.mouse.wheel(0, 40);
    await expect(liste).toBeHidden();
    await expect(menu).toBeFocused();
  });

  test('a refused name keeps the dialog open', async ({ page }) => {
    await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    await saisir(champ, '1mauvais.py');
    await champ.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('alert')).toBeVisible();
  });

  test('a renamed file keeps its undo history, a deleted one does not', async ({ page }) => {
    await ajouterFichier(page, 'a.py');
    await page.keyboard.type('un');
    await agirFichier(page, 'renommer', 'a.py');
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    await saisir(champ, 'b.py');
    await champ.press('Enter');
    await expect(code(page)).toHaveText('un');
    await page.keyboard.press('Control+z');
    await expect(code(page)).toHaveText('');

    await agirFichier(page, 'supprimer', 'b.py');
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByRole('tab', { name: 'main.py' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await ajouterFichier(page, 'b.py');
    await page.keyboard.press('Control+z');
    await expect(code(page)).toHaveText('');
  });

  test('a rename is used once: a recreated file does not take its history', async ({ page }) => {
    await ajouterFichier(page, 'a.py');
    await page.keyboard.type('un');
    await agirFichier(page, 'renommer', 'a.py');
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    await saisir(champ, 'b.py');
    await champ.press('Enter');
    await page.keyboard.press('Control+z');
    await expect(code(page)).toHaveText('');
    await ajouterFichier(page, 'a.py');
    await page.getByRole('tab', { name: 'b.py' }).click();
    await code(page).click();
    await page.keyboard.press('Control+Shift+z');
    await expect(code(page)).toHaveText('un');
  });

  test('the exit hint takes no room when it appears', async ({ page }) => {
    const avant = await page.locator('.code').boundingBox();
    await code(page).click();
    // Only for who may be caught: after Tab.
    await expect(page.locator('#code-aide')).toBeHidden();
    await page.keyboard.press('Tab');
    await expect(page.locator('#code-aide')).toBeVisible();
    const apres = await page.locator('.code').boundingBox();
    expect(apres.height).toBe(avant.height);
  });

  test('the line numbers are dark enough to read', async ({ page }) => {
    const couleur = await page
      .locator('.cm-lineNumbers .cm-gutterElement')
      .nth(1)
      .evaluate((e) => getComputedStyle(e).color);
    expect(couleur).toBe('rgb(107, 114, 128)');
  });

  test('a conflict makes the code read-only', async ({ page }) => {
    // Another writer is ahead of this page: its next save finds a newer project.
    await page.evaluate(
      () =>
        new Promise((resoudre, rejeter) => {
          const ouverture = indexedDB.open('steami-editeur', 1);
          ouverture.onerror = () => rejeter(ouverture.error);
          ouverture.onsuccess = () => {
            const base = ouverture.result;
            const tx = base.transaction('projets', 'readwrite');
            const magasin = tx.objectStore('projets');
            const lecture = magasin.getAll();
            lecture.onsuccess = () => {
              for (const p of lecture.result)
                magasin.put({ ...p, modifieLe: p.modifieLe + 1_000_000 });
            };
            tx.oncomplete = () => {
              base.close();
              resoudre();
            };
            tx.onerror = () => rejeter(tx.error);
          };
        }),
    );
    await code(page).click();
    await page.keyboard.type('perdu');
    await expect(page.getByRole('alert')).toContainText('modifié ailleurs');
    await expect(code(page)).toHaveAttribute('contenteditable', 'false');
    const texte = await code(page).textContent();
    await page.keyboard.type('plus rien');
    await expect(code(page)).toHaveText(texte);
    await expect(page.getByRole('button', { name: TEXTES.ajouterFichier })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Recharger le projet' })).toBeVisible();
    // The way out of the conflict cannot be closed away.
    await expect(
      page.getByRole('alert').getByRole('button', { name: TEXTES.fermerMessage }),
    ).toHaveCount(0);
  });
});

test.describe('back in the code, on a page that is busy just then', () => {
  const PROGRAMME = Array.from({ length: 300 }, (_, i) => `x${i} = ${i}`).join('\n');

  // The focus that comes with the keyboard, then a page that does nothing else for a while.
  async function revenir(page) {
    await page.evaluate(() => {
      const zone = document.querySelector('.cm-content');
      const occuper = () => {
        const fin = performance.now() + 300;
        while (performance.now() < fin);
      };
      zone.addEventListener('focus', occuper, { once: true });
    });
    const onglet = page.getByRole('tab', { name: 'main.py' });
    await onglet.focus();
    await expect(onglet).toBeFocused();
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press('Tab');
      if (await code(page).evaluate((e) => e === document.activeElement)) break;
    }
    await expect(code(page)).toBeFocused();
    // After what CodeMirror does in its turn.
    await page.waitForTimeout(300);
  }

  // CodeMirror scrolls to the cursor at the next frame, perhaps after the test: once more then.
  async function allerEnHaut(page) {
    await expect(async () => {
      await page.locator('.cm-scroller').evaluate((e) => e.scrollTo(0, 0));
      await expect(page.locator('.cm-line').first()).toHaveText('x0 = 0', { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
  }

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await attendreEditeur(page);
    // As remplir() does, for a text too long to be shown whole.
    await expect(async () => {
      await code(page).fill(PROGRAMME);
      await expect(page.locator('.cm-line').last()).toHaveText('x299 = 299', { timeout: 1000 });
    }).toPass({ timeout: 10_000 });
  });

  test('the cursor is where it was', async ({ page }) => {
    await code(page).press('Control+End');
    await revenir(page);
    await page.keyboard.type('0');
    await expect(page.locator('.cm-line').last()).toHaveText('x299 = 2990');
  });

  test('also when its line is out of the view', async ({ page }) => {
    await code(page).press('Control+End');
    await allerEnHaut(page);
    await revenir(page);
    await page.keyboard.type('0');
    await expect(page.locator('.cm-line').last()).toHaveText('x299 = 2990');
  });

  test('what was selected still is, and a click still chooses its place', async ({ page }) => {
    await code(page).press('Control+End');
    await page.keyboard.press('Shift+Home');
    await revenir(page);
    await page.keyboard.type('y');
    await expect(page.locator('.cm-line').last()).toHaveText('y');
    await allerEnHaut(page);
    await page.getByRole('tab', { name: 'main.py' }).focus();
    const ligne = page.locator('.cm-line', { hasText: /^x2 = 2$/ });
    const { width, height } = await ligne.boundingBox();
    await ligne.click({ position: { x: width - 5, y: height / 2 } });
    await page.keyboard.type('0');
    await expect(page.locator('.cm-line').nth(2)).toHaveText('x2 = 20');
  });
});

test('a second page is read-only: typing changes nothing', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await attendreEditeur(premiere);
  await ajouterFichier(premiere, 'a.py');
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);

  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();
  await expect(seconde.getByRole('tab', { name: 'main.py' })).toBeVisible();
  const avant = await code(seconde).textContent();
  await code(seconde).click({ force: true });
  await seconde.keyboard.type('zzz');
  await expect(code(seconde)).toHaveText(avant);
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'false');
  await expect(seconde.locator('#code-aide')).toHaveText(TEXTES.aideCodeLectureSeule);
  // Still reachable with the keyboard, to read and select the code.
  await expect(code(seconde)).toHaveAttribute('tabindex', '0');
  await expect(seconde.getByRole('button', { name: TEXTES.ajouterFichier })).toBeDisabled();
  const menu = seconde.getByRole('button', { name: TEXTES.actionsFichier('a.py') });
  await expect(menu).toBeDisabled();
  await menu.click({ force: true });
  await expect(seconde.getByRole('menuitem')).toHaveCount(0);
});

test('the read-only notice shows alone, and closing it keeps the page read-only', async ({
  context,
}) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await attendreEditeur(premiere);
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);
  const seconde = await context.newPage();
  await seconde.goto('/');
  const notice = seconde.locator('.lecture-seule');
  await expect(notice).toContainText(LECTURE_SEULE);
  await expect(seconde.locator('.conseil')).toHaveCount(0);
  await notice.getByRole('button', { name: TEXTES.fermerMessage }).click();
  await expect(seconde.getByText(LECTURE_SEULE)).toHaveCount(0);
  // The next message shows; the code stays read-only.
  await expect(seconde.locator('.conseil')).toBeVisible();
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'false');
});

test('a tab opened on #preparer leaves the project to the editor tabs', async ({ context }) => {
  const preparer = await context.newPage();
  await preparer.goto('/#preparer');
  await expect(preparer.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
  const editeur = await context.newPage();
  await editeur.goto('/');
  await attendreEditeur(editeur);
  await expect(editeur.locator('header')).toContainText(ENREGISTRE);
  await expect(editeur.getByText(LECTURE_SEULE)).toHaveCount(0);
  await expect(code(editeur)).toHaveAttribute('contenteditable', 'true');
  // Back to the editor, the #preparer tab opens the project, held by the other.
  await preparer.goto('/');
  await expect(preparer.locator('.lecture-seule')).toContainText(LECTURE_SEULE);
});

test('a read-only page shows what the holder types, then becomes editable', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await attendreEditeur(premiere);
  await expect(premiere.locator('header')).toContainText(ENREGISTRE);
  const seconde = await context.newPage();
  await seconde.goto('/');
  await expect(seconde.getByText(LECTURE_SEULE)).toBeVisible();

  await remplacer(premiere, 'suivi = 1');
  await expect(seconde.locator('.cm-content')).toHaveText('suivi = 1');

  await fermerOnglet(premiere);
  await expect(seconde.getByText(LECTURE_SEULE)).toHaveCount(0);
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'true');
  await code(seconde).click();
  await seconde.keyboard.type('!');
  await expect(code(seconde)).toHaveText('suivi = 1!');
});

// Cookies blocked in the settings of the browser: what Chromium then refuses.
test('the browser refuses every storage: the page opens, and says that nothing is kept', async ({
  context,
  page,
}) => {
  await permettreCopie(context);
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.addInitScript(() => {
    const refuser = () => {
      throw new DOMException('Access is denied for this document.', 'SecurityError');
    };
    for (const nom of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, nom, { configurable: true, get: refuser });
    }
    IDBFactory.prototype.open = refuser;
    if (window.LockManager) {
      LockManager.prototype.request = () =>
        Promise.reject(new DOMException('denied', 'SecurityError'));
    }
  });
  await page.goto('/');
  await expect(page.getByText(TEXTES.erreurStockage)).toBeVisible();
  await code(page).fill('print(1)');
  await expect(code(page)).toHaveText('print(1)');
  await page.getByRole('button', { name: 'Partager le lien' }).click();
  // The link is the way to keep the program: it is copied all the same.
  await expect(async () => expect(await texteColle(context)).toContain('/#projet=')).toPass();
  expect(erreurs).toEqual([]);
});
