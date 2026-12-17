import { expect, test } from '@playwright/test';

const BOUTON_GAUCHE = 'Afficher ou masquer le panneau de gauche';
const BOUTON_BAS = 'Afficher ou masquer la console';
const BOUTON_DROITE = 'Afficher ou masquer le panneau de droite';
const LECTURE_SEULE = /lecture seule/;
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
  await page.getByRole('button', { name: '+ Fichier' }).click();
  await page.getByRole('textbox', { name: 'Nom du fichier' }).fill(nom);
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

    await page.getByRole('button', { name: 'Supprimer capteurs.py' }).click();
    const dialogue = page.getByRole('dialog');
    await expect(dialogue).toContainText('Supprimer capteurs.py ?');
    await dialogue.getByRole('button', { name: 'Annuler' }).click();
    await expect(onglet).toBeVisible();

    await page.getByRole('button', { name: 'Supprimer capteurs.py' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Supprimer' }).click();
    await expect(onglet).toHaveCount(0);
    await expect(page.getByRole('tab', { name: 'main.py' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  test('a file can be renamed, and main.py cannot', async ({ page }) => {
    await ajouterFichier(page, 'a.py');
    await page.getByRole('button', { name: 'Renommer a.py' }).click();
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    await champ.fill('b.py');
    await champ.press('Enter');
    await expect(page.getByRole('tab', { name: 'b.py' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tab', { name: 'a.py' })).toHaveCount(0);

    await expect(page.getByRole('button', { name: 'Renommer main.py' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Supprimer main.py' })).toBeDisabled();
  });

  test('an invalid or duplicate name shows its error under the field', async ({ page }) => {
    await page.getByRole('button', { name: '+ Fichier' }).click();
    const champ = page.getByRole('textbox', { name: 'Nom du fichier' });
    await champ.fill('mon fichier.py');
    await champ.press('Enter');
    await expect(page.getByRole('alert')).toContainText('Nom de fichier invalide');
    await champ.fill('MAIN.py');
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
    await page.getByRole('button', { name: BOUTON_DROITE }).click();
    await page.getByRole('button', { name: BOUTON_DROITE }).click();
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

  test('Ctrl+B, Ctrl+J and Ctrl+Alt+B work with the focus in the editor', async ({ page }) => {
    await code(page).click();
    await page.keyboard.type('x');
    for (const [touche, nom] of [
      ['Control+b', BOUTON_GAUCHE],
      ['Control+j', BOUTON_BAS],
      ['Control+Alt+b', BOUTON_DROITE],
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
});

test('a second page is read-only: typing changes nothing', async ({ context }) => {
  const premiere = await context.newPage();
  await premiere.goto('/');
  await attendreEditeur(premiere);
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
  await expect(seconde.getByRole('button', { name: '+ Fichier' })).toBeDisabled();
  await expect(seconde.getByRole('button', { name: 'Renommer main.py' })).toBeDisabled();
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

  await premiere.close({ runBeforeUnload: true });
  await expect(seconde.getByText(LECTURE_SEULE)).toHaveCount(0);
  await expect(code(seconde)).toHaveAttribute('contenteditable', 'true');
  await code(seconde).click();
  await seconde.keyboard.type('!');
  await expect(code(seconde)).toHaveText('suivi = 1!');
});
