// The Exemples tab of the left panel. The titles and the numbers come from the
// index built with the site: another release of the examples changes them.
import { expect, test } from '@playwright/test';
import { repondrePendantSaisie } from './navigateurs.mjs';
import { LARGEUR_GAUCHE } from '../src/disposition/places.mjs';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { chercher, FORMAT_INDEX } from '../src/exemples/catalogue.mjs';
import { TEXTES } from '../src/textes/fr.mjs';

const ADRESSE_INDEX = '**/exemples/index.json';
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const volet = (page) => page.getByRole('tabpanel', { name: TEXTES.ongletExemples });
const champ = (page) => page.getByRole('searchbox', { name: TEXTES.exemplesChercher });
const bilan = (page) => volet(page).getByRole('status');
// A group by its key: its button, and the list under it.
const groupe = (page, cle) => volet(page).locator(`[data-groupe="${cle}"]`);
const entete = (page, cle) => groupe(page, cle).locator('[aria-expanded]');
// An entry by its key: its button.
const entree = (page, cle) =>
  volet(page).locator(`[data-entree="${cle}"] .exemples-entree[aria-expanded]`);
const groupesDe = (resultat) => resultat.flatMap((e) => e.groupes);
const exemples = (page, cle) => groupe(page, cle).getByRole('listitem').getByRole('button');

let index;
let demandes;

test.beforeEach(async ({ page, request }) => {
  index = await (await request.get('/exemples/index.json')).json();
  demandes = 0;
  page.on('request', (r) => {
    if (new URL(r.url()).pathname.endsWith('/exemples/index.json')) demandes += 1;
  });
});

async function ouvrir(page) {
  await page.goto('/');
  await onglet(page, TEXTES.ongletExemples).click();
}

// Opens a group, and its entry when it is closed.
async function deplier(page, cle) {
  const parent = entree(page, index.groupes.find((g) => g.cle === cle).entree);
  if ((await parent.getAttribute('aria-expanded')) === 'false') await parent.click();
  if ((await entete(page, cle).getAttribute('aria-expanded')) === 'false') {
    await entete(page, cle).click();
  }
}

test('the index is loaded once, when the tab is first shown', async ({ page }) => {
  await page.goto('/');
  await expect(onglet(page, TEXTES.ongletFichiers)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.cm-content')).toBeVisible();
  expect(demandes).toBe(0);
  await onglet(page, TEXTES.ongletExemples).click();
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
  await onglet(page, TEXTES.ongletFichiers).click();
  await onglet(page, TEXTES.ongletExemples).click();
  await page.keyboard.press('Control+b');
  await page.keyboard.press('Control+b');
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
  expect(demandes).toBe(1);
});

test('the tab is remembered, and loads its index at the start only if it shows', async ({
  page,
}) => {
  await ouvrir(page);
  await expect(bilan(page)).not.toBeEmpty();
  await page.reload();
  await expect(onglet(page, TEXTES.ongletExemples)).toHaveAttribute('aria-selected', 'true');
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
  expect(demandes).toBe(2);
  await page.keyboard.press('Control+b');
  await expect(volet(page)).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.cm-content')).toBeVisible();
  expect(demandes).toBe(2);
});

test('the first group of the first entry is open, each title with its number', async ({ page }) => {
  await ouvrir(page);
  const attendu = chercher(index, '');
  const [premiere] = attendu;
  for (const { cle, nom, groupes } of attendu) {
    await expect(entree(page, cle)).toContainText(nom);
    await expect(entree(page, cle)).toHaveAttribute('aria-expanded', String(cle === premiere.cle));
    const nombre = groupes.reduce((n, g) => n + g.exemples.length, 0);
    await expect(entree(page, cle).locator('.exemples-nombre')).toHaveText(String(nombre));
  }
  for (const [i, { cle, nom, exemples: siens }] of premiere.groupes.entries()) {
    await expect(entete(page, cle)).toContainText(nom);
    await expect(entete(page, cle)).toHaveAttribute('aria-expanded', String(i === 0));
    await expect(entete(page, cle).locator('.exemples-nombre')).toHaveText(String(siens.length));
  }
  const [{ cle, exemples: siens }] = premiere.groupes;
  await expect(exemples(page, cle).locator('.exemple-titre')).toHaveText(siens.map((e) => e.titre));
  await entete(page, cle).click();
  await expect(exemples(page, cle)).toHaveCount(0);
  // The groups go with their entry, and come back as they were.
  await entree(page, premiere.cle).click();
  await expect(volet(page).locator('[data-groupe]')).toHaveCount(0);
  await entree(page, premiere.cle).click();
  await expect(entete(page, cle)).toHaveAttribute('aria-expanded', 'false');
});

test('a search opens what it finds and counts it; cleared, the list is as before', async ({
  page,
}) => {
  await ouvrir(page);
  const trouves = chercher(index, 'temperature');
  const groupes = groupesDe(trouves);
  const nombre = groupes.reduce((n, g) => n + g.exemples.length, 0);
  await champ(page).fill('temperature');
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTrouves(nombre, index.exemples.length));
  await expect(volet(page).locator('[aria-expanded="true"]')).toHaveCount(
    trouves.length + groupes.length,
  );
  for (const g of groupes) await expect(exemples(page, g.cle)).toHaveCount(g.exemples.length);
  // One closed during the search: open again with the next one.
  const main = groupes[0].cle;
  await entete(page, main).click();
  await expect(exemples(page, main)).toHaveCount(0);
  await champ(page).fill('température');
  await expect(exemples(page, main)).toHaveCount(groupes[0].exemples.length);
  await champ(page).fill('');
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
  const [premiere, ...autres] = index.entrees;
  await expect(entree(page, premiere.cle)).toHaveAttribute('aria-expanded', 'true');
  for (const { cle } of autres) {
    await expect(entree(page, cle)).toHaveAttribute('aria-expanded', 'false');
  }
});

