// The preview of an example: its header, its files, a try on the simulated board,
// the copy into a project and the ?exemple= address. The examples are found in
// the index built with the site, by what they have.
import { expect, test } from '@playwright/test';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { CLE_CONSEIL } from '../src/projet/conseil.mjs';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';

const MONTRE = 'ecran/montre';
const bouton = (page, name) => page.getByRole('button', { name, exact: true });
const onglet = (page, name) => page.getByRole('tab', { name, exact: true });
const nomProjet = (page) => page.locator('header .projet-nom');
const avis = (page) => page.locator('.avis');
const champ = (page) => page.getByRole('searchbox', { name: TEXTES.exemplesChercher });
const apercu = (page, exemple) => page.getByRole('region', { name: exemple.titre, exact: true });
const codeApercu = (page) => page.locator('.apercu .cm-content');
const codeProjet = (page) => page.locator('.editeur-projet .cm-content');
const sortie = (page) => page.getByRole('region', { name: TEXTES.consoleSortie });
const journal = (page) => page.evaluate(() => window.__carte.journal);
const enregistre = (page) =>
  expect(page.locator('header')).toContainText(TEXTES.enregistreNavigateur);

let index;
const trouver = (id) => index.exemples.find((e) => e.id === id);
const fichiersDe = async (request, id) =>
  (await (await request.get(`/exemples/${id}.json`)).json()).fichiers;

test.beforeEach(async ({ request }) => {
  index = await (await request.get('/exemples/index.json')).json();
});

async function ouvrirPage(page, adresse = '/') {
  await page.goto(adresse);
  await expect(page.locator('.editeur-projet .onglet-code').first()).toBeAttached();
}

// Through the search, like a student who knows the name.
async function choisir(page, id) {
  if ((await champ(page).count()) === 0) await onglet(page, TEXTES.ongletExemples).click();
  await champ(page).fill(id);
  const { titre } = trouver(id);
  await page.locator('.exemple', { has: page.getByText(titre, { exact: true }) }).click();
  await expect(apercu(page, trouver(id))).toBeVisible();
}

async function renommer(page, nom) {
  await nomProjet(page).click();
  const saisie = page.getByRole('textbox', { name: TEXTES.nomDuProjet });
  await saisie.fill(nom);
  await saisie.press('Enter');
  await expect(nomProjet(page)).toHaveText(nom);
}

async function nombreDeProjets(page, n) {
  await page.getByRole('navigation').getByRole('button', { name: TEXTES.ouvrir }).click();
  const liste = page.getByRole('dialog', { name: TEXTES.ouvrirTitre });
  await expect(liste.locator('.projet-ligne')).toHaveCount(n);
  await liste.getByRole('button', { name: TEXTES.fermer }).click();
}

test('an example chosen shows its header and its code, which cannot be changed', async ({
  page,
}) => {
  const montre = trouver(MONTRE);
  await ouvrirPage(page);
  await choisir(page, MONTRE);
  const zone = apercu(page, montre);
  const groupe = index.groupes.find((g) => g.cle === montre.groupe).nom;
  await expect(zone).toContainText(TEXTES.exempleGroupe(groupe));
  await expect(zone).toContainText(montre.description);
  await expect(zone).toContainText(`${TEXTES.exempleMateriel} ${montre.materiel}`);
  await expect(zone).toContainText(`, sur le ${montre.lien.site}`);
  await expect(zone).toContainText(TEXTES.exempleLectureSeule);
  const lien = zone.getByRole('link', { name: montre.lien.page, exact: true });
  await expect(lien).toHaveAttribute('href', montre.lien.url);
  await expect(lien).toHaveAttribute('target', '_blank');
  await expect(lien).toHaveAttribute('rel', 'noopener');

  await expect(codeApercu(page)).toContainText('from steami import Screen');
  await expect(codeApercu(page)).toHaveAttribute('contenteditable', 'false');
  const avant = await codeApercu(page).textContent();
  await codeApercu(page).click();
  await page.keyboard.type('zzz');
  await expect(codeApercu(page)).toHaveText(avant);
  // Nothing here sends to the board for good.
  await expect(bouton(page, TEXTES.envoyer)).toHaveCount(0);
  // One id, one element, the code of the project being kept under it.
  const doubles = await page.evaluate(() => {
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    return ids.filter((id, i) => ids.indexOf(id) !== i);
  });
  expect(doubles).toEqual([]);
});

