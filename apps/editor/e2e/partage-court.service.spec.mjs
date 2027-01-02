// The dialog « Partager » with the real service (second site, see
// playwright.config.mjs): the states of the mock-up, then what can go wrong.
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { permettreCopie, saisir, texteColle, verifierNom } from './navigateurs.mjs';

const T = TEXTES.partage;
const SERVICE = `http://localhost:${process.env.PORT_SERVICE_PARTAGE || '8091'}`;
const COPIES = `${SERVICE}/v1/copies/**`;

const bouton = (page, nom) =>
  page.getByRole('navigation', { name: 'Projet' }).getByRole('button', { name: nom, exact: true });
const nomProjet = (page) => page.locator('header .projet-nom');
const code = (page) => page.locator('.cm-content');
const dialogue = (page, nom = 'Station météo') => page.getByRole('dialog', { name: T.titre(nom) });
const liste = (page) => page.getByRole('dialog', { name: TEXTES.ouvrirTitre });
const suppression = (page, nom = 'Station météo') =>
  page.getByRole('dialog', { name: T.supprimerTitre(nom) });
const copies = (page) => dialogue(page).locator('.partage-copie');
const champ = (page) => dialogue(page).getByRole('textbox', { name: T.lien });
const action = (zone, nom) => zone.getByRole('button', { name: nom, exact: true });

async function remplacer(page, texte) {
  await code(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type(texte);
}

async function ouvrir(page, nom = 'Station météo') {
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  await nomProjet(page).click();
  const champNom = page.getByRole('textbox', { name: 'Nom du projet' });
  await saisir(champNom, nom);
  await expect(champNom).toHaveValue(nom);
  await champNom.press('Enter');
  await expect(nomProjet(page)).toHaveText(nom);
}

async function ouvrirDialogue(page) {
  await bouton(page, 'Partager le lien').click();
  await expect(dialogue(page)).toBeVisible();
}

async function creer(page) {
  await action(dialogue(page), T.creer).click();
  await expect(champ(page)).toBeVisible();
  return champ(page).inputValue();
}

// Shares the project n times and closes the dialog: the links.
async function partager(page, n = 1) {
  const liens = [];
  for (let i = 0; i < n; i += 1) {
    await ouvrirDialogue(page);
    liens.push(await creer(page));
    await action(dialogue(page), TEXTES.fermer).click();
    await expect(dialogue(page)).toHaveCount(0);
  }
  return liens;
}

// What this browser keeps, read in its base.
const enBase = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const ouverture = indexedDB.open('steami-copies');
        ouverture.onerror = () => reject(ouverture.error);
        ouverture.onsuccess = () => {
          const base = ouverture.result;
          const tout = base.transaction('copies').objectStore('copies').getAll();
          tout.onsuccess = () => {
            base.close();
            resolve(tout.result);
          };
        };
      }),
  );

const statut = async (page, id) => (await page.request.get(`${SERVICE}/v1/copies/${id}`)).status();

function suivreDemandes(page) {
  const demandes = [];
  page.on('request', (r) => {
    if (r.url().startsWith(SERVICE) && r.method() !== 'OPTIONS') demandes.push(r);
  });
  return demandes;
}

// The program replaced by one that no link can hold.
async function projetLong(page) {
  await code(page).click();
  await page.keyboard.press('Control+a');
  const long = Array.from({ length: 20_000 }, () =>
    String.fromCharCode(33 + Math.floor(Math.random() * 90)),
  ).join('');
  await page.keyboard.insertText(long);
  await expect(code(page)).not.toContainText('from steami');
}

async function demanderSuppression(page, nom = 'Station météo') {
  await bouton(page, 'Ouvrir').click();
  await page.getByRole('button', { name: `Supprimer ${nom}`, exact: true }).click();
}

