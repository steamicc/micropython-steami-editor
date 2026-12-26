// Tests du service worker qui isole les pages (isolation.js) et de ses deux versions de
// retrait, lancés hors d'un navigateur. Le jour d'un retrait, voir le README.
// Lancer : npm test
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import vm from 'node:vm';

const ORIGINE = 'https://wiki.steami.cc';
const COOP = 'cross-origin-opener-policy';
const COEP = 'cross-origin-embedder-policy';

function lancer(chemin, reponse = () => new Response('page')) {
  const ecouteurs = {};
  const appels = [];
  const self = {
    location: { origin: ORIGINE },
    skipWaiting: () => appels.push('skipWaiting'),
    registration: { unregister: async () => appels.push('unregister') },
    addEventListener: (type, ecouteur) => (ecouteurs[type] = ecouteur),
  };
  const code = readFileSync(new URL(chemin, import.meta.url), 'utf-8');
  vm.runInNewContext(code, { self, Headers, Response, fetch: async () => reponse() });
  return {
    ecouteurs,
    appels,
    // La réponse donnée à la page, ou null quand la demande va droit au réseau.
    async demander(destination, url = `${ORIGINE}/docs/`) {
      let donnee = null;
      ecouteurs.fetch?.({
        request: { url, destination },
        respondWith: (r) => (donnee = r),
      });
      return donnee && (await donnee);
    },
  };
}

const isolation = (reponse) => lancer('./isolation.js', reponse);
const retrait1 = (reponse) => lancer('./isolation-retrait-1.js', reponse);
const retrait2 = () => lancer('./isolation-retrait-2.js');

describe('isolation.js', () => {
  it('isole les documents, les cadres et les workers', async () => {
    for (const destination of ['document', 'iframe', 'worker', 'sharedworker']) {
      const r = await isolation().demander(destination);
      assert.equal(r.headers.get(COOP), 'same-origin', destination);
      assert.equal(r.headers.get(COEP), 'require-corp', destination);
      assert.equal(await r.text(), 'page');
    }
  });

  it('laisse le reste aller droit au réseau, autres sites compris', async () => {
    for (const destination of ['', 'script', 'style', 'image', 'video', 'font', 'object']) {
      assert.equal(await isolation().demander(destination), null, destination);
    }
    for (const url of ['https://exemple.org/', `${ORIGINE}.exemple.org/`]) {
      assert.equal(await isolation().demander('iframe', url), null, url);
    }
  });

  it('garde le code et les en-têtes de la réponse', async () => {
    const page = () =>
      new Response('absente', { status: 404, headers: { 'content-type': 'text/html' } });
    const r = await isolation(page).demander('document');
    assert.equal(r.status, 404);
    assert.equal(r.headers.get('content-type'), 'text/html');
  });

  it('rend telle quelle une réponse qui ne peut pas être refaite', async () => {
    const redirection = { status: 0, type: 'opaqueredirect' };
    assert.equal(await isolation(() => redirection).demander('document'), redirection);
    const illisible = { status: 200, headers: null, body: 3n, statusText: '\n' };
    assert.equal(await isolation(() => illisible).demander('document'), illisible);
  });

  it('remplace aussitôt la version d’avant', () => {
    const sw = isolation();
    sw.ecouteurs.install();
    assert.deepEqual(sw.appels, ['skipWaiting']);
  });
});

describe('isolation-retrait-1.js', () => {
  it('n’isole plus les pages', async () => {
    assert.equal(await retrait1().demander('document'), null);
  });

  it('laisse passer cadres et workers dans une page encore isolée', async () => {
    for (const destination of ['iframe', 'worker', 'sharedworker']) {
      const r = await retrait1().demander(destination);
      assert.equal(r.headers.get(COEP), 'require-corp', destination);
    }
    assert.equal(await retrait1().demander('iframe', 'https://exemple.org/'), null);
  });

  it('remplace aussitôt isolation.js, sans se désinscrire', () => {
    const sw = retrait1();
    sw.ecouteurs.install();
    assert.deepEqual(sw.appels, ['skipWaiting']);
    assert.equal(sw.ecouteurs.activate, undefined);
  });
});

describe('isolation-retrait-2.js', () => {
  it('ne touche plus à rien et se désinscrit', async () => {
    const sw = retrait2();
    assert.equal(sw.ecouteurs.fetch, undefined);
    sw.ecouteurs.install();
    const attendus = [];
    sw.ecouteurs.activate({ waitUntil: (p) => attendus.push(p) });
    await Promise.all(attendus);
    assert.deepEqual(sw.appels, ['skipWaiting', 'unregister']);
  });
});
