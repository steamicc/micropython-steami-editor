import assert from 'node:assert/strict';
import test from 'node:test';
import { CODE_MAX } from './controle.mjs';
import { attenteApres, ErreurDepot, lireAdresse, telecharger } from './forges.mjs';

const RAW = 'https://raw.githubusercontent.com';
const API = 'https://forge.apps.education.fr/api/v4/projects';

const code = (attendu) => (e) => {
  assert.ok(e instanceof ErreurDepot, String(e));
  assert.equal(e.code, attendu);
  return true;
};

test('the address of a repository, as given or copied from the address bar', () => {
  for (const [adresse, url, lieu] of [
    ['https://github.com/a/b', `${RAW}/a/b/HEAD/extension.mjs`, 'github.com/a/b'],
    ['  https://www.github.com/a/b/  ', `${RAW}/a/b/HEAD/extension.mjs`, 'github.com/a/b'],
    ['github.com/a/b', `${RAW}/a/b/HEAD/extension.mjs`, 'github.com/a/b'],
    ['https://github.com/a/b.git', `${RAW}/a/b/HEAD/extension.mjs`, 'github.com/a/b'],
    ['https://github.com/a/b?tab=readme#lire', `${RAW}/a/b/HEAD/extension.mjs`, 'github.com/a/b'],
    ['https://github.com/a/b/tree/main', `${RAW}/a/b/main/extension.mjs`, 'github.com/a/b (main)'],
    [
      'https://github.com/a/b/tree/main/th%C3%A9/x/',
      `${RAW}/a/b/main/th%C3%A9/x/extension.mjs`,
      'github.com/a/b/thé/x (main)',
    ],
    [
      'https://github.com/a/b/blob/main/x/extension.mjs',
      `${RAW}/a/b/main/x/extension.mjs`,
      'github.com/a/b/x (main)',
    ],
    [
      'https://github.com/a/b/blob/main/thermo.js',
      `${RAW}/a/b/main/thermo.js`,
      'github.com/a/b/thermo.js (main)',
    ],
    [
      'https://forge.apps.education.fr/g/p',
      `${API}/g%2Fp/repository/files/extension.mjs/raw?ref=HEAD`,
      'forge.apps.education.fr/g/p',
    ],
    [
      'https://forge.apps.education.fr/g/s/p.git',
      `${API}/g%2Fs%2Fp/repository/files/extension.mjs/raw?ref=HEAD`,
      'forge.apps.education.fr/g/s/p',
    ],
    [
      'https://forge.apps.education.fr/g/s/p/-/tree/main/x/y?ref_type=heads',
      `${API}/g%2Fs%2Fp/repository/files/x%2Fy%2Fextension.mjs/raw?ref=main`,
      'forge.apps.education.fr/g/s/p/x/y (main)',
    ],
    [
      'https://gitlab.com/g/p/-/blob/main/x/extension.mjs',
      'https://gitlab.com/api/v4/projects/g%2Fp/repository/files/x%2Fextension.mjs/raw?ref=main',
      'gitlab.com/g/p/x (main)',
    ],
    [
      'https://codeberg.org/a/b',
      'https://codeberg.org/api/v1/repos/a/b/raw/extension.mjs',
      'codeberg.org/a/b',
    ],
    [
      'https://codeberg.org/a/b/src/branch/main/x',
      'https://codeberg.org/api/v1/repos/a/b/raw/x/extension.mjs?ref=main',
      'codeberg.org/a/b/x (main)',
    ],
  ]) {
    const lu = lireAdresse(adresse);
    assert.deepEqual([lu.url, lu.lieu], [url, lieu], adresse);
  }
  // The folder and its file are the same extension.
  assert.equal(
    lireAdresse('https://github.com/a/b/tree/main/x').cle,
    lireAdresse('https://github.com/a/b/blob/main/x/extension.mjs').cle,
  );
});

test('the addresses refused', () => {
  for (const [adresse, erreur] of [
    ['', 'adresse'],
    ['bonjour tout le monde', 'adresse'],
    ['https://github.com/', 'adresse'],
    ['https://github.com/a', 'adresse'],
    ['https://github.com/a/.git', 'adresse'],
    ['https://github.com/a/b/issues/3', 'adresse'],
    ['https://github.com/a/b/tree', 'adresse'],
    ['https://github.com/a/b/tree/main/%2e%2e%2fx', 'adresse'],
    ['https://github.com/a/b/tree/main/%zz', 'adresse'],
    ['https://forge.apps.education.fr/g/p/-/issues', 'adresse'],
    ['https://codeberg.org/a/b/wiki', 'adresse'],
    ['http://github.com/a/b', 'https'],
    ['javascript:alert(1)', 'https'],
    ['https://example.org/a/b', 'forge'],
    ['https://github.com.example.org/a/b', 'forge'],
    ['https://constructor/a/b', 'forge'],
    ['https://github.com:8443/a/b', 'forge'],
    ['https://moi:secret@github.com/a/b', 'forge'],
    ['https://raw.githubusercontent.com/a/b/HEAD/extension.mjs', 'forge'],
  ]) {
    assert.throws(() => lireAdresse(adresse), code(erreur), adresse);
  }
});

const GITHUB = lireAdresse('https://github.com/a/b');
const FORGE = lireAdresse('https://forge.apps.education.fr/g/p');