test('states 1 and 2: nothing is sent before the click, then the link is there', async ({
  context,
  page,
}) => {
  await permettreCopie(context);
  const demandes = suivreDemandes(page);
  await ouvrir(page);
  await ouvrirDialogue(page);
  const d = dialogue(page);
  await expect(d).toContainText(
    'Une copie du projet est chiffrée dans ce navigateur, puis envoyée. Le service qui la garde ne peut pas la lire.',
  );
  await expect(d).toContainText(
    'Toute personne qui a le lien peut ouvrir la copie et transmettre le lien. Ne pas y mettre de mot de passe ni de nom de famille.',
  );
  await expect(d).toContainText(
    'La copie est gardée au moins un an après sa dernière ouverture. Partage et données',
  );
  await expect(d.getByRole('link', { name: 'Partage et données' })).toHaveAttribute(
    'href',
    'partage-et-donnees.html',
  );
  await expect(d).not.toContainText(T.copies);
  await expect(action(d, 'Annuler')).toBeFocused();
  expect(demandes).toHaveLength(0);

  const lien = await creer(page);
  expect(lien).toMatch(new RegExp(`^${new URL(page.url()).origin}/#p=[A-Za-z0-9]{22}$`));
  await expect(champ(page)).toBeFocused();
  await expect(d).toContainText('Copie figée : les modifications suivantes n’y seront pas.');
  await expect(d).toContainText(
    'Pour la supprimer plus tard, revenir ici avec ce navigateur : un lien perdu ne peut pas être retrouvé. Partage et données',
  );
  await action(d, 'Copier').click();
  await expect(d.getByRole('status')).toHaveText(TEXTES.lienCopie);
  expect(await texteColle(context)).toBe(lien);

  // Neither the slug nor the token leaves with the sending.
  expect(demandes.map((r) => r.method())).toEqual(['PUT']);
  const [gardee] = await enBase(page);
  const slug = lien.split('#p=')[1];
  expect(gardee.slug).toBe(slug);
  const envoi = demandes[0].url() + JSON.stringify(demandes[0].headers());
  expect(envoi).not.toContain(slug);
  expect(envoi).not.toContain(gardee.jeton);
});

test('state 1 with copies: dated, a link copied again, a copy deleted', async ({
  context,
  page,
}) => {
  await permettreCopie(context);
  await ouvrir(page);
  const [premier, second] = await partager(page, 2);
  expect(premier).not.toBe(second);
  await ouvrirDialogue(page);
  const d = dialogue(page);
  await expect(d.getByRole('heading', { name: T.copies })).toBeVisible();
  await expect(copies(page)).toHaveCount(2);
  await expect(copies(page).first()).toContainText(/^\d{1,2}(er)? \S+ \d{4}, \d{2}:\d{2}/);
  // Two copies of the same minute do not read the same.
  const noms = await copies(page)
    .getByRole('button', { name: /^Copier le lien/ })
    .evaluateAll((l) => l.map((b) => b.ariaLabel));
  expect(new Set(noms).size).toBe(2);
  await expect(copies(page).first()).toContainText('Copie figée à cette date');

  await copies(page)
    .last()
    .getByRole('button', { name: /^Copier le lien/ })
    .click();
  await expect(d.getByRole('status')).toHaveText(TEXTES.lienCopie);
  expect(await texteColle(context)).toBe(premier);

  const ancienne = (await enBase(page)).find((c) => premier.endsWith(c.slug));
  expect(await statut(page, ancienne.id)).toBe(200);
  await copies(page)
    .last()
    .getByRole('button', { name: /^Supprimer/ })
    .click();
  await expect(d.getByRole('status')).toHaveText(T.supprimee);
  await expect(d.getByRole('status')).toBeFocused();
  await expect(copies(page)).toHaveCount(1);
  expect(await statut(page, ancienne.id)).toBe(410);
});

test('a copy deleted from its link; a failed deletion keeps it', async ({ page }) => {
  await ouvrir(page);
  await ouvrirDialogue(page);
  await creer(page);
  const d = dialogue(page);
  await page.route(COPIES, (r) => r.abort());
  await action(d, T.supprimerCopie).click();
  await expect(d.getByRole('status')).toHaveText(T.nonSupprimee);
  await expect(champ(page)).toBeVisible();
  expect(await enBase(page)).toHaveLength(1);
  await page.unroute(COPIES);
  await action(d, T.supprimerCopie).click();
  await expect(d.getByRole('status')).toHaveText(T.supprimee);
  await expect(action(d, T.creer)).toBeVisible();
  // Nothing is left to cancel.
  await expect(action(d, TEXTES.fermer)).toBeVisible();
  await expect(action(d, TEXTES.annuler)).toHaveCount(0);
  expect(await enBase(page)).toHaveLength(0);
});