test('the filters: a component, what needs only the board, both, then none', async ({ page }) => {
  await ouvrir(page);
  const composant = page.getByLabel(TEXTES.exemplesComposant);
  const sansAjout = page.getByLabel(TEXTES.exemplesSansAjout);
  const verifier = async (filtres) => {
    const n = groupesDe(chercher(index, '', filtres)).reduce((s, g) => s + g.exemples.length, 0);
    await expect(bilan(page)).toHaveText(TEXTES.exemplesTrouves(n, index.exemples.length));
    await expect(volet(page).locator('.exemples-liste .exemple')).toHaveCount(n);
  };
  await composant.selectOption('radio');
  await verifier({ composant: 'radio', sansAjout: false });
  await sansAjout.check();
  await verifier({ composant: 'radio', sansAjout: true });
  await composant.selectOption('');
  await verifier({ composant: null, sansAjout: true });
  await sansAjout.uncheck();
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
});

test('a variant is not in the lists, a search finds it, its preview leads to the others', async ({
  page,
}) => {
  // High enough for the whole header.
  await page.setViewportSize({ width: 1280, height: 860 });
  await ouvrir(page);
  const variante = index.exemples.find((e) => e.varianteDe);
  const principal = index.exemples.find((e) => e.id === variante.varianteDe);
  await deplier(page, principal.groupe);
  await expect(exemples(page, principal.groupe).filter({ hasText: variante.titre })).toHaveCount(0);
  await champ(page).fill(variante.id);
  await exemples(page, principal.groupe).filter({ hasText: variante.titre }).click();
  const apercu = (e) => page.getByRole('region', { name: e.titre, exact: true });
  await expect(apercu(variante)).toContainText(TEXTES.exemplePrincipal);
  await apercu(variante).getByRole('button', { name: principal.titre, exact: true }).click();
  await expect(apercu(principal)).toContainText(TEXTES.exempleVersions);
  await apercu(principal).getByRole('button', { name: variante.titre, exact: true }).click();
  await expect(apercu(variante)).toBeVisible();
});

test('the index comes during the typing: the text is kept', async ({ page }) => {
  await repondrePendantSaisie(page, '/exemples/index.json');
  await ouvrir(page);
  await expect(bilan(page)).toHaveText(TEXTES.exemplesChargement);
  await champ(page).fill('introuvable');
  await expect(volet(page).getByText(TEXTES.exemplesAucun('introuvable'))).toBeVisible();
  await expect(champ(page)).toHaveValue('introuvable');
});

