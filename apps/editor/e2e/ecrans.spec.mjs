// The screens common in class: everything fits, and the code and the console
// keep enough lines to work.
import { expect, test } from '@playwright/test';
import { TEXTES } from '../src/textes/fr.mjs';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { encoderPartage } from '../src/projet/partage.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';

const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const champ = (page) => page.locator('.saisie-champ');
const NOM_LONG = 'Station météo du lycée : température, humidité et pression';

const lignesConsole = (page) =>
  page.locator('.console-sortie').evaluate((e) => (e.clientHeight - 16) / 20);
// Without the margin above the first line.
const lignesCode = (page) =>
  page.locator('.cm-scroller').evaluate((e) => (e.clientHeight - 16) / 24);

// One line of header, nothing out of it nor over something else.
async function verifierBandeau(page) {
  const r = await page.locator('.bandeau').evaluate((bandeau) => {
    // The note is inside the button of the name.
    const boites = [...bandeau.querySelectorAll('.marque, button, .etat-carte')].map((e) =>
      e.getBoundingClientRect(),
    );
    const projet = bandeau.querySelector('.projet').getBoundingClientRect();
    const note = bandeau.querySelector('.projet-note').getBoundingClientRect();
    return {
      noteDehors: note.left < projet.left || note.right > projet.right,
      hauteur: bandeau.getBoundingClientRect().height,
      dehors: boites.some((b) => b.left < 0 || b.right > window.innerWidth || b.width === 0),
      melees: boites.slice(1).some((b, i) => b.left < boites[i].right),
      // Every text but the name of the project shows whole.
      coupes: [...bandeau.querySelectorAll('.projet-note, .etat-carte, .projet-actions button')]
        .filter((e) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1)
        .map((e) => e.textContent),
    };
  });
  expect(r.hauteur).toBeLessThanOrEqual(57);
  expect(r).toMatchObject({ noteDehors: false, dehors: false, melees: false, coupes: [] });
}

// Every button can be seen whole, once scrolled to.
async function verifierBoutons(page) {
  for (const b of await page.getByRole('button').all()) {
    await b.scrollIntoViewIfNeeded();
    await expect(b).toBeInViewport({ ratio: 0.99 });
  }
}

// Two messages under the code: the program of the board, and its main.py kept.
async function deuxMessages(page, options) {
  await installerFausseCarte(page, {
    fichiers: { 'main.py': "print('un\\ndeux')" },
    ...options,
  });
  await page.goto('/');
  await page.locator('.cm-content').fill('');
  await bouton(page, TEXTES.envoyer).click();
  await expect(page.locator('.message-carte')).toHaveCount(2);
  await expect(page.locator('.messages-carte')).toContainText('Programme terminé.');
  await expect(page.locator('.conseil')).toBeVisible();
}