test('a double click, or the dialog closed during the sending: a single copy, listed', async ({
  page,
}) => {
  const demandes = suivreDemandes(page);
  await ouvrir(page);
  let liberer;
  const retenue = new Promise((r) => (liberer = r));
  await page.route(COPIES, async (r) => {
    await retenue;
    await r.continue();
  });
  await ouvrirDialogue(page);
  const d = dialogue(page);
  await action(d, T.creer).dblclick();
  await expect(d.getByRole('status')).toHaveText(T.envoi);
  await expect(action(d, T.creer)).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);

  // Opened again meanwhile: the same sending, not another one.
  await ouvrirDialogue(page);
  await expect(d.getByRole('status')).toHaveText(T.envoi);
  await action(d, T.creer).click({ force: true });
  await action(d, TEXTES.fermer).click();
  liberer();
  await expect.poll(async () => (await enBase(page)).map((c) => c.etat)).toEqual(['en-ligne']);
  expect(demandes.filter((r) => r.method() === 'PUT')).toHaveLength(1);
  await ouvrirDialogue(page);
  await expect(copies(page)).toHaveCount(1);
  await expect(copies(page)).toContainText(T.copieFigee);
});

test('state 3: the service is down, the long link instead, then a new try', async ({
  context,
  page,
}) => {
  await permettreCopie(context);
  await ouvrir(page);
  await page.route(COPIES, (r) => r.abort());
  await ouvrirDialogue(page);
  const d = dialogue(page);
  await action(d, T.creer).click();
  await expect(d.getByRole('alert')).toHaveText(
    'Le service de partage ne répond pas : l’envoi de la copie n’a pas pu être confirmé. Le projet est intact.',
  );
  await expect(d).toContainText(
    /En attendant, le projet peut tenir en entier dans un lien long \(environ [\d\s]+ caractères\)\. Ce lien n’envoie rien au service, ne peut pas être supprimé, et certaines messageries le coupent\./,
  );
  await expect(action(d, 'Réessayer')).toBeFocused();
  await action(d, 'Copier le lien long').click();
  await expect(d.getByRole('status')).toHaveText(TEXTES.lienCopie);
  expect(await texteColle(context)).toContain('/#projet=');

  await page.unroute(COPIES);
  let liberer;
  const retenue = new Promise((r) => (liberer = r));
  await page.route(COPIES, async (r) => {
    await retenue;
    await r.continue();
  });
  await action(d, 'Réessayer').click();
  await expect(d.getByRole('status')).toHaveText(T.envoi);
  // Gone during the new try: the same failure again would be announced.
  await expect(d.getByRole('alert')).toHaveCount(0);
  liberer();
  await expect(champ(page)).toBeVisible();
  expect((await enBase(page)).map((c) => c.etat)).toEqual(['en-ligne']);
});

test('a project too long for a long link: Save instead; the refusals have their text', async ({
  page,
}) => {
  await ouvrir(page);
  await projetLong(page);
  let reponse;
  await page.route(COPIES, (r) =>
    r.request().method() === 'OPTIONS' ? r.continue() : r.fulfill(reponse),
  );
  const headers = {
    'X-Partage': '1',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'X-Partage',
  };
  reponse = { status: 507, headers, json: { erreur: 'plein' } };
  await ouvrirDialogue(page);
  const d = dialogue(page);
  await action(d, T.creer).click();
  await expect(d.getByRole('alert')).toHaveText(T.echecs.plein);
  await expect(d).toContainText(T.sansLienLong);
  await expect(action(d, 'Copier le lien long')).toHaveCount(0);
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    action(d, 'Enregistrer').click(),
  ]);
  verifierNom(telechargement, 'Station météo.py');

  reponse = { status: 429, headers, json: { erreur: 'quota-jour' } };
  await action(d, 'Réessayer').click();
  await expect(d.getByRole('alert')).toHaveText(T.echecs.trop);
  // A page of a school filter instead of the service.
  reponse = { status: 200, headers: { 'Access-Control-Allow-Origin': '*' }, body: '<html></html>' };
  await action(d, 'Réessayer').click();
  await expect(d.getByRole('alert')).toHaveText(T.echecs.panne);
});

