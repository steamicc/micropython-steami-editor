// The service worker that isolates the page (public/isolation.js), as a student meets it:
// a first visit, with or without a link, and the browsers where it cannot work.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { expect, test } from '@playwright/test';
import { encoderPartage } from '../src/projet/partage.mjs';
import { TEXTES } from '../src/textes/fr.mjs';
import { remplir } from './navigateurs.mjs';

// Asked for, because the configuration blocks the service workers in WebKit.
test.use({ serviceWorkers: 'allow' });

const code = (page) => page.locator('.cm-content');
const isolee = (page) => page.evaluate(() => window.crossOriginIsolated);

// The documents that the tab loads, from now on (about:blank left out: some browsers
// tell about it late).
function compterChargements(page) {
  const adresses = [];
  page.on('domcontentloaded', () => {
    if (page.url() !== 'about:blank') adresses.push(page.url());
  });
  return adresses;
}

// The page is open and stays there: a loop would load it again.
async function verifierCalme(page, chargements, nombre) {
  await expect(code(page)).toBeVisible();
  await remplir(page, 'print("calme")');
  await page.waitForTimeout(1500);
  await expect(code(page)).toHaveText('print("calme")');
  expect(chargements).toHaveLength(nombre);
}

test('a first visit: the page is isolated after one reload, and not reloaded again', async ({
  page,
}) => {
  const chargements = compterChargements(page);
  await page.goto('/');
  await verifierCalme(page, chargements, 2);
  expect(await isolee(page)).toBe(true);

  // The next visits open at once.
  await page.goto('about:blank');
  chargements.length = 0;
  await page.goto('/');
  await verifierCalme(page, chargements, 1);
  expect(await isolee(page)).toBe(true);
});

test('a sharing link opened on a first visit: the project is there, once', async ({ page }) => {
  const chargements = compterChargements(page);
  const projet = { nom: 'Du professeur', fichiers: [{ nom: 'main.py', contenu: 'print("prof")' }] };
  await page.goto(`/#${await encoderPartage(projet)}`);
  await expect(page.locator('header .projet-nom')).toHaveText('Du professeur (partagé)');
  await expect(code(page)).toHaveText('print("prof")');
  expect(await isolee(page)).toBe(true);
  expect(chargements).toHaveLength(2);
  expect(new URL(chargements[1]).hash).toBe(new URL(chargements[0]).hash);
});

test('?exemple= on a first visit: the preview of the example opens', async ({ page }) => {
  const chargements = compterChargements(page);
  await page.goto('/?exemple=ecran/montre');
  await expect(page.getByRole('button', { name: TEXTES.exempleOuvrir })).toBeVisible();
  expect(await isolee(page)).toBe(true);
  expect(chargements).toHaveLength(2);
  expect(chargements[1]).toContain('?exemple=ecran/montre');
});

// A loaded machine or a slow network: opened too early, the page would have no simulator.
test('a service worker slow to come: the page waits for it, and is isolated', async ({ page }) => {
  const chargements = compterChargements(page);
  await page.addInitScript(() => {
    const { register } = ServiceWorkerContainer.prototype;
    ServiceWorkerContainer.prototype.register = async function (...parametres) {
      await new Promise((r) => setTimeout(r, 3000));
      return register.apply(this, parametres);
    };
  });
  await page.goto('/');
  await expect(code(page)).toBeVisible({ timeout: 15_000 });
  expect(await isolee(page)).toBe(true);
  expect(chargements).toHaveLength(2);
});

// What a browser may do with the service worker; each one opens the page, without a loop.
const REFUS = {
  'refuses it': () => {
    ServiceWorkerContainer.prototype.register = () =>
      Promise.reject(new DOMException('denied', 'SecurityError'));
  },
  'does not have it': () => {
    Object.defineProperty(Navigator.prototype, 'serviceWorker', { get: () => undefined });
  },
  'never answers': () => {
    ServiceWorkerContainer.prototype.register = () => new Promise(() => {});
  },
};
for (const [nom, script] of Object.entries(REFUS)) {
  test(`a browser that ${nom}: the page opens, without a reload`, async ({ page }) => {
    const chargements = compterChargements(page);
    await page.addInitScript(script);
    await page.goto('/');
    // The one that never answers is waited for.
    await expect(code(page)).toBeVisible({ timeout: 20_000 });
    await verifierCalme(page, chargements, 1);
    expect(await isolee(page)).toBe(false);
  });
}

test('a service worker without effect and no storage: one reload, then the page opens', async ({
  page,
}) => {
  const chargements = compterChargements(page);
  await page.addInitScript(() => {
    Object.defineProperty(window, 'crossOriginIsolated', { get: () => false });
    // Never served by it either: nothing but the mark prevents the loop.
    Object.defineProperty(ServiceWorkerContainer.prototype, 'controller', { get: () => null });
    const refuser = () => {
      throw new DOMException('Access is denied for this document.', 'SecurityError');
    };
    for (const nom of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, nom, { configurable: true, get: refuser });
    }
    IDBFactory.prototype.open = refuser;
  });
  await page.goto('/');
  await verifierCalme(page, chargements, 2);
});

// A site around the editor, and odd answers: what vite preview does not give.
async function servir(repondre) {
  const serveur = createServer(repondre);
  await new Promise((r) => serveur.listen(0, 'localhost', r));
  return {
    url: `http://localhost:${serveur.address().port}`,
    fermer: () => {
      serveur.closeAllConnections();
      return new Promise((r) => serveur.close(r));
    },
  };
}

