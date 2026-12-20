import assert from 'node:assert/strict';
import { test } from 'node:test';
import { creerClient, ErreurService } from './service.mjs';

const ID = 'a'.repeat(32);
const EMPREINTE = 'b'.repeat(64);
const OCTETS = new Uint8Array([1, 2, 3]);

// An answer of the service (X-Partage: 1), or of something else.
const reponse = (statut, { corps = null, erreur, service = true } = {}) =>
  new Response(statut === 204 ? null : (corps ?? (erreur ? JSON.stringify({ erreur }) : null)), {
    status: statut,
    headers: service ? { 'X-Partage': '1' } : {},
  });

// A fetch that answers with the given answers in turn, and notes the requests.
function faux(...reponses) {
  const appels = [];
  const fetch = async (url, options) => {
    appels.push({ url, ...options });
    const suivante = reponses.length > 1 ? reponses.shift() : reponses[0];
    return typeof suivante === 'function' ? suivante(options) : suivante;
  };
  return { fetch, appels };
}

const client = (f, extra = {}) =>
  creerClient({
    adresse: 'https://partage.example/',
    fetch: f.fetch,
    attendre: async () => {},
    ...extra,
  });

const code = (c) => (e) => e instanceof ErreurService && e.code === c;

test('ranger: 201 and 200 are success, the request carries the fingerprint and the bytes', async () => {
  const f = faux(reponse(201));
  assert.deepEqual(await client(f).ranger(ID, OCTETS, EMPREINTE), { creee: true });
  assert.equal(f.appels[0].url, `https://partage.example/v1/copies/${ID}`);
  assert.equal(f.appels[0].method, 'PUT');
  assert.equal(f.appels[0].headers['X-Empreinte-Jeton'], EMPREINTE);
  assert.equal(f.appels[0].body, OCTETS);
  assert.deepEqual(await client(faux(reponse(200))).ranger(ID, OCTETS, EMPREINTE), {
    creee: false,
  });
});

test('ranger: 409 is panne, 410 supprimee, never a success', async () => {
  await assert.rejects(
    client(faux(reponse(409, { erreur: 'pris' }))).ranger(ID, OCTETS, EMPREINTE),
    code('panne'),
  );
  await assert.rejects(client(faux(reponse(410))).ranger(ID, OCTETS, EMPREINTE), code('supprimee'));
});

test('statuses: 429 trop, 507 plein, other 4xx and 5xx panne', async () => {
  const essai = (statut, erreur) =>
    client(faux(reponse(statut, { erreur }))).ranger(ID, OCTETS, EMPREINTE);
  await assert.rejects(essai(429, 'trop-de-demandes'), code('trop'));
  await assert.rejects(essai(429, 'quota-jour'), code('trop'));
  await assert.rejects(essai(507, 'plein'), code('plein'));
  await assert.rejects(essai(500), code('panne'));
  await assert.rejects(essai(502), code('panne'));
  await assert.rejects(essai(413, 'trop-gros'), code('panne'));
  await assert.rejects(essai(400, 'invalide'), code('panne'));
});

test('an answer without X-Partage is panne, whatever its status (captive portal)', async () => {
  const page = (statut) =>
    client(faux(reponse(statut, { corps: '<html>Bienvenue</html>', service: false })));
  await assert.rejects(page(200).lire(ID), code('panne'));
  await assert.rejects(page(200).ranger(ID, OCTETS, EMPREINTE), code('panne'));
  await assert.rejects(page(404).lire(ID), code('panne'));
  await assert.rejects(page(410).lire(ID), code('panne'));
  await assert.rejects(page(429).lire(ID), code('panne'));
  await assert.rejects(page(204).supprimer(ID, 'c'.repeat(32)), code('panne'));
});

test('lire: the bytes of the copy; 404 introuvable; 410 supprimee', async () => {
  const octets = await client(faux(reponse(200, { corps: OCTETS }))).lire(ID);
  assert.deepEqual(new Uint8Array(octets), OCTETS);
  await assert.rejects(
    client(faux(reponse(404, { erreur: 'absente' }))).lire(ID),
    code('introuvable'),
  );
  await assert.rejects(client(faux(reponse(410))).lire(ID), code('supprimee'));
});

