import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { once } from 'node:events';
import { creerServeur } from './http.mjs';
import { creerCopies, empreinteDuJeton } from './copies.mjs';
import { creerLimites, TAILLE_COMPTEE_MIN } from './limites.mjs';
import { creerPlaces } from './places.mjs';
import { creerStockageMemoire } from './stockageMemoire.mjs';

const ORIGINE = 'https://python.steami.cc';
const ID = '0123456789abcdef0123456789abcdef';
const JETON = 'fedcba9876543210fedcba9876543210';
const EMPREINTE = empreinteDuJeton(JETON);
const MAX = 1048576;
const COPIE = Uint8Array.from({ length: 40 }, (_, i) => i);

async function monter(
  t,
  {
    seuils,
    stockage = creerStockageMemoire(),
    recompte = true,
    places = creerPlaces(),
    inactivite,
    attenteCompte = 50,
    creationsFermees,
    copies = creerCopies({ stockage }),
  } = {},
) {
  const lignes = [];
  const limites = creerLimites({ seuils });
  if (recompte) await limites.recompter(creerStockageMemoire());
  const serveur = creerServeur({
    copies,
    limites,
    origines: [ORIGINE, 'http://localhost:5173'],
    enteteIp: 'x-real-ip',
    creationsFermees,
    places,
    inactivite,
    attenteCompte,
    journal: (ligne) => lignes.push(ligne),
  });
  serveur.listen(0, '127.0.0.1');
  await once(serveur, 'listening');
  t.after(() => {
    serveur.closeAllConnections();
    return new Promise((fini) => serveur.close(fini));
  });
  const { port } = serveur.address();
  const base = `http://127.0.0.1:${port}`;
  const appeler = (method, chemin, { headers, body, ...reste } = {}) =>
    fetch(base + chemin, { method, headers, body, ...reste });
  const ranger = (body = COPIE, headers = {}, id = ID) =>
    appeler('PUT', `/v1/copies/${id}`, {
      headers: { 'X-Empreinte-Jeton': EMPREINTE, ...headers },
      body,
    });
  const lire = (headers, id = ID) => appeler('GET', `/v1/copies/${id}`, { headers });
  const supprimer = (jeton = JETON) =>
    appeler('DELETE', `/v1/copies/${ID}`, { headers: { Authorization: `Bearer ${jeton}` } });
  return { serveur, port, stockage, lignes, limites, appeler, ranger, lire, supprimer };
}

// Opens a raw connection; `reponse` collects what the server sends.
async function connexion(t, port) {
  const prise = net.connect(port, '127.0.0.1');
  const recu = { texte: '' };
  prise.setEncoding('latin1');
  prise.on('data', (d) => (recu.texte += d));
  prise.on('error', () => {});
  t.after(() => prise.destroy());
  await once(prise, 'connect');
  return { prise, recu };
}

// Not once(): it rejects on ECONNRESET, a normal end for a connection that is cut.
const fermeture = (prise) => new Promise((fini) => prise.on('close', fini));

// Bounded: an endless loop would keep the test process alive.
async function jusqua(condition) {
  const limite = Date.now() + 5000;
  while (!(await condition())) {
    assert.ok(Date.now() < limite, 'condition never met');
    await new Promise((suite) => setTimeout(suite, 5));
  }
}

// Opens a PUT from `ip` that stops before the end of its body.
async function envoiBloque(t, port, ip) {
  const { prise, recu } = await connexion(t, port);
  prise.write(`${entetePut('Content-Length: 1000', `X-Real-IP: ${ip}`)}${'x'.repeat(100)}`);
  return { prise, recu };
}

const entetePut = (...lignes) =>
  [`PUT /v1/copies/${ID} HTTP/1.1`, 'Host: x', `X-Empreinte-Jeton: ${EMPREINTE}`, ...lignes]
    .map((l) => `${l}\r\n`)
    .join('') + '\r\n';