test('closing gives back the project, its file, its history and the focus', async ({ page }) => {
  await ouvrirPage(page);
  await bouton(page, TEXTES.ajouterFichier).click();
  await page.getByRole('textbox', { name: TEXTES.nomDuFichier }).fill('aide.py');
  await page.keyboard.press('Enter');
  await codeProjet(page).click();
  await page.keyboard.type('x = 1');
  await choisir(page, MONTRE);
  await expect(codeProjet(page)).toBeHidden();
  await bouton(page, TEXTES.exempleFermer).click();
  await expect(page.locator('.apercu')).toHaveCount(0);
  await expect(onglet(page, 'aide.py')).toHaveAttribute('aria-selected', 'true');
  await expect(codeProjet(page)).toBeFocused();
  await expect(codeProjet(page)).toHaveText('x = 1');
  await page.keyboard.press('Control+z');
  await expect(codeProjet(page)).not.toContainText('x = 1');
});

test('a file of the project chosen in the list closes the preview', async ({ page }) => {
  await ouvrirPage(page);
  await choisir(page, MONTRE);
  await onglet(page, TEXTES.ongletFichiers).click();
  await page.getByRole('list', { name: TEXTES.sectionProjet }).getByText('main.py').click();
  await expect(page.locator('.apercu')).toHaveCount(0);
  await expect(codeProjet(page)).toBeVisible();
});

test('an example with modules shows a tab for each', async ({ page, request }) => {
  const exemple = index.exemples.find((e) => e.fichiers.length > 2 && !e.essai);
  const fichiers = await fichiersDe(request, exemple.id);
  await ouvrirPage(page);
  await choisir(page, exemple.id);
  const zone = apercu(page, exemple);
  await expect(zone.getByRole('tab')).toHaveText(exemple.fichiers);
  await expect(zone).toContainText(
    `${TEXTES.exempleFichiers} ${exemple.fichiers.slice(1).join(', ')}`,
  );
  const dernier = fichiers.at(-1);
  await zone.getByRole('tab', { name: dernier.nom }).click();
  await expect(codeApercu(page)).toContainText(dernier.contenu.split('\n')[0]);
  await page.keyboard.press('Home');
  await expect(zone.getByRole('tab', { name: 'main.py' })).toBeFocused();
});

test('opened in a new project, with all its files; the notice goes back to the one left', async ({
  page,
}) => {
  const exemple = index.exemples.find((e) => e.fichiers.length > 2 && !e.essai);
  await ouvrirPage(page);
  await renommer(page, 'Mon projet');
  await choisir(page, exemple.id);
  await bouton(page, TEXTES.exempleOuvrir).click();
  await expect(nomProjet(page)).toHaveText(exemple.titre);
  await expect(page.locator('.apercu')).toHaveCount(0);
  await expect(page.locator('.onglet-code')).toHaveText(exemple.fichiers);
  await expect(onglet(page, TEXTES.ongletFichiers)).toHaveAttribute('aria-selected', 'true');
  await expect(avis(page)).toContainText(TEXTES.exempleCopie(exemple.titre, 'Mon projet'));
  await expect(codeProjet(page)).toHaveAttribute('contenteditable', 'true');

  await bouton(page, TEXTES.exempleRevenir('Mon projet')).click();
  await expect(nomProjet(page)).toHaveText('Mon projet');
  await expect(avis(page)).toHaveCount(0);
  await nombreDeProjets(page, 2);
});