test('a search without result says so', async ({ page }) => {
  await ouvrir(page);
  await champ(page).fill(' zzzz ');
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTrouves(0, index.exemples.length));
  await expect(volet(page)).toContainText(TEXTES.exemplesAucun('zzzz'));
  await expect(volet(page).locator('[aria-expanded]')).toHaveCount(0);
});

test('the index on its way, then refused: the reason, and Réessayer asks again', async ({
  page,
}) => {
  let repondre;
  const attente = new Promise((resolve) => {
    repondre = resolve;
  });
  let panne = true;
  await page.route(ADRESSE_INDEX, async (route) => {
    await attente;
    if (panne) await route.fulfill({ status: 500 });
    else await route.continue();
  });
  await ouvrir(page);
  await expect(bilan(page)).toHaveText(TEXTES.exemplesChargement);
  repondre();
  const alerte = volet(page).getByRole('alert');
  await expect(alerte).toHaveText(TEXTES.exempleReseau);
  const reessayer = volet(page).getByRole('button', { name: TEXTES.reessayer });
  await reessayer.click();
  await expect.poll(() => demandes).toBe(2);
  await expect(alerte).toHaveText(TEXTES.exempleReseau);

  panne = false;
  await reessayer.focus();
  await page.keyboard.press('Enter');
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
  await expect(alerte).toHaveCount(0);
  expect(demandes).toBe(3);
  // The button is gone, the focus still in the panel: the next key goes on.
  await page.keyboard.press('Tab');
  await expect(champ(page)).toBeFocused();
});

test('an index of another format: reload the page, and the project is still there', async ({
  page,
}) => {
  let nouveau = true;
  await page.route(ADRESSE_INDEX, async (route) => {
    if (nouveau) await route.fulfill({ json: { format: FORMAT_INDEX + 1, exemples: [{}] } });
    else await route.continue();
  });
  await ouvrir(page);
  await expect(volet(page).getByRole('alert')).toHaveText(TEXTES.exemplesMisAJour);
  await expect(volet(page).getByRole('button', { name: TEXTES.reessayer })).toHaveCount(0);
  const code = page.locator('.cm-content');
  nouveau = false;
  // Reloaded before the delay of the automatic save.
  await code.fill('print("a ne pas perdre")');
  await volet(page).getByRole('button', { name: TEXTES.rechargerPage }).click();
  await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
  await expect(code).toContainText('print("a ne pas perdre")');
});

test('a malformed entry: a message, and the editor stays usable', async ({ page }) => {
  const [premier, ...autres] = index.exemples;
  await page.route(ADRESSE_INDEX, (route) =>
    route.fulfill({
      json: { ...index, exemples: [{ ...premier, fichiers: undefined }, ...autres] },
    }),
  );
  await ouvrir(page);
  await expect(volet(page).getByRole('alert')).toHaveText(TEXTES.exemplesMisAJour);
  await page.locator('.cm-content').fill('x = 1');
  await expect(page.locator('.cm-content')).toContainText('x = 1');
});

test('the keyboard goes round the tabs of the left panel', async ({ page }) => {
  await page.goto('/');
  const fichiers = onglet(page, TEXTES.ongletFichiers);
  const exemplesOnglet = onglet(page, TEXTES.ongletExemples);
  const reference = onglet(page, TEXTES.ongletReference);
  await fichiers.focus();
  for (const [touche, cible, autre] of [
    ['ArrowRight', exemplesOnglet, fichiers],
    ['ArrowRight', reference, exemplesOnglet],
    ['ArrowRight', fichiers, reference],
    ['End', reference, fichiers],
    ['Home', fichiers, reference],
    ['ArrowRight', exemplesOnglet, fichiers],
  ]) {
    await page.keyboard.press(touche);
    await expect(cible).toBeFocused();
    await expect(cible).toHaveAttribute('aria-selected', 'true');
    await expect(cible).toHaveAttribute('tabindex', '0');
    await expect(autre).toHaveAttribute('aria-selected', 'false');
    await expect(autre).toHaveAttribute('tabindex', '-1');
  }
  await expect(volet(page)).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(champ(page)).toBeFocused();
});