test('a copy never confirmed stays in the list, and is sent again from there', async ({ page }) => {
  await ouvrir(page);
  await page.route(COPIES, (r) => r.abort());
  await ouvrirDialogue(page);
  const d = dialogue(page);
  await action(d, T.creer).click();
  await expect(d.getByRole('alert')).toBeVisible();
  await action(d, TEXTES.annuler).click();
  await page.unroute(COPIES);
  await ouvrirDialogue(page);
  await expect(copies(page)).toContainText(T.copieEnAttente);
  const [{ slug }] = await enBase(page);
  await copies(page)
    .getByRole('button', { name: /^Réessayer/ })
    .click();
  await expect(champ(page)).toBeVisible();
  // Another copy: the first one is deleted, its link was never given.
  await expect(champ(page)).not.toHaveValue(new RegExp(`#p=${slug}$`));
  expect((await enBase(page)).map((c) => c.etat)).toEqual(['en-ligne']);
});

test('state 4: a deleted project leaves its copies online, unless the box is checked', async ({
  page,
}) => {
  await ouvrir(page);
  await partager(page, 2);
  const ids = (await enBase(page)).map((c) => c.id);
  await demanderSuppression(page);
  const s = suppression(page);
  await expect(s).toContainText('Ce projet sera effacé de ce navigateur. Il a 2 copies en ligne.');
  await expect(s).toContainText(
    'Les liens déjà donnés ne s’ouvriront plus. Sans cette case, ils continuent de marcher, mais ne pourront plus être supprimés depuis ce navigateur.',
  );
  const boite = s.getByRole('checkbox', { name: 'Supprimer aussi les copies en ligne' });
  await expect(boite).not.toBeChecked();
  await expect(action(s, 'Annuler')).toBeFocused();
  // Escape only closes the question, and gives the focus back.
  await page.keyboard.press('Escape');
  await expect(s).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Supprimer Station météo' })).toBeFocused();

  await page.getByRole('button', { name: 'Supprimer Station météo' }).click();
  await action(s, 'Supprimer').click();
  await expect(nomProjet(page)).toHaveText('Sans titre');
  await expect.poll(() => enBase(page)).toEqual([]);
  for (const id of ids) expect(await statut(page, id)).toBe(200);
  await expect(liste(page).locator('.partage-restes')).toHaveText('');
});

test('with the box, the copies are deleted too', async ({ page }) => {
  await ouvrir(page);
  await partager(page, 1);
  const [{ id }] = await enBase(page);
  await demanderSuppression(page);
  const s = suppression(page);
  await expect(s).toContainText('Il a 1 copie en ligne.');
  await s.getByRole('checkbox').check();
  await action(s, 'Supprimer').click();
  await expect(liste(page).getByRole('status')).toHaveText(T.copiesSupprimees);
  await expect(nomProjet(page)).toHaveText('Sans titre');
  expect(await statut(page, id)).toBe(410);
  expect(await enBase(page)).toEqual([]);
});

test('with the box but no network: the project is gone, its copies are offered again', async ({
  page,
}) => {
  await ouvrir(page);
  await partager(page, 2);
  await page.route(COPIES, (r) => r.abort());
  await demanderSuppression(page);
  await suppression(page).getByRole('checkbox').check();
  await action(suppression(page), 'Supprimer').click();
  const l = liste(page);
  await expect(l.getByRole('status')).toHaveText(T.copiesRestantesEchec(2));
  await expect(page.getByRole('button', { name: 'Supprimer Station météo' })).toHaveCount(0);
  expect(await enBase(page)).toHaveLength(2);

  // Another day, with the network: the list of the projects still offers it.
  await page.unroute(COPIES);
  await page.reload();
  await expect(code(page)).toBeVisible();
  await bouton(page, 'Ouvrir').click();
  await expect(l.getByRole('status')).toHaveText(T.copiesRestantes(2));
  await action(l, T.reessayerSuppression).click();
  await expect(l.getByRole('status')).toHaveText(T.copiesSupprimees);
  await expect(l.getByRole('status')).toBeFocused();
  expect(await enBase(page)).toEqual([]);
});