test('in a frame: the page opens at once, without a service worker', async ({ page, baseURL }) => {
  const hote = await servir((_, res) => {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<iframe src="${baseURL}/" width="1200" height="700"></iframe>`);
  });
  try {
    let chargements = 0;
    page.on('framenavigated', (f) => {
      if (f.url().startsWith(baseURL)) chargements += 1;
    });
    await page.goto(hote.url);
    const cadre = page.frameLocator('iframe');
    await expect(cadre.locator('.cm-content')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(chargements).toBe(1);
    const dedans = page.frames().find((f) => f.url().startsWith(baseURL));
    expect(
      await dedans.evaluate(async () => [
        window.crossOriginIsolated,
        (await navigator.serviceWorker?.getRegistrations())?.length ?? 0,
      ]),
    ).toEqual([false, 0]);
  } finally {
    await hote.fermer();
  }
});

test('the service worker hands over redirections, errors, ranges and long downloads', async ({
  context,
  page,
}) => {
  const source = await readFile(new URL('../public/isolation.js', import.meta.url));
  const FIRMWARE = Buffer.alloc(3_000_000, 7);
  const site = await servir((req, res) => {
    const type = (t) => res.setHeader('Content-Type', t);
    if (req.url === '/isolation.js') {
      type('text/javascript');
      res.end(source);
    } else if (req.url === '/ancienne') {
      res.writeHead(302, { Location: '/nouvelle' }).end();
    } else if (req.url === '/coupee') {
      req.socket.destroy();
    } else if (req.url === '/firmware.bin') {
      type('application/octet-stream');
      const plage = req.headers.range?.match(/^bytes=(\d+)-(\d+)$/);
      if (!plage) return void res.end(FIRMWARE);
      const [debut, fin] = [Number(plage[1]), Number(plage[2])];
      res.writeHead(206, { 'Content-Range': `bytes ${debut}-${fin}/${FIRMWARE.length}` });
      res.end(FIRMWARE.subarray(debut, fin + 1));
    } else if (req.url === '/travailleur.js') {
      type('text/javascript');
      res.end('postMessage(self.crossOriginIsolated)');
    } else {
      type('text/html');
      res.statusCode = req.url === '/absente' ? 404 : 200;
      res.end(`<h1>${req.url}</h1>`);
    }
  });
  try {
    await page.goto(site.url);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/isolation.js');
      await navigator.serviceWorker.ready;
    });
    await page.goto(`${site.url}/accueil`);
    expect(await isolee(page)).toBe(true);

    expect(
      await page.evaluate(async () => {
        const entier = await fetch('/firmware.bin');
        const partie = await fetch('/firmware.bin', { headers: { Range: 'bytes=10-19' } });
        return [
          (await entier.arrayBuffer()).byteLength,
          partie.status,
          (await partie.arrayBuffer()).byteLength,
        ];
      }),
    ).toEqual([FIRMWARE.length, 206, 10]);
    expect(
      await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const w = new Worker('/travailleur.js');
            w.onmessage = (e) => resolve(e.data);
            w.onerror = () => reject(new Error('the worker is blocked'));
          }),
      ),
    ).toBe(true);

    const absente = await page.goto(`${site.url}/absente`);
    expect(absente.status()).toBe(404);
    await expect(page.locator('h1')).toHaveText('/absente');
    await page.goto(`${site.url}/ancienne`);
    await expect(page.locator('h1')).toHaveText('/nouvelle');
    expect(await isolee(page)).toBe(true);
    // A connection cut: an error, and the next page opens.
    await expect(page.goto(`${site.url}/coupee`)).rejects.toThrow();
    const suivante = await context.newPage();
    await suivante.goto(`${site.url}/accueil`);
    await expect(suivante.locator('h1')).toHaveText('/accueil');
  } finally {
    await site.fermer();
  }
});

test('the withdrawal frees a browser that has the isolation', async ({ page }) => {
  const lire = (chemin) => readFile(new URL(chemin, import.meta.url));
  let travailleur = await lire('../public/isolation.js');
  const site = await servir((req, res) => {
    const script = req.url === '/isolation.js';
    res.setHeader('Content-Type', script ? 'text/javascript' : 'text/html');
    // As GitHub Pages does: the cache must not keep the old file in the browser.
    res.setHeader('Cache-Control', 'max-age=600');
    res.end(script ? travailleur : `<h1>${req.url}</h1>`);
  });
  const inscrit = () =>
    page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  try {
    await page.goto(site.url);
    await page.evaluate(async () => {
      await navigator.serviceWorker.register('/isolation.js');
      await navigator.serviceWorker.ready;
    });
    await page.goto(`${site.url}/avant`);
    expect(await isolee(page)).toBe(true);

    travailleur = await lire('../src/simulateur/retraitIsolation.js');
    await page.goto(`${site.url}/premiere`);
    await expect(page.locator('h1')).toHaveText('/premiere');
    // The browser looks for a new file by itself after a visit, sometimes a little later.
    await expect.poll(inscrit, { timeout: 15_000 }).toBe(0);

    await page.goto(`${site.url}/suivante`);
    await expect(page.locator('h1')).toHaveText('/suivante');
    expect(await isolee(page)).toBe(false);
    expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
    expect(await inscrit()).toBe(0);
  } finally {
    await site.fermer();
  }
});