test('the search, the groups and the example chosen outlive the tab and the panel', async ({
  page,
}) => {
  await ouvrir(page);
  const exemple = index.exemples.find((e) => e.groupe === index.groupes.at(-1).cle);
  await deplier(page, exemple.groupe);
  await exemples(page, exemple.groupe).first().click();
  const courants = volet(page).locator('[aria-current="true"]');
  await expect(courants).toHaveCount(1);
  await expect(courants).toContainText(exemple.titre);
  await champ(page).fill(exemple.id);

  const verifier = async () => {
    await expect(champ(page)).toHaveValue(exemple.id);
    await expect(courants).toHaveCount(1);
    await expect(courants).toContainText(exemple.titre);
  };
  await verifier();
  await onglet(page, TEXTES.ongletFichiers).click();
  await expect(page.getByRole('list', { name: TEXTES.sectionProjet })).toBeVisible();
  await onglet(page, TEXTES.ongletExemples).click();
  await verifier();
  await page.keyboard.press('Control+b');
  await expect(volet(page)).toHaveCount(0);
  await page.keyboard.press('Control+b');
  await verifier();
  await champ(page).fill('');
  await expect(entete(page, exemple.groupe)).toHaveAttribute('aria-expanded', 'true');
  await expect(courants).toHaveCount(1);
});

test('an example for the older boards names them, the others say nothing', async ({ page }) => {
  await ouvrir(page);
  for (const cle of ['lumiere', 'fichiers']) {
    await deplier(page, cle);
    const siens = index.exemples.filter((e) => e.groupe === cle && !e.varianteDe);
    expect(siens.some((e) => e.revisions)).toBe(true);
    for (const [i, e] of siens.entries()) {
      const mention = exemples(page, cle).nth(i).locator('.exemple-revisions');
      if (e.revisions) await expect(mention).toHaveText(TEXTES.exempleRevisions(e.revisions));
      else await expect(mention).toHaveCount(0);
    }
  }
});

for (const [width, height] of [
  [1280, 800],
  [700, 800],
]) {
  test(`${width} px: targets of 28 px, nothing cut, the search always in view`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(
      ([cle, prefs]) => localStorage.setItem(cle, prefs),
      [CLE_PREFERENCES, JSON.stringify({ version: 1, ongletGauche: 'exemples' })],
    );
    await page.goto('/');
    if (width < LARGEUR_GAUCHE) {
      await page.getByRole('button', { name: TEXTES.panneauGauche }).click();
    }
    await expect(bilan(page)).toHaveText(TEXTES.exemplesTotal(index.exemples.length));
    for (const { cle } of index.groupes) await deplier(page, cle);
    await expect(volet(page).getByRole('listitem')).toHaveCount(
      index.exemples.filter((e) => !e.varianteDe).length,
    );
    const r = await volet(page).evaluate((e) => {
      const ids = [...document.querySelectorAll('[id]')].map((x) => x.id);
      return {
        basses: [
          ...e.querySelectorAll('button, select, input:not([type="checkbox"]), .exemples-case'),
        ].filter((b) => b.getBoundingClientRect().height < 28).length,
        coupes: [...e.querySelectorAll('button')]
          .filter((b) => b.scrollWidth > b.clientWidth || b.scrollHeight > b.clientHeight + 1)
          .map((b) => b.textContent),
        depasse: e.scrollWidth - e.clientWidth,
        doubles: ids.filter((id, i) => ids.indexOf(id) !== i),
      };
    });
    expect(r).toEqual({ basses: 0, coupes: [], depasse: 0, doubles: [] });
    await volet(page).getByRole('listitem').last().scrollIntoViewIfNeeded();
    await expect(champ(page)).toBeInViewport({ ratio: 1 });
    await expect(onglet(page, TEXTES.ongletExemples)).toBeInViewport({ ratio: 1 });
  });
}
