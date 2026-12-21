// Opening a short link (#p=) with the real service: what is shown meanwhile, what
// keeps or removes the link of the address, and what leaves the browser.
import { expect, test } from '@playwright/test';
import { compresserProjet } from '../src/projet/partage.mjs';
import {
  chiffrer,
  deriver,
  empreinte,
  tirerJeton,
  tirerSlug,
} from '../src/partage/chiffrement.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { saisir } from './navigateurs.mjs';

const T = TEXTES.partage;
const E = T.ouverture.erreurs;
const SERVICE = `http://localhost:${process.env.PORT_SERVICE_PARTAGE || '8091'}`;
const COPIES = `${SERVICE}/v1/copies/**`;
const MONTRE = 'ecran/montre';

const code = (page) => page.locator('.cm-content');
const nomProjet = (page) => page.locator('header .projet-nom');
const avis = (page) => page.locator('.avis');
const region = (page) => page.locator('p.sr-seul[role=status]').first();
const action = (zone, nom) => zone.getByRole('button', { name: nom, exact: true });
const bouton = (page, nom) => action(page.getByRole('navigation', { name: 'Projet' }), nom);
const fragment = (page) => new URL(page.url()).hash;
const coller = (page, hash) =>
  page.evaluate((h) => {
    window.location.hash = h;
  }, hash);

// A copy put on the service, without a browser.
async function deposer(request, nom = 'Du professeur', contenu = 'print("prof")\n') {
  const slug = tirerSlug();
  const jeton = tirerJeton();
  const { id } = await deriver(slug);
  const projet = { nom, fichiers: [{ nom: 'main.py', contenu }] };
  const reponse = await request.put(`${SERVICE}/v1/copies/${id}`, {
    headers: {
      'X-Empreinte-Jeton': await empreinte(jeton),
      'Content-Type': 'application/octet-stream',
    },
    data: Buffer.from(await chiffrer(slug, await compresserProjet(projet))),
  });
  expect(reponse.status()).toBe(201);
  const supprimer = () =>
    request.delete(`${SERVICE}/v1/copies/${id}`, { headers: { Authorization: `Bearer ${jeton}` } });
  return { hash: `#p=${slug}`, id, supprimer };
}

async function renommer(page, nom) {
  await nomProjet(page).click();
  const champ = page.getByRole('textbox', { name: 'Nom du projet' });
  await saisir(champ, nom);
  await expect(champ).toHaveValue(nom);
  await champ.press('Enter');
  await expect(nomProjet(page)).toHaveText(nom);
}

// A saved project « Le mien », then the page left: the next address is a load.
async function avoirUnProjet(page) {
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  await renommer(page, 'Le mien');
  await expect(page.locator('header')).toContainText('Enregistré');
  await page.goto('about:blank');
}

// Holds the readings of the service until liberer().
async function retenir(page, motif = COPIES) {
  let liberer;
  const retenue = new Promise((r) => (liberer = r));
  await page.route(motif, async (r) => {
    await retenue;
    await r.continue().catch(() => {});
  });
  return liberer;
}

