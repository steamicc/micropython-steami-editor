// The « Référence » tab: find a function, read about it, insert it in the code.
import { expect, test } from '@playwright/test';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { FICHES } from '../src/reference/phrases.mjs';
import { attendreAide, repondrePendantSaisie, saisir, remplir } from './navigateurs.mjs';
import { PROGRAMME_DEPART, TEXTES } from '../src/textes/fr.mjs';

const ADRESSE_API = '**/reference/api.json';
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const volet = (page) => page.getByRole('tabpanel', { name: TEXTES.ongletReference });
const champ = (page) => page.getByRole('searchbox', { name: TEXTES.referenceChercher });
const rangee = (page, name) => volet(page).getByRole('listitem').getByRole('button', { name });
const titre = (page, name) => volet(page).getByRole('heading', { level: 2, name, exact: true });
const inserer = (page, nom, fiche) =>
  volet(page).getByRole('button', {
    name: TEXTES.referenceInsererNom(nom, fiche),
    exact: true,
  });
const avis = (page) => page.locator('.avis');
const code = (page) => page.locator('.cm-content');
const texte = (page) =>
  code(page).evaluate((el) =>
    [...el.querySelectorAll('.cm-line')].map((l) => l.textContent).join('\n'),
  );
const SIMPLE = 'from steami import Screen\n\necran = Screen()\n\nwhile True:\n    ecran.show()\n';

async function ouvrir(page, programme = null) {
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  if (programme !== null) {
    await remplir(page, programme);
    await code(page).press('Control+End');
  }
}
async function ouvrirFiche(page, name) {
  await onglet(page, TEXTES.ongletReference).click();
  await volet(page).locator('.reference-rangee-nom').getByText(name, { exact: true }).click();
  await expect(titre(page, name)).toBeFocused();
}

test('the list has every card, in its group, and marks those of the old boards', async ({
  page,
}) => {
  await ouvrir(page);
  await onglet(page, TEXTES.ongletReference).click();
  const groupes = [...new Set(FICHES.map((f) => f.groupe))];
  await expect(volet(page).getByRole('heading', { level: 2 })).toHaveText(groupes);
  await expect(volet(page).locator('.reference-rangee-nom')).toHaveText(FICHES.map((f) => f.nom));
  await expect(volet(page).getByText(TEXTES.referenceAnciennes)).toHaveCount(
    FICHES.filter((f) => f.anciennes).length,
  );
  await rangee(page, /^Lumière/).click();
  await expect(volet(page)).toContainText(TEXTES.referenceAbsent);
});

test('a card: signatures, more about it, the other functions, the wiki; then back', async ({
  page,
}) => {
  await ouvrir(page);
  await onglet(page, TEXTES.ongletReference).click();
  const ligne = rangee(page, 'Microphone');
  await ligne.scrollIntoViewIfNeeded();
  const liste = volet(page).locator('.exemples-groupes');
  const avant = await liste.evaluate((el) => el.scrollTop);
  await ligne.click();
  await expect(titre(page, 'Microphone')).toBeFocused();
  await expect(volet(page).getByText('is_loud(threshold_db=70)', { exact: true })).toBeVisible();
  await expect(volet(page)).not.toContainText(TEXTES.referenceAbsent);
  // Folded, and only where there is more to say.
  const fiche = FICHES.find((f) => f.id === 'micro');
  const detail = fiche.fonctions.find((f) => f.nom === 'read').detail;
  await expect(volet(page).getByText(detail)).toBeHidden();
  await volet(page).locator('summary', { hasText: ': read' }).click();
  await expect(volet(page).getByText(detail)).toBeVisible();
  await expect(volet(page).locator('[data-fonction="micro/is_loud"] summary')).toHaveCount(0);
  await expect(inserer(page, 'set_window', 'Microphone')).toBeHidden();
  await volet(page).getByText(TEXTES.referenceAutres, { exact: true }).click();
  await expect(inserer(page, 'set_window', 'Microphone')).toBeVisible();
  const lien = volet(page).getByRole('link', {
    name: `${fiche.titrePage} ${TEXTES.nouvelOnglet}`,
    exact: true,
  });
  await expect(lien).toHaveAttribute('href', fiche.page);
  await expect(lien).toHaveAttribute('target', '_blank');
  await expect(lien).toHaveAttribute('rel', 'noopener noreferrer');
  await volet(page).getByRole('button', { name: TEXTES.referenceRetour }).click();
  await expect(ligne).toBeFocused();
  expect(await liste.evaluate((el) => el.scrollTop)).toBe(avant);
});