test('a project never shared is deleted as before', async ({ page }) => {
  await ouvrir(page);
  await demanderSuppression(page);
  await expect(liste(page)).toContainText(TEXTES.supprimerProjetConfirmer('Station météo'));
  await action(liste(page), 'Supprimer').click();
  await expect(nomProjet(page)).toHaveText('Sans titre');
});

test('with the keyboard only: the link made, its field selected, the focus given back', async ({
  page,
}) => {
  await ouvrir(page);
  await bouton(page, 'Partager le lien').focus();
  await page.keyboard.press('Enter');
  const d = dialogue(page);
  await expect(action(d, 'Annuler')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(action(d, T.creer)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(champ(page)).toBeFocused();
  expect(await page.evaluate(() => window.getSelection().toString())).toContain('/#p=');
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(bouton(page, 'Partager le lien')).toBeFocused();
});

test('the clipboard refuses: the link is selected, to copy by hand', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) },
    });
  });
  await ouvrir(page);
  await partager(page);
  await ouvrirDialogue(page);
  await copies(page)
    .getByRole('button', { name: /^Copier le lien/ })
    .click();
  await expect(champ(page)).toBeFocused();
  await expect(dialogue(page).getByRole('status')).toHaveText(TEXTES.lienACopier);
});

test('the browser refuses to keep the copy: the link is made, with a warning', async ({ page }) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (nom, ...suite) {
      if (nom === 'steami-copies') throw new DOMException('no', 'SecurityError');
      return open.call(this, nom, ...suite);
    };
  });
  await ouvrir(page);
  await ouvrirDialogue(page);
  await creer(page);
  await expect(dialogue(page)).toContainText(T.nonGardee);
  await expect(champ(page)).toHaveAccessibleDescription(new RegExp(T.nonGardee.slice(0, 40)));
  // As long as the link is on screen, the copy can be deleted.
  await action(dialogue(page), T.supprimerCopie).click();
  await expect(dialogue(page).getByRole('status')).toHaveText(T.supprimee);
});

test('the saved file and the storage of the projects hold neither slug nor token', async ({
  page,
}) => {
  await ouvrir(page);
  await remplacer(page, 'print(1)');
  await partager(page);
  const [{ id, slug, jeton }] = await enBase(page);
  await page.getByRole('button', { name: TEXTES.ajouterFichier }).click();
  await saisir(page.getByRole('textbox', { name: 'Nom du fichier' }), 'b.py');
  await page.getByRole('textbox', { name: 'Nom du fichier' }).press('Enter');
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    bouton(page, 'Enregistrer').click(),
  ]);
  const zip = (await readFile(await telechargement.path())).toString('latin1');
  const stockage = await page.evaluate(async () => {
    const base = await new Promise((resolve) => {
      const o = indexedDB.open('steami-editeur');
      o.onsuccess = () => resolve(o.result);
    });
    const projets = await new Promise((resolve) => {
      const r = base.transaction('projets').objectStore('projets').getAll();
      r.onsuccess = () => resolve(r.result);
    });
    base.close();
    return JSON.stringify([projets, { ...localStorage }, { ...sessionStorage }]);
  });
  for (const secret of [id, slug, jeton]) {
    expect(zip).not.toContain(secret);
    expect(stockage).not.toContain(secret);
  }
});

test('the browser refuses, the dialog is closed during the sending: the link is in the list', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (nom, ...suite) {
      if (nom === 'steami-copies') throw new DOMException('no', 'SecurityError');
      return open.call(this, nom, ...suite);
    };
  });
  await ouvrir(page);
  let liberer;
  const retenue = new Promise((r) => (liberer = r));
  await page.route(COPIES, async (r) => {
    await retenue;
    await r.continue();
  });
  await ouvrirDialogue(page);
  const reponse = page.waitForResponse((r) => r.request().method() === 'PUT');
  await action(dialogue(page), T.creer).click();
  await page.keyboard.press('Escape');
  liberer();
  await reponse;
  await ouvrirDialogue(page);
  await expect(copies(page).or(champ(page))).toBeVisible();
  if (await champ(page).isVisible()) {
    await action(dialogue(page), TEXTES.fermer).click();
    await ouvrirDialogue(page);
  }
  await expect(copies(page)).toContainText(T.copieEnPage);
});