test('lire: a body larger than a copy can be is trop-grand, not a breakdown', async () => {
  const gros = new Uint8Array(1048577);
  await assert.rejects(client(faux(reponse(200, { corps: gros }))).lire(ID), code('trop-grand'));
  // Not from the service: a page of something else, whatever its size.
  await assert.rejects(
    client(faux(reponse(200, { corps: gros, service: false }))).lire(ID),
    code('panne'),
  );
});

test('supprimer: 204 is success, the token goes in Authorization', async () => {
  const f = faux(reponse(204));
  await client(f).supprimer(ID, 'c'.repeat(32));
  assert.equal(f.appels[0].method, 'DELETE');
  assert.equal(f.appels[0].headers.Authorization, `Bearer ${'c'.repeat(32)}`);
  await assert.rejects(
    client(faux(reponse(403, { erreur: 'refuse' }))).supprimer(ID, 'c'.repeat(32)),
    code('panne'),
  );
  await assert.rejects(client(faux(reponse(410))).supprimer(ID, 'c'.repeat(32)), code('supprimee'));
  await assert.rejects(
    client(faux(reponse(404))).supprimer(ID, 'c'.repeat(32)),
    code('introuvable'),
  );
});

test('a busy service is asked again up to four times, later and later', async () => {
  for (const [statut, erreur, echec] of [
    [429, 'trop-a-la-fois', 'trop'],
    [503, 'occupe', 'panne'],
    [503, 'comptage', 'panne'],
  ]) {
    const attentes = [];
    const options = { attendre: async (ms) => attentes.push(ms), hasard: () => 0.5 };
    let f = faux(() => reponse(statut, { erreur }));
    await assert.rejects(client(f, options).lire(ID), code(echec), erreur);
    assert.equal(f.appels.length, 5, erreur);
    assert.deepEqual(attentes, [1000, 2000, 4000, 6000], erreur);

    // Success at the last attempt.
    const refus = Array.from({ length: 4 }, () => reponse(statut, { erreur }));
    f = faux(...refus, reponse(201));
    assert.deepEqual(await client(f, options).ranger(ID, OCTETS, EMPREINTE), { creee: true });
    assert.equal(f.appels.length, 5, erreur);
  }
});

test('the waits are drawn at random, so that a class does not come back all at once', async () => {
  const attentesPour = async (hasard) => {
    const attentes = [];
    const f = faux(() => reponse(429, { erreur: 'trop-a-la-fois' }));
    const options = { attendre: async (ms) => attentes.push(ms), hasard };
    await assert.rejects(client(f, options).lire(ID), code('trop'));
    return attentes;
  };
  assert.deepEqual(await attentesPour(() => 0), [500, 1000, 2000, 3000]);
  assert.deepEqual(await attentesPour(() => 1), [1500, 3000, 6000, 9000]);
});

test('a service out of order is asked again once only', async () => {
  for (const corps of [{ erreur: 'indisponible' }, {}, { corps: '<html>' }]) {
    const f = faux(() => reponse(503, corps));
    await assert.rejects(client(f).lire(ID), code('panne'));
    assert.equal(f.appels.length, 2);
  }
  // Busy first, then out of order: no more attempts than that.
  const f = faux(reponse(503, { erreur: 'occupe' }), reponse(503, { erreur: 'indisponible' }));
  await assert.rejects(client(f).lire(ID), code('panne'));
  assert.equal(f.appels.length, 2);
});

test('no retry on 429 quota-jour or trop-de-demandes, nor on 500', async () => {
  for (const [statut, erreur] of [
    [429, 'quota-jour'],
    [429, 'trop-de-demandes'],
    [500, undefined],
    [507, 'plein'],
  ]) {
    const f = faux(reponse(statut, { erreur }));
    await assert.rejects(client(f).ranger(ID, OCTETS, EMPREINTE));
    assert.equal(f.appels.length, 1, `${statut} ${erreur}`);
  }
});

test('a network failure is reseau; so is a request past its delay', async () => {
  const coupe = {
    fetch: async () => {
      throw new TypeError('Failed to fetch');
    },
  };
  await assert.rejects(client(coupe).lire(ID), code('reseau'));
  const muet = {
    fetch: (url, { signal }) =>
      new Promise((_, rejeter) =>
        signal.addEventListener('abort', () => rejeter(new DOMException('x', 'AbortError'))),
      ),
  };
  await assert.rejects(client(muet, { delai: 20 }).lire(ID), code('reseau'));
});