test('a search: counted, insertable, kept with the card when the tab changes', async ({ page }) => {
  await ouvrir(page, SIMPLE);
  await onglet(page, TEXTES.ongletReference).click();
  await champ(page).fill('objet proche');
  await expect(volet(page).getByRole('status')).toHaveText(/^\d+ résultats?$/);
  await expect(inserer(page, 'is_near', 'Proximité')).toBeVisible();
  // A function that the card keeps folded.
  await champ(page).fill('rssi');
  await volet(page).getByRole('button', { name: 'Radio : rssi' }).click();
  await expect(volet(page).locator('[data-fonction="radio/rssi"]')).toBeFocused();
  await expect(inserer(page, 'rssi', 'Radio')).toBeInViewport();
  await onglet(page, TEXTES.ongletFichiers).click();
  await onglet(page, TEXTES.ongletReference).click();
  await expect(titre(page, 'Radio')).toBeVisible();
  await volet(page).getByRole('button', { name: TEXTES.referenceRetourRecherche }).click();
  await expect(champ(page)).toHaveValue('rssi');
  await expect(volet(page).getByRole('button', { name: 'Radio : rssi' })).toBeFocused();
  await champ(page).fill('girafe');
  await expect(volet(page).getByRole('status')).toHaveText(TEXTES.referenceTrouves(0));
  await expect(volet(page)).toContainText(TEXTES.referenceAucun('girafe'));
});

test('the help comes during the typing: the text is kept', async ({ page }) => {
  await repondrePendantSaisie(page, '/reference/api.json');
  await page.goto('/');
  await onglet(page, TEXTES.ongletReference).click();
  await expect(volet(page).getByRole('status')).toHaveText(TEXTES.referenceChargement);
  await champ(page).fill('introuvable');
  await expect(volet(page).getByRole('status')).toHaveText(TEXTES.referenceTrouves(0));
  await expect(champ(page)).toHaveValue('introuvable');
});

test('« Insérer » adds what is missing, says it, and « Annuler » takes it all back', async ({
  page,
}) => {
  await ouvrir(page, SIMPLE);
  await page.keyboard.type('    # fin');
  await ouvrirFiche(page, 'Distance');
  await inserer(page, 'read', 'Distance').click();
  const attendu =
    'from steami import Screen, Distance\n\necran = Screen()\ndistance = Distance()\n\nwhile True:\n    ecran.show()\n    # fin\n    mesure = distance.read()';
  await expect.poll(() => texte(page)).toBe(attendu);
  await expect(avis(page)).toContainText(
    'Ajouté aussi : l’import de Distance et la ligne « distance = Distance() ».',
  );
  await expect(page.locator('main').getByRole('status').first()).toContainText('Ajouté aussi');
  // The focus stays: a second one can follow, beside the first one.
  await expect(inserer(page, 'read', 'Distance')).toBeFocused();
  await expect(page.locator('.cm-ligne-ajoutee')).toHaveCount(3);
  await expect(page.locator('.cm-ligne-ajoutee')).toHaveCount(0);
  await inserer(page, 'cm', 'Distance').click();
  // Its own name: the first measure is kept.
  await expect.poll(() => texte(page)).toBe(`${attendu}\n    mesure_2 = distance.cm()`);
  await expect(avis(page)).toHaveCount(1);
  await expect(avis(page)).not.toContainText('Ajouté aussi');
  await avis(page).getByRole('button', { name: TEXTES.annuler }).click();
  await expect.poll(() => texte(page)).toBe(attendu);
  await expect(avis(page)).toHaveCount(0);
  await expect(code(page)).toBeFocused();
  // Ctrl+Z: the whole first insertion, and not what was typed before it.
  await page.keyboard.press('Control+z');
  await expect.poll(() => texte(page)).toBe(`${SIMPLE}    # fin`);
});