// reponses: { url: [Response or Error, ...] }, one after the other, the last one again.
function reseau(reponses) {
  const demandes = [];
  const recuperer = async (url, options) => {
    demandes.push({ url, options });
    const suite = reponses[url];
    const reponse = suite.length > 1 ? suite.shift() : suite[0];
    if (reponse instanceof Error) throw reponse;
    return reponse.clone();
  };
  return { demandes, recuperer };
}
const absent = (message) => new Response(JSON.stringify({ message }), { status: 404 });

test('downloaded without cookies nor referrer', async () => {
  const { demandes, recuperer } = reseau({ [GITHUB.url]: [new Response('// é')] });
  assert.equal(await telecharger(GITHUB, { recuperer }), '// é');
  const [{ options }] = demandes;
  assert.deepEqual([options.credentials, options.referrerPolicy], ['omit', 'no-referrer']);
  assert.equal(demandes.length, 1);
});

test('nothing there: what each forge lets know', async () => {
  const essayer = (depot, reponses) =>
    telecharger(depot, { recuperer: reseau(reponses).recuperer });
  const nonTrouve = new Response('404: Not Found', { status: 404 });
  const LISEZMOI = `${RAW}/a/b/HEAD/README.md`;
  await assert.rejects(
    essayer(GITHUB, { [GITHUB.url]: [nonTrouve], [LISEZMOI]: [new Response('# B')] }),
    code('sansFichier'),
  );
  await assert.rejects(
    essayer(GITHUB, { [GITHUB.url]: [nonTrouve], [LISEZMOI]: [nonTrouve] }),
    code('introuvableOuVide'),
  );
  await assert.rejects(
    essayer(FORGE, { [FORGE.url]: [absent('404 Project Not Found')] }),
    code('introuvable'),
  );
  await assert.rejects(
    essayer(FORGE, { [FORGE.url]: [absent('404 File Not Found')] }),
    code('sansFichier'),
  );
});

test('the other failures', async () => {
  const essayer = (reponse) =>
    telecharger(GITHUB, { recuperer: reseau({ [GITHUB.url]: [reponse] }).recuperer });
  await assert.rejects(essayer(new TypeError('Failed to fetch')), code('reseau'));
  await assert.rejects(essayer(new Response('', { status: 500 })), code('forgeEnPanne'));
  await assert.rejects(essayer(new Response('x'.repeat(CODE_MAX + 1))), code('taille'));
  assert.equal((await essayer(new Response('x'.repeat(CODE_MAX)))).length, CODE_MAX);
  const longue = new Response('x', { headers: { 'content-length': `${CODE_MAX + 1}` } });
  await assert.rejects(essayer(longue), code('taille'));
  // Sent elsewhere by the forge.
  const ailleurs = Object.defineProperty(new Response('x'), 'url', {
    value: 'https://example.org/',
  });
  ailleurs.clone = () => ailleurs;
  await assert.rejects(essayer(ailleurs), code('forge'));
});

test('429: waits longer each time, says so, then gives the file', async () => {
  const occupee = new Response('Retry later', { status: 429 });
  const { demandes, recuperer } = reseau({
    [FORGE.url]: [occupee, occupee, new Response('// ok')],
  });
  const attentes = [];
  const annonces = [];
  const texte = await telecharger(FORGE, {
    recuperer,
    attendre: async (ms) => void attentes.push(ms),
    surAttente: (ms) => annonces.push(ms),
  });
  assert.equal(texte, '// ok');
  assert.equal(demandes.length, 3);
  assert.ok(attentes[0] >= 5000 && attentes[0] <= 10_000, `${attentes}`);
  assert.ok(attentes[1] >= 10_000 && attentes[1] <= 20_000, `${attentes}`);
  assert.deepEqual(annonces, [attentes[0], 0, attentes[1], 0]);
});

test('429 for ever: given up after 5 requests; at once when asked for a single one', async () => {
  const occupee = new Response('', { status: 429 });
  const essayer = async (options) => {
    const { demandes, recuperer } = reseau({ [FORGE.url]: [occupee] });
    const attendre = async () => {};
    await assert.rejects(telecharger(FORGE, { recuperer, attendre, ...options }), code('occupee'));
    return demandes.length;
  };
  assert.equal(await essayer({}), 5);
  assert.equal(await essayer({ essais: 1 }), 1);
});

test('the wait: that of the forge when it can be read, never the same for two pupils', () => {
  const reponse = (headers) => new Response('', { status: 429, headers });
  const options = { hasard: () => 0.5, maintenant: () => 1_000_000 };
  assert.equal(attenteApres(reponse({}), 0, options), 7500);
  assert.equal(attenteApres(reponse({ 'retry-after': '30' }), 0, options), 32_500);
  assert.equal(attenteApres(reponse({ 'ratelimit-reset': '1020' }), 0, options), 22_500);
  assert.equal(attenteApres(reponse({ 'retry-after': '9999' }), 0, options), 90_000);
  assert.equal(attenteApres(reponse({ 'retry-after': 'demain' }), 1, options), 15_000);
});

test('given up while it waits', async () => {
  const { demandes, recuperer } = reseau({ [FORGE.url]: [new Response('', { status: 429 })] });
  const controleur = new AbortController();
  const essai = telecharger(FORGE, {
    recuperer,
    signal: controleur.signal,
    surAttente: (ms) => ms > 0 && setTimeout(() => controleur.abort(), 5),
  });
  await assert.rejects(essai, { name: 'AbortError' });
  assert.equal(demandes.length, 1);
});