function verifierEntetesCommuns(reponse) {
  assert.equal(reponse.headers.get('cache-control'), 'no-store');
  assert.equal(reponse.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(reponse.headers.get('x-partage'), '1');
}

test('a copy is stored, read, deleted, with the codes of the rules', async (t) => {
  const { ranger, lire, supprimer } = await monter(t);
  const reponses = [];
  const noter = (r) => (reponses.push(r), r);
  assert.equal(noter(await lire()).status, 404);
  assert.equal(noter(await ranger()).status, 201);
  assert.equal(noter(await ranger()).status, 200);
  const autre = { 'X-Empreinte-Jeton': empreinteDuJeton('autre') };
  assert.equal(noter(await ranger(COPIE, autre)).status, 409);
  const lecture = noter(await lire());
  assert.equal(lecture.status, 200);
  assert.equal(lecture.headers.get('content-type'), 'application/octet-stream');
  assert.deepEqual(new Uint8Array(await lecture.arrayBuffer()), COPIE);
  assert.equal(noter(await supprimer('0'.repeat(32))).status, 403);
  assert.equal(noter(await supprimer()).status, 204);
  assert.equal(noter(await lire()).status, 410);
  assert.equal(noter(await ranger()).status, 410);
  reponses.forEach(verifierEntetesCommuns);
});

test('creations closed by hand: 507 plein, the copies already there open and are deleted', async (t) => {
  const stockage = creerStockageMemoire();
  const ouvert = await monter(t, { stockage });
  assert.equal((await ouvert.ranger()).status, 201);
  const ferme = await monter(t, { stockage, creationsFermees: true });
  const refus = await ferme.ranger(COPIE, {}, 'f'.repeat(32));
  assert.equal(refus.status, 507);
  assert.equal((await refus.json()).erreur, 'plein');
  assert.equal(await stockage.lire('f'.repeat(32)), null);
  assert.equal((await ferme.lire()).status, 200);
  assert.equal((await ferme.supprimer()).status, 204);
});

test('unknown routes give 404, other methods 405', async (t) => {
  const { appeler } = await monter(t);
  for (const chemin of ['/', '/v1/copies', `/v1/copies/${ID}/x`, `/v2/copies/${ID}`]) {
    const reponse = await appeler('GET', chemin);
    assert.equal(reponse.status, 404, chemin);
    verifierEntetesCommuns(reponse);
  }
  const post = await appeler('POST', `/v1/copies/${ID}`, { body: 'x' });
  assert.equal(post.status, 405);
  assert.equal(post.headers.get('allow'), 'GET, PUT, DELETE, OPTIONS');
  assert.equal((await appeler('DELETE', '/sante')).status, 405);
});

test('a malformed number gives 400 for every method', async (t) => {
  const { appeler, ranger, lire } = await monter(t);
  for (const id of ['abc', ID.toUpperCase(), `${ID}0`, `${ID.slice(1)}g`, `%30${ID.slice(1)}`]) {
    assert.equal((await lire({}, id)).status, 400, id);
    assert.equal((await ranger(COPIE, {}, id)).status, 400, id);
    const headers = { Authorization: `Bearer ${JETON}` };
    assert.equal((await appeler('DELETE', `/v1/copies/${id}`, { headers })).status, 400, id);
  }
});

test('a malformed fingerprint gives 400, a malformed or missing token 403', async (t) => {
  const { appeler, ranger, supprimer, stockage } = await monter(t);
  for (const mauvaise of ['', 'abc', EMPREINTE.toUpperCase(), `${EMPREINTE}0`]) {
    assert.equal((await ranger(COPIE, { 'X-Empreinte-Jeton': mauvaise })).status, 400);
  }
  assert.equal((await appeler('PUT', `/v1/copies/${ID}`, { body: COPIE })).status, 400);
  assert.equal(await stockage.lire(ID), null);
  await ranger();
  assert.equal((await supprimer(JETON.toUpperCase())).status, 403);
  assert.equal((await appeler('DELETE', `/v1/copies/${ID}`)).status, 403);
  assert.equal((await stockage.lire(ID)).meta.etat, 'copie');
});

test('sizes: 1 048 576 bytes pass, one more gives 413, fewer than 29 give 400', async (t) => {
  const { appeler, ranger, stockage } = await monter(t);
  const trop = await ranger(new Uint8Array(MAX + 1), { Origin: ORIGINE });
  assert.equal(trop.status, 413);
  assert.equal(trop.headers.get('access-control-allow-origin'), ORIGINE);
  // A stream has no declared length (chunked).
  const flux = new Blob([new Uint8Array(MAX + 1)]).stream();
  const { status } = await appeler('PUT', `/v1/copies/${ID}`, {
    headers: { 'X-Empreinte-Jeton': EMPREINTE },
    body: flux,
    duplex: 'half',
  });
  assert.equal(status, 413);
  assert.equal((await ranger(new Uint8Array(0))).status, 400);
  assert.equal((await ranger(new Uint8Array(28))).status, 400);
  assert.equal(await stockage.lire(ID), null);
  assert.equal((await ranger(new Uint8Array(MAX))).status, 201);
  assert.equal((await stockage.lire(ID)).octets.length, MAX);
});

test('a body declared too big is refused before any byte of it', async (t) => {
  const { port } = await monter(t);
  const { prise, recu } = await connexion(t, port);
  prise.write(entetePut(`Content-Length: ${MAX + 1}`));
  await jusqua(() => recu.texte.includes('\r\n\r\n'));
  assert.match(recu.texte, /^HTTP\/1\.1 413 /);
});

test('an endless body is refused and the connection is cut', async (t) => {
  const { port, stockage } = await monter(t);
  const { prise, recu } = await connexion(t, port);
  prise.write(entetePut('Transfer-Encoding: chunked'));
  const morceau = Buffer.concat([
    Buffer.from('10000\r\n'),
    Buffer.alloc(0x10000),
    Buffer.from('\r\n'),
  ]);
  const envoi = setInterval(() => prise.writable && prise.write(morceau), 1);
  t.after(() => clearInterval(envoi));
  await fermeture(prise);
  assert.match(recu.texte, /^HTTP\/1\.1 413 /);
  assert.equal(await stockage.lire(ID), null);
});

test('a body cut by the client stores nothing', async (t) => {
  const { port, serveur, stockage, lignes } = await monter(t);
  for (const longueur of ['Content-Length: 1000', 'Transfer-Encoding: chunked']) {
    const { prise } = await connexion(t, port);
    const recue = new Promise((suite) => {
      serveur.once('request', (requete) => requete.once('data', () => suite(requete)));
    });
    prise.write(
      `${entetePut(longueur)}${longueur.startsWith('T') ? '64\r\n' : ''}${'x'.repeat(100)}`,
    );
    const entrante = await recue;
    const fermee = new Promise((fini) => entrante.once('close', fini));
    prise.destroy();
    await fermee;
    await new Promise(setImmediate);
    assert.equal(await stockage.lire(ID), null);
  }
  assert.deepEqual(lignes, []);
});

test('CORS: preflight of an allowed origin, and of another one', async (t) => {
  const { appeler } = await monter(t);
  const preflight = (Origin) =>
    appeler('OPTIONS', `/v1/copies/${ID}`, {
      headers: { Origin, 'Access-Control-Request-Method': 'PUT' },
    });
  for (const origine of [ORIGINE, 'http://localhost:5173']) {
    const permise = await preflight(origine);
    assert.equal(permise.status, 204);
    assert.equal(permise.headers.get('access-control-allow-origin'), origine);
    assert.equal(permise.headers.get('access-control-allow-methods'), 'GET, PUT, DELETE');
    assert.equal(
      permise.headers.get('access-control-allow-headers'),
      'X-Empreinte-Jeton, Authorization, Content-Type',
    );
    assert.equal(permise.headers.get('access-control-max-age'), '86400');
    assert.match(permise.headers.get('vary'), /Origin/);
    verifierEntetesCommuns(permise);
  }
  for (const origine of ['https://exemple.fr', `${ORIGINE}.exemple.fr`, 'null']) {
    const refusee = await preflight(origine);
    const cors = [...refusee.headers.keys()].filter((nom) => nom.startsWith('access-control-'));
    assert.deepEqual(cors, []);
  }
});

test('CORS headers are on errors too, and only for an allowed origin', async (t) => {
  const { lire, ranger } = await monter(t);
  const absente = await lire({ Origin: ORIGINE });
  assert.equal(absente.status, 404);
  assert.equal(absente.headers.get('access-control-allow-origin'), ORIGINE);
  assert.equal(absente.headers.get('access-control-expose-headers'), 'X-Partage');
  await ranger();
  for (const headers of [{}, { Origin: 'https://exemple.fr' }]) {
    const servie = await lire(headers);
    assert.equal(servie.status, 200);
    assert.equal(servie.headers.get('access-control-allow-origin'), null);
    assert.match(servie.headers.get('vary'), /Origin/);
  }
});

test('limits: each address has its own counters, read in the configured header', async (t) => {
  const { lire, supprimer, ranger } = await monter(t, {
    seuils: { lecturesMinute: 1, creationsMinute: 1 },
  });
  assert.equal((await lire({ 'X-Real-IP': '203.0.113.1' })).status, 404);
  assert.equal((await lire({ 'X-Real-IP': '203.0.113.1, 10.0.0.1' })).status, 429);
  assert.equal((await lire({ 'X-Real-IP': '203.0.113.2' })).status, 404);
  // Without the header: the socket address. X-Forwarded-For is never read.
  assert.equal((await lire()).status, 404);
  assert.equal((await lire({ 'X-Forwarded-For': '203.0.113.3' })).status, 429);
  assert.equal((await supprimer()).status, 429);
  assert.equal((await ranger()).status, 201);
  assert.equal((await ranger()).status, 429);
});

test('limits: the quota counts the bytes really received, full gives 507', async (t) => {
  const { ranger, stockage } = await monter(t, { seuils: { octetsTotal: TAILLE_COMPTEE_MIN } });
  assert.equal((await ranger()).status, 201);
  assert.equal((await ranger(COPIE, {}, 'f'.repeat(32))).status, 507);
  assert.equal(await stockage.lire('f'.repeat(32)), null);
});

test('before the recount: creations answer 503, reads work, /sante says it', async (t) => {
  const { ranger, lire, appeler, limites } = await monter(t, { recompte: false });
  assert.deepEqual(await (await appeler('GET', '/sante')).json(), { pret: false });
  assert.equal((await ranger()).status, 503);
  assert.equal((await lire()).status, 404);
  await limites.recompter(creerStockageMemoire());
  const sante = await appeler('GET', '/sante');
  assert.equal(sante.status, 200);
  verifierEntetesCommuns(sante);
  assert.deepEqual(await sante.json(), { pret: true });
  assert.equal((await ranger()).status, 201);
});

test('an exception of the store gives 503 without any detail', async (t) => {
  const panne = async (id) => {
    throw new Error(`cannot reach copies/${id} for 203.0.113.9`);
  };
  const { ranger, lire, supprimer, lignes } = await monter(t, {
    stockage: { creer: panne, lire: panne, remplacer: panne },
  });
  const headers = { 'X-Real-IP': '203.0.113.9', Origin: ORIGINE };
  for (const reponse of [await ranger(COPIE, headers), await lire(headers), await supprimer()]) {
    assert.equal(reponse.status, 503);
    verifierEntetesCommuns(reponse);
    assert.deepEqual(await reponse.json(), { erreur: 'indisponible' });
  }
  assert.deepEqual(lignes, Array(3).fill('erreur interne : Error'));
});

test('requests in progress are capped per address, then for the service', async (t) => {
  const places = creerPlaces({ total: 3, parAdresse: 2 });
  const { port, lire, ranger, appeler } = await monter(t, { places });
  const bloques = [];
  // The same /64: one address.
  for (const ip of ['2001:db8::1', '2001:db8::2']) bloques.push(await envoiBloque(t, port, ip));
  await jusqua(() => places.occupees() === 2);
  const refusee = await lire({ 'X-Real-IP': '2001:db8::3', Origin: ORIGINE });
  assert.equal(refusee.status, 429);
  assert.equal(refusee.headers.get('access-control-allow-origin'), ORIGINE);
  verifierEntetesCommuns(refusee);
  assert.equal((await ranger(COPIE, { 'X-Real-IP': '203.0.113.1' })).status, 201);
  bloques.push(await envoiBloque(t, port, '203.0.113.2'));
  await jusqua(() => places.occupees() === 3);
  assert.equal((await lire({ 'X-Real-IP': '203.0.113.3' })).status, 503);
  assert.equal((await appeler('GET', '/sante')).status, 200);
  assert.equal((await appeler('OPTIONS', `/v1/copies/${ID}`)).status, 204);
  for (const { prise } of bloques) prise.destroy();
  await jusqua(() => places.occupees() === 0);
  assert.equal((await lire({ 'X-Real-IP': '2001:db8::3' })).status, 200);
});

test('a place is given back once on every path', async (t) => {
  const places = creerPlaces({ total: 1, parAdresse: 1 });
  let panne = false;
  const memoire = creerStockageMemoire();
  const stockage = {
    ...memoire,
    lire: async (id) => {
      if (panne) throw new Error('panne');
      return memoire.lire(id);
    },
  };
  const { port, lire, ranger, supprimer, appeler } = await monter(t, { places, stockage });
  const rendue = () => jusqua(() => places.occupees() === 0);
  const chemins = [
    [() => ranger(), 201],
    [() => lire(), 200],
    [() => lire({}, 'abc'), 400],
    [() => appeler('GET', '/rien'), 404],
    [() => appeler('POST', `/v1/copies/${ID}`), 405],
    [() => ranger(new Uint8Array(MAX + 1)), 413],
    [() => ((panne = true), lire()), 503],
    [() => ((panne = false), supprimer()), 204],
  ];
  for (const [appel, code] of chemins) {
    const reponse = await appel();
    await reponse.arrayBuffer();
    assert.equal(reponse.status, code);
    await rendue();
  }
  // Body cut by the client.
  const { prise } = await envoiBloque(t, port, '203.0.113.1');
  await jusqua(() => places.occupees() === 1);
  prise.destroy();
  await rendue();
  assert.equal((await lire()).status, 410);
});

test('a stalled upload is cut after the inactivity delay', async (t) => {
  const places = creerPlaces();
  const { port, stockage } = await monter(t, { places, inactivite: 100 });
  const { prise } = await envoiBloque(t, port, '203.0.113.1');
  await fermeture(prise);
  await jusqua(() => places.occupees() === 0);
  assert.equal(await stockage.lire(ID), null);
});

test('readers that stop reading are cut, the others are served', async (t) => {
  const places = creerPlaces();
  const { port, serveur, ranger, lire } = await monter(t, { places, inactivite: 200 });
  await ranger(new Uint8Array(MAX));
  const connexions = () => new Promise((fini) => serveur.getConnections((_, n) => fini(n)));
  const avant = await connexions();
  for (let i = 0; i < 3; i += 1) {
    const { prise } = await connexion(t, port);
    prise.pause();
    // Several answers on one connection, more than the system buffers can take.
    prise.write(
      `GET /v1/copies/${ID} HTTP/1.1\r\nHost: x\r\nX-Real-IP: 203.0.113.1\r\n\r\n`.repeat(10),
    );
  }
  await jusqua(() => places.occupees() > 0);
  const servie = await lire({ 'X-Real-IP': '203.0.113.2' });
  assert.equal((await servie.arrayBuffer()).byteLength, MAX);
  assert.ok(places.occupees() > 0);
  await jusqua(() => places.occupees() === 0);
  await jusqua(async () => (await connexions()) <= avant);
});

test('an address over its creation rate is refused before its body', async (t) => {
  const { port, ranger } = await monter(t, { seuils: { creationsMinute: 1 } });
  const ip = '203.0.113.1';
  assert.equal((await ranger(COPIE, { 'X-Real-IP': ip })).status, 201);
  const { recu } = await envoiBloque(t, port, ip);
  await jusqua(() => recu.texte.includes('\r\n\r\n'));
  assert.match(recu.texte, /^HTTP\/1\.1 429 /);
});

// Store whose reads wait until `repondre` or `echouer` is called.
function creerStockageLent() {
  const attentes = [];
  return {
    attentes,
    stockage: {
      lire: () => new Promise((repondre, echouer) => attentes.push({ repondre, echouer })),
    },
  };
}

const requeteGet = `GET /v1/copies/${ID} HTTP/1.1\r\nHost: x\r\n\r\n`;

test('a client that leaves keeps its place until the store has answered', async (t) => {
  const places = creerPlaces({ total: 1, parAdresse: 1 });
  const { stockage, attentes } = creerStockageLent();
  const { port, serveur, lire } = await monter(t, { places, stockage });
  for (const issue of ['repondre', 'echouer']) {
    const reponseFermee = new Promise((suite) => {
      serveur.once('request', (_, reponse) => reponse.once('close', suite));
    });
    const { prise } = await connexion(t, port);
    prise.write(requeteGet);
    await jusqua(() => attentes.length === 1);
    prise.destroy();
    await reponseFermee;
    await new Promise(setImmediate);
    assert.equal(places.occupees(), 1);
    assert.equal((await lire()).status, 429);
    assert.equal(attentes.length, 1);
    attentes.pop()[issue](null);
    await jusqua(() => places.occupees() === 0);
  }
});

test('the place is kept while the answer is being sent, after the work', async (t) => {
  const places = creerPlaces();
  const { port, ranger } = await monter(t, { places });
  await ranger(new Uint8Array(MAX));
  await jusqua(() => places.occupees() === 0);
  const { prise, recu } = await connexion(t, port);
  prise.pause();
  prise.write(requeteGet.repeat(10));
  await jusqua(() => places.occupees() > 0);
  await new Promise((suite) => setTimeout(suite, 50));
  assert.ok(places.occupees() > 0);
  prise.resume();
  await jusqua(() => places.occupees() === 0);
  assert.ok(recu.texte.length > MAX);
});

test('requests queued on one connection give their places back when all is over', async (t) => {
  const places = creerPlaces();
  const { stockage, attentes } = creerStockageLent();
  const { port } = await monter(t, { places, stockage });
  const { prise } = await connexion(t, port);
  prise.write(requeteGet.repeat(3));
  await jusqua(() => attentes.length === 3);
  prise.destroy();
  attentes.pop().repondre(null);
  await jusqua(() => places.occupees() === 2);
  for (const { repondre } of attentes) repondre(null);
  await jusqua(() => places.occupees() === 0);
});

test('a read whose client is already gone does not call the store', async (t) => {
  const places = creerPlaces();
  const { stockage, attentes } = creerStockageLent();
  const { port, serveur } = await monter(t, { places, stockage });
  let traitee = false;
  serveur.prependOnceListener('request', (requete) => requete.socket.destroy());
  serveur.on('request', () => (traitee = true));
  const { prise } = await connexion(t, port);
  prise.write(requeteGet);
  await jusqua(() => traitee);
  assert.equal(attentes.length, 0);
  await jusqua(() => places.occupees() === 0);
});

// The status and the body of an answer.
const lu = async (reponse) => [reponse.status, await reponse.json()];

test('the body of a refusal tells its reason', async (t) => {
  const ip = { 'X-Real-IP': '203.0.113.1' };
  const autre = 'f'.repeat(32);
  const rate = await monter(t, { seuils: { creationsMinute: 1, lecturesMinute: 0 } });
  await rate.ranger();
  // Refused before the body, then reads.
  assert.deepEqual(await lu(await rate.ranger()), [429, { erreur: 'trop-de-demandes' }]);
  assert.deepEqual(await lu(await rate.lire()), [429, { erreur: 'trop-de-demandes' }]);
  const quota = await monter(t, { seuils: { octetsIpJour: TAILLE_COMPTEE_MIN } });
  await quota.ranger();
  assert.deepEqual(await lu(await quota.ranger(COPIE, {}, autre)), [429, { erreur: 'quota-jour' }]);
  const plein = await monter(t, { seuils: { octetsTotal: 0 } });
  assert.deepEqual(await lu(await plein.ranger()), [507, { erreur: 'plein' }]);
  const compte = await monter(t, { recompte: false });
  assert.deepEqual(await lu(await compte.ranger()), [503, { erreur: 'comptage' }]);
  const adresse = await monter(t, { places: creerPlaces({ total: 2, parAdresse: 0 }) });
  assert.deepEqual(await lu(await adresse.lire(ip)), [429, { erreur: 'trop-a-la-fois' }]);
  const service = await monter(t, { places: creerPlaces({ total: 0, parAdresse: 1 }) });
  assert.deepEqual(await lu(await service.lire(ip)), [503, { erreur: 'occupe' }]);
});

// A count of the store that ends when liberer() or echouer() is called.
function compter(limites) {
  let liberer;
  let echouer;
  const attente = new Promise((r, e) => ((liberer = r), (echouer = e)));
  const fin = limites.recompter({
    async *lister() {
      yield* [];
      await attente;
    },
  });
  return { fin, liberer, echouer };
}

test('a creation waits for the count in progress; the other routes do not', async (t) => {
  const places = creerPlaces();
  const options = { recompte: false, attenteCompte: 5000, places };
  const { ranger, lire, supprimer, appeler, limites } = await monter(t, options);
  const { liberer } = compter(limites);
  let finie = false;
  const creation = ranger().finally(() => (finie = true));
  await jusqua(() => places.occupees() === 1);
  assert.equal((await lire()).status, 404);
  assert.equal((await supprimer()).status, 404);
  assert.equal((await appeler('GET', '/sante')).status, 200);
  assert.equal(finie, false);
  liberer();
  assert.equal((await creation).status, 201);
});

test('a creation that waits does not read its body', async (t) => {
  const { port, limites, stockage, serveur } = await monter(t, {
    recompte: false,
    attenteCompte: 5000,
  });
  const { liberer } = compter(limites);
  const recue = once(serveur, 'request');
  const { prise, recu } = await connexion(t, port);
  prise.write(`${entetePut(`Content-Length: ${MAX}`)}`);
  prise.write(Buffer.alloc(MAX));
  const [requete] = await recue;
  await jusqua(() => requete.readableLength > 0);
  await new Promise((suite) => setTimeout(suite, 50));
  assert.equal(requete.readableFlowing, null);
  assert.ok(requete.readableLength < MAX / 2);
  liberer();
  await jusqua(() => recu.texte.includes('\r\n\r\n'));
  assert.match(recu.texte, /^HTTP\/1\.1 201 /);
  assert.equal((await stockage.lire(ID)).octets.length, MAX);
});

test('a creation waits a bounded time, then 503', async (t) => {
  const { ranger } = await monter(t, { recompte: false, attenteCompte: 60 });
  const debut = performance.now();
  assert.deepEqual(await lu(await ranger()), [503, { erreur: 'comptage' }]);
  assert.ok(performance.now() - debut >= 50);
});

test('a failed count releases the waiting creations with 503', async (t) => {
  const places = creerPlaces();
  const options = { recompte: false, attenteCompte: 9000, places };
  const { ranger, limites } = await monter(t, options);
  const { fin, echouer } = compter(limites);
  const creations = [ranger(), ranger(COPIE, {}, 'f'.repeat(32))];
  await jusqua(() => places.occupees() === 2);
  echouer(new Error('panne'));
  await assert.rejects(fin);
  for (const reponse of await Promise.all(creations)) {
    assert.deepEqual(await lu(reponse), [503, { erreur: 'comptage' }]);
  }
});

test('a client that leaves while waiting gives its place back at once', async (t) => {
  const places = creerPlaces();
  const options = { recompte: false, attenteCompte: 9000, places };
  const { port, limites, stockage } = await monter(t, options);
  const { fin, liberer } = compter(limites);
  const { prise } = await envoiBloque(t, port, '203.0.113.1');
  await jusqua(() => places.occupees() === 1);
  prise.destroy();
  await jusqua(() => places.occupees() === 0);
  liberer();
  await fin;
  assert.equal(await stockage.lire(ID), null);
});

test('the wait for the count does not eat the delays of reception', async (t) => {
  const places = creerPlaces();
  const { port, limites, serveur } = await monter(t, {
    recompte: false,
    attenteCompte: 6000,
    inactivite: 200,
    places,
  });
  // 60 s to receive, plus the wait.
  assert.equal(serveur.requestTimeout, 66000);
  const { liberer } = compter(limites);
  const { prise, recu } = await envoiBloque(t, port, '203.0.113.1');
  await jusqua(() => places.occupees() === 1);
  // Longer than the inactivity delay, which starts again after the wait.
  await new Promise((suite) => setTimeout(suite, 300));
  assert.equal(places.occupees(), 1);
  liberer();
  await new Promise((suite) => setTimeout(suite, 100));
  prise.write('x'.repeat(900));
  await jusqua(() => recu.texte.includes('\r\n\r\n'));
  assert.match(recu.texte, /^HTTP\/1\.1 201 /);
  // And it does start again: a stalled body is still cut.
  const bloque = await envoiBloque(t, port, '203.0.113.2');
  await fermeture(bloque.prise);
  await jusqua(() => places.occupees() === 0);
});

test('a place is kept until the late renewal of a read has ended', async (t) => {
  const places = creerPlaces();
  let finir;
  const enCours = new Promise((suite) => (finir = suite));
  const copies = { lire: async () => ({ code: 200, octets: COPIE, enCours }) };
  const { lire } = await monter(t, { places, copies });
  const reponse = await lire();
  assert.deepEqual(new Uint8Array(await reponse.arrayBuffer()), COPIE);
  await new Promise((suite) => setTimeout(suite, 30));
  assert.equal(places.occupees(), 1);
  finir();
  await jusqua(() => places.occupees() === 0);
});

test('a creation tells the limits when its write has ended, even badly', async (t) => {
  const { ranger, limites } = await monter(t, {
    seuils: { octetsTotal: 2 * TAILLE_COMPTEE_MIN },
    stockage: {
      creer: async () => {
        throw new Error('panne');
      },
    },
  });
  for (let i = 0; i < 2; i += 1) assert.equal((await ranger()).status, 503);
  assert.equal((await ranger()).status, 507);
  // Nothing is being written any more: the recount of an empty store gives all back.
  await limites.recompter(creerStockageMemoire());
  assert.equal((await ranger()).status, 503);
});

test('a DELETE while a PUT body is still streaming cancels it and leaves the copy 410', async (t) => {
  const { port, supprimer, lire } = await monter(t);
  const { prise, recu } = await envoiBloque(t, port, '203.0.113.9');
  // Give the server a tick to read headers and register the in-flight PUT.
  await new Promise((suite) => setTimeout(suite, 30));
  assert.equal((await supprimer()).status, 204);
  prise.write('x'.repeat(900));
  await jusqua(() => recu.texte.includes('\r\n\r\n'));
  assert.match(recu.texte, /^HTTP\/1\.1 410 /);
  assert.equal((await lire()).status, 410);
});
