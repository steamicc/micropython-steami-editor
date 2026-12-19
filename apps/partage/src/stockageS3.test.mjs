import test from 'node:test';
import assert from 'node:assert/strict';
import { creerStockageS3 } from './stockageS3.mjs';

const ID = '0123456789abcdef0123456789abcdef';
const URL_OBJET = `https://s3.exemple.fr/seau/copies/${ID}`;
const octets = Uint8Array.from([1, 2, 3]);

// Fake fetch: gives the prepared answers in order and keeps the requests.
function monter(reponses, options = {}) {
  const requetes = [];
  const stockage = creerStockageS3({
    adresse: 'https://s3.exemple.fr/',
    region: 'fr-par',
    seau: 'seau',
    acces: 'ACCES',
    secret: 'SECRET',
    fetch: async (url, init) => {
      requetes.push({ ...init, url: String(url), headers: new Headers(init.headers) });
      const reponse = reponses.shift();
      if (typeof reponse === 'function') return reponse(init);
      return reponse;
    },
    ...options,
  });
  return { stockage, requetes };
}

const statut = (status, corps = null) => new Response(corps, { status });

test('creer: signed PUT if absent, with the state and the fingerprint', async () => {
  const { stockage, requetes } = monter([statut(200)]);
  assert.equal(await stockage.creer(ID, octets, { etat: 'copie', empreinte: 'abc' }), true);
  const [{ url, method, headers, body }] = requetes;
  assert.equal(url, URL_OBJET);
  assert.equal(method, 'PUT');
  assert.equal(headers.get('if-none-match'), '*');
  assert.equal(headers.get('if-match'), null);
  assert.equal(headers.get('x-amz-meta-etat'), 'copie');
  assert.equal(headers.get('x-amz-meta-empreinte'), 'abc');
  assert.deepEqual(body, octets);
  const signature = headers.get('authorization');
  assert.match(signature, /Credential=ACCES\/\d{8}\/fr-par\/s3\/aws4_request/);
  assert.match(signature, /SignedHeaders=[^,]*if-none-match[^,]*x-amz-meta-etat/);
});

test('creer: 412 and 409 give false, anything else throws', async () => {
  const { stockage } = monter([statut(412), statut(409), statut(404)]);
  assert.equal(await stockage.creer(ID, octets, { etat: 'copie' }), false);
  assert.equal(await stockage.creer(ID, octets, { etat: 'copie' }), false);
  await assert.rejects(stockage.creer(ID, octets, { etat: 'copie' }), /creer.*404/);
});

test('remplacer: PUT with If-Match, no fingerprint on a mark', async () => {
  const { stockage, requetes } = monter([statut(200), statut(412), statut(409), statut(404)]);
  const marquer = () => stockage.remplacer(ID, new Uint8Array(0), { etat: 'supprimee' }, '"e1"');
  assert.equal(await marquer(), true);
  const [{ headers, body }] = requetes;
  assert.equal(headers.get('if-match'), '"e1"');
  assert.equal(headers.get('if-none-match'), null);
  assert.equal(headers.get('x-amz-meta-etat'), 'supprimee');
  assert.equal(headers.has('x-amz-meta-empreinte'), false);
  assert.equal(body.length, 0);
  for (const code of [412, 409, 404]) assert.equal(await marquer(), false, String(code));
});

// The first write may have succeeded: a hidden retry would meet it and answer
// 412, read as "number already taken" or "changed meanwhile".
test('a write that fails with 5xx throws and is never sent again', async () => {
  const { stockage, requetes } = monter([statut(500), statut(503), statut(412)]);
  await assert.rejects(stockage.creer(ID, octets, { etat: 'copie' }), /creer.*500/);
  assert.equal(requetes.length, 1);
  await assert.rejects(stockage.remplacer(ID, octets, { etat: 'copie' }, '"e"'), /remplacer.*503/);
  assert.equal(requetes.length, 2);
});

test('a missing bucket is an error, not a missing copy', async () => {
  const sansSeau = () => statut(404, '<Error><Code>NoSuchBucket</Code></Error>');
  const { stockage } = monter([
    sansSeau(),
    sansSeau(),
    statut(404, '<Error><Code>NoSuchKey</Code></Error>'),
  ]);
  await assert.rejects(stockage.lire(ID), /lire.*seau absent/);
  await assert.rejects(stockage.remplacer(ID, octets, {}, '"e"'), /remplacer.*seau absent/);
  assert.equal(await stockage.lire(ID), null);
});