test('« Insérer » stays under the pointer, and the lines of the code too', async ({ page }) => {
  const lignes = Array.from({ length: 80 }, (_, i) => `print(${i})`).join('\n');
  // The advice of the first visit is under the header: never two messages.
  await ouvrir(page, lignes);
  const conseil = page.locator('.conseil');
  await expect(conseil).toBeVisible();
  await ouvrirFiche(page, 'Buzzer');
  const repere = page.locator('.cm-line', { hasText: 'print(70)' });
  const bouton = inserer(page, 'no_tone', 'Buzzer');
  const ou = async (l) => Math.round((await l.boundingBox()).y);
  await inserer(page, 'no_tone', 'Buzzer').click();
  await expect(avis(page)).toBeVisible();
  await expect(conseil).toBeHidden();
  await avis(page).getByRole('button', { name: TEXTES.annuler }).click();
  await expect(conseil).toBeVisible();

  await page.locator('.cm-line', { hasText: 'print(72)' }).click();
  const avant = [await ou(bouton), await ou(repere)];
  await bouton.click();
  await expect(avis(page)).toBeVisible();
  // The import goes above what shows.
  await expect.poll(() => ou(repere)).toBe(avant[1]);
  expect(await ou(bouton)).toBe(avant[0]);
  const [haut, code, panneau] = await Promise.all(
    [avis(page), page.locator('.volet-code'), page.locator('.colonne-gauche')].map((l) =>
      l.boundingBox(),
    ),
  );
  expect(haut.x).toBeGreaterThanOrEqual(panneau.x + panneau.width - 1);
  expect(haut.y + haut.height).toBeLessThanOrEqual(code.y + 1);
  await bouton.click();
  await expect(page.locator('.cm-line', { hasText: /^no_tone\(\)$/ })).toHaveCount(2);
  expect(await ou(bouton)).toBe(avant[0]);
  await expect.poll(() => ou(repere)).toBe(avant[1]);
  // The message goes: the line stays.
  await avis(page).getByRole('button', { name: TEXTES.fermer }).click();
  await expect(avis(page)).toHaveCount(0);
  await expect.poll(() => ou(repere)).toBe(avant[1]);
});

test('the code never clicked: the first try shows, also after « Annuler »', async ({ page }) => {
  await ouvrir(page);
  await ouvrirFiche(page, 'Écran');
  const attendu = PROGRAMME_DEPART.replace(
    'ecran.show()',
    "ecran.subtitle('Salle 12')\necran.show()",
  );
  await inserer(page, 'subtitle', 'Écran').click();
  await expect.poll(() => texte(page)).toBe(attendu);
  await avis(page).getByRole('button', { name: TEXTES.annuler }).click();
  await expect.poll(() => texte(page)).toBe(PROGRAMME_DEPART);
  await inserer(page, 'subtitle', 'Écran').click();
  await expect.poll(() => texte(page)).toBe(attendu);
  // The next one goes below it.
  await inserer(page, 'bar', 'Écran').click();
  await expect.poll(() => texte(page)).toContain("subtitle('Salle 12')\necran.bar(60)\necran.show");
  // Placed: at the cursor.
  await page.locator('.cm-line', { hasText: 'ecran.begin()' }).click();
  await inserer(page, 'clear', 'Écran').click();
  await expect.poll(() => texte(page)).toContain('ecran.begin()\necran.clear()\necran.clear()');
});

test('two tests inserted in turn are one under the other', async ({ page }) => {
  await ouvrir(page, 'while True:\n    ');
  await ouvrirFiche(page, 'Boutons');
  await inserer(page, 'is_pressed', 'Boutons').click();
  await inserer(page, 'was_pressed', 'Boutons').click();
  await expect
    .poll(() => texte(page))
    .toContain(
      "    if boutons.is_pressed('A'):\n        print('A est enfoncé')\n    if boutons.was",
    );
});

test('the message goes with the next change of the code, or another file', async ({ page }) => {
  await ouvrir(page, '');
  await ouvrirFiche(page, 'Buzzer');
  await inserer(page, 'tone', 'Buzzer').click();
  await expect(avis(page)).toBeVisible();
  await code(page).press('Control+End');
  await expect(avis(page)).toBeVisible();
  await page.keyboard.type('#');
  await expect(avis(page)).toHaveCount(0);
  await inserer(page, 'no_tone', 'Buzzer').click();
  await expect(avis(page)).toBeVisible();
  await onglet(page, TEXTES.ongletFichiers).click();
  await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
  await saisir(page.getByRole('textbox', { name: TEXTES.nomDuFichier }), 'notes.txt');
  await page.getByRole('textbox', { name: TEXTES.nomDuFichier }).press('Enter');
  await expect(onglet(page, 'notes.txt')).toHaveAttribute('aria-selected', 'true');
  await expect(avis(page)).toHaveCount(0);

  // This file is not Python.
  await onglet(page, TEXTES.ongletReference).click();
  const bouton = inserer(page, 'tone', 'Buzzer');
  await expect(bouton).toBeDisabled();
  await expect(bouton).toHaveAccessibleDescription(TEXTES.referenceRaisons.python('notes.txt'));
  await expect(volet(page)).toContainText(TEXTES.referenceRaisons.python('notes.txt'));
  await bouton.click({ force: true });
  await expect.poll(() => texte(page)).toBe('');
  await onglet(page, 'main.py').click();
  await expect(bouton).toBeEnabled();
});