test('the browser refuses and the sending fails: the line says that it goes with the page', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (nom, ...suite) {
      if (nom === 'steami-copies') throw new DOMException('no', 'SecurityError');
      return open.call(this, nom, ...suite);
    };
  });
  await ouvrir(page);
  await page.route(COPIES, (r) => r.abort());
  await ouvrirDialogue(page);
  await action(dialogue(page), T.creer).click();
  await expect(dialogue(page).getByRole('alert')).toBeVisible();
  await action(dialogue(page), TEXTES.annuler).click();
  await ouvrirDialogue(page);
  await expect(copies(page)).toContainText(T.copieEnAttente);
  await expect(copies(page)).toContainText(T.attenteEnPage);
});

test('a full storage during a deletion: the copies are deleted online all the same', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, ...suite) {
      if (window.__plein && this.transaction.db.name === 'steami-copies')
        throw new DOMException('full', 'QuotaExceededError');
      return put.call(this, v, ...suite);
    };
  });
  await ouvrir(page);
  await partager(page);
  const [{ id }] = await enBase(page);
  await page.evaluate(() => {
    window.__plein = true;
  });
  await page.route(COPIES, (r) => r.abort());
  await demanderSuppression(page);
  await suppression(page).getByRole('checkbox').check();
  await action(suppression(page), 'Supprimer').click();
  const l = liste(page);
  await expect(l.getByRole('status')).toHaveText(T.copiesRestantesEchec(1, true));
  await expect(l.getByRole('status')).toContainText(
    'Réessayer ici avant de fermer cette page : ensuite, ce ne sera plus possible.',
  );
  await page.unroute(COPIES);
  await action(l, T.reessayerSuppression).click();
  await expect(l.getByRole('status')).toHaveText(T.copiesSupprimees);
  expect(await statut(page, id)).toBe(410);
});

test('a link to another project opened over a failure: its copy is not mixed with it', async ({
  page,
}) => {
  await ouvrir(page);
  await page.route(COPIES, (r) => r.abort());
  await ouvrirDialogue(page);
  await action(dialogue(page), T.creer).click();
  await expect(dialogue(page).getByRole('alert')).toBeVisible();
  const lien = await encoderPartage({
    nom: 'Autre',
    fichiers: [{ nom: 'main.py', contenu: 'x = 1' }],
  });
  await page.evaluate((f) => {
    window.location.hash = f;
  }, lien);
  const autre = dialogue(page, 'Autre (partagé)');
  await expect(action(autre, T.creer)).toBeVisible();
  await expect(autre.getByRole('alert')).toHaveCount(0);
});

test('two tabs: a creation request arriving after deletion never publishes a readable copy', async ({
  context,
  page,
}) => {
  await ouvrir(page);
  let libererPut;
  let putIntercepte;
  const attentePut = new Promise((r) => (putIntercepte = r));
  let idCopie = null;
  await page.route(COPIES, async (route) => {
    if (route.request().method() === 'PUT') {
      idCopie = route.request().url().split('/').pop();
      putIntercepte();
      await new Promise((r) => (libererPut = r));
    }
    await route.continue();
  });

  await ouvrirDialogue(page);
  await action(dialogue(page), T.creer).click();
  await attentePut;
  expect(idCopie).toBeTruthy();

  // Tab 1 closes the dialog and switches to a new project while the PUT stays in flight,
  // releasing the project lock so tab 2 can delete « Station météo ».
  await page.keyboard.press('Escape');
  await expect(dialogue(page)).toHaveCount(0);
  await bouton(page, 'Nouveau').click();
  await expect(nomProjet(page)).toHaveText('Sans titre');

  // Second tab deletes the project and its online copies while the PUT is still in flight.
  const deux = await context.newPage();
  await deux.goto('/');
  await expect(code(deux)).toBeVisible();
  await demanderSuppression(deux);
  await suppression(deux).getByRole('checkbox').check();
  await action(suppression(deux), 'Supprimer').click();
  // Deletion stays pending while tab 1's upload is still in flight (never confirms).
  await expect(liste(deux).getByRole('status')).toHaveText(T.copiesRestantesEchec(1, false));

  // Release the delayed PUT: the server receives it after tab 2's deletion (201),
  // but tab 1 re-checks the deletion decision, deletes it immediately and never keeps it.
  libererPut();
  await expect.poll(() => statut(page, idCopie)).toBe(410);
  await expect.poll(() => enBase(page)).toEqual([]);

  // Tab 2's retry now confirms 0 remaining copies.
  await action(liste(deux), T.reessayerSuppression).click();
  await expect(liste(deux).getByRole('status')).toHaveText(T.copiesSupprimees);
  await deux.close();
});