test('opened twice, an example gives two projects', async ({ page }) => {
  const { titre } = trouver(MONTRE);
  await ouvrirPage(page);
  for (let tour = 0; tour < 2; tour += 1) {
    await choisir(page, MONTRE);
    await bouton(page, TEXTES.exempleOuvrir).click();
    await expect(page.locator('.apercu')).toHaveCount(0);
    await expect(nomProjet(page)).toHaveText(titre);
  }
  await nombreDeProjets(page, 3);
});

test('a project that could not be saved: the usual question before the copy, nothing lost', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.__stockagePlein) throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await ouvrirPage(page);
  await enregistre(page);
  await page.evaluate(() => {
    window.__stockagePlein = true;
  });
  await codeProjet(page).fill('print("a ne pas perdre")');
  await expect(page.getByRole('alert')).toContainText(TEXTES.erreurStockage);
  await choisir(page, MONTRE);
  await bouton(page, TEXTES.exempleOuvrir).click();
  const question = page.getByRole('dialog', { name: TEXTES.quitterTitre });
  await question.getByRole('button', { name: TEXTES.annuler }).click();
  await expect(apercu(page, trouver(MONTRE))).toBeVisible();
  await bouton(page, TEXTES.exempleFermer).click();
  await expect(codeProjet(page)).toContainText('print("a ne pas perdre")');
});

test('a project changed in another tab (conflict): the question too', async ({ page }) => {
  await ouvrirPage(page);
  await enregistre(page);
  // As another tab would: a newer version in the base.
  await page.evaluate(async () => {
    const base = await new Promise((resoudre) => {
      const r = indexedDB.open('steami-editeur');
      r.onsuccess = () => resoudre(r.result);
    });
    const projets = base.transaction('projets', 'readwrite').objectStore('projets');
    await new Promise((resoudre) => {
      const lu = projets.getAll();
      lu.onsuccess = () => {
        const [p] = lu.result;
        projets.put({ ...p, modifieLe: p.modifieLe + 1000 }).onsuccess = resoudre;
      };
    });
    base.close();
  });
  await codeProjet(page).fill('print("ma version")');
  await expect(page.getByRole('alert')).toContainText(TEXTES.conflitEnregistrement);
  await choisir(page, MONTRE);
  await bouton(page, TEXTES.exempleOuvrir).click();
  const question = page.getByRole('dialog', { name: TEXTES.quitterTitre });
  await question.getByRole('button', { name: TEXTES.annuler }).click();
  await bouton(page, TEXTES.exempleFermer).click();
  await expect(codeProjet(page)).toContainText('print("ma version")');
});

test('a read-only project is left as it is, and can be opened again', async ({ page, context }) => {
  await ouvrirPage(page);
  await renommer(page, 'Ailleurs');
  await enregistre(page);
  const second = await context.newPage();
  await ouvrirPage(second);
  await expect(second.locator('.lecture-seule')).toBeVisible();
  await choisir(second, MONTRE);
  await bouton(second, TEXTES.exempleOuvrir).click();
  await expect(nomProjet(second)).toHaveText(trouver(MONTRE).titre);
  await expect(codeProjet(second)).toHaveAttribute('contenteditable', 'true');
  await bouton(second, TEXTES.exempleRevenir('Ailleurs')).click();
  await expect(nomProjet(second)).toHaveText('Ailleurs');
  await expect(nomProjet(page)).toHaveText('Ailleurs');
});

