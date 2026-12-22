// The common guard of the auto-merge (.github/scripts/garde-fusion-auto.sh) is
// copied unchanged in every steamicc repository with a robot: its sha256 must stay
// the one of the common source. To change it, change the common source, copy it
// unchanged into every repository, then update REFERENCE.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import test from 'node:test';

const RACINE = new URL('../../../', import.meta.url);
const GARDE = new URL('.github/scripts/garde-fusion-auto.sh', RACINE);
const REFERENCE = '35c146bd209a4127ede43aabed5907e6e03c67c7efb0cbc4fa2ffda4cc10515d';
const APPEL =
  'bash .github/scripts/garde-fusion-auto.sh "$GITHUB_REPOSITORY" "$PR" "$APP_SLUG" ci pr-title';
const ROBOTS = ['suivre-exemples.yml', 'suivre-extensions.yml', 'suivre-epinglages-wiki.yml'];

test('the guard is the common source, unchanged', async () => {
  const empreinte = createHash('sha256')
    .update(await readFile(GARDE))
    .digest('hex');
  assert.equal(
    empreinte,
    REFERENCE,
    'garde-fusion-auto.sh differs from the common source: change the source, copy it unchanged into every repository, then update REFERENCE',
  );
});

test('the guard is executable', async () => {
  assert.ok((await stat(GARDE)).mode & 0o111);
});

for (const robot of ROBOTS) {
  test(`${robot} gives its pull request to the guard, with the checks of the ruleset`, async () => {
    const texte = await readFile(new URL(`.github/workflows/${robot}`, RACINE), 'utf8');
    assert.ok(texte.includes(APPEL), 'the guard is called with ci and pr-title');
    assert.ok(texte.includes('id: ouverture'));
    assert.match(texte, /echo "pr=\$numero" >> "\$GITHUB_OUTPUT"/);
    assert.match(texte, /echo "pr=\$ouverte" >> "\$GITHUB_OUTPUT"/);
    for (const droit of ['actions', 'workflows']) {
      assert.ok(texte.includes(`permission-${droit}: write`), `token with ${droit} in write`);
    }
  });
}