test('what cannot be inserted is said, and changes nothing', async ({ page }) => {
  const programme = 'texte = """un\n';
  await ouvrir(page, programme);
  await ouvrirFiche(page, 'Buzzer');
  await inserer(page, 'tone', 'Buzzer').click();
  await expect(page.getByRole('alert')).toContainText(TEXTES.referenceRefus.erreur);
  expect(await texte(page)).toBe(programme);
});

test('in a narrow window, the reason of a refusal is not under the panel', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await ouvrir(page, 't = """un\n');
  await page.getByRole('button', { name: TEXTES.panneauGauche }).click();
  await ouvrirFiche(page, 'Buzzer');
  await inserer(page, 'tone', 'Buzzer').click();
  const phrase = avis(page).getByText(TEXTES.referenceRefus.erreur);
  await expect(phrase).toBeVisible();
  // Visible would be true under the panel too: what is at its place?
  await expect
    .poll(() =>
      phrase.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
      }),
    )
    .toBe(true);
  await expect(volet(page)).toHaveCount(0);
  await expect(code(page)).toBeFocused();
});

test('a read-only project: « Insérer » is disabled, with the reason', async ({ page, context }) => {
  await ouvrir(page);
  const autre = await context.newPage();
  await autre.goto('/');
  await expect(autre.getByText(TEXTES.projetOuvertAilleurs)).toBeVisible();
  await ouvrirFiche(autre, 'Distance');
  const bouton = inserer(autre, 'read', 'Distance');
  await expect(bouton).toBeDisabled();
  await expect(bouton).toHaveAccessibleDescription(TEXTES.referenceRaisons.lecture);
  await bouton.press('Enter');
  expect(await texte(autre)).toBe(PROGRAMME_DEPART);
});

test('the preview of an example covers the code: « Insérer » is disabled', async ({ page }) => {
  await page.goto('/?exemple=distance/mesure');
  await expect(page.locator('.apercu .cm-content')).toBeVisible();
  await ouvrirFiche(page, 'Distance');
  await expect(inserer(page, 'read', 'Distance')).toHaveAccessibleDescription(
    TEXTES.referenceRaisons.apercu,
  );
});