test('individual delete after a lost PUT response tombstones the slot so a delayed PUT gets 410', async ({
  page,
}) => {
  await ouvrir(page);
  let putCapture = null;
  await page.route(COPIES, async (route) => {
    if (route.request().method() === 'PUT' && !putCapture) {
      putCapture = {
        url: route.request().url(),
        empreinte: route.request().headers()['x-empreinte-jeton'],
        corps: route.request().postDataBuffer(),
      };
      await route.abort();
      return;
    }
    await route.continue();
  });

  await ouvrirDialogue(page);
  await action(dialogue(page), T.creer).click();
  await expect(dialogue(page).getByRole('alert')).toBeVisible();
  expect(putCapture).toBeTruthy();
  await action(dialogue(page), TEXTES.annuler).click();

  // Reopen the dialog and individually delete the waiting copy (404 -> tombstone).
  await ouvrirDialogue(page);
  await copies(page)
    .getByRole('button', { name: /^Supprimer/ })
    .click();
  await expect(dialogue(page).getByRole('status')).toHaveText(T.supprimee);
  expect(await enBase(page)).toEqual([]);

  // Now the delayed original PUT finally arrives at the service: rejected with 410, never readable.
  const id = putCapture.url.split('/').pop();
  const reponse = await page.request.put(putCapture.url, {
    headers: { 'x-empreinte-jeton': putCapture.empreinte },
    data: putCapture.corps,
  });
  expect(reponse.status()).toBe(410);
  expect(await statut(page, id)).toBe(410);
});

test('crashed sender tab while PUT is delayed: deletion from another tab blocks the late PUT with 410', async ({
  context,
  page,
}) => {
  await ouvrir(page);
  let putCapture = null;
  let captureFait;
  const attenteCapture = new Promise((r) => (captureFait = r));
  await page.route(COPIES, async (route) => {
    if (route.request().method() === 'PUT') {
      putCapture = {
        url: route.request().url(),
        empreinte: route.request().headers()['x-empreinte-jeton'],
        corps: route.request().postDataBuffer(),
      };
      captureFait();
      // Hold the PUT without answering until the sender tab closes/crashes.
      await new Promise(() => {});
    }
    await route.continue();
  });

  await ouvrirDialogue(page);
  await action(dialogue(page), T.creer).click();
  await attenteCapture;
  expect(putCapture).toBeTruthy();

  // Open a second tab, then close the sender tab abruptly (releasing its Web Locks
  // before any network error handler can run).
  const deux = await context.newPage();
  await page.close();
  await deux.goto('/');
  await expect(code(deux)).toBeVisible();

  // Second tab deletes the project and its online copies: 404 triggers tombstoning.
  await demanderSuppression(deux);
  await suppression(deux).getByRole('checkbox').check();
  await action(suppression(deux), 'Supprimer').click();
  await expect(liste(deux).getByRole('status')).toHaveText(T.copiesSupprimees);
  expect(await enBase(deux)).toEqual([]);

  // The delayed PUT finally reaches the service: rejected with 410 and never readable.
  const id = putCapture.url.split('/').pop();
  const reponse = await deux.request.put(putCapture.url, {
    headers: { 'x-empreinte-jeton': putCapture.empreinte },
    data: putCapture.corps,
  });
  expect(reponse.status()).toBe(410);
  expect(await statut(deux, id)).toBe(410);
  await deux.close();
});
