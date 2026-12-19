// A script run through a symbolic link must run, not end silently with 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('the scripts run through a symbolic link', async (t) => {
  const dossier = await mkdtemp(join(tmpdir(), 'partage-'));
  t.after(() => rm(dossier, { recursive: true }));
  await symlink(fileURLToPath(new URL('.', import.meta.url)), join(dossier, 'scripts'));
  for (const nom of ['essai-stockage.mjs', 'supprimer.mjs']) {
    const commande = join(dossier, 'scripts', nom);
    const { status, stderr } = spawnSync(process.execPath, [commande], { env: {} });
    assert.equal(status, 1, nom);
    assert.match(String(stderr), /S3_ADRESSE/);
  }
});