test.describe('on the simulated board', () => {
  test.beforeEach(async ({ page }) => {
    await installerFausseCarte(page);
  });

  test('a try runs the example and leaves the project as it is', async ({ page, request }) => {
    const [principal] = await fichiersDe(request, MONTRE);
    await ouvrirPage(page);
    await codeProjet(page).fill("print('le mien')");
    await choisir(page, MONTRE);
    await bouton(page, TEXTES.exempleEssayer).click();
    await expect(page.locator('.apercu')).toContainText(TEXTES.exempleEnCours('Sans titre'));
    expect((await journal(page)).codes).toEqual([principal.contenu]);
    await bouton(page, TEXTES.arreter).click();
    await expect(page.getByText('Programme arrêté.')).toBeVisible();
    await expect(page.locator('.apercu')).not.toContainText(TEXTES.exempleEnCours('Sans titre'));
    await bouton(page, TEXTES.exempleFermer).click();
    await expect(codeProjet(page)).toHaveText("print('le mien')");
    await nombreDeProjets(page, 1);
  });

  test('an example that changes the board asks first; Cancel runs nothing', async ({ page }) => {
    const exemple = index.exemples.find((e) => e.confirmation);
    await ouvrirPage(page);
    await choisir(page, exemple.id);
    const question = page.getByRole('dialog', { name: TEXTES.confirmerEssaiTitre });
    await bouton(page, TEXTES.exempleEssayer).click();
    await expect(question).toContainText(exemple.confirmation);
    await expect(question.getByRole('button', { name: TEXTES.annuler })).toBeFocused();
    await question.getByRole('button', { name: TEXTES.annuler }).click();
    await expect(question).toHaveCount(0);
    await expect(bouton(page, TEXTES.exempleEssayer)).toBeFocused();
    expect(await journal(page)).toMatchObject({ connexions: 0, codes: [] });

    await bouton(page, TEXTES.exempleEssayer).click();
    await question.getByRole('button', { name: TEXTES.confirmerEssaiLancer }).click();
    await expect(question).toHaveCount(0);
    await expect.poll(async () => (await journal(page)).codes.length).toBe(1);
  });

  test('an example that cannot be tried says why, and can still be opened', async ({ page }) => {
    await ouvrirPage(page);
    for (const essai of ['jacdac', 'taille']) {
      const exemple =
        essai === 'jacdac'
          ? trouver('communication/jacdac-bouton')
          : index.exemples.find((e) => e.essai === essai);
      expect(exemple.essai).toBe(essai);
      await choisir(page, exemple.id);
      await expect(apercu(page, exemple)).toContainText(TEXTES.exempleSansEssai[essai]);
      await expect(bouton(page, TEXTES.exempleEssayer)).toHaveCount(0);
      await expect(bouton(page, TEXTES.exempleOuvrir)).toBeEnabled();
    }
  });

  test('the preview closed during the run: Arrêter stays, an error has no link', async ({
    page,
  }) => {
    await ouvrirPage(page);
    await choisir(page, MONTRE);
    await bouton(page, TEXTES.exempleEssayer).click();
    await expect(bouton(page, TEXTES.arreter)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await bouton(page, TEXTES.exempleFermer).click();
    await expect(bouton(page, TEXTES.arreter)).not.toHaveAttribute('aria-disabled', 'true');
    await page.evaluate(() => window.__carte.echouer());
    const encart = page.getByRole('group', { name: TEXTES.erreurExplication });
    await expect(encart).toContainText(TEXTES.erreurs.zero.titre);
    await expect(encart.getByRole('button')).toHaveCount(0);
    await expect(sortie(page)).toContainText('ZeroDivisionError');

    await choisir(page, MONTRE);
    await bouton(page, TEXTES.exempleEssayer).click();
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await bouton(page, TEXTES.exempleFermer).click();
    await bouton(page, TEXTES.arreter).click();
    await expect(page.getByText('Programme arrêté.')).toBeVisible();
  });

  test('an error of the project, with a preview open: its link goes back to the line', async ({
    page,
  }) => {
    await ouvrirPage(page);
    await codeProjet(page).fill('print(1)\n1/0');
    await bouton(page, TEXTES.essayer).click();
    const voir = page.getByRole('button', { name: /^Voir la ligne/ });
    await expect(voir).toBeVisible();
    await choisir(page, MONTRE);
    await voir.click();
    await expect(page.locator('.apercu')).toHaveCount(0);
    await expect(page.locator('.cm-ligne-erreur')).toBeVisible();
    await expect(codeProjet(page)).toBeFocused();
  });
});

test.describe('the files of an example do not load', () => {
  test('a message and « Réessayer »; the project stays usable', async ({ page }) => {
    let coupe = true;
    await page.route(`**/exemples/${MONTRE}.json`, (r) => (coupe ? r.abort() : r.continue()));
    await ouvrirPage(page);
    await choisir(page, MONTRE);
    const zone = apercu(page, trouver(MONTRE));
    await expect(zone.getByRole('alert')).toHaveText(TEXTES.exempleReseau);
    await expect(bouton(page, TEXTES.exempleOuvrir)).toBeDisabled();
    await bouton(page, TEXTES.exempleFermer).click();
    await codeProjet(page).fill('print("toujours la")');
    await enregistre(page);

    await choisir(page, MONTRE);
    await expect(zone.getByRole('alert')).toBeVisible();
    coupe = false;
    await zone.getByRole('button', { name: TEXTES.reessayer }).click();
    await expect(codeApercu(page)).toContainText('from steami import Screen');
    await expect(bouton(page, TEXTES.exempleOuvrir)).toBeEnabled();
  });

  test('another example chosen while the first loads: never the files of the first', async ({
    page,
    request,
  }) => {
    const second = 'io/led';
    const [principal] = await fichiersDe(request, second);
    let liberer;
    const attente = new Promise((resoudre) => {
      liberer = resoudre;
    });
    await page.route(`**/exemples/${MONTRE}.json`, async (r) => {
      await attente;
      await r.continue();
    });
    await ouvrirPage(page);
    await choisir(page, MONTRE);
    await expect(apercu(page, trouver(MONTRE))).toContainText(TEXTES.exempleChargement);
    await choisir(page, second);
    const derniere = principal.contenu.trim().split('\n').at(-1).trim();
    await expect(codeApercu(page)).toContainText(principal.contenu.split('\n')[0]);
    const arrivee = page.waitForResponse(`**/exemples/${MONTRE}.json`);
    liberer();
    await (await arrivee).finished();
    await expect(apercu(page, trouver(second))).toBeVisible();
    await expect(codeApercu(page)).toContainText(principal.contenu.split('\n')[0]);
    await bouton(page, TEXTES.exempleOuvrir).click();
    await expect(nomProjet(page)).toHaveText(trouver(second).titre);
    await page.keyboard.press('Control+End');
    await expect(codeProjet(page)).toContainText(derniere);
  });
});

test.describe('the ?exemple= address', () => {
  test('opens the preview and the tab, cleans the address and creates no project', async ({
    page,
  }) => {
    await page.addInitScript(
      ([cle, prefs]) => localStorage.setItem(cle, prefs),
      [CLE_PREFERENCES, JSON.stringify({ version: 1, gauche: false })],
    );
    await ouvrirPage(page);
    await renommer(page, 'Le mien');
    await enregistre(page);
    await page.goto(`/?exemple=${encodeURIComponent(MONTRE)}`);
    await expect(apercu(page, trouver(MONTRE))).toBeVisible();
    await expect(codeApercu(page)).toBeVisible();
    await expect(onglet(page, TEXTES.ongletExemples)).toHaveAttribute('aria-selected', 'true');
    expect(new URL(page.url()).search).toBe('');
    await expect(nomProjet(page)).toHaveText('Le mien');
    await nombreDeProjets(page, 1);
  });

  for (const [cas, adresse] of [
    ['renamed', 'nexiste/pas'],
    ['malformed', '../montre'],
  ]) {
    test(`${cas}: « Exemple introuvable », and the last project`, async ({ page }) => {
      await ouvrirPage(page);
      await renommer(page, 'Le mien');
      await enregistre(page);
      await page.goto(`/?exemple=${adresse}`);
      await expect(avis(page)).toContainText('Exemple introuvable');
      await expect(nomProjet(page)).toHaveText('Le mien');
      await expect(page.locator('.apercu')).toHaveCount(0);
      await expect(codeProjet(page)).toBeVisible();
      expect(new URL(page.url()).search).toBe('');
      await avis(page).getByRole('button', { name: TEXTES.fermerMessage }).click();
      await expect(avis(page)).toHaveCount(0);
      await nombreDeProjets(page, 1);
    });
  }

  test('offline: the message, the project, then « Réessayer » opens the preview', async ({
    page,
  }) => {
    let coupe = true;
    await page.route('**/exemples/index.json', (r) => (coupe ? r.abort() : r.continue()));
    await ouvrirPage(page, `/?exemple=${MONTRE}`);
    await expect(page.getByRole('alert')).toHaveText(TEXTES.exempleReseau);
    await expect(codeProjet(page)).toBeVisible();
    coupe = false;
    await bouton(page, TEXTES.reessayer).click();
    await expect(apercu(page, trouver(MONTRE))).toBeVisible();
  });

  test('with a share link: the shared project opens, the example is ignored', async ({ page }) => {
    const fragment = await encoderPartage({
      nom: 'Exercice',
      fichiers: [{ nom: 'main.py', contenu: 'print("exercice")\n' }],
    });
    await ouvrirPage(page, `/?exemple=${MONTRE}#${fragment}`);
    await expect(nomProjet(page)).toHaveText('Exercice (partagé)');
    await expect(codeProjet(page)).toContainText('print("exercice")');
    await expect(page.locator('.apercu')).toHaveCount(0);
    const { search, hash } = new URL(page.url());
    expect([search, hash]).toEqual(['', '']);
  });
});

test('the revisions are named in the warning', async ({ page }) => {
  await ouvrirPage(page);
  for (const id of ['apds9960/color-lamp', 'stockage/modifier-configuration-v1a']) {
    await choisir(page, id);
    await expect(page.locator('.apercu-avertissement')).toHaveText(
      TEXTES.exempleAvertissement(trouver(id).revisions),
    );
  }
  await expect(page.locator('.apercu-avertissement')).not.toContainText('V1b');
  await choisir(page, MONTRE);
  await expect(page.locator('.apercu-avertissement')).toHaveCount(0);
});

for (const [width, lignes] of [
  [1280, 4],
  [700, 2],
]) {
  test(`${width} px: a long description is cut, the code stays in view`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    const longue = index.exemples.reduce((a, b) =>
      b.description.length > a.description.length ? b : a,
    );
    // The advice of the first visit is closed.
    await page.addInitScript((cle) => localStorage.setItem(cle, 'vu'), CLE_CONSEIL);
    await ouvrirPage(page);
    await expect(page.locator('.conseil')).toHaveCount(0);
    await choisir(page, longue.id);
    const suite = bouton(page, TEXTES.exempleSuite);
    await expect(suite).toHaveAttribute('aria-expanded', 'false');
    await expect(codeApercu(page)).toBeVisible();
    const vues = () =>
      page.evaluate(() => {
        const zone = document.querySelector('.apercu').getBoundingClientRect();
        return [...document.querySelectorAll('.apercu .cm-line')].filter((l) => {
          const r = l.getBoundingClientRect();
          return r.top >= zone.top && r.bottom <= zone.bottom;
        }).length;
      });
    expect(await vues()).toBeGreaterThanOrEqual(lignes);
    const hauteur = () =>
      page.locator('.apercu-description').evaluate((p) => [p.clientHeight, p.scrollHeight]);
    await suite.click();
    const reduire = bouton(page, TEXTES.exempleReduire);
    await expect(reduire).toBeFocused();
    await expect(reduire).toHaveAttribute('aria-expanded', 'true');
    const [vue, entiere] = await hauteur();
    expect(entiere - vue).toBeLessThanOrEqual(1);
    await reduire.click();
    await expect(suite).toBeVisible();
    const [coupee, total] = await hauteur();
    expect(total).toBeGreaterThan(coupee);

    // A short one is whole: no button.
    const courte = index.exemples.reduce((a, b) =>
      (a.description + a.materiel).length <= (b.description + b.materiel).length ? a : b,
    );
    await choisir(page, courte.id);
    if (width === 1280) await expect(suite).toHaveCount(0);
    // Between wide side panels the link is behind the button.
    else {
      const lien = apercu(page, courte).getByRole('link');
      await expect(lien).toBeHidden();
      await suite.click();
      await expect(lien).toBeVisible();
    }
  });
}