test('created in a browser, opened in another, deleted, then opened again; nothing tells which project', async ({
  browser,
  baseURL,
}) => {
  const NOM = 'Zephyrin-4821';
  const demandes = [];
  const suivre = (contexte) => contexte.on('request', (r) => demandes.push(r));

  const auteur = await browser.newContext({ baseURL });
  suivre(auteur);
  const a = await auteur.newPage();
  await a.goto('/');
  await expect(code(a)).toBeVisible();
  await renommer(a, NOM);
  await code(a).click();
  await a.keyboard.press('Control+a');
  await a.keyboard.type('print("de loin")');
  await bouton(a, 'Partager le lien').click();
  const dialogue = a.getByRole('dialog', { name: T.titre(NOM) });
  await action(dialogue, T.creer).click();
  const champ = dialogue.getByRole('textbox', { name: T.lien });
  await expect(champ).toBeVisible();
  const lien = await champ.inputValue();
  const slug = lien.split('#p=')[1];

  const lecteur = await browser.newContext({ baseURL });
  suivre(lecteur);
  const b = await lecteur.newPage();
  await b.goto(lien);
  await expect(nomProjet(b)).toHaveText(`${NOM} (partagé)`);
  await expect(code(b)).toContainText('print("de loin")');
  await expect(avis(b)).toHaveCount(0);
  await expect.poll(() => fragment(b)).toBe('');
  // It is an ordinary project: still there after a reload.
  await expect(b.locator('header')).toContainText('Enregistré');
  await b.reload();
  await expect(nomProjet(b)).toHaveText(`${NOM} (partagé)`);

  await action(dialogue, T.supprimerCopie).click();
  await expect(dialogue.getByRole('status')).toHaveText(T.supprimee);
  const autre = await browser.newContext({ baseURL });
  suivre(autre);
  const c = await autre.newPage();
  await c.goto(lien);
  await expect(avis(c)).toContainText(
    'Cette copie a été supprimée. Le dernier projet est affiché à la place.',
  );
  await expect(nomProjet(c)).toHaveText('Sans titre');
  await expect.poll(() => fragment(c)).toBe('');

  // Everything the browsers sent, to the service and to the site.
  const auService = demandes.filter((r) => r.url().startsWith(SERVICE));
  for (const methode of ['PUT', 'GET', 'DELETE']) {
    expect(auService.some((r) => r.method() === methode)).toBe(true);
  }
  expect(demandes.some((r) => r.url().startsWith(baseURL))).toBe(true);
  for (const r of demandes) {
    // request.url() holds the fragment, which does not leave the browser.
    const url = r.url().split('#')[0];
    const entetes = Object.entries(await r.allHeaders()).map((e) => e.join(': '));
    const corps = r.postDataBuffer();
    const envoye = [url, decodeURIComponent(url), ...entetes, corps?.toString('latin1') ?? ''].join(
      '\n',
    );
    expect(envoye, url).not.toContain(slug);
    expect(envoye, url).not.toContain(NOM);
  }
  await Promise.all([auteur.close(), lecteur.close(), autre.close()]);
});

test('during the reading: the last project is there and can be edited, the link stays', async ({
  page,
  request,
}) => {
  const { hash } = await deposer(request);
  await avoirUnProjet(page);
  const liberer = await retenir(page);
  await page.goto(`/${hash}`);
  await expect(nomProjet(page)).toHaveText('Le mien');
  await expect(avis(page).locator('p')).toHaveText('Ouverture du projet partagé…');
  await expect(region(page)).toHaveText('Ouverture du projet partagé…');
  await expect(avis(page).getByRole('button')).toHaveText(['Annuler']);
  expect(fragment(page)).toBe(hash);
  await code(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('a = 1');

  liberer();
  await expect(nomProjet(page)).toHaveText('Du professeur (partagé)');
  await expect(avis(page)).toHaveCount(0);
  await expect(region(page)).toHaveText('');
  await expect.poll(() => fragment(page)).toBe('');
  // The other one is intact, with what was typed meanwhile.
  await bouton(page, 'Ouvrir').click();
  await page.getByRole('button', { name: /^Le mien/ }).click();
  await expect(code(page)).toHaveText('a = 1');
});

test('cancelled: the link is kept, the late answer opens nothing, Réessayer opens it', async ({
  page,
  request,
}) => {
  const { hash } = await deposer(request);
  const liberer = await retenir(page);
  await page.goto(`/${hash}`);
  await action(avis(page), 'Annuler').click();
  await expect(avis(page).locator('p')).toHaveText(E.annule);
  await expect(page.locator('.application')).toBeFocused();
  liberer();
  await page.unroute(COPIES);
  await page.waitForLoadState('networkidle');
  await expect(nomProjet(page)).toHaveText('Sans titre');
  expect(fragment(page)).toBe(hash);
  await action(avis(page), 'Réessayer').click();
  await expect(nomProjet(page)).toHaveText('Du professeur (partagé)');
  await expect.poll(() => fragment(page)).toBe('');
});

test('no network, then a service that does not answer: the link is kept, then it opens', async ({
  context,
  page,
  request,
}) => {
  const { hash } = await deposer(request);
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  await context.setOffline(true);
  await coller(page, hash);
  await expect(page.getByRole('alert').locator('p')).toHaveText(
    'Pas de réseau : le projet partagé n’a pas pu être lu. Le lien est toujours dans l’adresse.',
  );
  await expect(avis(page).getByRole('button')).toHaveText(['Réessayer', 'Fermer']);
  expect(fragment(page)).toBe(hash);

  // A page of a school filter instead of the service.
  await context.setOffline(false);
  await page.route(COPIES, (r) =>
    r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, body: '<html></html>' }),
  );
  await action(avis(page), 'Réessayer').click();
  await expect(page.getByRole('alert').locator('p')).toHaveText(E.panne);
  expect(fragment(page)).toBe(hash);

  await page.unroute(COPIES);
  await action(avis(page), 'Réessayer').click();
  await expect(nomProjet(page)).toHaveText('Du professeur (partagé)');
  await expect.poll(() => fragment(page)).toBe('');
});