test('with the keyboard alone: find, open, insert, undo, back', async ({ page }) => {
  await ouvrir(page, SIMPLE);
  await onglet(page, TEXTES.ongletFichiers).focus();
  await page.keyboard.press('End');
  await expect(onglet(page, TEXTES.ongletReference)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(champ(page)).toBeFocused();
  await page.keyboard.type('millimètres');
  // Before the results, Tab would leave the panel for the code, where it indents.
  const resultat = volet(page).getByRole('button', { name: 'Distance : read' });
  await expect(resultat).toBeVisible();
  await page.keyboard.press('Tab');
  while (!(await resultat.evaluate((el) => el === document.activeElement))) {
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Enter');
  await expect(volet(page).locator('[data-fonction="distance/read"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(inserer(page, 'read', 'Distance')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => texte(page)).toContain('mesure = distance.read()');
  const annuler = avis(page).getByRole('button', { name: TEXTES.annuler });
  await annuler.focus();
  await page.keyboard.press('Space');
  await expect.poll(() => texte(page)).toBe(SIMPLE);
  const retour = volet(page).getByRole('button', { name: TEXTES.referenceRetourRecherche });
  await retour.focus();
  await page.keyboard.press('Enter');
  await expect(resultat).toBeFocused();
});

for (const largeur of [1280, 1000, 700, 400]) {
  test(`at ${largeur} px: nothing is cut, and what is inserted shows`, async ({ page }) => {
    await page.setViewportSize({ width: largeur, height: 800 });
    await ouvrir(page, SIMPLE);
    const dessus = largeur < 800;
    if (dessus) await page.getByRole('button', { name: TEXTES.panneauGauche }).click();
    await onglet(page, TEXTES.ongletReference).click();
    const onglets = page.getByRole('tablist', { name: TEXTES.panneaux }).first();
    for (const o of await onglets.getByRole('tab').all()) {
      expect(await o.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    expect(await onglets.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await rangee(page, 'Distance').click();
    const fiche = volet(page).locator('.reference-fiche');
    expect(await fiche.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await inserer(page, 'read', 'Distance').click();
    await expect(avis(page)).toContainText('Ajouté aussi');
    // Over the code, the panel closes, as when an example is chosen.
    await expect(volet(page)).toHaveCount(dessus ? 0 : 1);
    await expect(page.locator('.cm-line', { hasText: 'mesure = distance' })).toBeInViewport();
    if (!dessus) return;
    await expect(code(page)).toBeFocused();
    await page.getByRole('button', { name: TEXTES.panneauGauche }).click();
    await expect(titre(page, 'Distance')).toBeVisible();
  });
}

test('the left panel at its smallest keeps its three tabs whole', async ({ page }) => {
  await page.addInitScript(
    ([cle, prefs]) => localStorage.setItem(cle, prefs),
    [CLE_PREFERENCES, JSON.stringify({ version: 1, tailles: { gauche: 10 } })],
  );
  await page.setViewportSize({ width: 820, height: 800 });
  await ouvrir(page);
  const colonne = page.locator('.colonne-gauche');
  expect(Math.round((await colonne.boundingBox()).width)).toBe(232);
  const onglets = colonne.getByRole('tablist');
  expect(await onglets.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  for (const o of await onglets.getByRole('tab').all()) {
    expect(await o.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});

test('without the file of the API: the reason, then « Réessayer »', async ({ page }) => {
  await page.route(ADRESSE_API, (route) => route.abort());
  await ouvrir(page);
  await onglet(page, TEXTES.ongletReference).click();
  await expect(volet(page).getByRole('alert')).toHaveText(TEXTES.referenceReseau);
  await page.unroute(ADRESSE_API);
  await volet(page).getByRole('button', { name: TEXTES.reessayer }).click();
  await expect(rangee(page, 'Distance')).toBeVisible();
});

test('without the code of the cards: the page must be reloaded', async ({ page }) => {
  await page.route('**/assets/onglet-*.js', (route) => route.abort());
  await ouvrir(page);
  await onglet(page, TEXTES.ongletReference).click();
  await expect(volet(page).getByRole('alert')).toHaveText(TEXTES.referenceMisAJour);
  await page.unroute('**/assets/onglet-*.js');
  await volet(page).getByRole('button', { name: TEXTES.rechargerPage }).click();
  // The tab is remembered.
  await expect(rangee(page, 'Distance')).toBeVisible();
});

test('the file of the API is asked for once, for the help and the tab', async ({ page }) => {
  let demandes = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/reference/api.json')) demandes += 1;
  });
  await ouvrir(page);
  await onglet(page, TEXTES.ongletReference).click();
  await expect(rangee(page, 'Distance')).toBeVisible();
  await expect(page.locator('#bulles-code')).toBeAttached();
  expect(demandes).toBe(1);
});

test.describe('from a name of the code', () => {
  const PROGRAMME = 'from steami import Radio\n\nradio = Radio()\nradio.rssi()\nradio.begin()\n';
  async function survoler(page, mot) {
    await attendreAide(page);
    await page.getByText(mot, { exact: true }).last().hover();
    await expect(page.locator('#bulles-code .bulle-aide')).toBeVisible();
  }
  const lien = (page) => page.getByRole('button', { name: TEXTES.codeVoirReference });

  for (const largeur of [1280, 700]) {
    test(`the card opens at the function, at ${largeur} px`, async ({ page }) => {
      await page.setViewportSize({ width: largeur, height: 800 });
      await ouvrir(page, PROGRAMME);
      await page.keyboard.press('Control+b');
      if (largeur < 800) await page.keyboard.press('Control+b');
      await expect(page.locator('.colonne-gauche')).toHaveCount(0);
      await survoler(page, 'rssi');
      await lien(page).click();
      await expect(volet(page).locator('[data-fonction="radio/rssi"]')).toBeFocused();
      await expect(inserer(page, 'rssi', 'Radio')).toBeInViewport();
      await expect(page.locator('#bulles-code .bulle-aide')).toHaveCount(0);
      await volet(page).getByRole('button', { name: TEXTES.referenceRetour }).click();
      await expect(rangee(page, 'Radio')).toBeFocused();
    });
  }

  test('after a search, the way back is to the list', async ({ page }) => {
    await ouvrir(page, PROGRAMME);
    await onglet(page, TEXTES.ongletReference).click();
    await champ(page).fill('girafe');
    await survoler(page, 'rssi');
    await lien(page).click();
    await volet(page).getByRole('button', { name: TEXTES.referenceRetour }).click();
    await expect(rangee(page, 'Radio')).toBeFocused();
    await expect(champ(page)).toHaveValue('');
  });

  test('no link for a name without a card', async ({ page }) => {
    await ouvrir(page, PROGRAMME);
    await survoler(page, 'begin');
    await expect(lien(page)).toHaveCount(0);
  });
});
