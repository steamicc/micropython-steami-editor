// .github/scripts/publier-release-editeur.sh, with a true git and a gh that answers from a file.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RACINE = new URL('../../../', import.meta.url);
const SCRIPT = fileURLToPath(new URL('.github/scripts/publier-release-editeur.sh', RACINE));

// Notes each call; fails as many times as PANNES says; keeps the release in releases.json.
const GH = `#!/usr/bin/env node
const fs = require('node:fs');
const dossier = process.env.FAUX_GH;
const appel = process.argv.slice(2).join(' ');
fs.appendFileSync(dossier + '/appels', appel + '\\n');
const faits = fs.readFileSync(dossier + '/appels', 'utf8').trim().split('\\n').length;
if (faits <= Number(process.env.PANNES)) {
  console.error('gh: HTTP 502');
  process.exit(1);
}
if (!appel.includes('-X ')) process.stdout.write(fs.readFileSync(dossier + '/releases.json'));
`;

const brouillon = (plus) => ({
  id: 7,
  tag_name: 'editor-v0.91.0',
  draft: true,
  assets: [],
  ...plus,
});
const AUTRE = {
  id: 6,
  tag_name: 'editor-v0.90.5',
  draft: true,
  assets: [{ id: 60, state: 'starter' }],
};
const LIRE = 'api repos/steamicc/essai/releases?per_page=100';
const PUBLIER = 'api -X PATCH repos/steamicc/essai/releases/7 -F draft=false -f make_latest=true';

// { code, sortie, appels } of the script, after a semantic-release that gave this exit code.
async function lancer(t, codeRelease, { tag = 'editor-v0.91.0', releases = [], pannes = 0 } = {}) {
  const dossier = await mkdtemp(join(tmpdir(), 'release-'));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  const depot = join(dossier, 'depot');
  await mkdir(depot);
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.c', ...args], {
      ...{ cwd: depot, stdio: 'ignore' },
    });
  git('init');
  git('commit', '--allow-empty', '-m', 'a');
  git('tag', 'editor-v0.90.5');
  git('commit', '--allow-empty', '-m', 'b');
  if (tag) git('tag', tag);
  git('remote', 'add', 'origin', depot);
  await writeFile(join(dossier, 'gh'), GH, { mode: 0o755 });
  await writeFile(join(dossier, 'appels'), '');
  await writeFile(join(dossier, 'releases.json'), JSON.stringify([AUTRE, ...releases]));
  const env = {
    ...process.env,
    ...{ PATH: `${dossier}:${process.env.PATH}`, FAUX_GH: dossier, PANNES: String(pannes) },
    ...{ GITHUB_REPOSITORY: 'steamicc/essai', PAUSE: '0' },
  };
  const { code, sortie } = await new Promise((fini) => {
    execFile('bash', [SCRIPT, String(codeRelease)], { cwd: depot, env }, (err, out, erreurs) =>
      fini({ code: err ? err.code : 0, sortie: out + erreurs }),
    );
  });
  const appels = (await readFile(join(dossier, 'appels'), 'utf8')).split('\n').filter(Boolean);
  return { code, sortie, appels };
}

test('GitHub refused the file: the draft is published without it, with a warning', async (t) => {
  const { code, sortie, appels } = await lancer(t, 1, { releases: [brouillon()] });
  assert.equal(code, 0, sortie);
  assert.deepEqual(appels, [LIRE, PUBLIER]);
  assert.match(sortie, /::warning.*editor-v0\.91\.0/);
});

test('a file that did not arrive whole is removed first, one that did is kept', async (t) => {
  const assets = [
    { id: 70, state: 'starter' },
    { id: 71, state: 'uploaded' },
  ];
  const { code, appels } = await lancer(t, 1, { releases: [brouillon({ assets })] });
  assert.equal(code, 0);
  assert.deepEqual(appels, [
    LIRE,
    'api -X DELETE repos/steamicc/essai/releases/assets/70',
    PUBLIER,
  ]);
});

test('GitHub fails twice more: the third try publishes', async (t) => {
  const { code, appels } = await lancer(t, 1, { releases: [brouillon()], pannes: 2 });
  assert.equal(code, 0);
  assert.deepEqual(appels, [LIRE, LIRE, LIRE, PUBLIER]);
});

test('a run again after a failure of this script publishes the draft that was left', async (t) => {
  const { code, appels } = await lancer(t, 0, { releases: [brouillon()] });
  assert.equal(code, 0);
  assert.deepEqual(appels, [LIRE, PUBLIER]);
});

test('a published release: nothing to do, whatever semantic-release said', async (t) => {
  for (const avant of [0, 1]) {
    const { code, appels } = await lancer(t, avant, { releases: [brouillon({ draft: false })] });
    assert.equal(code, 0);
    assert.deepEqual(appels, [LIRE]);
  }
});

test('any other failure of semantic-release stays one', async (t) => {
  const sansTag = await lancer(t, 3, { tag: '', releases: [brouillon()] });
  assert.equal(sansTag.code, 3);
  assert.deepEqual(sansTag.appels, []);
  assert.equal((await lancer(t, 3)).code, 3, 'a tag, no release');
  const enPanne = await lancer(t, 3, { releases: [brouillon()], pannes: 9 });
  assert.equal(enPanne.code, 3, 'GitHub does not answer');
});

test('nothing released: success stays one, GitHub is not asked', async (t) => {
  const { code, appels } = await lancer(t, 0, { tag: '' });
  assert.equal(code, 0);
  assert.deepEqual(appels, []);
});

test('release.yml gives it the exit code of semantic-release', async () => {
  const texte = await readFile(new URL('.github/workflows/release.yml', RACINE), 'utf8');
  assert.ok(texte.includes('(cd "$dir" && npx semantic-release) || code=$?'));
  assert.ok(texte.includes('bash .github/scripts/publier-release-editeur.sh "$code"'));
});