for (const [width, height] of [
  [1280, 800],
  [1366, 768],
]) {
  test.describe(`${width}×${height}`, () => {
    test.use({ viewport: { width, height } });

    test('the header holds on one line, whatever the name and the state', async ({ page }) => {
      await installerFausseCarte(page, { version: 'v0.1.0', dureeFlash: 4000 });
      await page.goto('/');
      await expect(page.locator('.projet-note')).toHaveText(TEXTES.enregistreNavigateur);
      await verifierBandeau(page);
      await bouton(page, 'Sans titre').click();
      await page.getByRole('textbox', { name: TEXTES.nomDuProjet }).fill(NOM_LONG);
      await page.keyboard.press('Enter');
      // Cut on the screen only.
      const nom = bouton(page, NOM_LONG);
      await expect(nom).toHaveAttribute('title', TEXTES.renommerProjetTitre(NOM_LONG));
      await verifierBandeau(page);
      expect((await nom.boundingBox()).width).toBeGreaterThan(240);
      // The longest state of the board.
      await bouton(page, 'Essayer').click();
      await page.getByRole('button', { name: /^Installer MicroPython/ }).click();
      await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.televersement);
      await verifierBandeau(page);
    });

    test('two messages: 6 lines of console, 5 of code, every button', async ({ page }) => {
      await deuxMessages(page);
      expect(await lignesConsole(page)).toBeGreaterThanOrEqual(6);
      expect(await lignesCode(page)).toBeGreaterThanOrEqual(5);
      // The help in the empty field shows whole.
      expect(await champ(page).evaluate((e) => e.scrollHeight - e.clientHeight)).toBe(0);
      for (const m of await page.locator('.message-carte').all()) {
        await expect(m).toBeInViewport({ ratio: 0.99 });
      }
      await verifierBoutons(page);
    });

    test('two messages and 6 lines typed: 3 lines of console, 5 of code', async ({ page }) => {
      await deuxMessages(page);
      await champ(page).fill(Array.from({ length: 6 }, (_, i) => `x${i} = 'é'`).join('\n'));
      expect(await lignesConsole(page)).toBeGreaterThanOrEqual(3);
      expect(await lignesCode(page)).toBeGreaterThanOrEqual(5);
      const { clientHeight, scrollHeight } = await champ(page).evaluate((e) => ({
        clientHeight: e.clientHeight,
        scrollHeight: e.scrollHeight,
      }));
      expect(scrollHeight).toBeLessThanOrEqual(clientHeight);
      await verifierBoutons(page);
    });

    test('a console resized keeps the size chosen, as far as the code allows', async ({ page }) => {
      await deuxMessages(page);
      const hauteur = async () => (await page.locator('.console').boundingBox()).height;
      const poignee = page.locator('.poignee-horizontale');
      const tirer = async (dy) => {
        const b = await poignee.boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2, b.y + dy, { steps: 5 });
        await page.mouse.up();
      };
      const avant = await hauteur();
      await tirer(100);
      const petite = await hauteur();
      expect(Math.abs(avant - 100 - petite)).toBeLessThan(5);
      // The field shrinks rather than hide the output or go out of the panel.
      await champ(page).fill('a\nb\nc\nd\ne\nf');
      await expect(champ(page)).toBeInViewport({ ratio: 0.99 });
      await page.reload();
      await expect(page.locator('.console')).toBeVisible();
      expect(Math.abs((await hauteur()) - petite)).toBeLessThan(10);
      await tirer(-600);
      expect(await hauteur()).toBeGreaterThan(avant);
      expect(await lignesCode(page)).toBeGreaterThanOrEqual(5);
    });
  });
}

test('a very low window still shows the code, the console and the field', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await deuxMessages(page);
  await expect(page.locator('.cm-line').first()).toBeInViewport();
  await expect(champ(page)).toBeInViewport({ ratio: 0.9 });
  await verifierBandeau(page);
});

// A project of n files opened by its link, sent to a board that is full.
async function envoiRefuse(page, n) {
  await installerFausseCarte(page, { placeFlash: 5 });
  const fichiers = Array.from({ length: n }, (_, i) => ({
    nom:
      i === 0 ? 'main.py' : i === 5 ? `${'capteur_'.repeat(11)}.py` : `capteur_du_bureau_${i}.py`,
    contenu: `x = ${i}  # comment`,
  }));
  await page.goto(`/#${await encoderPartage({ nom: 'Classe', fichiers })}`);
  const onglets = page.locator('.onglet-code');
  await expect(onglets).toHaveCount(n);
  await bouton(page, TEXTES.envoyer).click();
  await expect(page.locator('.message-carte-erreur')).toContainText(
    'mémoire de la carte est pleine',
  );
  return onglets;
}

// Whole, or two lines of it at least: 33 px, and the margin above.
async function verifierMessage(page) {
  const vu = await page.locator('.message-carte-erreur').evaluate((e) => {
    const zone = e.closest('.messages-carte').getBoundingClientRect();
    const panneau = e.closest('.editeur').getBoundingClientRect();
    const m = e.getBoundingClientRect();
    const haut = Math.max(m.top, zone.top, panneau.top);
    const bas = Math.min(m.bottom, zone.bottom, panneau.bottom, window.innerHeight);
    return { visible: bas - haut, attendu: Math.min(m.height, 49) };
  });
  expect(vu.visible).toBeGreaterThanOrEqual(vu.attendu - 0.5);
}

async function consoleAuPlusHaut(page) {
  const b = await page.locator('.poignee-horizontale').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y - 600, { steps: 5 });
  await page.mouse.up();
}

