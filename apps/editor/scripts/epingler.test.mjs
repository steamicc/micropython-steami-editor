// .github/scripts/epingler.sh and .github/epinglages.json, which the pin bot reads.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const RACINE = new URL('../../../', import.meta.url);
const SCRIPT = fileURLToPath(new URL('.github/scripts/epingler.sh', RACINE));
const CONF = JSON.parse(await readFile(new URL('.github/epinglages.json', RACINE), 'utf8'));
const PINS = 'apps/editor/epinglage';
const SHA = 'a'.repeat(64);
const json = (valeur) => `${JSON.stringify(valeur, null, 2)}\n`;

const executer = (commande, args, options) =>
  new Promise((fini) => {
    execFile(commande, args, options, (err, stdout, stderr) =>
      fini({ code: err ? err.code : 0, stdout, stderr }),
    );
  });

// Runs the script in a folder with these pins; gh gives the file WIKI, whatever is asked.
async function lancer(t, args, { epingle = {}, wiki = '' } = {}) {
  const dossier = await mkdtemp(join(tmpdir(), 'epingler-'));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  const depot = join(dossier, 'depot');
  await mkdir(join(depot, PINS), { recursive: true });
  await cp(new URL('.', import.meta.url), join(depot, 'apps/editor/scripts'), { recursive: true });
  for (const [nom, valeur] of Object.entries(epingle)) {
    await writeFile(join(depot, PINS, nom), json(valeur));
  }
  await writeFile(join(dossier, 'gh'), '#!/bin/sh\ncat "$WIKI"\n');
  await chmod(join(dossier, 'gh'), 0o755);
  await writeFile(join(dossier, 'wiki.json'), wiki);
  const env = {
    ...process.env,
    ...{ PATH: `${dossier}:${process.env.PATH}`, WIKI: join(dossier, 'wiki.json') },
    ...{ RUNNER_TEMP: dossier, EPINGLAGE_NOTE: join(dossier, 'note') },
  };
  const resultat = await executer('bash', [SCRIPT, ...args], { cwd: depot, env });
  const lire = (nom) => readFile(join(depot, PINS, nom), 'utf8');
  return { ...resultat, lire };
}

const firmware = (version) => ({ version, sha256: SHA });
const daplink = (release, sha256 = SHA) => ({ release, sha256 });
const versions = ({ code, stdout, stderr }) => {
  assert.equal(code, 0, stderr);
  const { ancienne, nouvelle } = JSON.parse(stdout);
  return [ancienne, nouvelle];
};

test('every command of the sources is known, and every file exists', async () => {
  const script = await readFile(SCRIPT, 'utf8');
  for (const [nom, source] of Object.entries(CONF.sources)) {
    for (const cle of ['verifier', 'appliquer', 'apres']) {
      if (!source[cle]) continue;
      const action = cle === 'verifier' ? 'check' : 'pin';
      assert.equal(source[cle], `bash .github/scripts/epingler.sh ${action} ${nom}`);
      assert.ok(script.includes(`  '${action} ${nom}')`) || script.includes(`    ${nom}) wiki=`));
    }
    if (source.fichier) {
      assert.ok(JSON.parse(await readFile(new URL(source.fichier, RACINE), 'utf8')).version);
    }
  }
});

test('the title releases the editor, and pr-title takes it', async () => {
  const controle = fileURLToPath(new URL('scripts/check-pr-title.sh', RACINE));
  const noms = Object.keys(CONF.sources).join(', ');
  for (const resume of ['firmware v0.93.16', `6 versions (${noms})`, '6 versions']) {
    const titre = CONF.titre.replace('{resume}', resume);
    assert.match(titre, /^fix\(editor\): /);
    assert.equal((await executer('bash', [controle, titre], {})).code, 0, titre);
  }
});

test('a newer firmware of the wiki is pinned', async (t) => {
  const options = {
    epingle: { 'firmware.json': firmware('v0.93.9') },
    wiki: json(firmware('v0.93.10')),
  };
  assert.deepEqual(versions(await lancer(t, ['check', 'firmware'], options)), [
    'v0.93.9',
    'v0.93.10',
  ]);
  const { code, stderr, lire } = await lancer(t, ['pin', 'firmware'], options);
  assert.equal(code, 0, stderr);
  assert.equal(await lire('firmware.json'), options.wiki);
});

test('an older firmware is left out', async (t) => {
  const lu = await lancer(t, ['check', 'firmware'], {
    epingle: { 'firmware.json': firmware('v0.93.10') },
    wiki: json(firmware('v0.93.9')),
  });
  assert.deepEqual(versions(lu), ['v0.93.10', 'v0.93.10']);
});

test('the daplink follows the wiki, back to an older one too', async (t) => {
  const epingle = { 'daplink.json': daplink('2026-12-25.6') };
  const check = async (wiki) =>
    versions(await lancer(t, ['check', 'daplink'], { epingle, wiki: json(wiki) }))[1];
  assert.equal(await check(daplink('2026-12-25.6')), '2026-12-25.6');
  assert.equal(await check(daplink('2026-11-25.3')), '2026-11-25.3');
  assert.match(await check(daplink('2026-12-25.6', 'b'.repeat(64))), /^2026-12-25\.6\+\w{8}$/);
});

test('a pin that the build cannot read is refused, and seen as late', async (t) => {
  for (const wiki of ['{}', json({ version: 'v0.94.0', sha256: 'abc' })]) {
    const options = { epingle: { 'firmware.json': firmware('v0.93.9') }, wiki };
    const [ancienne, nouvelle] = versions(await lancer(t, ['check', 'firmware'], options));
    assert.notEqual(nouvelle, ancienne);
    const { code, stderr, lire } = await lancer(t, ['pin', 'firmware'], options);
    assert.notEqual(code, 0);
    assert.match(stderr, /firmware\.json: invalid/);
    assert.equal(await lire('firmware.json'), json(firmware('v0.93.9')));
  }
});

test('an unknown source is an error', async (t) => {
  assert.equal((await lancer(t, ['check', 'other'])).code, 2);
});