test('the definitive errors: told, the last project stays, the link goes away', async ({
  page,
  request,
}) => {
  const supprimee = await deposer(request);
  await supprimee.supprimer();
  const entiere = await deposer(request);
  await avoirUnProjet(page);
  await page.goto('/');
  for (const [hash, texte] of [
    [supprimee.hash, 'Cette copie a été supprimée. Le dernier projet est affiché à la place.'],
    [
      `#p=${tirerSlug()}`,
      'Copie introuvable : elle a expiré, ou le lien a été mal recopié. Le dernier projet est affiché à la place.',
    ],
    [
      entiere.hash.slice(0, -1),
      'Lien incomplet : il manque la fin de l’adresse. Le recopier en entier.',
    ],
  ]) {
    await coller(page, hash);
    await expect(page.getByRole('alert').locator('p')).toHaveText(texte);
    await expect(avis(page).getByRole('button')).toHaveText(['Fermer']);
    await expect(nomProjet(page)).toHaveText('Le mien');
    await expect.poll(() => fragment(page)).toBe('');
    await action(avis(page), 'Fermer').click();
    await expect(avis(page)).toHaveCount(0);
  }
  // A copy damaged on its way: the header of the service, but another content.
  await page.route(COPIES, async (r) => {
    const reponse = await r.fetch();
    await r.fulfill({ response: reponse, body: Buffer.alloc(60, 1) });
  });
  await coller(page, entiere.hash);
  await expect(page.getByRole('alert').locator('p')).toHaveText(E.illisible);
  await expect.poll(() => fragment(page)).toBe('');
  // Larger than any copy of the editor.
  await page.unroute(COPIES);
  await page.route(COPIES, async (r) => {
    const reponse = await r.fetch();
    await r.fulfill({ response: reponse, body: Buffer.alloc(1048577, 1) });
  });
  await coller(page, entiere.hash);
  await expect(page.getByRole('alert').locator('p')).toHaveText(
    'Cette copie est trop volumineuse pour être ouverte.',
  );
  await expect(avis(page).getByRole('button')).toHaveText(['Fermer']);
  await expect.poll(() => fragment(page)).toBe('');
});

test('two links pasted one after the other: only the last one opens', async ({ page, request }) => {
  const un = await deposer(request, 'Un');
  const deux = await deposer(request, 'Deux');
  await page.goto('/');
  await expect(code(page)).toBeVisible();
  const liberer = await retenir(page, `${SERVICE}/v1/copies/${un.id}`);
  await coller(page, un.hash);
  await expect(avis(page)).toBeVisible();
  await coller(page, deux.hash);
  await expect(nomProjet(page)).toHaveText('Deux (partagé)');
  liberer();
  await page.waitForLoadState('networkidle');
  await bouton(page, 'Ouvrir').click();
  const liste = page.getByRole('dialog', { name: TEXTES.ouvrirTitre });
  await expect(liste.locator('.projet-ligne')).toHaveCount(2);
  await expect(liste).not.toContainText('Un (partagé)');
});

