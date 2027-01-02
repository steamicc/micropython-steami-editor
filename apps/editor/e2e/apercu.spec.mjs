// The preview of an example: its header, its files, a try on the simulated board,
// the copy into a project and the ?exemple= address. The examples are found in
// the index built with the site, by what they have.
import { expect, test } from '@playwright/test';
import { LARGEUR_GAUCHE } from '../src/disposition/places.mjs';
import { CLE_PREFERENCES } from '../src/disposition/preferences.mjs';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { installerFausseCarte } from './fausseCarte.mjs';
import { choisirCarte } from './menuFichiers.mjs';
import { saisir, verifierEnVue } from './navigateurs.mjs';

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
const enCours = (nom) => `${TEXTES.exempleEnCours.avant.carte}${nom}${TEXTES.exempleEnCours.apres}`;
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
  // Folded in a narrow window: it opens over the code.
  if (page.viewportSize().width < LARGEUR_GAUCHE) {
    await bouton(page, TEXTES.panneauGauche).click();
  }
  if ((await champ(page).count()) === 0) await onglet(page, TEXTES.ongletExemples).click();
  await champ(page).fill(id);
  const { titre } = trouver(id);
  await page.locator('.exemple', { has: page.getByText(titre, { exact: true }) }).click();
  await expect(apercu(page, trouver(id))).toBeVisible();
}

async function renommer(page, nom) {
  await nomProjet(page).click();
  const saisie = page.getByRole('textbox', { name: TEXTES.nomDuProjet });
  await saisir(saisie, nom);
  await saisie.press('Enter');
  await expect(nomProjet(page)).toHaveText(nom);
}

async function nombreDeProjets(page, n) {
  await page
    .getByRole('group', { name: TEXTES.projetActions })
    .getByRole('button', { name: TEXTES.ouvrir })
    .click();
  const liste = page.getByRole('dialog', { name: TEXTES.ouvrirTitre });
  await expect(liste.locator('.projet-ligne')).toHaveCount(n);
  await liste.getByRole('button', { name: TEXTES.fermer }).click();
}

test('an example chosen shows its header and its code, which cannot be changed', async ({
  page,
}) => {
  // High enough for the whole header.
  await page.setViewportSize({ width: 1280, height: 860 });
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
  const lien = zone.getByRole('link', {
    name: `${montre.lien.page} ${TEXTES.nouvelOnglet}`,
    exact: true,
  });
  await expect(lien).toHaveAttribute('href', montre.lien.url);
  await expect(lien).toHaveAttribute('target', '_blank');
  await expect(lien).toHaveAttribute('rel', 'noopener noreferrer');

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
  await saisir(page.getByRole('textbox', { name: TEXTES.nomDuFichier }), 'aide.py');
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
  await expect(avis(page)).toContainText(TEXTES.exempleCopie('Mon projet'));
  await expect(codeProjet(page)).toHaveAttribute('contenteditable', 'true');

  await bouton(page, TEXTES.exempleRevenir('Mon projet')).click();
  await expect(nomProjet(page)).toHaveText('Mon projet');
  await expect(avis(page)).toHaveCount(0);
  await nombreDeProjets(page, 2);
});

test('« Revenir » to the project already shown: the shortcuts still answer', async ({ page }) => {
  const { titre } = trouver(MONTRE);
  await ouvrirPage(page);
  await renommer(page, 'Mon projet');
  await choisir(page, MONTRE);
  await bouton(page, TEXTES.exempleOuvrir).click();
  await expect(nomProjet(page)).toHaveText(titre);
  const revenir = bouton(page, TEXTES.exempleRevenir('Mon projet'));
  await expect(revenir).toBeVisible();
  // Back by the list of the projects: the notice stays.
  await page
    .getByRole('group', { name: TEXTES.projetActions })
    .getByRole('button', { name: TEXTES.ouvrir })
    .click();
  const liste = page.getByRole('dialog', { name: TEXTES.ouvrirTitre });
  await liste
    .locator('.projet-ligne', { hasText: 'Mon projet' })
    .getByRole('button')
    .first()
    .click();
  await expect(nomProjet(page)).toHaveText('Mon projet');
  await onglet(page, TEXTES.ongletExemples).click();
  await revenir.click();
  await expect(avis(page)).toHaveCount(0);
  await expect(page.locator('.application')).toBeFocused();
});