test('lire: content, state, ETag and date of the object', async () => {
  const headers = {
    etag: '"e1"',
    'last-modified': 'Sat, 19 Dec 2026 10:00:00 GMT',
    'x-amz-meta-etat': 'copie',
    'x-amz-meta-empreinte': 'abc',
  };
  const { stockage, requetes } = monter([new Response(octets, { headers }), statut(404)]);
  assert.deepEqual(await stockage.lire(ID), {
    octets,
    meta: { etat: 'copie', empreinte: 'abc' },
    etag: '"e1"',
    date: Date.UTC(2026, 11, 19, 10),
  });
  assert.equal(requetes[0].url, URL_OBJET);
  assert.equal(requetes[0].method, 'GET');
  assert.equal(await stockage.lire(ID), null);
});

test('lire: an object without a date is an error, not a copy that never expires', async () => {
  const { stockage } = monter([new Response(octets, { headers: { etag: '"e1"' } })]);
  await assert.rejects(stockage.lire(ID), /lire/);
});

test('errors name the operation and the status, never the number', async () => {
  const bavarde = statut(500, `<Error><Key>copies/${ID}</Key></Error>`);
  const coupee = () => {
    throw new TypeError(`fetch failed ${URL_OBJET}`);
  };
  const { stockage } = monter([bavarde, coupee]);
  for (const attendu of ['500', 'reseau']) {
    await assert.rejects(stockage.lire(ID), (erreur) => {
      assert.equal(erreur.operation, 'lire');
      assert.equal(String(erreur.statut), attendu);
      assert.match(erreur.message, new RegExp(`lire.*${attendu}`));
      assert.ok(!JSON.stringify([erreur.stack, String(erreur.cause)]).includes(ID));
      return true;
    });
  }
});

test('a stuck store gives an error after the delay, headers or body', async () => {
  const jamais = ({ signal }) =>
    new Promise((_, rejeter) => signal.addEventListener('abort', () => rejeter(signal.reason)));
  const corpsBloque = ({ signal }) =>
    new Response(
      new ReadableStream({
        start: (flux) => signal.addEventListener('abort', () => flux.error(signal.reason)),
      }),
    );
  const { stockage } = monter([jamais, corpsBloque], { delai: 20 });
  await assert.rejects(stockage.lire(ID), /lire.*delai/);
  await assert.rejects(stockage.lire(ID), /lire.*delai/);
});

const contenu = (cle, taille, date = '2026-12-19T10:00:00.000Z') =>
  `<Contents><Key>${cle}</Key><LastModified>${date}</LastModified><ETag>&quot;e&quot;</ETag>` +
  `<Size>${taille}</Size><StorageClass>STANDARD</StorageClass></Contents>`;
const page = (contenus, suite) =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<ListBucketResult xmlns="http://s3.amazonaws.com/doc/2006-03-01/">` +
      `<Name>seau</Name><Prefix>copies/</Prefix><IsTruncated>${Boolean(suite)}</IsTruncated>` +
      `${suite ? `<NextContinuationToken>${suite}</NextContinuationToken>` : ''}` +
      `${contenus.join('\n')}</ListBucketResult>`,
  );

async function toutLister(stockage) {
  const liste = [];
  for await (const objet of stockage.lister()) liste.push(objet);
  return liste;
}

test('lister: follows the pages and ignores foreign keys', async () => {
  const autre = 'f'.repeat(32);
  const { stockage, requetes } = monter([
    page([contenu(`copies/${ID}`, 40), contenu('copies/notes.txt', 7)], 'a+b/c=&amp;d&#34;'),
    page([contenu(`copies/${autre}`, 0)]),
  ]);
  const date = Date.UTC(2026, 11, 19, 10);
  assert.deepEqual(await toutLister(stockage), [
    { id: ID, taille: 40, date },
    { id: autre, taille: 0, date },
  ]);
  const [premiere, seconde] = requetes.map(({ url }) => new URL(url));
  assert.equal(premiere.pathname, '/seau');
  assert.equal(premiere.searchParams.get('list-type'), '2');
  assert.equal(premiere.searchParams.get('prefix'), 'copies/');
  assert.equal(premiere.searchParams.has('continuation-token'), false);
  assert.equal(seconde.searchParams.get('continuation-token'), 'a+b/c=&d"');
});

test('lister: an empty bucket gives nothing', async () => {
  assert.deepEqual(await toutLister(monter([page([])]).stockage), []);
});

// A silent undercount would open the quotas of the service.
test('lister: an error, a page that is not a list or a missing field throws', async () => {
  const sansSuite = new Response(
    '<ListBucketResult><IsTruncated>true</IsTruncated></ListBucketResult>',
  );
  for (const reponse of [
    statut(403),
    new Response('<html>portail</html>'),
    sansSuite,
    new Response('<ListBucketResult></ListBucketResult>'),
    new Response('<ListBucketResult><IsTruncated>peut-être</IsTruncated></ListBucketResult>'),
    new Response('<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>'),
    page([contenu(`copies/${ID}`, '')]),
    page([contenu(`copies/${ID}`, 4, 'hier')]),
  ]) {
    await assert.rejects(toutLister(monter([reponse]).stockage), /lister/);
  }
});
