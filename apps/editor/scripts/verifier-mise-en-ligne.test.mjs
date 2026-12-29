// .github/scripts/verifier-mise-en-ligne.sh, with a true curl and a small site.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RACINE = new URL('../../../', import.meta.url);
const SCRIPT = fileURLToPath(new URL('.github/scripts/verifier-mise-en-ligne.sh', RACINE));
const COMMIT = '5c744f23aa';

// { code, sortie, adresses } of the script, on a site that gives these answers, then the last
// one again (null: 404).
async function lancer(t, reponses) {
  const adresses = [];
  const site = createServer((requete, reponse) => {
    const contenu = reponses[Math.min(adresses.length, reponses.length - 1)];
    adresses.push(requete.url);
    reponse.writeHead(contenu === null ? 404 : 200).end(contenu ?? 'Not found');
  });
  await new Promise((pret) => site.listen(0, '127.0.0.1', pret));
  t.after(() => site.close());
  const adresse = `http://127.0.0.1:${site.address().port}/`;
  const env = { ...process.env, ESSAIS: '3', PAUSE: '0' };
  return new Promise((fini) =>
    execFile(SCRIPT, [adresse, COMMIT], { env }, (erreur, stdout) =>
      fini({ code: erreur?.code ?? 0, sortie: stdout, adresses }),
    ),
  );
}

test('the site serves the commit: success at the first try', async (t) => {
  const { code, adresses } = await lancer(t, [`${COMMIT}\n`]);
  assert.equal(code, 0);
  assert.equal(adresses.length, 1);
  assert.match(adresses[0], /^\/commit\.txt\?/);
});

test('the site is late: the script waits, with another address each time', async (t) => {
  const { code, adresses } = await lancer(t, [null, 'ef5c194c\n', `${COMMIT}\n`]);
  assert.equal(code, 0);
  assert.equal(new Set(adresses).size, 3);
});

test('the site keeps the previous content: failure, with what to do', async (t) => {
  const { code, sortie, adresses } = await lancer(t, ['ef5c194c\n']);
  assert.equal(code, 1);
  assert.equal(adresses.length, 3);
  assert.match(sortie, /serves 'ef5c194c'/);
  assert.match(sortie, /::error title=.*Deploy a newer commit/);
});

test('deploy.yml builds the commit of its run, never another one', async () => {
  const lire = (nom) => readFile(new URL(`.github/workflows/${nom}`, RACINE), 'utf8');
  assert.doesNotMatch(await lire('deploy.yml'), /^\s*(ref|inputs):/m);
  for (const ligne of (await lire('release.yml')).split('\n')) {
    if (ligne.includes('gh workflow run deploy.yml')) assert.doesNotMatch(ligne, / -f /);
  }
});