async function verifierOnglets(page) {
  const r = await page.locator('.onglets-code').evaluate((e) => {
    const zone = e.getBoundingClientRect();
    const actif = e.querySelector('[aria-selected=true]').getBoundingClientRect();
    return {
      hauteur: e.closest('.barre-code').getBoundingClientRect().height,
      cache: Math.max(zone.left - actif.left, actif.right - zone.right),
    };
  });
  expect(r.hauteur).toBeLessThanOrEqual(60);
  expect(r.cache).toBeLessThanOrEqual(1);
  for (const nom of ['Essayer', 'Arrêter', TEXTES.envoyer]) {
    await expect(bouton(page, nom)).toBeInViewport({ ratio: 0.99 });
  }
}

for (const [width, height] of [
  [1280, 800],
  [1366, 768],
  [1366, 620],
]) {
  for (const n of [7, 15, 50]) {
    test(`${width}×${height}, ${n} files: the message, the buttons and the tab show`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      const onglets = await envoiRefuse(page, n);
      await verifierMessage(page);
      await verifierOnglets(page);
      expect(await lignesCode(page)).toBeGreaterThanOrEqual(height < 700 ? 2 : 5);
      // The long name, from the list of files, then the keyboard, both ways round.
      await page
        .locator('.volet')
        .getByRole('button', { name: /^capteur_capteur/ })
        .first()
        .click();
      await verifierOnglets(page);
      await onglets.nth(5).focus();
      for (const [touche, i] of [
        ['End', n - 1],
        ['ArrowRight', 0],
        ['ArrowLeft', n - 1],
        ['ArrowLeft', n - 2],
        ['Home', 0],
      ]) {
        await page.keyboard.press(touche);
        await expect(onglets.nth(i)).toBeFocused();
        await verifierOnglets(page);
      }
      await consoleAuPlusHaut(page);
      await verifierMessage(page);
      expect(await lignesCode(page)).toBeGreaterThanOrEqual(height < 700 ? 2 : 5);
    });
  }
}

for (const [width, height] of [
  [1280, 800],
  [1366, 768],
  [1280, 620],
  [1366, 620],
]) {
  for (const tailles of [
    { gauche: 18, droite: 60 },
    { gauche: 22, droite: 45 },
  ]) {
    test(`${width}×${height}, a side panel at ${tailles.droite} %: 2 lines of code, the message, the buttons`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(
        ([cle, prefs]) => localStorage.setItem(cle, prefs),
        [CLE_PREFERENCES, JSON.stringify({ version: 1, tailles: { ...tailles, bas: null } })],
      );
      await envoiRefuse(page, 15);
      const verifier = async () => {
        expect(await lignesCode(page)).toBeGreaterThanOrEqual(2);
        await verifierMessage(page);
        for (const nom of ['Essayer', 'Arrêter', TEXTES.envoyer]) {
          await expect(bouton(page, nom)).toBeInViewport({ ratio: 0.99 });
        }
        await expect(champ(page)).toBeInViewport({ ratio: 0.99 });
      };
      await verifier();
      // A letter and "…" (7.8 px each): a cut name does not pass for a whole one.
      const debuts = await page
        .locator('.nom-court-debut')
        .evaluateAll((l) => l.map((e) => e.getBoundingClientRect().width));
      expect(Math.min(...debuts)).toBeGreaterThanOrEqual(15.6);
      await consoleAuPlusHaut(page);
      await verifier();
    });
  }
}