test('opened twice, an example gives two projects, the second with a number', async ({ page }) => {
  const { titre } = trouver(MONTRE);
  await ouvrirPage(page);
  for (const nom of [titre, `${titre} (2)`]) {
    await choisir(page, MONTRE);
    await bouton(page, TEXTES.exempleOuvrir).click();
    await expect(page.locator('.apercu')).toHaveCount(0);
    await expect(nomProjet(page)).toHaveText(nom);
    await expect(onglet(page, TEXTES.ongletFichiers)).toHaveAttribute('aria-selected', 'true');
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
    await choisirCarte(page);
    await bouton(page, TEXTES.essayer).click();
    await expect(page.locator('.apercu')).toContainText(enCours('Sans titre'));
    // « En cours » shows a little before the board has the program.
    await expect.poll(async () => (await journal(page)).codes).toEqual([principal.contenu]);
    await bouton(page, TEXTES.arreter).click();
    await expect(page.getByText('Programme arrêté.')).toBeVisible();
    await expect(page.locator('.apercu')).not.toContainText(enCours('Sans titre'));
    await bouton(page, TEXTES.exempleFermer).click();
    await expect(codeProjet(page)).toHaveText("print('le mien')");
    await nombreDeProjets(page, 1);
  });

  test('an example that changes the board asks first; Cancel runs nothing', async ({ page }) => {
    const exemple = index.exemples.find((e) => e.confirmation);
    await ouvrirPage(page);
    await choisir(page, exemple.id);
    await choisirCarte(page);
    const question = page.getByRole('dialog', { name: TEXTES.confirmerEssaiTitre });
    await bouton(page, TEXTES.essayer).click();
    await expect(question).toContainText(exemple.confirmation);
    await expect(question.getByRole('button', { name: TEXTES.annuler })).toBeFocused();
    await question.getByRole('button', { name: TEXTES.annuler }).click();
    await expect(question).toHaveCount(0);
    await expect(bouton(page, TEXTES.essayer)).toBeFocused();
    expect(await journal(page)).toMatchObject({ connexions: 0, codes: [] });

    await bouton(page, TEXTES.essayer).click();
    await question.getByRole('button', { name: TEXTES.confirmerEssaiLancer }).click();
    await expect(question).toHaveCount(0);
    await expect.poll(async () => (await journal(page)).codes.length).toBe(1);
  });

  test('an example that cannot be tried says why, and can still be opened', async ({ page }) => {
    await ouvrirPage(page);
    const exemple = index.exemples.find((e) => e.essai === 'taille');
    await choisir(page, exemple.id);
    await choisirCarte(page);
    await expect(apercu(page, exemple)).toContainText(TEXTES.exempleSansEssai.taille);
    await expect(bouton(page, TEXTES.essayer)).toHaveCount(0);
    await expect(bouton(page, TEXTES.exempleOuvrir)).toBeEnabled();

    // The library of a Jacdac example is installed by the editor.
    await choisir(page, 'communication/jacdac-bouton');
    await expect(bouton(page, TEXTES.essayer)).toBeEnabled();
  });

  test('the preview closed during the run: Arrêter stays, an error has no link', async ({
    page,
  }) => {
    await ouvrirPage(page);
    await choisir(page, MONTRE);
    await choisirCarte(page);
    await bouton(page, TEXTES.essayer).click();
    await expect(bouton(page, TEXTES.arreter)).not.toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await bouton(page, TEXTES.exempleFermer).click();
    await expect(bouton(page, TEXTES.arreter)).not.toHaveAttribute('aria-disabled', 'true');
    // The error must come from the program: the board has to have it.
    await expect.poll(async () => (await journal(page)).codes.length).toBe(1);
    await page.evaluate(() => window.__carte.echouer());
    const encart = page.getByRole('group', { name: TEXTES.erreurExplication });
    await expect(encart).toContainText(TEXTES.erreurs.zero.titre);
    await expect(encart.getByRole('button')).toHaveCount(0);
    await expect(sortie(page)).toContainText('ZeroDivisionError');

    await choisir(page, MONTRE);
    await choisirCarte(page);
    await bouton(page, TEXTES.essayer).click();
    await expect(page.locator('.etat-carte')).toHaveText(TEXTES.etatsCarte.programme);
    await bouton(page, TEXTES.exempleFermer).click();
    // Stopped before the board has it, the run is cancelled: another message.
    await expect.poll(async () => (await journal(page)).codes.length).toBe(2);
    await bouton(page, TEXTES.arreter).click();
    await expect(page.getByText('Programme arrêté.')).toBeVisible();
  });

  test('an error of the project, with a preview open: its link goes back to the line', async ({
    page,
  }) => {
    await ouvrirPage(page);
    await codeProjet(page).fill('print(1)\n1/0');
    await choisirCarte(page);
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

  test('removed by a deployment: the examples have changed, reload the page', async ({ page }) => {
    let retire = true;
    await page.route(`**/exemples/${MONTRE}.json`, (r) =>
      retire ? r.fulfill({ status: 404 }) : r.continue(),
    );
    await ouvrirPage(page);
    await choisir(page, MONTRE);
    const zone = apercu(page, trouver(MONTRE));
    await expect(zone.getByRole('alert')).toHaveText(TEXTES.exemplesChanges);
    await expect(zone.getByRole('button', { name: TEXTES.reessayer })).toHaveCount(0);
    retire = false;
    await zone.getByRole('button', { name: TEXTES.rechargerPage }).click();
    await expect(page.locator('.apercu')).toHaveCount(0);
    await choisir(page, MONTRE);
    await expect(codeApercu(page)).toContainText('from steami import Screen');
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

  test('shows its entry in the list, then leaves the groups to the student', async ({ page }) => {
    // Far down the list: the last one of the last group.
    const { cle } = index.groupes.at(-1);
    const exemple = index.exemples.filter((e) => e.groupe === cle && !e.varianteDe).at(-1);
    await ouvrirPage(page, `/?exemple=${exemple.id}`);
    await expect(apercu(page, exemple)).toBeVisible();
    const groupe = page.locator(`[data-groupe="${cle}"]`);
    const entree = groupe.locator('.exemple[aria-current="true"]');
    await expect(entree).toContainText(exemple.titre);
    await expect(entree).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.exemples *:focus')).toHaveCount(0);
    const titre = groupe.locator('.exemples-groupe');
    await titre.click();
    await expect(titre).toHaveAttribute('aria-expanded', 'false');
    // Another tab and back: closed, it stays so.
    await onglet(page, TEXTES.ongletFichiers).click();
    await onglet(page, TEXTES.ongletExemples).click();
    await expect(titre).toHaveAttribute('aria-expanded', 'false');
  });

  test('of a variant: the list shows the example that it is close to', async ({ page }) => {
    const variante = index.exemples.filter((e) => e.varianteDe).at(-1);
    await ouvrirPage(page, `/?exemple=${variante.id}`);
    await expect(apercu(page, variante)).toBeVisible();
    await expect(page.locator(`[data-exemple="${variante.varianteDe}"]`)).toBeInViewport({
      ratio: 1,
    });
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

// The lines of code that can be read whole: in the panel, and under nothing else.
const lignesVues = (page) =>
  page.evaluate(() => {
    const code = document.querySelector('.apercu .cm-scroller');
    const haut = code.getBoundingClientRect().top;
    const zone = document.querySelector('.apercu').getBoundingClientRect();
    const bas = Math.min(haut + code.clientHeight, zone.bottom, window.innerHeight);
    return [...code.querySelectorAll('.cm-line')].filter((ligne) => {
      const r = ligne.getBoundingClientRect();
      if (r.top < Math.max(haut, zone.top) || r.bottom > bas) return false;
      return [r.top + 1, r.bottom - 1].every((y) =>
        code.contains(document.elementFromPoint(r.left + 8, y)),
      );
    }).length;
  });

// The worst example of each kind, for the height of the header.
function piresExemples() {
  const pire = (garder, taille) =>
    index.exemples.filter(garder).reduce((a, b) => (taille(b) > taille(a) ? b : a));
  const texte = (e) => e.titre.length + e.description.length + (e.materiel ?? '').length;
  return {
    simple: trouver(MONTRE),
    'longest title': pire(
      () => true,
      (e) => e.titre.length,
    ),
    'longest description': pire(
      () => true,
      (e) => e.description.length,
    ),
    'V1a/V1b': pire((e) => e.revisions, texte),
    'V1a/V1b, the reviewed one': trouver('apds9960/color-lamp'),
    'added files': pire(
      (e) => !e.essai && e.fichiers.length > 1,
      (e) => 1000 * e.fichiers.length + texte(e),
    ),
    'all at once': trouver('activites/demo'),
  };
}

for (const [width, height] of [
  [1280, 800],
  [1280, 720],
  [700, 800],
  [700, 860],
]) {
  test(`${width}x${height}, advice open: code, buttons and warnings are in view`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width, height });
    await installerFausseCarte(page);
    await ouvrirPage(page);
    await choisirCarte(page);
    await expect(page.locator('.conseil')).toBeVisible();
    for (const [cas, exemple] of Object.entries(piresExemples())) {
      await test.step(`${cas}: ${exemple.id}`, async () => {
        await choisir(page, exemple.id);
        await expect(codeApercu(page)).toBeVisible();
        const zone = apercu(page, exemple);
        const refus = exemple.essai && TEXTES.exempleSansEssai[exemple.essai];
        const enVue = async (lignes, avecPhrase = true) => {
          await expect.soft
            .poll(() => lignesVues(page), { message: cas })
            .toBeGreaterThanOrEqual(lignes);
          for (const nom of [
            TEXTES.exempleFermer,
            TEXTES.exempleOuvrir,
            TEXTES.cibles.simulateur.nom,
            TEXTES.cibles.carte.nom,
            ...(refus ? [] : [TEXTES.essayer, TEXTES.arreter]),
          ]) {
            await expect
              .soft(zone.getByRole('button', { name: nom, exact: true }), `${cas}: ${nom}`)
              .toBeInViewport({ ratio: 1 });
          }
          // Whole or in short, never only behind the button.
          const phrases = [
            ...(exemple.revisions
              ? [
                  TEXTES.exempleAvertissement(exemple.revisions),
                  TEXTES.exempleAvertissementBref(exemple.revisions),
                ]
              : []),
            ...(refus ? [refus, TEXTES.exempleSansEssaiBref[exemple.essai]] : []),
          ];
          if (avecPhrase && phrases.length > 0) {
            const vue = phrases
              .map((t) => zone.getByText(t, { exact: true }).filter({ visible: true }))
              .reduce((a, b) => a.or(b));
            await expect.soft(vue.first(), `${cas}: the sentence`).toBeInViewport({ ratio: 1 });
            // Not cut on the side either.
            const coupe = await vue.first().evaluate((p) => p.scrollWidth - p.clientWidth);
            expect.soft(coupe, `${cas}: the sentence`).toBeLessThanOrEqual(1);
          }
        };
        await enVue(3);

        const suite = zone.getByRole('button', { name: TEXTES.exempleSuite, exact: true });
        const lien = zone.getByRole('link');
        if ((await suite.count()) === 0) {
          await expect.soft(lien, cas).toBeInViewport({ ratio: 1 });
          return;
        }
        await expect(suite).toHaveAttribute('aria-expanded', 'false');
        await suite.click();
        const reduire = zone.getByRole('button', { name: TEXTES.exempleReduire, exact: true });
        await expect(reduire).toBeFocused();
        await expect(reduire).toHaveAttribute('aria-expanded', 'true');
        // Some code at least, while the text is read.
        await enVue(1);
        // Stuck to the bottom of a box of fractional height: a part of a pixel may stay out.
        await verifierEnVue(reduire, { message: cas, souple: true });
        // Nothing is cut any more, up to the end of the text.
        const coupe = await zone
          .locator('.apercu-description')
          .evaluate((p) => p.scrollHeight - p.clientHeight);
        expect.soft(coupe, cas).toBeLessThanOrEqual(1);
        if (refus)
          await expect.soft(zone.getByText(refus).filter({ visible: true })).toHaveCount(1);
        await lien.scrollIntoViewIfNeeded();
        // Scrolled to: a part of a pixel may stay out.
        await verifierEnVue(lien, { message: cas, souple: true });
        await enVue(1, false);
        await reduire.click();
        await expect(suite).toBeFocused();
        // Opened again, from the top.
        await suite.click();
        await enVue(1);
        await reduire.click();
      });
    }
  });
}

test('a panel high enough shows the whole header', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await installerFausseCarte(page);
  await ouvrirPage(page);
  const montre = trouver(MONTRE);
  await choisir(page, MONTRE);
  await expect(codeApercu(page)).toBeVisible();
  const zone = apercu(page, montre);
  const groupe = index.groupes.find((g) => g.cle === montre.groupe).nom;
  await expect(zone.getByText(TEXTES.exempleGroupe(groupe))).toBeInViewport({ ratio: 1 });
  await expect(zone.getByText(montre.materiel)).toBeInViewport({ ratio: 1 });
  await expect(zone.getByRole('link')).toBeInViewport({ ratio: 1 });
  await expect(bouton(page, TEXTES.exempleSuite)).toHaveCount(0);
  expect(await lignesVues(page)).toBeGreaterThanOrEqual(3);

  // Lower, then as before: the header follows the panel.
  await page.setViewportSize({ width: 1280, height: 560 });
  await expect(bouton(page, TEXTES.exempleSuite)).toBeVisible();
  await expect(zone.getByRole('link')).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(zone.getByRole('link')).toBeVisible();
  await expect(bouton(page, TEXTES.exempleSuite)).toHaveCount(0);
});

test('the opening is told to screen readers, and the focus stays', async ({ page }) => {
  await ouvrirPage(page);
  const montre = trouver(MONTRE);
  const annonce = page.locator('.editeur > [role="status"]');
  await expect(annonce).toHaveText('');
  await choisir(page, MONTRE);
  await expect(annonce).toHaveText(TEXTES.exempleAnnonce(montre.titre));
  await expect(page.locator('.exemple[aria-current]')).toBeFocused();
  await bouton(page, TEXTES.exempleFermer).click();
  await expect(annonce).toHaveText('');
});