test('unsaved work: the usual question; cancelling keeps the link, another link replaces it', async ({
  page,
  request,
}) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (window.__plein) throw new DOMException('full', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  const un = await deposer(request, 'Un');
  const deux = await deposer(request, 'Deux');
  await page.goto('/');
  await expect(page.locator('header')).toContainText('Enregistré');
  await page.evaluate(() => {
    window.__plein = true;
  });
  await code(page).click();
  await page.keyboard.press('Control+a');
  await page.keyboard.type('a = 1');
  await expect(page.getByRole('alert')).toContainText('Enregistrement impossible');
  await action(page.locator('.alerte'), TEXTES.fermerMessage).click();

  await coller(page, un.hash);
  const question = page.getByRole('dialog', { name: TEXTES.quitterTitre });
  await expect(question).toBeVisible();
  // Nothing to cancel there: the question has its own button.
  await expect(avis(page).locator('p')).toHaveText(T.ouverture.enCours);
  await expect(avis(page).locator('button')).toHaveCount(0);
  await action(question, 'Annuler').click();
  await expect(question).toHaveCount(0);
  await expect(avis(page).locator('p')).toHaveText(E.annule);
  await expect(code(page)).toHaveText('a = 1');
  expect(fragment(page)).toBe(un.hash);
  // The focus stays where the shortcuts are listened to.
  expect(await page.evaluate(() => document.activeElement.closest('.application') !== null)).toBe(
    true,
  );

  await action(avis(page), 'Réessayer').click();
  await expect(question).toBeVisible();
  // Another link while the question is there: it is asked for that one.
  const liberer = await retenir(page);
  await coller(page, deux.hash);
  await expect(question).toHaveCount(0);
  liberer();
  await expect(question).toBeVisible();
  await page.evaluate(() => {
    window.__plein = false;
  });
  await action(question, TEXTES.quitterSans).click();
  await expect(nomProjet(page)).toHaveText('Deux (partagé)');
  await expect.poll(() => fragment(page)).toBe('');
});

test('a link pasted on #preparer, the editor never seen then seen; leaving gives up the reading', async ({
  page,
  request,
}) => {
  const un = await deposer(request, 'Un');
  const deux = await deposer(request, 'Deux');
  await page.goto('/#preparer');
  await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
  await coller(page, un.hash);
  await expect(nomProjet(page)).toHaveText('Un (partagé)');
  await coller(page, '#preparer');
  await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
  await coller(page, deux.hash);
  await expect(nomProjet(page)).toHaveText('Deux (partagé)');

  const liberer = await retenir(page);
  await coller(page, un.hash);
  await expect(avis(page)).toBeVisible();
  await coller(page, '#preparer');
  liberer();
  await expect(page.getByRole('heading', { name: 'Préparer les cartes' })).toBeVisible();
  await expect.poll(() => fragment(page)).toBe('#preparer');
  await page.getByRole('link', { name: 'Retour à l’éditeur' }).click();
  await expect(nomProjet(page)).toHaveText('Deux (partagé)');
  await expect(avis(page)).toHaveCount(0);
});

test('?exemple= is ignored beside a short link', async ({ page, request }) => {
  const { hash } = await deposer(request);
  await page.goto(`/?exemple=${encodeURIComponent(MONTRE)}${hash}`);
  await expect(nomProjet(page)).toHaveText('Du professeur (partagé)');
  await expect(code(page)).toContainText('print("prof")');
  await expect(page.locator('.apercu')).toHaveCount(0);
  expect(new URL(page.url()).search).toBe('');
});