test('the delays: 15 s, and 1 s more for each 25 kB to send (slow line of a school)', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const muet = {
    fetch: (url, { signal }) =>
      new Promise((_, rejeter) =>
        signal.addEventListener('abort', () => rejeter(new DOMException('x', 'AbortError'))),
      ),
  };
  const c = creerClient({ adresse: 'https://p.example', fetch: muet.fetch });
  for (const [delai, demander] of [
    [15001, () => c.ranger(ID, new Uint8Array(25), EMPREINTE)],
    [55000, () => c.ranger(ID, new Uint8Array(1000000), EMPREINTE)],
    [15000, () => c.lire(ID)],
    [15000, () => c.supprimer(ID, 'c'.repeat(32))],
  ]) {
    let fin = null;
    demander().catch((e) => (fin = e.code));
    t.mock.timers.tick(delai - 1);
    await new Promise((r) => setImmediate(r));
    assert.equal(fin, null);
    t.mock.timers.tick(1);
    await new Promise((r) => setImmediate(r));
    assert.equal(fin, 'reseau');
  }
});

test('a body that never ends is also past the delay', async () => {
  // Like a real fetch, the body stream fails when the request is aborted.
  const f = faux(({ signal }) => {
    const flux = new ReadableStream({
      start(controleur) {
        signal.addEventListener('abort', () =>
          controleur.error(new DOMException('x', 'AbortError')),
        );
      },
    });
    return new Response(flux, { status: 200, headers: { 'X-Partage': '1' } });
  });
  await assert.rejects(client(f, { delai: 20 }).lire(ID), code('reseau'));
});

test('an aborted signal is annule: before, during the request and during the wait', async () => {
  const avant = new AbortController();
  avant.abort();
  const f = faux(reponse(200));
  await assert.rejects(client(f).lire(ID, { signal: avant.signal }), code('annule'));
  assert.equal(f.appels.length, 0);

  const pendant = new AbortController();
  const attente = {
    fetch: (url, { signal }) =>
      new Promise((_, rejeter) =>
        signal.addEventListener('abort', () => rejeter(new DOMException('x', 'AbortError'))),
      ),
  };
  const promesse = client(attente).ranger(ID, OCTETS, EMPREINTE, { signal: pendant.signal });
  pendant.abort();
  await assert.rejects(promesse, code('annule'));

  const delai = new AbortController();
  const g = faux(reponse(503, { erreur: 'occupe' }), reponse(201));
  const abandon = client(g, {
    attendre: async () => delai.abort(),
  }).ranger(ID, OCTETS, EMPREINTE, { signal: delai.signal });
  await assert.rejects(abandon, code('annule'));
  assert.equal(g.appels.length, 1);
});

test('the default wait ends at once when the signal is aborted', async () => {
  const controleur = new AbortController();
  const g = faux(reponse(503, { erreur: 'occupe' }), reponse(201));
  const promesse = creerClient({ adresse: 'https://p.example', fetch: g.fetch }).ranger(
    ID,
    OCTETS,
    EMPREINTE,
    { signal: controleur.signal },
  );
  setTimeout(() => controleur.abort(), 20);
  const debut = Date.now();
  await assert.rejects(promesse, code('annule'));
  assert.ok(Date.now() - debut < 600);
});

test('an abort or a timeout while reading a 429 body is annule or reseau; a body that is not JSON stays trop', async () => {
  const corpsLent = ({ signal }) => {
    const flux = new ReadableStream({
      start(c) {
        signal.addEventListener('abort', () => c.error(new DOMException('x', 'AbortError')));
      },
    });
    return new Response(flux, { status: 429, headers: { 'X-Partage': '1' } });
  };
  await assert.rejects(client(faux(corpsLent), { delai: 20 }).lire(ID), code('reseau'));
  const controleur = new AbortController();
  const promesse = client(faux(corpsLent)).lire(ID, { signal: controleur.signal });
  setTimeout(() => controleur.abort(), 20);
  await assert.rejects(promesse, code('annule'));
  await assert.rejects(
    client(faux(reponse(429, { corps: '<html>stop</html>' }))).lire(ID),
    code('trop'),
  );
});

test('the default wait returns at once for a signal already aborted', async () => {
  const controleur = new AbortController();
  controleur.abort();
  const g = faux(reponse(503, { erreur: 'occupe' }));
  const debut = Date.now();
  await assert.rejects(
    creerClient({ adresse: 'https://p.example', fetch: g.fetch }).lire(ID, {
      signal: controleur.signal,
    }),
    code('annule'),
  );
  assert.ok(Date.now() - debut < 300);
});
