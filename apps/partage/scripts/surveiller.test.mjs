import assert from 'node:assert/strict';
import { test } from 'node:test';
import { surveiller } from './surveiller.mjs';

const JOUR = 24 * 60 * 60 * 1000;
const PYTHON = 'https://python.steami.cc';
const MAKECODE = 'https://makecode.steami.cc';
const ENTETES = { 'X-Partage': '1' };
const json = (status, corps, headers = ENTETES) => Response.json(corps, { status, headers });
const PRET = () => json(200, { pret: true });
const ABSENTE = (origine) =>
  json(404, { erreur: 'absente' }, { ...ENTETES, 'Access-Control-Allow-Origin': origine });

// `sante` gets the rank of the request, from 0; `lecture` gets its origin.
async function essayer({ sante = PRET, lecture = ABSENTE, jours = 60 } = {}) {
  const n = { sante: 0, lecture: [] };
  const pauses = [];
  const manques = await surveiller({
    adresse: 'https://p.example',
    fetch: async (url, { headers }) => {
      if (url === 'https://p.example/sante') return sante(n.sante++);
      assert.match(url, /^https:\/\/p\.example\/v1\/copies\/[0-9a-f]{32}$/);
      n.lecture.push(headers.Origin);
      return lecture(headers.Origin);
    },
    certificat: async () => jours * JOUR,
    pause: async (ms) => pauses.push(ms),
    maintenant: () => 0,
  });
  return { manques, n, pauses };
}

test('all is well: one request per check, and a reading from each editor', async () => {
  const { manques, n, pauses } = await essayer();
  assert.deepEqual(manques, []);
  assert.deepEqual(n, { sante: 1, lecture: [PYTHON, MAKECODE] });
  assert.deepEqual(pauses, []);
});

test('a service that wakes up, or a short failure, is not an alarm', async () => {
  const { manques, n } = await essayer({
    sante: (i) => {
      if (i === 0) throw new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } });
      return i < 4 ? json(200, { pret: false }) : PRET();
    },
  });
  assert.deepEqual(manques, []);
  assert.equal(n.sante, 5);
});

test('a lasting failure is told after about a minute, and the other checks go on', async () => {
  const { manques, n, pauses } = await essayer({ sante: () => json(200, { pret: false }) });
  assert.equal(manques.length, 1);
  assert.match(manques[0], /compter le stockage/);
  assert.deepEqual(n.lecture, [PYTHON, MAKECODE]);
  assert.equal(
    pauses.reduce((a, b) => a + b),
    60000,
  );
});

test('each failure is named', async () => {
  const premier = async (options) => (await essayer(options)).manques.join('\n');
  const passerelle = () => new Response('', { status: 404 });
  assert.match(await premier({ sante: passerelle }), /404 qui ne vient pas du service/);
  const panne = () => json(503, { erreur: 'indisponible' });
  assert.match(await premier({ lecture: panne }), /503 indisponible/);
  for (const oubliee of [PYTHON, MAKECODE]) {
    const lecture = (origine) => ABSENTE(origine === oubliee ? '' : origine);
    assert.equal(await premier({ lecture }), `lecture : ${oubliee} n’est pas une origine permise`);
  }
  const coupe = () => {
    throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
  };
  assert.equal(
    await premier({ sante: coupe, lecture: coupe }),
    `sante : ENOTFOUND\nlecture depuis ${PYTHON} : ENOTFOUND\nlecture depuis ${MAKECODE} : ENOTFOUND`,
  );
});

test('the certificate: 14 days left is enough, less or unknown is not', async () => {
  assert.deepEqual((await essayer({ jours: 14 })).manques, []);
  assert.deepEqual((await essayer({ jours: 13.9 })).manques, ['certificat : encore 13 jours']);
  assert.equal((await essayer({ jours: NaN })).manques.length, 1);
});