for (const width of [1280, 1366]) {
  test(`${width} px: long names leave their place to the actions of the files`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 768 });
    const surCarte = `${'mesures_'.repeat(11)}12.csv`;
    await installerFausseCarte(page, { fichiers: { [surCarte]: 'a', 'notes.txt': 'b' } });
    const noms = ['main.py', 'capteur_du_bureau_1.py', `${'capteur_'.repeat(11)}.py`];
    const fichiers = noms.map((nom) => ({ nom, contenu: 'x = 1' }));
    await page.goto(`/#${await encoderPartage({ nom: 'Classe', fichiers })}`);
    await expect(page.locator('.fichier')).toHaveCount(3);
    await bouton(page, TEXTES.carteLire).click();
    await expect(page.locator('.fichier-carte')).toHaveCount(2);

    const colonne = page.locator('.colonne-gauche');
    const r = await colonne.evaluate((e) => {
      const bord = e.querySelector('.fichiers').getBoundingClientRect().right;
      return {
        depasse: e.scrollWidth - e.clientWidth,
        dehors: [...e.querySelectorAll('.fichier-action, .fichier-carte-taille')]
          .filter((a) => a.getBoundingClientRect().right > bord + 0.5)
          .map((a) => a.getAttribute('aria-label') ?? a.textContent),
        // On one line: the names are cut, not wrapped.
        hauteurs: [...e.querySelectorAll('.fichier, .fichier-carte-nom')].filter(
          (l) => l.getBoundingClientRect().height > 37,
        ).length,
      };
    });
    expect(r).toEqual({ depasse: 0, dehors: [], hauteurs: 0 });
    // Whole for screen readers and on hover; its end shows, where names differ.
    for (const nom of noms.slice(1)) {
      const b = bouton(colonne, nom);
      await expect(b).toBeVisible();
      await expect(colonne.getByTitle(nom, { exact: true })).toBeVisible();
      const fin = b.locator('.nom-court-fin');
      await expect(fin).toHaveText(nom.slice(-6));
      await expect(fin).toBeInViewport({ ratio: 0.99 });
    }
    await expect(colonne.getByTitle(surCarte, { exact: true })).toBeVisible();
    await expect(colonne.getByRole('listitem').filter({ hasText: surCarte })).toHaveCount(1);
  });
}

test('names of 8 to 14 letters do not run over the actions in a narrow panel', async ({ page }) => {
  // As narrow as a list with a scroll bar at 1280 px, and more.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.addInitScript(
    ([cle, prefs]) => localStorage.setItem(cle, prefs),
    [
      CLE_PREFERENCES,
      JSON.stringify({ version: 1, tailles: { gauche: 18, bas: null, droite: 26 } }),
    ],
  );
  const fichiers = ['main.py', 'cinq.py', 'abcde.py', 'neuf_c.py', 'onze_car.py'].concat([
    'douze_car.py',
    'capteurs.py',
    'treize_car.py',
    'quatorze_c.py',
  ]);
  await page.goto(
    `/#${await encoderPartage({ nom: 'N', fichiers: fichiers.map((nom) => ({ nom, contenu: '' })) })}`,
  );
  await expect(page.locator('.fichier')).toHaveCount(fichiers.length);
  const debordent = await page
    .locator('.fichier-nom')
    .evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent));
  expect(debordent).toEqual([]);
});

// A hidden side panel leaves a margin and a border: the centre does not run
// into the edge of the window, and its last buttons do not touch it.
for (const width of [1280, 1840]) {
  for (const gauche of [true, false]) {
    for (const droite of [true, false]) {
      for (const bas of [true, false]) {
        const nom = `left ${gauche ? 'shown' : 'hidden'}, right ${droite ? 'shown' : 'hidden'}, console ${bas ? 'shown' : 'hidden'}`;
        test(`${width} px, ${nom}: the centre keeps a margin from the edges of the window`, async ({
          page,
        }) => {
          await page.setViewportSize({ width, height: 900 });
          await page.addInitScript(
            ([cle, prefs]) => localStorage.setItem(cle, prefs),
            [CLE_PREFERENCES, JSON.stringify({ version: 1, gauche, droite, bas })],
          );
          await page.goto('/');
          await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
          const centre = await page.locator('#centre').boundingBox();
          const envoyer = await bouton(page, TEXTES.envoyer).boundingBox();
          const bords = [envoyer.x + envoyer.width];
          if (bas) {
            const ctrlD = await page.getByRole('button', { name: 'Ctrl-D' }).boundingBox();
            bords.push(ctrlD.x + ctrlD.width);
          }
          if (!droite) {
            expect(width - (centre.x + centre.width)).toBeGreaterThanOrEqual(16);
            for (const bord of bords) expect(width - bord).toBeGreaterThanOrEqual(16 + 8);
          }
          if (!gauche) expect(centre.x).toBeGreaterThanOrEqual(16);
          // The border of the centre marks the limit, as the edge of a panel.
          const style = await page.locator('#centre > div').evaluate((e) => {
            const { borderLeftWidth, borderRightWidth } = getComputedStyle(e);
            return { borderLeftWidth, borderRightWidth };
          });
          expect(style.borderLeftWidth).toBe(gauche ? '0px' : '1px');
          expect(style.borderRightWidth).toBe(droite ? '0px' : '1px');
        });
      }
    }
  }
}
