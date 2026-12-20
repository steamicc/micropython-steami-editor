import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { etatIsolation, isolerPage } from './isolation.mjs';

// A window, as much of it as the isolation reads. reload() only counts: the test says
// what the page is afterwards.
function fausseFenetre({
  isolee = false,
  controleur = null,
  enregistrer,
  pret,
  cadre,
  arrivee = 'navigate',
} = {}) {
  const f = {
    crossOriginIsolated: isolee,
    rechargements: 0,
    enregistrements: [],
    arrets: 0,
    performance: { getEntriesByType: () => [{ type: arrivee }] },
    history: {
      state: null,
      replaceState(etat) {
        this.state = etat;
      },
    },
    location: {
      reload() {
        f.rechargements += 1;
      },
    },
    navigator: {
      serviceWorker: {
        controller: controleur,
        ready: pret ?? Promise.resolve({}),
        register: async (adresse) => {
          f.enregistrements.push(adresse);
          return enregistrer ? enregistrer() : {};
        },
      },
    },
    stop() {
      f.arrets += 1;
    },
  };
  f.self = f;
  f.top = cadre ? {} : f;
  // Any storage that is read makes the test fail.
  for (const nom of ['localStorage', 'sessionStorage', 'indexedDB']) {
    Object.defineProperty(f, nom, {
      get() {
        throw new DOMException('Access is denied for this document.', 'SecurityError');
      },
    });
  }
  return f;
}

const isoler = (fenetre) =>
  isolerPage({ fenetre, adresse: '/isolation.js', attente: 20, attenteRechargement: 20 });

test('the state: isolated, in a frame, or refused', () => {
  assert.equal(etatIsolation(fausseFenetre({ isolee: true })), 'ok');
  assert.equal(etatIsolation(fausseFenetre()), 'refusee');
  assert.equal(etatIsolation(fausseFenetre({ cadre: true })), 'cadre');
  const etrangere = fausseFenetre();
  Object.defineProperty(etrangere, 'top', {
    get() {
      throw new DOMException('cross-origin', 'SecurityError');
    },
  });
  assert.equal(etatIsolation(etrangere), 'cadre');
});

test('a first visit: one reload, and the application is not mounted before it', async () => {
  const f = fausseFenetre();
  f.history.state = { a: 1 };
  let monte;
  const fin = isolerPage({
    fenetre: f,
    adresse: '/isolation.js',
    attente: 20,
    attenteRechargement: 60,
  }).then(() => (monte = true));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(f.rechargements, 1);
  assert.deepEqual(f.enregistrements, ['/isolation.js']);
  assert.equal(monte, undefined);

  // Stopped by the student (Esc), the reload never comes: the page opens all the same,
  // and a late reload can no longer take away what is typed.
  await fin;
  assert.equal(f.arrets, 1);
  assert.equal(f.rechargements, 1);

  // After the reload, isolated: the state of the history is back as it was.
  f.crossOriginIsolated = true;
  await isoler(f);
  assert.equal(f.rechargements, 1);
  assert.deepEqual(f.history.state, { a: 1 });
});

test('after the reload, still not isolated: no other one', async () => {
  const f = fausseFenetre();
  await isoler(f);
  await isoler(f);
  await isoler(f);
  assert.equal(f.rechargements, 1);
  assert.equal(f.enregistrements.length, 1);
});

test('no reload where it would change nothing', async (t) => {
  const refuse = () => {
    throw new DOMException('denied', 'SecurityError');
  };
  const sans = fausseFenetre();
  delete sans.navigator.serviceWorker;
  const interdit = fausseFenetre();
  Object.defineProperty(interdit.navigator, 'serviceWorker', { get: refuse });
  const ancien = fausseFenetre();
  delete ancien.crossOriginIsolated;
  const sansMarque = fausseFenetre();
  sansMarque.history.replaceState = refuse;
  const oublieuse = fausseFenetre();
  oublieuse.history.replaceState = () => {};
  const cas = {
    'already isolated': fausseFenetre({ isolee: true }),
    'in a frame': fausseFenetre({ cadre: true }),
    'no service worker': sans,
    'service worker forbidden': interdit,
    'registration refused': fausseFenetre({ enregistrer: refuse }),
    'registration that gives nothing': fausseFenetre({ enregistrer: () => undefined }),
    'registration without an answer': fausseFenetre({ enregistrer: () => new Promise(() => {}) }),
    'never active': fausseFenetre({ pret: new Promise(() => {}) }),
    'a service worker that does not isolate': fausseFenetre({ controleur: {} }),
    'a page reloaded, whose history lost the mark': fausseFenetre({ arrivee: 'reload' }),
    'a browser without isolation': ancien,
    'a history that refuses the mark': sansMarque,
    'a history that forgets the mark': oublieuse,
  };
  for (const [nom, f] of Object.entries(cas)) {
    await t.test(nom, async () => {
      await isoler(f);
      assert.equal(f.rechargements, 0);
    });
  }
  assert.deepEqual(cas['in a frame'].enregistrements, []);
  assert.deepEqual(cas['already isolated'].enregistrements, []);
});

// The service worker itself, with the Response of Node and a network that we choose.
const SITE = 'https://python.steami.cc';
function chargerServiceWorker(recuperer) {
  const ecouteurs = {};
  const self = {
    location: new URL(`${SITE}/isolation.js`),
    skipWaiting() {},
    addEventListener: (type, f) => (ecouteurs[type] = f),
  };
  const source = readFileSync(new URL('../../public/isolation.js', import.meta.url), 'utf8');
  vm.runInNewContext(source, { self, fetch: recuperer, Response, Headers });
  // The answer of the service worker, or undefined when it leaves the request alone.
  return (chemin, destination) => {
    let reponse;
    ecouteurs.fetch({
      request: { url: new URL(chemin, SITE).href, destination },
      respondWith: (r) => (reponse = r),
    });
    return reponse;
  };
}

const COOP = 'cross-origin-opener-policy';
const COEP = 'cross-origin-embedder-policy';

test('the pages and the workers get the two headers, and keep the rest', async () => {
  for (const status of [200, 404, 500]) {
    const demander = chargerServiceWorker(
      async () => new Response('corps', { status, headers: { 'content-type': 'text/html' } }),
    );
    for (const destination of ['document', 'worker', 'sharedworker']) {
      const r = await demander('/page', destination);
      assert.equal(r.status, status);
      assert.equal(r.headers.get(COOP), 'same-origin');
      assert.equal(r.headers.get(COEP), 'require-corp');
      assert.equal(r.headers.get('content-type'), 'text/html');
      assert.equal(await r.text(), 'corps');
    }
  }
});

test('the other files and the other origins never go through the service worker', () => {
  const demander = chargerServiceWorker(() => assert.fail('nothing to fetch'));
  for (const destination of ['', 'image', 'script', 'style', 'font', 'iframe']) {
    assert.equal(demander('/firmware/steami.bin', destination), undefined);
  }
  for (const adresse of [
    'https://partage.steami.cc/v1/copies/a',
    `${SITE}.example.org/`,
    `blob:${SITE}/1234`,
  ]) {
    assert.equal(demander(adresse, 'document'), undefined);
    assert.equal(demander(adresse, 'worker'), undefined);
  }
});

test('an answer that cannot be rebuilt is handed over as it is', async () => {
  const redirection = { type: 'opaqueredirect', status: 0, headers: new Headers(), body: null };
  assert.equal(
    await chargerServiceWorker(async () => redirection)('/dossier', 'document'),
    redirection,
  );
  const vide = await chargerServiceWorker(async () => new Response(null, { status: 204 }))(
    '/',
    'document',
  );
  assert.equal(vide.status, 204);
});

test('no network: the browser shows its own error, as without the service worker', async () => {
  const panne = new TypeError('Failed to fetch');
  const demander = chargerServiceWorker(() => Promise.reject(panne));
  await assert.rejects(demander('/', 'document'), panne);
});
